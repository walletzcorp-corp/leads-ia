import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { PrismaService } from '../../common/prisma.service';
import { uuid } from '../../common/zod';

export const reportFilters = z.object({
  from: z.string().optional(),
  to: z.string().optional(),
  segment: z.string().trim().max(120).optional(),
  city: z.string().trim().max(120).optional(),
  campaignId: uuid.optional(),
  ownerId: uuid.optional(),
  productId: uuid.optional(),
});
export type ReportFilters = z.infer<typeof reportFilters>;

export type Card = { key: string; label: string; value: number | null; format: 'int' | 'money' | 'percent'; href: string; hint?: string };

const range = (f: ReportFilters): { gte?: Date; lte?: Date } | undefined => {
  if (!f.from && !f.to) return undefined;
  const r: { gte?: Date; lte?: Date } = {};
  if (f.from) r.gte = new Date(f.from);
  if (f.to) { const d = new Date(f.to); if (/^\d{4}-\d{2}-\d{2}$/.test(f.to)) d.setUTCHours(23, 59, 59, 999); r.lte = d; }
  return r;
};

@Injectable()
export class MetricsService {
  constructor(private prisma: PrismaService) {}

  /** Conjunto de leads dentro do escopo de segmento/cidade/campanha/produto (null = sem restrição). */
  async scopedLeadIds(tenantId: string, f: ReportFilters): Promise<string[] | null> {
    if (!f.segment && !f.city && !f.campaignId && !f.productId) return null;
    const and: Prisma.LeadWhereInput[] = [{ tenantId }];
    const company: Prisma.CompanyWhereInput = {};
    if (f.segment) company.segment = { contains: f.segment, mode: 'insensitive' };
    if (f.city) company.city = { contains: f.city, mode: 'insensitive' };
    if (Object.keys(company).length) and.push({ company });
    if (f.campaignId) and.push({ id: { in: (await this.prisma.campaignLead.findMany({ where: { tenantId, campaignId: f.campaignId }, select: { leadId: true } })).map((x) => x.leadId) } });
    if (f.productId) and.push({ id: { in: (await this.prisma.opportunity.findMany({ where: { tenantId, productId: f.productId }, select: { leadId: true } })).map((x) => x.leadId) } });
    return (await this.prisma.lead.findMany({ where: { AND: and }, select: { id: true } })).map((x) => x.id);
  }

  private qs(f: ReportFilters, extra: Record<string, string> = {}) {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries({ ...f, ...extra })) if (v) p.set(k, String(v));
    const s = p.toString();
    return s ? `?${s}` : '';
  }

  async cards(tenantId: string, f: ReportFilters) {
    const scope = await this.scopedLeadIds(tenantId, f);
    const period = range(f);
    const inScope = (extra: object = {}) => ({ tenantId, ...(scope ? { leadId: { in: scope } } : {}), ...extra });
    const leadBase: Prisma.LeadWhereInput = { tenantId, ...(scope ? { id: { in: scope } } : {}), ...(f.ownerId ? { ownerId: f.ownerId } : {}) };
    const leadP: Prisma.LeadWhereInput = { ...leadBase, ...(period ? { createdAt: period } : {}) };
    const companyWhere: Prisma.CompanyWhereInput = {
      tenantId, ...(period ? { createdAt: period } : {}),
      ...(f.segment ? { segment: { contains: f.segment, mode: 'insensitive' } } : {}), ...(f.city ? { city: { contains: f.city, mode: 'insensitive' } } : {}),
    };
    const oppOwner = f.ownerId ? { ownerId: f.ownerId } : {};
    const meetOwner = f.ownerId ? { ownerId: f.ownerId } : {};
    const meetP = { ...(period ? { startsAt: period } : {}) };

    const eligibleSql = Prisma.sql`
      SELECT count(*)::int AS n FROM "Company" c LEFT JOIN "Lead" l ON l."companyId" = c.id
      WHERE c."tenantId" = ${tenantId}::uuid
        AND (c.phone IS NOT NULL OR c.email IS NOT NULL)
        AND coalesce(upper(c."registrationStatus"), 'ATIVA') NOT IN ('BAIXADA','INAPTA','SUSPENSA','NULA')
        AND coalesce(l.blocked, false) = false
        ${f.segment ? Prisma.sql`AND c.segment ILIKE ${'%' + f.segment + '%'}` : Prisma.empty}
        ${f.city ? Prisma.sql`AND c.city ILIKE ${'%' + f.city + '%'}` : Prisma.empty}
        ${period?.gte ? Prisma.sql`AND c."createdAt" >= ${period.gte}` : Prisma.empty}
        ${period?.lte ? Prisma.sql`AND c."createdAt" <= ${period.lte}` : Prisma.empty}
        AND NOT EXISTS (SELECT 1 FROM "Suppression" s WHERE s."tenantId" = c."tenantId" AND (
          (s.kind = 'PHONE' AND s.value = regexp_replace(coalesce(c.phone, ''), '\\D', '', 'g'))
          OR (s.kind = 'EMAIL' AND s.value = lower(c.email)) OR (s.kind = 'CNPJ' AND s.value = c.cnpj)))`;

    const respLeads = async (outcomes: string[]) =>
      (await this.prisma.activity.findMany({
        where: { tenantId, type: 'CONTACT_LOG', outcome: { in: outcomes }, ...(scope ? { leadId: { in: scope } } : {}), ...(period ? { createdAt: period } : {}) },
        select: { leadId: true }, distinct: ['leadId'],
      })).length;

    const [companies, eligible, leads, qualified, awaiting, contacted, responses, positive, mBooked, mDone, mNoShow, mCanceled, proposals, won, wonSum, openSum, wonLeads, spent, usageCost, testActs] = await Promise.all([
      this.prisma.company.count({ where: companyWhere }),
      this.prisma.$queryRaw<{ n: number }[]>(eligibleSql).then((r) => r[0]?.n ?? 0),
      this.prisma.lead.count({ where: leadP }),
      this.prisma.lead.count({ where: { ...leadP, status: { in: ['QUALIFIED', 'CONTACTED', 'IN_PROGRESS'] } } }),
      this.prisma.lead.count({ where: { ...leadP, status: 'QUALIFIED', lastContactAt: null, blocked: false } }),
      this.prisma.lead.count({ where: { ...leadP, lastContactAt: { not: null } } }),
      respLeads(['REPLIED', 'POSITIVE']),
      respLeads(['POSITIVE']),
      this.prisma.meeting.count({ where: inScope({ ...meetOwner, ...meetP, status: { in: ['SCHEDULED', 'CONFIRMED', 'DONE', 'NO_SHOW'] } }) }),
      this.prisma.meeting.count({ where: inScope({ ...meetOwner, ...meetP, status: 'DONE' }) }),
      this.prisma.meeting.count({ where: inScope({ ...meetOwner, ...meetP, status: 'NO_SHOW' }) }),
      this.prisma.meeting.count({ where: inScope({ ...meetOwner, ...meetP, status: 'CANCELED' }) }),
      this.prisma.opportunityHistory.findMany({
        where: { tenantId, toStage: 'PROPOSAL_SENT', ...(period ? { createdAt: period } : {}), opportunity: { ...(scope ? { leadId: { in: scope } } : {}), ...oppOwner, ...(f.productId ? { productId: f.productId } : {}) } },
        select: { opportunityId: true }, distinct: ['opportunityId'],
      }).then((r) => r.length),
      this.prisma.opportunity.count({ where: inScope({ ...oppOwner, ...(f.productId ? { productId: f.productId } : {}), stage: 'WON', ...(period ? { closedAt: period } : {}) }) }),
      this.prisma.opportunity.aggregate({ where: inScope({ ...oppOwner, ...(f.productId ? { productId: f.productId } : {}), stage: 'WON', ...(period ? { closedAt: period } : {}) }), _sum: { contractedCents: true } }),
      this.prisma.opportunity.aggregate({ where: inScope({ ...oppOwner, ...(f.productId ? { productId: f.productId } : {}), stage: { notIn: ['WON', 'LOST'] } }), _sum: { valueCents: true } }),
      this.prisma.opportunity.findMany({ where: inScope({ ...oppOwner, stage: 'WON', ...(period ? { closedAt: period } : {}) }), select: { leadId: true }, distinct: ['leadId'] }).then((r) => r.length),
      this.prisma.campaign.aggregate({ where: { tenantId, ...(f.campaignId ? { id: f.campaignId } : {}), ...(f.ownerId ? { ownerId: f.ownerId } : {}) }, _sum: { spentCents: true } }),
      this.prisma.usageEvent.aggregate({ where: { tenantId, ...(period ? { createdAt: period } : {}) }, _sum: { costMicros: true } }),
      this.prisma.activity.count({ where: { tenantId, outcome: 'TEST', ...(period ? { createdAt: period } : {}) } }),
    ]);

    const totalCostCents = (spent._sum.spentCents ?? 0) + Math.round((usageCost._sum.costMicros ?? 0) / 10000);
    const ratio = (a: number, b: number) => (b > 0 ? a / b : null);
    const q = (extra: Record<string, string>) => this.qs({ ...f, from: undefined, to: undefined } as any, extra);
    const cards: Card[] = [
      { key: 'companiesFound', label: 'Empresas encontradas', value: companies, format: 'int', href: `/empresas${q({})}` },
      { key: 'companiesEligible', label: 'Empresas elegíveis', value: eligible, format: 'int', href: `/empresas${q({ hasChannel: 'true' })}`, hint: 'Com canal comercial, situação ativa, sem bloqueio ou supressão' },
      { key: 'leads', label: 'Leads cadastrados', value: leads, format: 'int', href: `/leads${q({})}` },
      { key: 'qualified', label: 'Leads qualificados', value: qualified, format: 'int', href: `/leads${q({ status: 'QUALIFIED,CONTACTED,IN_PROGRESS' })}`, hint: 'Status Qualificado, Contatado ou Em atendimento' },
      { key: 'awaiting', label: 'Aguardando contato', value: awaiting, format: 'int', href: `/leads${q({ status: 'QUALIFIED' })}`, hint: 'Qualificados sem nenhum contato registrado' },
      { key: 'contacted', label: 'Leads contatados', value: contacted, format: 'int', href: `/leads${q({ status: 'CONTACTED,IN_PROGRESS' })}` },
      { key: 'responses', label: 'Respostas', value: responses, format: 'int', href: `/atividades${q({ outcome: 'REPLIED' })}` },
      { key: 'positive', label: 'Respostas positivas', value: positive, format: 'int', href: `/atividades${q({ outcome: 'POSITIVE' })}` },
      { key: 'meetingsBooked', label: 'Reuniões agendadas', value: mBooked, format: 'int', href: `/agenda${q({})}`, hint: 'Todas as reuniões não canceladas no período' },
      { key: 'meetingsDone', label: 'Reuniões realizadas', value: mDone, format: 'int', href: `/agenda${q({ status: 'DONE' })}`, hint: 'Somente com comparecimento registrado' },
      { key: 'noShow', label: 'Ausências', value: mNoShow, format: 'int', href: `/agenda${q({ status: 'NO_SHOW' })}` },
      { key: 'canceled', label: 'Cancelamentos', value: mCanceled, format: 'int', href: `/agenda${q({ status: 'CANCELED' })}` },
      { key: 'proposals', label: 'Propostas', value: proposals, format: 'int', href: `/funil${q({ stage: 'PROPOSAL_SENT' })}`, hint: 'Oportunidades que chegaram à etapa Proposta enviada' },
      { key: 'sales', label: 'Vendas', value: won, format: 'int', href: `/funil${q({ stage: 'WON' })}`, hint: 'Somente oportunidades em Venda realizada' },
      { key: 'potential', label: 'Valor potencial', value: openSum._sum.valueCents ?? 0, format: 'money', href: `/funil${q({})}`, hint: 'Oportunidades em aberto' },
      { key: 'revenue', label: 'Receita contratada', value: wonSum._sum.contractedCents ?? 0, format: 'money', href: `/funil${q({ stage: 'WON' })}` },
      { key: 'conversion', label: 'Taxa de conversão', value: (() => { const r = ratio(wonLeads, leads); return r === null ? null : Math.round(r * 1000) / 10; })(), format: 'percent', href: `/relatorios?type=conversion`, hint: 'Leads com venda ÷ leads cadastrados' },
      { key: 'costPerLead', label: 'Custo por lead', value: totalCostCents > 0 && leads > 0 ? Math.round(totalCostCents / leads) : null, format: 'money', href: `/relatorios?type=costs`, hint: 'Gasto de campanhas + custos de uso registrados ÷ leads' },
      { key: 'costPerMeeting', label: 'Custo por reunião realizada', value: totalCostCents > 0 && mDone > 0 ? Math.round(totalCostCents / mDone) : null, format: 'money', href: `/relatorios?type=costs`, hint: 'Mesma base de custo ÷ reuniões realizadas' },
    ];
    return { cards, totalCostCents, testActivities: testActs, filters: f };
  }

  async funnel(tenantId: string, f: ReportFilters) {
    const scope = await this.scopedLeadIds(tenantId, f);
    const rows = await this.prisma.opportunity.groupBy({
      by: ['stage'], _count: true, _sum: { valueCents: true },
      where: { tenantId, ...(scope ? { leadId: { in: scope } } : {}), ...(f.ownerId ? { ownerId: f.ownerId } : {}), ...(f.productId ? { productId: f.productId } : {}) },
    });
    return rows.map((r) => ({ stage: r.stage, count: r._count, valueCents: r._sum.valueCents ?? 0 }));
  }
}
