import { BadRequestException, Controller, Get, HttpException, Module, Param, Query, Res } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AuthUser, CurrentUser, Need } from '../../common/auth';
import { AuditService } from '../../common/audit.service';
import { PrismaService } from '../../common/prisma.service';
import { UsageService } from '../../common/usage.service';
import { parse, uuid } from '../../common/zod';
import { formatCnpj, formatPhone } from '../../domain/utils';
import { CompaniesService } from '../search/companies.service';
import { toCsv, toPdf, toXlsx } from './exporter';
import { MetricsService, reportFilters } from './metrics.service';
import { Column, REPORT_TYPES, ReportBuilder, ReportData } from './report-builder';
import { z } from 'zod';

const MIME: Record<string, string> = { pdf: 'application/pdf', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', csv: 'text/csv; charset=utf-8' };
const fmtSchema = z.enum(['pdf', 'xlsx', 'csv']);

@Controller()
export class ReportsController {
  constructor(
    private prisma: PrismaService, private metrics: MetricsService, private builder: ReportBuilder, private usage: UsageService,
    private audit: AuditService, private companies: CompaniesService,
  ) {}

  @Get('dashboard') @Need('reports:read')
  async dashboard(@CurrentUser() u: AuthUser, @Query() q: Record<string, string>) {
    const f = parse(reportFilters, q);
    const [cards, funnel, owners, products, campaigns] = await Promise.all([
      this.metrics.cards(u.tenantId, f), this.metrics.funnel(u.tenantId, f),
      this.prisma.user.findMany({ where: { tenantId: u.tenantId, active: true }, select: { id: true, name: true } }),
      this.prisma.product.findMany({ where: { tenantId: u.tenantId }, select: { id: true, name: true } }),
      this.prisma.campaign.findMany({ where: { tenantId: u.tenantId }, select: { id: true, name: true } }),
    ]);
    return { ...cards, funnel, options: { owners, products, campaigns } };
  }

  @Get('reports') @Need('reports:read')
  types() { return Object.entries(REPORT_TYPES).map(([type, title]) => ({ type, title })); }

  private async make(u: AuthUser, type: string, q: Record<string, string>) {
    if (!REPORT_TYPES[type]) throw new BadRequestException({ code: 'INVALID_REPORT', message: 'Tipo de relatório inválido' });
    const { format: _f, ...rest } = q;
    return this.builder.build(u.tenantId, type, parse(reportFilters, rest));
  }

  @Get('reports/:type') @Need('reports:read')
  async report(@CurrentUser() u: AuthUser, @Param('type') type: string, @Query() q: Record<string, string>) {
    return this.make(u, type, q);
  }

  private async send(res: any, u: AuthUser, data: ReportData, format: string, filename: string, kind: string) {
    await this.usage.assertQuota(u.tenantId, 'EXPORT');
    const buf = format === 'pdf' ? await toPdf(data) : format === 'xlsx' ? await toXlsx(data) : toCsv(data);
    await this.usage.record(u.tenantId, 'EXPORT', 1, 0, { kind, format });
    await this.prisma.exportLog.create({ data: { tenantId: u.tenantId, userId: u.id, kind, format, rowCount: data.rows.length, filters: data.filters } });
    await this.audit.log({ tenantId: u.tenantId, userId: u.id, action: 'export', entity: kind, meta: { format, rows: data.rows.length } });
    res.setHeader('content-type', MIME[format]).setHeader('content-disposition', `attachment; filename="${filename}.${format}"`).setHeader('cache-control', 'no-store').send(buf);
  }

  @Get('reports/:type/export') @Need('reports:read', 'export')
  async exportReport(@CurrentUser() u: AuthUser, @Param('type') type: string, @Query() q: Record<string, string>, @Res() res: any) {
    const format = parse(fmtSchema, q.format ?? 'pdf');
    const data = await this.make(u, type, q);
    await this.send(res, u, data, format, `walletz-leads-${type}-${new Date().toISOString().slice(0, 10)}`, `report:${type}`);
  }

  private leadsReport(u: AuthUser, tenantName: string, rows: any[], filters: Record<string, string>, title: string): ReportData {
    const columns: Column[] = [
      { key: 'name', label: 'Empresa', type: 'text' }, { key: 'cnpj', label: 'CNPJ', type: 'text' }, { key: 'city', label: 'Cidade', type: 'text' }, { key: 'state', label: 'UF', type: 'text' },
      { key: 'segment', label: 'Segmento', type: 'text' }, { key: 'phone', label: 'Telefone', type: 'text' }, { key: 'email', label: 'E-mail', type: 'text' }, { key: 'website', label: 'Site', type: 'text' },
      { key: 'score', label: 'Score', type: 'int' }, { key: 'status', label: 'Status', type: 'text' }, { key: 'source', label: 'Origem', type: 'text' },
    ];
    return { type: 'leads', title, tenantName, generatedAt: new Date().toISOString(), filters, columns, rows, totals: { name: undefined, count: rows.length } as any, notes: ['Exportação exclui contatos bloqueados ou suprimidos.'] };
  }

  @Get('export/leads') @Need('export')
  async exportLeads(@CurrentUser() u: AuthUser, @Query() q: Record<string, string>, @Res() res: any) {
    const format = parse(fmtSchema, q.format ?? 'csv');
    const where: Prisma.LeadWhereInput = { tenantId: u.tenantId, blocked: false };
    if (q.listId) where.id = { in: (await this.prisma.listLead.findMany({ where: { tenantId: u.tenantId, listId: parse(uuid, q.listId) }, select: { leadId: true } })).map((x) => x.leadId) };
    if (q.status) where.status = { in: q.status.split(',') as any };
    if (q.minScore) where.score = { gte: Number(q.minScore) };
    const leads = await this.prisma.lead.findMany({ where, include: { company: true }, orderBy: { createdAt: 'desc' }, take: 20000 });
    const supp = await this.companies.suppressedSet(u.tenantId, leads.map((l) => l.company));
    const statusPt: Record<string, string> = { NEW: 'Novo', IN_ANALYSIS: 'Em análise', QUALIFIED: 'Qualificado', CONTACTED: 'Contatado', IN_PROGRESS: 'Em atendimento', BLOCKED: 'Bloqueado', DISQUALIFIED: 'Desqualificado' };
    const rows = leads.filter((l) => !this.companies.isSuppressed(supp, l.company)).map((l) => ({
      name: l.company.name, cnpj: l.company.cnpj ? formatCnpj(l.company.cnpj) : '', city: l.company.city ?? '', state: l.company.state ?? '', segment: l.company.segment ?? '',
      phone: formatPhone(l.company.phone) ?? '', email: l.company.email ?? '', website: l.company.website ?? '', score: l.score, status: statusPt[l.status], source: l.company.source,
    }));
    const t = await this.prisma.tenant.findUniqueOrThrow({ where: { id: u.tenantId } });
    const data = this.leadsReport(u, t.name, rows, Object.fromEntries(Object.entries(q).filter(([k, v]) => k !== 'format' && v)) as any, 'Exportação de leads');
    delete data.totals;
    await this.send(res, u, data, format, `walletz-leads-export-${new Date().toISOString().slice(0, 10)}`, 'leads');
  }
}

@Module({ controllers: [ReportsController], providers: [MetricsService, ReportBuilder, CompaniesService], exports: [MetricsService] })
export class ReportsModule {}

export const _unusedHttp = HttpException;
