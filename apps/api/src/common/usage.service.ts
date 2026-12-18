import { HttpException, Injectable } from '@nestjs/common';
import { UsageKind } from '@prisma/client';
import { PrismaService } from './prisma.service';

export const USAGE_LABEL: Record<UsageKind, string> = {
  COMPANY_QUERY: 'Consultas empresariais', ENRICHMENT: 'Enriquecimentos', AI_ANALYSIS: 'Análises de IA',
  AI_TOKENS: 'Tokens de IA', EXPORT: 'Exportações', REPORT: 'Relatórios', PAID_INTEGRATION: 'Integrações pagas',
};

const monthStart = (d = new Date()) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1));

@Injectable()
export class UsageService {
  constructor(private prisma: PrismaService) {}

  async used(tenantId: string, kind: UsageKind) {
    const r = await this.prisma.usageEvent.aggregate({ where: { tenantId, kind, createdAt: { gte: monthStart() } }, _sum: { units: true } });
    return r._sum.units ?? 0;
  }

  /** Bloqueia operações onerosas ao atingir 100% do limite (salvo excedente autorizado). */
  async assertQuota(tenantId: string, kind: UsageKind, units = 1) {
    const lim = await this.prisma.usageLimit.findUnique({ where: { tenantId_kind: { tenantId, kind } } });
    if (!lim || lim.allowOverage) return;
    const used = await this.used(tenantId, kind);
    if (used + units > lim.monthlyLimit) {
      throw new HttpException({ code: 'QUOTA_EXCEEDED', message: `Limite mensal de "${USAGE_LABEL[kind]}" atingido (${used}/${lim.monthlyLimit}). Dados já obtidos continuam acessíveis.` }, 402);
    }
  }

  async record(tenantId: string, kind: UsageKind, units = 1, costMicros = 0, meta: Record<string, unknown> = {}) {
    await this.prisma.usageEvent.create({ data: { tenantId, kind, units, costMicros, meta: meta as any } });
  }

  async summary(tenantId: string) {
    const kinds = Object.keys(USAGE_LABEL) as UsageKind[];
    const limits = await this.prisma.usageLimit.findMany({ where: { tenantId } });
    const grouped = await this.prisma.usageEvent.groupBy({ by: ['kind'], where: { tenantId, createdAt: { gte: monthStart() } }, _sum: { units: true, costMicros: true } });
    const total = await this.prisma.usageEvent.aggregate({ where: { tenantId }, _sum: { costMicros: true } });
    return {
      month: monthStart().toISOString().slice(0, 7),
      items: kinds.map((kind) => {
        const g = grouped.find((x) => x.kind === kind);
        const l = limits.find((x) => x.kind === kind);
        const used = g?._sum.units ?? 0;
        const pct = l && l.monthlyLimit > 0 ? Math.round((used / l.monthlyLimit) * 100) : null;
        return {
          kind, label: USAGE_LABEL[kind], used, costMicros: g?._sum.costMicros ?? 0,
          limit: l?.monthlyLimit ?? null, allowOverage: l?.allowOverage ?? false, percent: pct,
          alert: pct !== null && pct >= 100 ? 'BLOCKED' : pct !== null && pct >= 80 ? 'WARNING' : null,
        };
      }),
      totalCostMicros: total._sum.costMicros ?? 0,
    };
  }
}
