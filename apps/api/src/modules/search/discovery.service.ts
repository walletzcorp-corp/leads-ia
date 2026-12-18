import { BadRequestException, Inject, Injectable, OnModuleInit } from '@nestjs/common';
import ExcelJS from 'exceljs';
import Papa from 'papaparse';
import { PrismaService } from '../../common/prisma.service';
import { UsageService } from '../../common/usage.service';
import { validEmail, validPhone } from '../../domain/score';
import { isValidCnpj, normalizeSize, normalizeUrl } from '../../domain/utils';
import { BrasilApiConnector, CompanyDraft, ConnectorError, FetchFn, HTTP_FETCH, OverpassConnector } from './connectors';
import { CompaniesService } from './companies.service';
import { JobService, PermanentJobError } from '../../common/jobs.service';

export const IMPORT_FIELDS = [
  'name', 'tradeName', 'cnpj', 'cnae', 'segment', 'state', 'city', 'neighborhood', 'zip', 'street', 'phone', 'email',
  'website', 'size', 'instagram', 'linkedin', 'facebook', 'openedAt', 'contactName', 'contactRole',
] as const;

const HEADER_HINTS: Record<string, string[]> = {
  name: ['razao social', 'empresa', 'nome', 'name', 'company', 'razao_social'],
  tradeName: ['nome fantasia', 'fantasia', 'trade name'],
  cnpj: ['cnpj'],
  cnae: ['cnae'],
  segment: ['segmento', 'categoria', 'ramo', 'atividade', 'segment', 'category'],
  state: ['uf', 'estado', 'state'],
  city: ['cidade', 'municipio', 'city'],
  neighborhood: ['bairro'],
  zip: ['cep'],
  street: ['endereco', 'logradouro', 'address'],
  phone: ['telefone', 'phone', 'fone', 'celular', 'whatsapp'],
  email: ['email', 'e-mail'],
  website: ['site', 'website', 'url', 'web'],
  size: ['porte', 'size'],
  instagram: ['instagram'],
  linkedin: ['linkedin'],
  facebook: ['facebook'],
  openedAt: ['abertura', 'data abertura', 'data_inicio_atividade'],
  contactName: ['contato', 'nome contato', 'decisor', 'responsavel'],
  contactRole: ['cargo', 'funcao'],
};
const stripAcc = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

export function suggestMapping(columns: string[]) {
  const mapping: Record<string, string> = {};
  for (const col of columns) {
    const c = stripAcc(col);
    for (const [field, hints] of Object.entries(HEADER_HINTS)) {
      if (!mapping[field] && hints.some((h) => stripAcc(h) === c)) {
        mapping[field] = col;
        break;
      }
    }
  }
  return mapping;
}

export async function parseSpreadsheet(
  buf: Buffer,
  filename: string,
): Promise<{ columns: string[]; rows: Record<string, string>[]; format: 'csv' | 'xlsx' }> {
  const isXlsx = filename.toLowerCase().endsWith('.xlsx') || (buf[0] === 0x50 && buf[1] === 0x4b);
  if (isXlsx) {
    const wb = new ExcelJS.Workbook();
    try {
      await wb.xlsx.load(buf as any);
    } catch {
      throw new BadRequestException({ code: 'INVALID_FILE', message: 'Arquivo XLSX inválido ou corrompido' });
    }
    const ws = wb.worksheets[0];
    if (!ws || ws.rowCount < 1) throw new BadRequestException({ code: 'EMPTY_FILE', message: 'A planilha está vazia' });
    const cell = (v: ExcelJS.CellValue): string => {
      if (v === null || v === undefined) return '';
      if (v instanceof Date) return v.toISOString().slice(0, 10);
      if (typeof v === 'object') {
        const o: any = v;
        return String(o.text ?? o.result ?? (o.richText ? o.richText.map((r: any) => r.text).join('') : ''));
      }
      return String(v);
    };
    const header = (ws.getRow(1).values as ExcelJS.CellValue[]).slice(1).map((v) => cell(v).trim());
    const columns = header.filter(Boolean);
    const rows: Record<string, string>[] = [];
    ws.eachRow((row, n) => {
      if (n === 1) return;
      const vals = (row.values as ExcelJS.CellValue[]).slice(1);
      const obj: Record<string, string> = {};
      header.forEach((h, i) => {
        if (h) obj[h] = cell(vals[i] as any).trim();
      });
      if (Object.values(obj).some(Boolean)) rows.push(obj);
    });
    return { columns, rows, format: 'xlsx' };
  }
  let text = buf.toString('utf8');
  if (text.includes('�')) text = buf.toString('latin1'); // CSV legado em Windows-1252
  text = text.replace(/^\uFEFF/, '');
  if (!text.trim()) throw new BadRequestException({ code: 'EMPTY_FILE', message: 'O arquivo está vazio' });
  const r = Papa.parse<Record<string, string>>(text, { header: true, skipEmptyLines: 'greedy', transformHeader: (h) => h.trim() });
  const columns = (r.meta.fields ?? []).filter(Boolean);
  if (!columns.length || (r.errors.length && !r.data.length)) {
    throw new BadRequestException({ code: 'INVALID_FILE', message: 'Não foi possível ler o arquivo como CSV' });
  }
  return {
    columns,
    rows: r.data.map((o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, String(v ?? '').trim()]))),
    format: 'csv',
  };
}

@Injectable()
export class DiscoveryService implements OnModuleInit {
  constructor(
    private prisma: PrismaService,
    private jobs: JobService,
    private companies: CompaniesService,
    private usage: UsageService,
    @Inject(HTTP_FETCH) private fetchFn: FetchFn,
  ) {}

  osm() {
    return new OverpassConnector(this.fetchFn);
  }
  brasil() {
    return new BrasilApiConnector(this.fetchFn);
  }

  onModuleInit() {
    this.jobs.register('discovery.osm', async ({ tenantId, payload }) => {
      let drafts: CompanyDraft[];
      try {
        drafts = await this.osm().search(payload);
      } catch (e: any) {
        if (e instanceof ConnectorError && !e.retryable) throw new PermanentJobError(e.message);
        throw e;
      }
      let created = 0;
      let updated = 0;
      for (const d of drafts) {
        const r = await this.companies.upsert(tenantId, d);
        if (r.created) created++;
        else updated++;
      }
      await this.usage.record(tenantId, 'COMPANY_QUERY', 1, 0, { source: 'osm', found: drafts.length });
      return { found: drafts.length, created, updated };
    });
    this.jobs.register('import.process', async ({ tenantId, payload, attempts, maxAttempts }) => {
      try {
        return await this.processImport(tenantId, payload.batchId);
      } catch (e: any) {
        // Falha definitiva: o lote não pode ficar eternamente em "processando"
        if (attempts >= maxAttempts) await this.prisma.importBatch.updateMany({ where: { id: payload.batchId, tenantId }, data: { status: 'FAILED', finishedAt: new Date(), errors: [{ row: 0, message: `Falha no processamento: ${String(e?.message ?? e).slice(0, 200)}` }] } });
        throw e;
      }
    });
  }

  async lookupCnpj(tenantId: string, cnpj: string) {
    await this.usage.assertQuota(tenantId, 'COMPANY_QUERY');
    const draft = await this.brasil().cnpj(cnpj);
    await this.usage.record(tenantId, 'COMPANY_QUERY', 1, 0, { source: 'brasilapi' });
    const { company, created } = await this.companies.upsert(tenantId, draft, { authoritative: true });
    // Sócios/administradores do QSA (dado público da Receita) viram contatos de decisores quando já existe lead
    const lead = await this.prisma.lead.findUnique({ where: { companyId: company.id } });
    if (lead) {
      const existing = new Set((await this.prisma.contact.findMany({ where: { tenantId, leadId: lead.id } })).map((c) => c.name.toLowerCase()));
      for (const p of draft.partners ?? []) {
        if (existing.has(p.name.toLowerCase())) continue;
        await this.prisma.contact.create({ data: { tenantId, leadId: lead.id, name: p.name, role: p.role, isDecisionMaker: /administrador|diretor|presidente|s[oó]cio/i.test(p.role), source: 'brasilapi_qsa', sourceUrl: draft.sourceUrl } });
      }
    }
    return { company, created, partners: draft.partners ?? [] };
  }

  async processImport(tenantId: string, batchId: string) {
    const batch = await this.prisma.importBatch.findFirstOrThrow({ where: { id: batchId, tenantId } });
    if (batch.status === 'DONE') return { created: batch.created, duplicates: batch.duplicates, invalid: batch.invalid, blocked: batch.blocked };
    const mapping = batch.mapping as Record<string, string>;
    const rows = batch.rows as Record<string, string>[];
    const get = (r: Record<string, string>, f: string) => (mapping[f] ? (r[mapping[f]] ?? '').trim() : '');
    const errors: { row: number; message: string }[] = [];
    let created = 0;
    let duplicates = 0;
    let invalid = 0;
    let blocked = 0;
    const suppressed = await this.companies.suppressedSet(
      tenantId,
      rows.map((r) => ({ phone: get(r, 'phone'), email: get(r, 'email'), cnpj: get(r, 'cnpj'), website: get(r, 'website') })),
    );
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      const line = i + 2;
      const name = get(r, 'name');
      if (!name) { invalid++; errors.push({ row: line, message: 'Nome da empresa ausente' }); continue; }
      const cnpj = get(r, 'cnpj');
      if (cnpj && !isValidCnpj(cnpj)) { invalid++; errors.push({ row: line, message: `CNPJ inválido: ${cnpj}` }); continue; }
      const email = get(r, 'email');
      if (email && !validEmail(email)) { invalid++; errors.push({ row: line, message: `E-mail inválido: ${email}` }); continue; }
      const phoneRaw = get(r, 'phone');
      if (phoneRaw && !validPhone(phoneRaw)) { invalid++; errors.push({ row: line, message: `Telefone inválido: ${phoneRaw}` }); continue; }
      const website = normalizeUrl(get(r, 'website'));
      if (this.companies.isSuppressed(suppressed, { phone: phoneRaw, email, cnpj, website })) {
        blocked++;
        errors.push({ row: line, message: 'Contato bloqueado/suprimido — registro não importado' });
        continue;
      }
      const social: Record<string, string> = {};
      for (const n of ['instagram', 'linkedin', 'facebook']) {
        const v = get(r, n);
        if (v) social[n] = v;
      }
      const opened = get(r, 'openedAt');
      const draft: CompanyDraft = {
        name, tradeName: get(r, 'tradeName') || null, cnpj: cnpj || null, cnae: get(r, 'cnae') || null, segment: get(r, 'segment') || null,
        state: get(r, 'state') || null, city: get(r, 'city') || null, neighborhood: get(r, 'neighborhood') || null, zip: get(r, 'zip') || null,
        street: get(r, 'street') || null, phone: phoneRaw || null, email: email || null, website, websiteStatus: website ? 'FOUND' : 'UNKNOWN',
        size: normalizeSize(get(r, 'size')), openedAt: opened && !isNaN(Date.parse(opened)) ? new Date(opened) : null, social,
        source: 'import', sourceRef: `batch:${batch.id}`, sourceLicense: 'Arquivo fornecido pelo usuário',
      };
      const res = await this.companies.upsert(tenantId, draft);
      if (!res.created) { duplicates++; continue; }
      created++;
      const cn = get(r, 'contactName');
      if (cn) {
        const lead = await this.prisma.lead.upsert({ where: { companyId: res.company.id }, update: {}, create: { tenantId, companyId: res.company.id } });
        await this.prisma.contact.create({ data: { tenantId, leadId: lead.id, name: cn, role: get(r, 'contactRole') || null, source: 'import' } });
      }
    }
    await this.prisma.importBatch.update({
      where: { id: batch.id },
      data: { status: 'DONE', created, duplicates, invalid, blocked, errors: errors.slice(0, 5000), finishedAt: new Date(), rows: [] },
    });
    return { created, duplicates, invalid, blocked };
  }
}
