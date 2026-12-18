import {
  BadRequestException, Body, Controller, Delete, Get, HttpException, Module, NotFoundException, Param, Post, Query, Res,
  UploadedFile, UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Prisma } from '@prisma/client';
import crypto from 'node:crypto';
import Papa from 'papaparse';
import { z } from 'zod';
import { AuthUser, CurrentUser, Need } from '../../common/auth';
import { AuditService } from '../../common/audit.service';
import { PrismaService } from '../../common/prisma.service';
import { UsageService } from '../../common/usage.service';
import { parse, uuid } from '../../common/zod';
import { isValidCnpj } from '../../domain/utils';
import { CompaniesService, filtersSchema, searchQuerySchema } from './companies.service';
import { ConnectorError, FetchFn, HTTP_FETCH, OSM_CATEGORIES } from './connectors';
import { DiscoveryService, IMPORT_FIELDS, parseSpreadsheet, suggestMapping } from './discovery.service';
import { JobService } from '../../common/jobs.service';

const discoverSchema = z.object({
  segment: z.string().trim().min(2).max(120),
  city: z.string().trim().min(2).max(120),
  state: z.string().trim().length(2),
  limit: z.number().int().min(1).max(200).default(25),
  idempotencyKey: z.string().max(100).optional(),
});
const cnpjSchema = z.object({ cnpj: z.string().refine((v) => isValidCnpj(v), 'CNPJ inválido') });
const savedSchema = z.object({ name: z.string().trim().min(2).max(120), filters: filtersSchema, naturalQuery: z.string().max(1000).optional() });

@Controller()
export class SearchController {
  constructor(
    private prisma: PrismaService,
    private companies: CompaniesService,
    private discovery: DiscoveryService,
    private jobs: JobService,
    private audit: AuditService,
    private usage: UsageService,
  ) {}

  @Get('companies') @Need('search:run')
  list(@CurrentUser() u: AuthUser, @Query() query: Record<string, string>) {
    const { page, pageSize, sort, order, ...rest } = query;
    return this.companies.search(u.tenantId, parse(searchQuerySchema, { filters: this.parseFilters(rest), page, pageSize, sort, order }));
  }

  @Post('companies/search') @Need('search:run')
  search(@CurrentUser() u: AuthUser, @Body() b: unknown) {
    return this.companies.search(u.tenantId, parse(searchQuerySchema, b));
  }

  @Get('companies/:id') @Need('search:run')
  async one(@CurrentUser() u: AuthUser, @Param('id') id: string) {
    parse(uuid, id);
    const c = await this.prisma.company.findFirst({ where: { id, tenantId: u.tenantId }, include: { lead: true } });
    if (!c) throw new NotFoundException({ code: 'NOT_FOUND', message: 'Empresa não encontrada' });
    return c;
  }

  /** Consulta CNPJ na fonte real (Receita Federal via BrasilAPI) e grava/mescla a empresa. */
  @Post('discovery/cnpj') @Need('search:run')
  async cnpj(@CurrentUser() u: AuthUser, @Body() b: unknown) {
    const { cnpj } = parse(cnpjSchema, b);
    try {
      return await this.discovery.lookupCnpj(u.tenantId, cnpj);
    } catch (e) {
      if (e instanceof ConnectorError) throw new HttpException({ code: e.code, message: e.message }, e.code === 'NOT_FOUND' ? 404 : e.retryable ? 502 : 400);
      throw e;
    }
  }

  /** Descoberta por critérios (segmento + cidade) na fonte OpenStreetMap — assíncrona, com tentativas. */
  @Post('discovery/search') @Need('search:run')
  async discover(@CurrentUser() u: AuthUser, @Body() b: unknown) {
    const d = parse(discoverSchema, b);
    await this.usage.assertQuota(u.tenantId, 'COMPANY_QUERY');
    const { idempotencyKey, ...payload } = d;
    const key = idempotencyKey ?? crypto.createHash('sha1').update(JSON.stringify([payload, Math.floor(Date.now() / 60000)])).digest('hex');
    const { job, duplicate } = await this.jobs.enqueue(u.tenantId, 'discovery.osm', payload, key);
    await this.audit.log({ tenantId: u.tenantId, userId: u.id, action: 'discovery.start', entity: 'Job', entityId: job.id, meta: payload });
    return { jobId: job.id, status: job.status, duplicate };
  }

  @Get('discovery/categories') @Need('search:run')
  categories() {
    return OSM_CATEGORIES.map((c) => ({ label: c.label, keywords: c.keys }));
  }

  @Get('discovery/sources') @Need('search:run')
  sources() {
    return [
      { id: 'osm', name: 'OpenStreetMap (Overpass)', status: 'ACTIVE', kind: 'Descoberta por segmento e cidade', cost: 'Gratuito', note: 'Dados abertos (ODbL). Servidor público com limite de capacidade; telefone e site dependem do preenchimento voluntário do mapa.' },
      { id: 'brasilapi', name: 'BrasilAPI — CNPJ (Receita Federal)', status: 'ACTIVE', kind: 'Consulta e enriquecimento por CNPJ', cost: 'Gratuito', note: 'Não permite busca por critérios; requer CNPJ conhecido.' },
      { id: 'csv', name: 'Importação CSV/XLSX', status: 'ACTIVE', kind: 'Operação assistida por arquivos', cost: 'Sem custo', note: 'Pré-visualização, mapeamento, validação e deduplicação.' },
      { id: 'google_places', name: 'Google Places API', status: 'BLOCKED', kind: 'Descoberta por critérios', cost: 'Pago por requisição', note: 'Bloqueado: requer chave de API e autorização de custos da Walletz.' },
      { id: 'apollo', name: 'Apollo.io', status: 'BLOCKED', kind: 'Enriquecimento de decisores', cost: 'Assinatura', note: 'Bloqueado: requer contratação, credencial e revisão dos termos de exportação.' },
      { id: 'lusha', name: 'Lusha', status: 'BLOCKED', kind: 'Enriquecimento de contatos', cost: 'Assinatura', note: 'Bloqueado: requer contratação e credencial.' },
      { id: 'mailerfind', name: 'MailerFind', status: 'BLOCKED', kind: 'Enriquecimento de e-mails', cost: 'Assinatura', note: 'Bloqueado: requer contratação e credencial.' },
    ];
  }

  @Get('jobs/:id') @Need('search:run')
  async job(@CurrentUser() u: AuthUser, @Param('id') id: string) {
    parse(uuid, id);
    const j = await this.prisma.job.findFirst({
      where: { id, tenantId: u.tenantId },
      select: { id: true, type: true, status: true, attempts: true, maxAttempts: true, lastError: true, result: true, createdAt: true, finishedAt: true },
    });
    if (!j) throw new NotFoundException({ code: 'NOT_FOUND', message: 'Processamento não encontrado' });
    return j;
  }

  @Post('jobs/:id/retry') @Need('search:run')
  async retryJob(@CurrentUser() u: AuthUser, @Param('id') id: string) {
    parse(uuid, id);
    return { requeued: await this.jobs.retry(u.tenantId, id) };
  }

  // ── Pesquisas salvas ──
  @Get('saved-searches') @Need('search:run')
  saved(@CurrentUser() u: AuthUser) {
    return this.prisma.savedSearch.findMany({ where: { tenantId: u.tenantId }, orderBy: { createdAt: 'desc' } });
  }

  @Post('saved-searches') @Need('search:run')
  async saveSearch(@CurrentUser() u: AuthUser, @Body() b: unknown) {
    const d = parse(savedSchema, b);
    return this.prisma.savedSearch.create({
      data: { tenantId: u.tenantId, userId: u.id, name: d.name, filters: d.filters as Prisma.InputJsonValue, naturalQuery: d.naturalQuery },
    });
  }

  @Post('saved-searches/:id/run') @Need('search:run')
  async runSaved(@CurrentUser() u: AuthUser, @Param('id') id: string, @Query('page') page?: string) {
    parse(uuid, id);
    const s = await this.prisma.savedSearch.findFirst({ where: { id, tenantId: u.tenantId } });
    if (!s) throw new NotFoundException({ code: 'NOT_FOUND', message: 'Pesquisa não encontrada' });
    const res = await this.companies.search(u.tenantId, parse(searchQuerySchema, { filters: s.filters, page }));
    await this.prisma.savedSearch.update({ where: { id }, data: { lastRunAt: new Date(), lastCount: res.total } });
    return { search: s, ...res };
  }

  @Delete('saved-searches/:id') @Need('search:run')
  async delSaved(@CurrentUser() u: AuthUser, @Param('id') id: string) {
    parse(uuid, id);
    const r = await this.prisma.savedSearch.deleteMany({ where: { id, tenantId: u.tenantId } });
    if (!r.count) throw new NotFoundException({ code: 'NOT_FOUND', message: 'Pesquisa não encontrada' });
    return { ok: true };
  }

  private parseFilters(raw: Record<string, string>): unknown {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(raw)) if (v !== '' && v !== undefined) out[k] = v;
    if (raw.radiusLat && raw.radiusLng && raw.radiusKm) {
      out.radius = { lat: raw.radiusLat, lng: raw.radiusLng, km: raw.radiusKm };
      for (const k of ['radiusLat', 'radiusLng', 'radiusKm']) delete out[k];
    }
    return out;
  }
}

@Controller('imports')
export class ImportController {
  constructor(private prisma: PrismaService, private jobs: JobService, private audit: AuditService) {}

  @Post('preview') @Need('import:run')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 10 * 1024 * 1024 } }))
  async preview(@CurrentUser() u: AuthUser, @UploadedFile() file?: Express.Multer.File) {
    if (!file) throw new BadRequestException({ code: 'NO_FILE', message: 'Envie um arquivo CSV ou XLSX' });
    if (!/\.(csv|xlsx|txt)$/i.test(file.originalname)) throw new BadRequestException({ code: 'INVALID_FILE', message: 'Formato não suportado. Use CSV ou XLSX.' });
    const parsed = await parseSpreadsheet(file.buffer, file.originalname);
    if (!parsed.rows.length) throw new BadRequestException({ code: 'EMPTY_FILE', message: 'O arquivo não contém linhas de dados' });
    if (parsed.rows.length > 20000) throw new BadRequestException({ code: 'TOO_LARGE', message: 'Limite de 20.000 linhas por lote' });
    const fileHash = crypto.createHash('sha256').update(file.buffer).digest('hex');
    const previous = await this.prisma.importBatch.findFirst({ where: { tenantId: u.tenantId, fileHash, status: 'DONE' }, orderBy: { createdAt: 'desc' } });
    const mapping = suggestMapping(parsed.columns);
    const batch = await this.prisma.importBatch.create({
      data: {
        tenantId: u.tenantId, userId: u.id, filename: file.originalname.slice(0, 200), fileHash, format: parsed.format,
        mapping, rows: parsed.rows as any, totalRows: parsed.rows.length,
      },
    });
    return {
      batchId: batch.id, format: parsed.format, columns: parsed.columns, totalRows: parsed.rows.length,
      sample: parsed.rows.slice(0, 10), suggestedMapping: mapping, fields: IMPORT_FIELDS,
      alreadyImportedAt: previous?.finishedAt ?? null, missingRequired: mapping.name ? [] : ['name'],
    };
  }

  @Post(':id/confirm') @Need('import:run')
  async confirm(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() b: unknown) {
    parse(uuid, id);
    const { mapping } = parse(z.object({ mapping: z.record(z.string(), z.string()) }), b);
    for (const f of Object.keys(mapping)) {
      if (!(IMPORT_FIELDS as readonly string[]).includes(f)) throw new BadRequestException({ code: 'INVALID_MAPPING', message: `Campo desconhecido: ${f}` });
    }
    if (!mapping.name) throw new BadRequestException({ code: 'MISSING_COLUMNS', message: 'Mapeie a coluna do nome da empresa (obrigatória)' });
    const batch = await this.prisma.importBatch.findFirst({ where: { id, tenantId: u.tenantId } });
    if (!batch) throw new NotFoundException({ code: 'NOT_FOUND', message: 'Lote não encontrado' });
    const cols = Object.keys((batch.rows as any[])[0] ?? {});
    for (const col of Object.values(mapping)) {
      if (!cols.includes(col)) throw new BadRequestException({ code: 'MISSING_COLUMNS', message: `A coluna "${col}" não existe no arquivo` });
    }
    // transição atômica: impede processamento duplicado do mesmo lote (idempotência)
    const claimed = await this.prisma.importBatch.updateMany({ where: { id, tenantId: u.tenantId, status: 'PREVIEW' }, data: { status: 'PROCESSING', mapping } });
    if (!claimed.count) throw new HttpException({ code: 'ALREADY_PROCESSED', message: 'Este lote já foi confirmado' }, 409);
    const { job } = await this.jobs.enqueue(u.tenantId, 'import.process', { batchId: id }, `import:${id}`);
    await this.audit.log({ tenantId: u.tenantId, userId: u.id, action: 'import.confirm', entity: 'ImportBatch', entityId: id, meta: { rows: batch.totalRows } });
    return { batchId: id, jobId: job.id };
  }

  @Get() @Need('import:run')
  list(@CurrentUser() u: AuthUser) {
    return this.prisma.importBatch.findMany({
      where: { tenantId: u.tenantId }, orderBy: { createdAt: 'desc' }, take: 100,
      select: { id: true, filename: true, format: true, status: true, totalRows: true, created: true, duplicates: true, invalid: true, blocked: true, createdAt: true, finishedAt: true },
    });
  }

  @Get(':id') @Need('import:run')
  async one(@CurrentUser() u: AuthUser, @Param('id') id: string) {
    parse(uuid, id);
    const b = await this.prisma.importBatch.findFirst({
      where: { id, tenantId: u.tenantId },
      select: { id: true, filename: true, format: true, status: true, totalRows: true, created: true, duplicates: true, invalid: true, blocked: true, errors: true, createdAt: true, finishedAt: true },
    });
    if (!b) throw new NotFoundException({ code: 'NOT_FOUND', message: 'Lote não encontrado' });
    return b;
  }

  @Get(':id/errors.csv') @Need('import:run')
  async errors(@CurrentUser() u: AuthUser, @Param('id') id: string, @Res() res: any) {
    parse(uuid, id);
    const b = await this.prisma.importBatch.findFirst({ where: { id, tenantId: u.tenantId } });
    if (!b) throw new NotFoundException({ code: 'NOT_FOUND', message: 'Lote não encontrado' });
    const csv = '﻿' + Papa.unparse({ fields: ['linha', 'erro'], data: (b.errors as any[]).map((e) => [e.row, e.message]) });
    res.setHeader('content-type', 'text/csv; charset=utf-8').setHeader('content-disposition', `attachment; filename="erros-importacao-${id.slice(0, 8)}.csv"`).send(csv);
  }
}

@Module({
  controllers: [SearchController, ImportController],
  providers: [CompaniesService, DiscoveryService, { provide: HTTP_FETCH, useValue: ((...a: Parameters<FetchFn>) => fetch(...a)) as FetchFn }],
  exports: [CompaniesService, DiscoveryService],
})
export class SearchModule {}
