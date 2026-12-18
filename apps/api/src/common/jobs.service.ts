import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from './prisma.service';
import { log } from './logger';

export type JobHandler = (job: { id: string; tenantId: string; payload: any; attempts: number; maxAttempts: number }) => Promise<unknown>;
export class PermanentJobError extends Error {}

/** Fila durável em PostgreSQL: tentativas, backoff, idempotência e retomada após falha/restart. */
@Injectable()
export class JobService implements OnModuleInit, OnModuleDestroy {
  private handlers = new Map<string, JobHandler>();
  private timer?: NodeJS.Timeout;
  private running = false;

  constructor(private prisma: PrismaService) {}

  register(type: string, h: JobHandler) { this.handlers.set(type, h); }

  onModuleInit() {
    if (process.env.JOBS_AUTORUN === '0' || process.env.NODE_ENV === 'test') return;
    this.timer = setInterval(() => { void this.runOnce(); }, 1500);
  }
  onModuleDestroy() { if (this.timer) clearInterval(this.timer); }

  async enqueue(tenantId: string, type: string, payload: unknown, idempotencyKey?: string, maxAttempts = 3) {
    if (idempotencyKey) {
      const existing = await this.prisma.job.findUnique({ where: { tenantId_idempotencyKey: { tenantId, idempotencyKey } } });
      if (existing) return { job: existing, duplicate: true };
    }
    try {
      const job = await this.prisma.job.create({ data: { tenantId, type, payload: payload as Prisma.InputJsonValue, idempotencyKey, maxAttempts } });
      return { job, duplicate: false };
    } catch (e: any) {
      if (e.code === 'P2002' && idempotencyKey) {
        return { job: await this.prisma.job.findUniqueOrThrow({ where: { tenantId_idempotencyKey: { tenantId, idempotencyKey } } }), duplicate: true };
      }
      throw e;
    }
  }

  /** Recoloca na fila jobs "RUNNING" travados (ex.: backend reiniciado no meio do processamento). */
  async recoverStale(olderThanMs = 5 * 60000) {
    const r = await this.prisma.job.updateMany({ where: { status: 'RUNNING', lockedAt: { lt: new Date(Date.now() - olderThanMs) } }, data: { status: 'QUEUED', lockedAt: null } });
    return r.count;
  }

  private async claim() {
    const rows = await this.prisma.$queryRaw<{ id: string }[]>`
      UPDATE "Job" SET status = 'RUNNING', "lockedAt" = (now() AT TIME ZONE 'UTC'), attempts = attempts + 1
      WHERE id = (SELECT id FROM "Job" WHERE status = 'QUEUED' AND "runAt" <= (now() AT TIME ZONE 'UTC') ORDER BY "runAt" LIMIT 1 FOR UPDATE SKIP LOCKED)
      RETURNING id`;
    return rows[0]?.id;
  }

  /** Processa até `max` jobs elegíveis. Retorna quantos foram tratados. */
  async runOnce(max = 5): Promise<number> {
    if (this.running) return 0;
    this.running = true;
    let n = 0;
    try {
      await this.recoverStale();
      for (; n < max; n++) {
        const id = await this.claim();
        if (!id) break;
        const job = await this.prisma.job.findUniqueOrThrow({ where: { id } });
        const handler = this.handlers.get(job.type);
        try {
          if (!handler) throw new PermanentJobError(`Sem handler para ${job.type}`);
          const result = await handler({ id: job.id, tenantId: job.tenantId, payload: job.payload, attempts: job.attempts, maxAttempts: job.maxAttempts });
          await this.prisma.job.update({ where: { id }, data: { status: 'DONE', result: (result ?? {}) as Prisma.InputJsonValue, finishedAt: new Date(), lastError: null } });
        } catch (e: any) {
          const permanent = e instanceof PermanentJobError || job.attempts >= job.maxAttempts;
          const backoff = Math.min(60000, 2000 * 2 ** job.attempts);
          await this.prisma.job.update({
            where: { id },
            data: permanent
              ? { status: job.attempts >= job.maxAttempts && !(e instanceof PermanentJobError) ? 'DEAD' : 'FAILED', lastError: String(e?.message ?? e).slice(0, 500), finishedAt: new Date() }
              : { status: 'QUEUED', lastError: String(e?.message ?? e).slice(0, 500), runAt: new Date(Date.now() + backoff), lockedAt: null },
          });
          log('warn', 'job failed', { jobId: id, type: job.type, attempt: job.attempts, permanent, err: String(e?.message ?? e) });
        }
      }
    } finally {
      this.running = false;
    }
    return n;
  }

  /** Reenfileira manualmente um job com falha definitiva (reprocessamento de operações elegíveis). */
  async retry(tenantId: string, id: string) {
    const r = await this.prisma.job.updateMany({ where: { id, tenantId, status: { in: ['FAILED', 'DEAD'] } }, data: { status: 'QUEUED', attempts: 0, runAt: new Date(), lastError: null, finishedAt: null } });
    return r.count > 0;
  }
}
