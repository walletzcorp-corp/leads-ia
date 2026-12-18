import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../common/prisma.service';
import { UsageService } from '../../common/usage.service';
import { MetricsService, ReportFilters } from './metrics.service';
import { STAGE_LABEL } from '../sales/sales.module';

export type Column = { key: string; label: string; type: 'text' | 'int' | 'money' | 'percent' | 'date' | 'datetime' };
export type ReportData = {
  type: string; title: string; tenantName: string; generatedAt: string; filters: Record<string, string>;
  columns: Column[]; rows: Record<string, any>[]; totals?: Record<string, any>; notes?: string[];
};

export const REPORT_TYPES: Record<string, string> = {
  executive: 'Relatório executivo', seller: 'Desempenho por vendedor', campaign: 'Resultados por campanha', segment: 'Resultados por segmento',
  product: 'Resultados por produto', period: 'Evolução por período', conversion: 'Conversão do funil', meetings: 'Reuniões', opportunities: 'Oportunidades',
  revenue: 'Receita contratada', costs: 'Custos operacionais', tenant: 'Resultados por empresa contratante',
};

const ymd = (d: Date) => d.toISOString().slice(0, 10);

@Injectable()
export class ReportBuilder {
  constructor(private prisma: PrismaService, private metrics: MetricsService, private usage: UsageService) {}

  async build(tenantId: string, type: string, f: ReportFilters): Promise<ReportData> {
    if (!REPORT_TYPES[type]) throw Object.assign(new Error('Tipo de relatório inválido'), { status: 400 });
    const tenant = await this.prisma.tenant.findUniqueOrThrow({ where: { id: tenantId } });
    const base = { type, title: REPORT_TYPES[type], tenantName: tenant.name, generatedAt: new Date().toISOString(), filters: Object.fromEntries(Object.entries(f).filter(([, v]) => v)) as Record<string, string> };
    const scope = await this.metrics.scopedLeadIds(tenantId, f);
    const lw = { tenantId, ...(scope ? { id: { in: scope } } : {}), ...(f.ownerId ? { ownerId: f.ownerId } : {}) };
    const from = f.from ? new Date(f.from) : undefined;
    const to = f.to ? new Date(/^\d{4}-\d{2}-\d{2}$/.test(f.to) ? `${f.to}T23:59:59.999Z` : f.to) : undefined;
    const period = from || to ? { ...(from ? { gte: from } : {}), ...(to ? { lte: to } : {}) } : undefined;

    switch (type) {
      case 'executive': {
        const { cards, testActivities } = await this.metrics.cards(tenantId, f);
        return {
          ...base,
          columns: [{ key: 'label', label: 'Indicador', type: 'text' }, { key: 'value', label: 'Valor', type: 'text' }],
          rows: cards.map((c) => ({ label: c.label, value: c.value === null ? '—' : c.format === 'money' ? this.brl(c.value) : c.format === 'percent' ? `${String(c.value).replace('.', ',')}%` : String(c.value), raw: c.value })),
          notes: testActivities ? [`Inclui ${testActivities} interação(ões) registrada(s) como teste.`] : [],
        };
      }
      case 'seller': {
        const users = await this.prisma.user.findMany({ where: { tenantId, ...(f.ownerId ? { id: f.ownerId } : {}) }, select: { id: true, name: true, role: true } });
        const rows = [];
        for (const u of users) {
          const [leads, contacted, done, won, rev, props] = await Promise.all([
            this.prisma.lead.count({ where: { ...lw, ownerId: u.id, ...(period ? { createdAt: period } : {}) } }),
            this.prisma.lead.count({ where: { ...lw, ownerId: u.id, lastContactAt: { not: null }, ...(period ? { createdAt: period } : {}) } }),
            this.prisma.meeting.count({ where: { tenantId, ownerId: u.id, status: 'DONE', ...(scope ? { leadId: { in: scope } } : {}), ...(period ? { startsAt: period } : {}) } }),
            this.prisma.opportunity.count({ where: { tenantId, ownerId: u.id, stage: 'WON', ...(scope ? { leadId: { in: scope } } : {}), ...(period ? { closedAt: period } : {}) } }),
            this.prisma.opportunity.aggregate({ where: { tenantId, ownerId: u.id, stage: 'WON', ...(scope ? { leadId: { in: scope } } : {}), ...(period ? { closedAt: period } : {}) }, _sum: { contractedCents: true } }),
            this.prisma.opportunityHistory.findMany({ where: { tenantId, toStage: 'PROPOSAL_SENT', opportunity: { ownerId: u.id }, ...(period ? { createdAt: period } : {}) }, distinct: ['opportunityId'], select: { opportunityId: true } }),
          ]);
          rows.push({ seller: u.name, leads, contacted, meetingsDone: done, proposals: props.length, sales: won, revenue: rev._sum.contractedCents ?? 0 });
        }
        if (!f.ownerId) {
          const [leads, contacted] = await Promise.all([
            this.prisma.lead.count({ where: { ...lw, ownerId: null, ...(period ? { createdAt: period } : {}) } }),
            this.prisma.lead.count({ where: { ...lw, ownerId: null, lastContactAt: { not: null }, ...(period ? { createdAt: period } : {}) } }),
          ]);
          rows.push({ seller: 'Sem responsável', leads, contacted, meetingsDone: 0, proposals: 0, sales: 0, revenue: 0 });
        }
        return { ...base, columns: [{ key: 'seller', label: 'Vendedor', type: 'text' }, { key: 'leads', label: 'Leads', type: 'int' }, { key: 'contacted', label: 'Contatados', type: 'int' }, { key: 'meetingsDone', label: 'Reuniões realizadas', type: 'int' }, { key: 'proposals', label: 'Propostas', type: 'int' }, { key: 'sales', label: 'Vendas', type: 'int' }, { key: 'revenue', label: 'Receita contratada', type: 'money' }], rows, totals: this.sum(rows, ['leads', 'contacted', 'meetingsDone', 'proposals', 'sales', 'revenue']) };
      }
      case 'campaign': {
        const cs = await this.prisma.campaign.findMany({ where: { tenantId, ...(f.campaignId ? { id: f.campaignId } : {}), ...(f.ownerId ? { ownerId: f.ownerId } : {}) }, orderBy: { createdAt: 'desc' } });
        const groups = await this.prisma.campaignLead.groupBy({ by: ['campaignId', 'status'], where: { tenantId }, _count: true });
        const rows = cs.map((c) => {
          const g = (s: string) => groups.find((x) => x.campaignId === c.id && x.status === s)?._count ?? 0;
          const total = groups.filter((x) => x.campaignId === c.id).reduce((a, x) => a + x._count, 0);
          return { campaign: c.name, status: c.status, leads: total, contacted: g('CONTACTED') + g('REPLIED') + g('POSITIVE'), replies: g('REPLIED') + g('POSITIVE'), positive: g('POSITIVE'), suppressed: g('SUPPRESSED'), budget: c.budgetCents, spent: c.spentCents, costPerLead: total > 0 && c.spentCents > 0 ? Math.round(c.spentCents / total) : null };
        });
        return { ...base, columns: [{ key: 'campaign', label: 'Campanha', type: 'text' }, { key: 'status', label: 'Status', type: 'text' }, { key: 'leads', label: 'Leads', type: 'int' }, { key: 'contacted', label: 'Contatados', type: 'int' }, { key: 'replies', label: 'Respostas', type: 'int' }, { key: 'positive', label: 'Positivas', type: 'int' }, { key: 'suppressed', label: 'Suprimidos', type: 'int' }, { key: 'budget', label: 'Orçamento', type: 'money' }, { key: 'spent', label: 'Gasto', type: 'money' }, { key: 'costPerLead', label: 'Custo por lead', type: 'money' }], rows, totals: this.sum(rows, ['leads', 'contacted', 'replies', 'positive', 'suppressed', 'budget', 'spent']) };
      }
      case 'segment': {
        const leads = await this.prisma.lead.findMany({ where: { ...lw, ...(period ? { createdAt: period } : {}) }, select: { id: true, status: true, company: { select: { segment: true } } } });
        const won = new Set((await this.prisma.opportunity.findMany({ where: { tenantId, stage: 'WON' }, select: { leadId: true } })).map((o) => o.leadId));
        const map = new Map<string, { segment: string; leads: number; qualified: number; won: number }>();
        for (const l of leads) {
          const k = l.company.segment ?? 'Não informado';
          const r = map.get(k) ?? { segment: k, leads: 0, qualified: 0, won: 0 };
          r.leads++; if (['QUALIFIED', 'CONTACTED', 'IN_PROGRESS'].includes(l.status)) r.qualified++; if (won.has(l.id)) r.won++;
          map.set(k, r);
        }
        const rows = [...map.values()].sort((a, b) => b.leads - a.leads).map((r) => ({ ...r, conversion: r.leads ? Math.round((r.won / r.leads) * 1000) / 10 : null }));
        return { ...base, columns: [{ key: 'segment', label: 'Segmento', type: 'text' }, { key: 'leads', label: 'Leads', type: 'int' }, { key: 'qualified', label: 'Qualificados', type: 'int' }, { key: 'won', label: 'Com venda', type: 'int' }, { key: 'conversion', label: 'Conversão', type: 'percent' }], rows, totals: this.sum(rows, ['leads', 'qualified', 'won']) };
      }
      case 'product': {
        const products = await this.prisma.product.findMany({ where: { tenantId, ...(f.productId ? { id: f.productId } : {}) } });
        const rows = [];
        for (const p of products) {
          const opps = await this.prisma.opportunity.findMany({ where: { tenantId, productId: p.id, ...(scope ? { leadId: { in: scope } } : {}), ...(f.ownerId ? { ownerId: f.ownerId } : {}) } });
          const won = opps.filter((o) => o.stage === 'WON'); const open = opps.filter((o) => !['WON', 'LOST'].includes(o.stage));
          rows.push({ product: p.name, opportunities: opps.length, open: open.length, openValue: open.reduce((a, o) => a + o.valueCents, 0), won: won.length, revenue: won.reduce((a, o) => a + o.contractedCents, 0) });
        }
        return { ...base, columns: [{ key: 'product', label: 'Produto', type: 'text' }, { key: 'opportunities', label: 'Oportunidades', type: 'int' }, { key: 'open', label: 'Em aberto', type: 'int' }, { key: 'openValue', label: 'Valor em aberto', type: 'money' }, { key: 'won', label: 'Vendas', type: 'int' }, { key: 'revenue', label: 'Receita contratada', type: 'money' }], rows, totals: this.sum(rows, ['opportunities', 'open', 'openValue', 'won', 'revenue']) };
      }
      case 'period': {
        const [leads, meets, wins] = await Promise.all([
          this.prisma.lead.findMany({ where: { ...lw, ...(period ? { createdAt: period } : {}) }, select: { createdAt: true } }),
          this.prisma.meeting.findMany({ where: { tenantId, status: 'DONE', ...(scope ? { leadId: { in: scope } } : {}), ...(f.ownerId ? { ownerId: f.ownerId } : {}), ...(period ? { startsAt: period } : {}) }, select: { startsAt: true } }),
          this.prisma.opportunity.findMany({ where: { tenantId, stage: 'WON', ...(scope ? { leadId: { in: scope } } : {}), ...(f.ownerId ? { ownerId: f.ownerId } : {}), ...(period ? { closedAt: period } : {}) }, select: { closedAt: true, contractedCents: true } }),
        ]);
        const m = new Map<string, any>();
        const row = (k: string) => { if (!m.has(k)) m.set(k, { month: k, leads: 0, meetingsDone: 0, sales: 0, revenue: 0 }); return m.get(k); };
        for (const l of leads) row(l.createdAt.toISOString().slice(0, 7)).leads++;
        for (const x of meets) row(x.startsAt.toISOString().slice(0, 7)).meetingsDone++;
        for (const w of wins) { const r = row((w.closedAt ?? new Date()).toISOString().slice(0, 7)); r.sales++; r.revenue += w.contractedCents; }
        const rows = [...m.values()].sort((a, b) => a.month.localeCompare(b.month));
        return { ...base, columns: [{ key: 'month', label: 'Mês', type: 'text' }, { key: 'leads', label: 'Leads', type: 'int' }, { key: 'meetingsDone', label: 'Reuniões realizadas', type: 'int' }, { key: 'sales', label: 'Vendas', type: 'int' }, { key: 'revenue', label: 'Receita contratada', type: 'money' }], rows, totals: this.sum(rows, ['leads', 'meetingsDone', 'sales', 'revenue']) };
      }
      case 'conversion': {
        const fun = await this.metrics.funnel(tenantId, f);
        const order = Object.keys(STAGE_LABEL);
        const total = fun.reduce((a, r) => a + r.count, 0);
        const rows = order.map((s) => { const r = fun.find((x) => x.stage === s); return { stage: STAGE_LABEL[s as keyof typeof STAGE_LABEL], count: r?.count ?? 0, value: r?.valueCents ?? 0, share: total ? Math.round(((r?.count ?? 0) / total) * 1000) / 10 : null }; });
        return { ...base, columns: [{ key: 'stage', label: 'Etapa', type: 'text' }, { key: 'count', label: 'Oportunidades', type: 'int' }, { key: 'value', label: 'Valor', type: 'money' }, { key: 'share', label: '% do total', type: 'percent' }], rows, totals: { count: total, value: rows.reduce((a, r) => a + r.value, 0) } };
      }
      case 'meetings': {
        const ms = await this.prisma.meeting.findMany({ where: { tenantId, ...(scope ? { leadId: { in: scope } } : {}), ...(f.ownerId ? { ownerId: f.ownerId } : {}), ...(period ? { startsAt: period } : {}) }, orderBy: { startsAt: 'asc' }, take: 5000 });
        const users = await this.prisma.user.findMany({ where: { tenantId }, select: { id: true, name: true } });
        const leads = await this.prisma.lead.findMany({ where: { tenantId, id: { in: ms.map((m) => m.leadId).filter(Boolean) as string[] } }, select: { id: true, company: { select: { name: true } } } });
        const label: Record<string, string> = { SCHEDULED: 'Agendada', CONFIRMED: 'Confirmada', DONE: 'Realizada', NO_SHOW: 'Ausência', CANCELED: 'Cancelada' };
        const rows = ms.map((m) => ({ when: m.startsAt.toISOString(), title: m.title, lead: leads.find((l) => l.id === m.leadId)?.company.name ?? '—', owner: users.find((u) => u.id === m.ownerId)?.name ?? '—', status: label[m.status] }));
        return { ...base, columns: [{ key: 'when', label: 'Data e hora', type: 'datetime' }, { key: 'title', label: 'Reunião', type: 'text' }, { key: 'lead', label: 'Lead', type: 'text' }, { key: 'owner', label: 'Responsável', type: 'text' }, { key: 'status', label: 'Status', type: 'text' }], rows, totals: { count: rows.length } };
      }
      case 'opportunities':
      case 'revenue': {
        const where = { tenantId, ...(scope ? { leadId: { in: scope } } : {}), ...(f.ownerId ? { ownerId: f.ownerId } : {}), ...(f.productId ? { productId: f.productId } : {}), ...(type === 'revenue' ? { stage: 'WON' as const, ...(period ? { closedAt: period } : {}) } : period ? { createdAt: period } : {}) };
        const os = await this.prisma.opportunity.findMany({ where, orderBy: { updatedAt: 'desc' }, take: 5000 });
        const leads = await this.prisma.lead.findMany({ where: { tenantId, id: { in: os.map((o) => o.leadId) } }, select: { id: true, company: { select: { name: true } } } });
        const users = await this.prisma.user.findMany({ where: { tenantId }, select: { id: true, name: true } });
        const rows = os.map((o) => ({ title: o.title, lead: leads.find((l) => l.id === o.leadId)?.company.name ?? '—', owner: users.find((u) => u.id === o.ownerId)?.name ?? '—', stage: STAGE_LABEL[o.stage], value: o.valueCents, contracted: o.contractedCents, closedAt: o.closedAt ? ymd(o.closedAt) : '' }));
        return { ...base, columns: [{ key: 'title', label: 'Oportunidade', type: 'text' }, { key: 'lead', label: 'Lead', type: 'text' }, { key: 'owner', label: 'Responsável', type: 'text' }, { key: 'stage', label: 'Etapa', type: 'text' }, { key: 'value', label: 'Valor potencial', type: 'money' }, { key: 'contracted', label: 'Valor contratado', type: 'money' }, { key: 'closedAt', label: 'Encerrada em', type: 'date' }], rows, totals: this.sum(rows, ['value', 'contracted']) };
      }
      case 'costs': {
        const s = await this.usage.summary(tenantId);
        const camp = await this.prisma.campaign.aggregate({ where: { tenantId }, _sum: { spentCents: true, budgetCents: true } });
        const rows = [
          ...s.items.map((i) => ({ item: i.label, used: i.used, limit: i.limit, cost: Math.round(i.costMicros / 10000) })),
          { item: 'Campanhas (gasto registrado)', used: null, limit: null, cost: camp._sum.spentCents ?? 0 },
        ];
        return { ...base, columns: [{ key: 'item', label: 'Item', type: 'text' }, { key: 'used', label: 'Uso no mês', type: 'int' }, { key: 'limit', label: 'Limite mensal', type: 'int' }, { key: 'cost', label: 'Custo conhecido', type: 'money' }], rows, totals: { cost: rows.reduce((a, r) => a + r.cost, 0) }, notes: ['Somente custos efetivamente registrados são exibidos. Fontes gratuitas e IA local têm custo zero.'] };
      }
      case 'tenant': {
        const me = await this.prisma.tenant.findUniqueOrThrow({ where: { id: tenantId } });
        const tenants = await this.prisma.tenant.findMany({ where: { OR: [{ id: tenantId }, { agencyId: tenantId }] } });
        const rows = [];
        for (const t of tenants) {
          const [leads, done, won, rev] = await Promise.all([
            this.prisma.lead.count({ where: { tenantId: t.id, ...(period ? { createdAt: period } : {}) } }),
            this.prisma.meeting.count({ where: { tenantId: t.id, status: 'DONE', ...(period ? { startsAt: period } : {}) } }),
            this.prisma.opportunity.count({ where: { tenantId: t.id, stage: 'WON', ...(period ? { closedAt: period } : {}) } }),
            this.prisma.opportunity.aggregate({ where: { tenantId: t.id, stage: 'WON', ...(period ? { closedAt: period } : {}) }, _sum: { contractedCents: true } }),
          ]);
          rows.push({ company: t.id === tenantId ? `${t.name} (própria)` : t.name, leads, meetingsDone: done, sales: won, revenue: rev._sum.contractedCents ?? 0 });
        }
        return { ...base, columns: [{ key: 'company', label: 'Empresa', type: 'text' }, { key: 'leads', label: 'Leads', type: 'int' }, { key: 'meetingsDone', label: 'Reuniões realizadas', type: 'int' }, { key: 'sales', label: 'Vendas', type: 'int' }, { key: 'revenue', label: 'Receita contratada', type: 'money' }], rows, totals: this.sum(rows, ['leads', 'meetingsDone', 'sales', 'revenue']), notes: [me.kind === 'OWN' ? 'Empresas contratantes da operação de agência (somente totais agregados).' : 'Sua empresa.'] };
      }
    }
    throw new Error('unreachable');
  }

  brl(cents: number) {
    return (cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  }

  private sum(rows: Record<string, any>[], keys: string[]) {
    return Object.fromEntries(keys.map((k) => [k, rows.reduce((a, r) => a + (typeof r[k] === 'number' ? r[k] : 0), 0)]));
  }
}
