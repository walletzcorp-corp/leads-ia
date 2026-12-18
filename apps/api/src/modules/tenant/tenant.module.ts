import { BadRequestException, Body, Controller, Delete, Get, Injectable, NotFoundException, Param, Patch, Post, Module, ForbiddenException } from '@nestjs/common';
import { Role } from '@prisma/client';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { AuthUser, CurrentUser, Need } from '../../common/auth';
import { AuditService } from '../../common/audit.service';
import { PrismaService } from '../../common/prisma.service';
import { parse, parsePatch, uuid } from '../../common/zod';
import { DEFAULT_WEIGHTS, validateWeights } from '../../domain/score';
import { passwordSchema } from '../auth/auth.module';
import { JobService } from '../../common/jobs.service';

const roles = ['COMPANY_ADMIN', 'SALES_MANAGER', 'SDR', 'CLOSER', 'ANALYST', 'AGENCY_CLIENT'] as const;
const userCreate = z.object({ name: z.string().trim().min(2).max(120), email: z.string().trim().toLowerCase().email(), password: passwordSchema, role: z.enum(roles) });
const userUpdate = z.object({ name: z.string().trim().min(2).max(120).optional(), role: z.enum(roles).optional(), active: z.boolean().optional(), password: passwordSchema.optional() });
const icpSchema = z.object({
  segments: z.array(z.string().trim().min(1)).max(50).default([]),
  cnaePrefixes: z.array(z.string().trim().min(1)).max(50).default([]),
  states: z.array(z.string().trim().length(2).toUpperCase()).max(27).default([]),
  cities: z.array(z.string().trim().min(1)).max(100).default([]),
  sizes: z.array(z.string().trim().min(1)).max(10).default([]),
});
const weightsSchema = z.object({ segment: z.number(), region: z.number(), size: z.number(), need: z.number(), channel: z.number(), signals: z.number() });
const tenantUpdate = z.object({
  name: z.string().trim().min(2).max(120).optional(), segment: z.string().trim().max(120).nullish(), city: z.string().trim().max(120).nullish(),
  state: z.string().trim().length(2).toUpperCase().nullish(), website: z.string().trim().max(200).nullish(),
  icp: icpSchema.optional(), scoreWeights: weightsSchema.optional(), onboarded: z.boolean().optional(),
});
const productSchema = z.object({
  name: z.string().trim().min(2).max(120), description: z.string().trim().max(1000).nullish(),
  rules: z.object({ segments: z.array(z.string()).default([]), cnaePrefixes: z.array(z.string()).default([]), needs: z.array(z.string()).default([]) }).default({ segments: [], cnaePrefixes: [], needs: [] }),
  active: z.boolean().default(true),
});

export const WALLETZ_PORTFOLIO = [
  { name: 'Walletz Agent Studio', description: 'Plataforma no-code para criar e operar agentes de IA de atendimento.', rules: { segments: ['clinica', 'oficina', 'restaurante', 'loja', 'imobiliaria'], cnaePrefixes: [], needs: ['no_website', 'automation_potential', 'low_digital_activity'] } },
  { name: 'Walletz Voice AI', description: 'Atendimento por voz com IA.', rules: { segments: ['clinica', 'oficina', 'imobiliaria'], cnaePrefixes: [], needs: ['automation_potential'] } },
  { name: 'Walletz Mídia', description: 'Gestão de redes sociais e conteúdo.', rules: { segments: ['restaurante', 'pizzaria', 'loja', 'academia', 'clinica'], cnaePrefixes: [], needs: ['no_social', 'low_digital_activity'] } },
  { name: 'Walletz Sites AI', description: 'Criação de sites com IA.', rules: { segments: [], cnaePrefixes: [], needs: ['no_website'] } },
  { name: 'Walletz Leads AI', description: 'Inteligência comercial e prospecção.', rules: { segments: ['agencia', 'consultoria', 'imobiliaria'], cnaePrefixes: [], needs: [] } },
  { name: 'Walletz Med', description: 'Gestão para clínicas e consultórios.', rules: { segments: ['clinica', 'odontologica', 'consultorio'], cnaePrefixes: ['86'], needs: ['automation_potential'] } },
  { name: 'Radar de Licitações', description: 'Monitoramento de licitações públicas.', rules: { segments: ['construcao', 'tecnologia', 'servicos'], cnaePrefixes: [], needs: [] } },
  { name: 'Desenvolvimento de software sob demanda', description: 'Projetos de software customizados.', rules: { segments: ['tecnologia', 'industria', 'logistica'], cnaePrefixes: [], needs: [] } },
  { name: 'Consultoria estratégica', description: 'Consultoria de negócios e transformação digital.', rules: { segments: [], cnaePrefixes: [], needs: [] } },
  { name: 'Alocação de profissionais', description: 'Alocação de profissionais de tecnologia.', rules: { segments: ['tecnologia'], cnaePrefixes: ['62'], needs: [] } },
];

@Injectable()
export class TenantService {
  constructor(private prisma: PrismaService, private audit: AuditService, private jobs: JobService) {}

  async get(tenantId: string) {
    const t = await this.prisma.tenant.findUniqueOrThrow({ where: { id: tenantId } });
    return { ...t, icp: icpSchema.parse(t.icp ?? {}), defaultWeights: DEFAULT_WEIGHTS };
  }

  async update(u: AuthUser, input: z.infer<typeof tenantUpdate>) {
    if (input.scoreWeights) {
      const err = validateWeights(input.scoreWeights);
      if (err) throw new BadRequestException({ code: 'INVALID_WEIGHTS', message: err });
    }
    const prev = await this.prisma.tenant.findUniqueOrThrow({ where: { id: u.tenantId } });
    const { onboarded, ...rest } = input;
    const t = await this.prisma.tenant.update({
      where: { id: u.tenantId },
      data: { ...rest, ...(onboarded ? { onboardedAt: prev.onboardedAt ?? new Date() } : {}) },
    });
    await this.audit.log({ tenantId: u.tenantId, userId: u.id, action: 'tenant.update', entity: 'Tenant', entityId: t.id, meta: { fields: Object.keys(input) } });
    if (input.scoreWeights || input.icp) await this.jobs.enqueue(u.tenantId, 'score.recompute', { reason: 'Pesos ou ICP alterados' }, `rescore:${Date.now()}`);
    return t;
  }
}

@Controller()
export class TenantController {
  constructor(private svc: TenantService, private prisma: PrismaService, private audit: AuditService) {}

  @Get('tenant') @Need('leads:read') get(@CurrentUser() u: AuthUser) { return this.svc.get(u.tenantId); }
  @Patch('tenant') @Need('settings:write') update(@CurrentUser() u: AuthUser, @Body() b: unknown) { return this.svc.update(u, parse(tenantUpdate, b)); }

  // ── Usuários ──
  @Get('users') @Need('users:write')
  users(@CurrentUser() u: AuthUser) {
    return this.prisma.user.findMany({ where: { tenantId: u.tenantId }, select: { id: true, name: true, email: true, role: true, active: true, lastLoginAt: true, createdAt: true }, orderBy: { createdAt: 'asc' } });
  }

  /** Responsáveis possíveis (qualquer perfil operacional pode listar para atribuição) */
  @Get('team') @Need('leads:read')
  team(@CurrentUser() u: AuthUser) {
    return this.prisma.user.findMany({ where: { tenantId: u.tenantId, active: true }, select: { id: true, name: true, role: true }, orderBy: { name: 'asc' } });
  }

  @Post('users') @Need('users:write')
  async createUser(@CurrentUser() u: AuthUser, @Body() b: unknown) {
    const d = parse(userCreate, b);
    if (await this.prisma.user.findUnique({ where: { email: d.email } })) throw new BadRequestException({ code: 'EMAIL_IN_USE', message: 'Este e-mail já está cadastrado' });
    const created = await this.prisma.user.create({ data: { tenantId: u.tenantId, email: d.email, name: d.name, role: d.role as Role, passwordHash: await bcrypt.hash(d.password, 11) }, select: { id: true, name: true, email: true, role: true, active: true } });
    await this.audit.log({ tenantId: u.tenantId, userId: u.id, action: 'user.create', entity: 'User', entityId: created.id, meta: { role: d.role } });
    return created;
  }

  @Patch('users/:id') @Need('users:write')
  async updateUser(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() b: unknown) {
    parse(uuid, id);
    const d = parse(userUpdate, b);
    const target = await this.prisma.user.findFirst({ where: { id, tenantId: u.tenantId } });
    if (!target) throw new NotFoundException({ code: 'NOT_FOUND', message: 'Usuário não encontrado' });
    if (target.id === u.id && (d.active === false || (d.role && d.role !== target.role))) throw new ForbiddenException({ code: 'SELF_CHANGE', message: 'Você não pode desativar ou alterar o próprio perfil' });
    const revoke = d.active === false || !!d.role || !!d.password;
    const updated = await this.prisma.user.update({
      where: { id },
      data: {
        name: d.name, role: d.role as Role | undefined, active: d.active,
        ...(d.password ? { passwordHash: await bcrypt.hash(d.password, 11) } : {}),
        ...(revoke ? { sessionEpoch: { increment: 1 } } : {}),
      },
      select: { id: true, name: true, email: true, role: true, active: true },
    });
    await this.audit.log({ tenantId: u.tenantId, userId: u.id, action: 'user.update', entity: 'User', entityId: id, meta: { fields: Object.keys(d).filter((k) => k !== 'password') } });
    return updated;
  }

  // ── Portfólio de produtos ──
  @Get('products') @Need('leads:read')
  products(@CurrentUser() u: AuthUser) { return this.prisma.product.findMany({ where: { tenantId: u.tenantId }, orderBy: { name: 'asc' } }); }

  @Post('products') @Need('settings:write')
  async createProduct(@CurrentUser() u: AuthUser, @Body() b: unknown) {
    const d = parse(productSchema, b);
    return this.prisma.product.create({ data: { tenantId: u.tenantId, name: d.name, description: d.description ?? null, rules: d.rules, active: d.active } });
  }

  @Post('products/seed-walletz') @Need('settings:write')
  async seedWalletz(@CurrentUser() u: AuthUser) {
    await this.prisma.product.createMany({ data: WALLETZ_PORTFOLIO.map((p) => ({ tenantId: u.tenantId, ...p })), skipDuplicates: true });
    return this.prisma.product.findMany({ where: { tenantId: u.tenantId }, orderBy: { name: 'asc' } });
  }

  @Patch('products/:id') @Need('settings:write')
  async updateProduct(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() b: unknown) {
    parse(uuid, id);
    const d = parsePatch(productSchema, b);
    const r = await this.prisma.product.updateMany({ where: { id, tenantId: u.tenantId }, data: { ...d, description: d.description ?? undefined } });
    if (!r.count) throw new NotFoundException({ code: 'NOT_FOUND', message: 'Produto não encontrado' });
    return this.prisma.product.findUniqueOrThrow({ where: { id } });
  }

  @Delete('products/:id') @Need('settings:write')
  async deleteProduct(@CurrentUser() u: AuthUser, @Param('id') id: string) {
    parse(uuid, id);
    const r = await this.prisma.product.deleteMany({ where: { id, tenantId: u.tenantId } });
    if (!r.count) throw new NotFoundException({ code: 'NOT_FOUND', message: 'Produto não encontrado' });
    return { ok: true };
  }
}

@Module({ controllers: [TenantController], providers: [TenantService], exports: [TenantService] })
export class TenantModule {}
