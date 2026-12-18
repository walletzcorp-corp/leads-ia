import { Injectable, OnModuleInit } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { computeScore, DEFAULT_WEIGHTS, Icp, ScoreWeights } from '../domain/score';
import { JobService } from './jobs.service';
import { PrismaService } from './prisma.service';

@Injectable()
export class ScoreService implements OnModuleInit {
  constructor(private prisma: PrismaService, private jobs: JobService) {}

  onModuleInit() {
    this.jobs.register('score.recompute', async ({ tenantId, payload }) => {
      const n = await this.rescoreAll(tenantId, payload.reason ?? 'Recalculo em lote');
      return { rescored: n };
    });
  }

  async config(tenantId: string) {
    const t = await this.prisma.tenant.findUniqueOrThrow({ where: { id: tenantId } });
    return { icp: (t.icp ?? {}) as Icp, weights: { ...DEFAULT_WEIGHTS, ...((t.scoreWeights as object) ?? {}) } as ScoreWeights };
  }

  async rescore(tenantId: string, leadId: string, reason: string, opts: { force?: boolean; cfg?: Awaited<ReturnType<ScoreService['config']>> } = {}) {
    const lead = await this.prisma.lead.findFirst({ where: { id: leadId, tenantId }, include: { company: true } });
    if (!lead) return null;
    const cfg = opts.cfg ?? (await this.config(tenantId));
    const last = await this.prisma.activity.findFirst({
      where: { tenantId, leadId, type: { in: ['CALL', 'EMAIL', 'WHATSAPP', 'MEETING', 'CONTACT_LOG'] } },
      orderBy: { createdAt: 'desc' }, select: { createdAt: true },
    });
    const c = lead.company;
    const result = computeScore(
      { ...c, social: (c.social ?? {}) as Record<string, string>, signals: (c.signals ?? []) as any, websiteStatus: c.websiteStatus },
      cfg.weights,
      { icp: cfg.icp, recentActivityAt: last?.createdAt ?? null, confirmedNeeds: lead.confirmedNeeds },
    );
    const changed = lead.score !== result.score || JSON.stringify(lead.scoreBreakdown) !== JSON.stringify(result);
    if (changed || opts.force) {
      await this.prisma.$transaction([
        this.prisma.lead.update({ where: { id: lead.id }, data: { score: result.score, scoreBreakdown: result as unknown as Prisma.InputJsonValue, scoredAt: new Date() } }),
        this.prisma.scoreHistory.create({
          data: { tenantId, leadId, score: result.score, band: result.band, breakdown: result as unknown as Prisma.InputJsonValue, weights: cfg.weights as any, reason },
        }),
      ]);
    }
    return result;
  }

  async rescoreAll(tenantId: string, reason: string) {
    const cfg = await this.config(tenantId);
    let n = 0;
    let cursor: string | undefined;
    for (;;) {
      const batch = await this.prisma.lead.findMany({ where: { tenantId }, orderBy: { id: 'asc' }, take: 200, ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}), select: { id: true } });
      if (!batch.length) break;
      for (const l of batch) { await this.rescore(tenantId, l.id, reason, { cfg }); n++; }
      cursor = batch[batch.length - 1].id;
    }
    return n;
  }
}
