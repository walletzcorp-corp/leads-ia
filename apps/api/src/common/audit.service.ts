import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from './prisma.service';
import { mask } from './logger';

@Injectable()
export class AuditService {
  constructor(private prisma: PrismaService) {}
  async log(a: { tenantId?: string | null; userId?: string | null; action: string; entity?: string; entityId?: string; meta?: Record<string, unknown>; ip?: string }) {
    await this.prisma.auditLog.create({
      data: {
        tenantId: a.tenantId ?? null, userId: a.userId ?? null, action: a.action, entity: a.entity, entityId: a.entityId,
        meta: mask(a.meta ?? {}) as Prisma.InputJsonValue, ip: a.ip,
      },
    });
  }
}
