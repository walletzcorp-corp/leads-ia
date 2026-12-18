import { BadRequestException, Body, Controller, Get, HttpException, Module, NotFoundException, Param, Patch, Post, Put, Query } from '@nestjs/common';
import { UsageKind } from '@prisma/client';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { AuthUser, CurrentUser, Need, Public } from '../../common/auth';
import { AuditService } from '../../common/audit.service';
import { PrismaService } from '../../common/prisma.service';
import { UsageService } from '../../common/usage.service';
import { parse, uuid } from '../../common/zod';
import { AiService } from '../ai/providers';
import { AiModule } from '../ai/ai.module';
import { passwordSchema, slugify } from '../auth/auth.module';

const createClient = z.object({
  name: z.string().trim().min(2).max(120), adminName: z.string().trim().min(2).max(120),
  adminEmail: z.string().trim().toLowerCase().email(), adminPassword: passwordSchema,
});
const kinds = ['COMPANY_QUERY', 'ENRICHMENT', 'AI_ANALYSIS', 'AI_TOKENS', 'EXPORT', 'REPORT', 'PAID_INTEGRATION'] as const;
const startedAt = Date.now();

@Controller()
export class AdminController {
  constructor(private prisma: PrismaService, private audit: AuditService, private usage: UsageService, private ai: AiService) {}

  @Public() @Get('health')
  async health() {
    let db = 'ok';
    try { await this.prisma.$queryRaw`SELECT 1`; } catch { db = 'down'; }
    const jobs = db === 'ok' ? await this.prisma.job.groupBy({ by: ['status'], _count: true }) : [];
    const body = { status: db === 'ok' ? 'ok' : 'degraded', db, uptimeSec: Math.round((Date.now() - startedAt) / 1000), version: '1.0.0', jobs: Object.fromEntries(jobs.map((j) => [j.status, j._count])) };
    if (db !== 'ok') throw new HttpException(body, 503);
    return body;
  }

  // ── Uso e custos ──
  @Get('usage') @Need('usage:read')
  summary(@CurrentUser() u: AuthUser) { return this.usage.summary(u.tenantId); }

  @Put('usage/limits') @Need('settings:write')
  async setLimit(@CurrentUser() u: AuthUser, @Body() b: unknown) {
    const d = parse(z.object({ kind: z.enum(kinds), monthlyLimit: z.number().int().min(0).max(1e9), allowOverage: z.boolean().default(false) }), b);
    const r = await this.prisma.usageLimit.upsert({ where: { tenantId_kind: { tenantId: u.tenantId, kind: d.kind as UsageKind } }, update: { monthlyLimit: d.monthlyLimit, allowOverage: d.allowOverage }, create: { tenantId: u.tenantId, kind: d.kind as UsageKind, monthlyLimit: d.monthlyLimit, allowOverage: d.allowOverage } });
    await this.audit.log({ tenantId: u.tenantId, userId: u.id, action: 'usage.limit', meta: d });
    return r;
  }

  // ── Integrações ──
  @Get('integrations') @Need('leads:read')
  async integrations() {
    const ai = await this.ai.status();
    return {
      ai,
      providers: [
        { id: 'ollama', name: 'Ollama (local)', configured: ai.provider === 'ollama' && ai.available, note: 'Provedor local, sem custo por token.' },
        { id: 'claude', name: 'Claude (Anthropic)', configured: !!process.env.ANTHROPIC_API_KEY, note: 'Requer ANTHROPIC_API_KEY. Adaptador implementado; não validado sem credencial.' },
        { id: 'openai', name: 'OpenAI', configured: !!process.env.OPENAI_API_KEY, note: 'Requer OPENAI_API_KEY. Adaptador implementado; não validado sem credencial.' },
        { id: 'gemini', name: 'Gemini (Google)', configured: !!process.env.GEMINI_API_KEY, note: 'Requer GEMINI_API_KEY. Adaptador implementado; não validado sem credencial.' },
      ],
      calendar: [
        { id: 'google_calendar', name: 'Google Calendar', status: 'BLOCKED', note: 'Pendente: credenciais OAuth da Walletz. A agenda interna funciona; nenhum agendamento é confirmado externamente sem retorno do fornecedor.' },
        { id: 'microsoft_365', name: 'Microsoft 365', status: 'BLOCKED', note: 'Pendente: credenciais do aplicativo Azure AD.' },
      ],
      email: { id: 'smtp', name: 'E-mail transacional (SMTP)', status: 'BLOCKED', note: 'Pendente: provedor SMTP. Recuperação de acesso por e-mail depende desta integração.' },
    };
  }

  // ── Auditoria ──
  @Get('audit') @Need('settings:write')
  audits(@CurrentUser() u: AuthUser, @Query('page') page?: string) {
    return this.prisma.auditLog.findMany({ where: { tenantId: u.tenantId }, orderBy: { createdAt: 'desc' }, take: 100, skip: (Math.max(1, Number(page) || 1) - 1) * 100 });
  }

  // ── Agência: empresas contratantes ──
  @Get('agency/clients') @Need('settings:write')
  async clients(@CurrentUser() u: AuthUser) {
    return this.prisma.tenant.findMany({ where: { agencyId: u.tenantId }, select: { id: true, name: true, slug: true, active: true, createdAt: true, _count: { select: { users: true } } }, orderBy: { createdAt: 'desc' } });
  }

  @Post('agency/clients') @Need('settings:write')
  async createClient(@CurrentUser() u: AuthUser, @Body() b: unknown) {
    const me = await this.prisma.tenant.findUniqueOrThrow({ where: { id: u.tenantId } });
    if (me.kind !== 'OWN' && u.role !== 'SUPER_ADMIN') throw new HttpException({ code: 'FORBIDDEN', message: 'Somente a empresa operadora da agência pode cadastrar empresas contratantes' }, 403);
    const d = parse(createClient, b);
    if (await this.prisma.user.findUnique({ where: { email: d.adminEmail } })) throw new BadRequestException({ code: 'EMAIL_IN_USE', message: 'Este e-mail já está cadastrado' });
    const base = slugify(d.name);
    let slug = base;
    for (let i = 2; await this.prisma.tenant.findUnique({ where: { slug } }); i++) slug = `${base}-${i}`;
    const t = await this.prisma.$transaction(async (tx) => {
      const tenant = await tx.tenant.create({ data: { name: d.name, slug, kind: 'CLIENT', agencyId: u.tenantId } });
      await tx.user.create({ data: { tenantId: tenant.id, email: d.adminEmail, name: d.adminName, role: 'COMPANY_ADMIN', passwordHash: await bcrypt.hash(d.adminPassword, 11) } });
      return tenant;
    });
    await this.audit.log({ tenantId: u.tenantId, userId: u.id, action: 'agency.client_create', entity: 'Tenant', entityId: t.id });
    return { id: t.id, name: t.name, slug: t.slug };
  }

  // ── Super administrador ──
  @Get('admin/tenants') @Need('admin')
  tenants() {
    return this.prisma.tenant.findMany({ orderBy: { createdAt: 'desc' }, select: { id: true, name: true, slug: true, kind: true, agencyId: true, active: true, createdAt: true, _count: { select: { users: true } } } });
  }

  @Patch('admin/tenants/:id') @Need('admin')
  async patchTenant(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() b: unknown) {
    parse(uuid, id);
    const d = parse(z.object({ active: z.boolean() }), b);
    const exists = await this.prisma.tenant.findUnique({ where: { id } });
    if (!exists) throw new NotFoundException({ code: 'NOT_FOUND', message: 'Empresa não encontrada' });
    if (id === u.tenantId && !d.active) throw new BadRequestException({ code: 'SELF_CHANGE', message: 'Não é possível desativar a própria empresa' });
    await this.audit.log({ tenantId: id, userId: u.id, action: d.active ? 'tenant.enable' : 'tenant.disable', entity: 'Tenant', entityId: id });
    return this.prisma.tenant.update({ where: { id }, data: { active: d.active }, select: { id: true, name: true, active: true } });
  }
}

@Module({ imports: [AiModule], controllers: [AdminController] })
export class AdminModule {}
