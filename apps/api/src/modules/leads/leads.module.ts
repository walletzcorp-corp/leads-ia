import { BadRequestException, Body, Controller, Delete, Get, HttpException, Module, NotFoundException, Param, Patch, Post, Query } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { AuthUser, CurrentUser, Need } from '../../common/auth';
import { AuditService } from '../../common/audit.service';
import { PrismaService } from '../../common/prisma.service';
import { ScoreService } from '../../common/score.service';
import { parse, parsePatch, uuid } from '../../common/zod';
import { validEmail, validPhone } from '../../domain/score';
import { dedupeKey, domainOf, isValidCnpj, normalizeSize, normalizeUrl, onlyDigits } from '../../domain/utils';
import { CompaniesService, suppressionKeys } from '../search/companies.service';
import { SearchModule } from '../search/search.module';

const companyFields = {
  name: z.string().trim().min(2).max(200),
  tradeName: z.string().trim().max(200).nullish(),
  cnpj: z.string().trim().max(20).nullish().refine((v) => !v || isValidCnpj(v), 'CNPJ inválido'),
  cnae: z.string().trim().max(20).nullish(),
  segment: z.string().trim().max(120).nullish(),
  state: z.string().trim().length(2).toUpperCase().nullish(),
  city: z.string().trim().max(120).nullish(),
  neighborhood: z.string().trim().max(120).nullish(),
  zip: z.string().trim().max(10).nullish(),
  street: z.string().trim().max(200).nullish(),
  size: z.string().trim().max(20).nullish(),
  phone: z.string().trim().max(30).nullish().refine((v) => !v || validPhone(v), 'Telefone inválido'),
  email: z.string().trim().toLowerCase().max(200).nullish().refine((v) => !v || validEmail(v), 'E-mail inválido'),
  website: z.string().trim().max(200).nullish(),
  social: z.record(z.string(), z.string().max(200)).optional(),
};
const createLead = z.object({ ...companyFields, contactName: z.string().trim().max(120).optional(), contactRole: z.string().trim().max(120).optional() });
const updateLead = z.object({
  ...Object.fromEntries(Object.entries(companyFields).map(([k, v]) => [k, (v as z.ZodTypeAny).optional()])),
  status: z.enum(['NEW', 'IN_ANALYSIS', 'QUALIFIED', 'CONTACTED', 'IN_PROGRESS', 'DISQUALIFIED']).optional(),
  nextAction: z.string().trim().max(300).nullish(),
  nextActionAt: z.string().datetime().nullish(),
  confirmedNeeds: z.array(z.enum(['no_website', 'no_social', 'low_digital_activity', 'automation_potential'])).optional(),
}) as z.ZodObject<any>;
const fromCompanies = z.object({ companyIds: z.array(uuid).min(1).max(500), listId: uuid.optional() });
const leadsQuery = z.object({
  q: z.string().trim().max(200).optional(),
  status: z.string().optional(),
  ownerId: z.string().optional(),
  listId: uuid.optional(),
  minScore: z.coerce.number().int().min(0).max(100).optional(),
  maxScore: z.coerce.number().int().min(0).max(100).optional(),
  blocked: z.enum(['true', 'false']).optional(),
  sort: z.enum(['score', 'createdAt', 'name', 'status']).default('createdAt'),
  order: z.enum(['asc', 'desc']).default('desc'),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(200).default(25),
});
const contactSchema = z.object({
  name: z.string().trim().min(2).max(120), role: z.string().trim().max(120).nullish(),
  phone: z.string().trim().max(30).nullish(), email: z.string().trim().toLowerCase().max(200).nullish(),
  isDecisionMaker: z.boolean().default(false), source: z.string().trim().max(60).default('manual'), sourceUrl: z.string().max(300).nullish(),
});
const activitySchema = z.object({
  leadId: uuid.optional(), opportunityId: uuid.optional(),
  type: z.enum(['NOTE', 'CALL', 'EMAIL', 'WHATSAPP', 'MEETING', 'TASK']),
  content: z.string().trim().min(1).max(2000), dueAt: z.string().datetime().optional(),
});
const listSchema = z.object({ name: z.string().trim().min(2).max(120), description: z.string().trim().max(500).nullish() });

@Controller()
export class LeadsController {
  constructor(private prisma: PrismaService, private score: ScoreService, private audit: AuditService, private companies: CompaniesService) {}

  private async mustLead(tenantId: string, id: string) {
    parse(uuid, id);
    const l = await this.prisma.lead.findFirst({ where: { id, tenantId }, include: { company: true } });
    if (!l) throw new NotFoundException({ code: 'NOT_FOUND', message: 'Lead não encontrado' });
    return l;
  }

  private companyData(d: Record<string, any>) {
    const out: Record<string, any> = {};
    for (const k of Object.keys(companyFields)) if (d[k] !== undefined) out[k] = d[k] === '' ? null : d[k];
    if (out.cnpj) out.cnpj = onlyDigits(out.cnpj);
    if (out.website !== undefined) { out.website = normalizeUrl(out.website); out.websiteStatus = out.website ? 'FOUND' : 'UNKNOWN'; }
    if (out.size) out.size = normalizeSize(out.size);
    return out;
  }

  // ── Leads ──
  @Get('leads') @Need('leads:read')
  async list(@CurrentUser() u: AuthUser, @Query() raw: Record<string, string>) {
    const q = parse(leadsQuery, raw);
    const and: Prisma.LeadWhereInput[] = [{ tenantId: u.tenantId }];
    if (q.q) and.push({ company: { OR: [{ name: { contains: q.q, mode: 'insensitive' } }, { tradeName: { contains: q.q, mode: 'insensitive' } }, { city: { contains: q.q, mode: 'insensitive' } }, ...(onlyDigits(q.q).length >= 4 ? [{ cnpj: { contains: onlyDigits(q.q) } }] : [])] } });
    if (q.status) and.push({ status: { in: q.status.split(',') as any } });
    if (q.ownerId) and.push(q.ownerId === 'none' ? { ownerId: null } : { ownerId: q.ownerId });
    if (q.minScore !== undefined) and.push({ score: { gte: q.minScore } });
    if (q.maxScore !== undefined) and.push({ score: { lte: q.maxScore } });
    if (q.blocked) and.push({ blocked: q.blocked === 'true' });
    if (q.listId) and.push({ id: { in: (await this.prisma.listLead.findMany({ where: { tenantId: u.tenantId, listId: q.listId }, select: { leadId: true } })).map((x) => x.leadId) } });
    const where: Prisma.LeadWhereInput = { AND: and };
    const orderBy: Prisma.LeadOrderByWithRelationInput =
      q.sort === 'name' ? { company: { name: q.order } } : q.sort === 'score' ? { score: { sort: q.order, nulls: 'last' } } : { [q.sort]: q.order };
    const [total, items] = await Promise.all([
      this.prisma.lead.count({ where }),
      this.prisma.lead.findMany({ where, orderBy: [orderBy, { id: 'asc' }], skip: (q.page - 1) * q.pageSize, take: q.pageSize, include: { company: true } }),
    ]);
    return { total, page: q.page, pageSize: q.pageSize, pages: Math.max(1, Math.ceil(total / q.pageSize)), items };
  }

  @Post('leads') @Need('leads:write')
  async create(@CurrentUser() u: AuthUser, @Body() b: unknown) {
    const d = parse(createLead, b);
    const data = this.companyData(d);
    const supp = await this.companies.suppressedSet(u.tenantId, [data]);
    if (this.companies.isSuppressed(supp, data)) throw new HttpException({ code: 'SUPPRESSED', message: 'Este contato está na lista de supressão e não pode ser cadastrado' }, 422);
    const key = dedupeKey({ name: d.name, cnpj: data.cnpj, city: d.city });
    if (await this.prisma.company.findUnique({ where: { tenantId_dedupeKey: { tenantId: u.tenantId, dedupeKey: key } }, select: { id: true } })) {
      throw new HttpException({ code: 'DUPLICATE', message: 'Já existe uma empresa com estes dados nesta conta' }, 409);
    }
    const lead = await this.prisma.$transaction(async (tx) => {
      const company = await tx.company.create({ data: { tenantId: u.tenantId, ...data, name: d.name, dedupeKey: key, source: 'manual', sourceLicense: 'Cadastro manual', social: d.social ?? {} } as any });
      const l = await tx.lead.create({ data: { tenantId: u.tenantId, companyId: company.id } });
      if (d.contactName) await tx.contact.create({ data: { tenantId: u.tenantId, leadId: l.id, name: d.contactName, role: d.contactRole ?? null, source: 'manual' } });
      await tx.activity.create({ data: { tenantId: u.tenantId, leadId: l.id, userId: u.id, type: 'SYSTEM', content: 'Lead cadastrado manualmente' } });
      return l;
    });
    await this.score.rescore(u.tenantId, lead.id, 'Cadastro do lead', { force: true });
    await this.audit.log({ tenantId: u.tenantId, userId: u.id, action: 'lead.create', entity: 'Lead', entityId: lead.id });
    return this.detail(u.tenantId, lead.id);
  }

  @Post('leads/from-companies') @Need('leads:write')
  async fromCompanies(@CurrentUser() u: AuthUser, @Body() b: unknown) {
    const d = parse(fromCompanies, b);
    const comps = await this.prisma.company.findMany({ where: { tenantId: u.tenantId, id: { in: d.companyIds } } });
    const supp = await this.companies.suppressedSet(u.tenantId, comps);
    const created: string[] = []; const existing: string[] = []; const suppressed: string[] = [];
    const cfg = await this.score.config(u.tenantId);
    for (const c of comps) {
      if (this.companies.isSuppressed(supp, c)) { suppressed.push(c.id); continue; }
      const found = await this.prisma.lead.findUnique({ where: { companyId: c.id } });
      if (found) { existing.push(found.id); continue; }
      const l = await this.prisma.lead.create({ data: { tenantId: u.tenantId, companyId: c.id } });
      created.push(l.id);
      // pontua logo após criar: nenhum lead fica visível sem score por mais que um instante
      await this.score.rescore(u.tenantId, l.id, 'Cadastro do lead', { force: true, cfg });
    }
    const all = [...created, ...existing];
    if (d.listId) {
      const list = await this.prisma.list.findFirst({ where: { id: d.listId, tenantId: u.tenantId } });
      if (!list) throw new NotFoundException({ code: 'NOT_FOUND', message: 'Lista não encontrada' });
      await this.prisma.listLead.createMany({ data: all.map((leadId) => ({ listId: list.id, leadId, tenantId: u.tenantId })), skipDuplicates: true });
    }
    await this.audit.log({ tenantId: u.tenantId, userId: u.id, action: 'lead.from_companies', meta: { created: created.length, existing: existing.length, suppressed: suppressed.length } });
    return { created: created.length, existing: existing.length, suppressed: suppressed.length, leadIds: all };
  }

  async detail(tenantId: string, id: string) {
    const lead = await this.mustLead(tenantId, id);
    const [contacts, analysis, approaches, activities, meetings, opportunities, history, lists, owner, supp] = await Promise.all([
      this.prisma.contact.findMany({ where: { tenantId, leadId: id }, orderBy: { createdAt: 'asc' } }),
      this.prisma.analysis.findFirst({ where: { tenantId, leadId: id }, orderBy: { createdAt: 'desc' } }),
      this.prisma.approach.findMany({ where: { tenantId, leadId: id }, orderBy: { createdAt: 'desc' }, take: 20 }),
      this.prisma.activity.findMany({ where: { tenantId, leadId: id }, orderBy: { createdAt: 'desc' }, take: 50 }),
      this.prisma.meeting.findMany({ where: { tenantId, leadId: id }, orderBy: { startsAt: 'desc' } }),
      this.prisma.opportunity.findMany({ where: { tenantId, leadId: id }, orderBy: { createdAt: 'desc' } }),
      this.prisma.scoreHistory.findMany({ where: { tenantId, leadId: id }, orderBy: { createdAt: 'desc' }, take: 20 }),
      this.prisma.listLead.findMany({ where: { tenantId, leadId: id }, include: { list: { select: { id: true, name: true } } } }),
      lead.ownerId ? this.prisma.user.findFirst({ where: { id: lead.ownerId, tenantId }, select: { id: true, name: true } }) : null,
      this.companies.suppressedSet(tenantId, [lead.company]),
    ]);
    return { ...lead, owner, contacts, analysis, approaches, activities, meetings, opportunities, scoreHistory: history, lists: lists.map((l) => l.list), suppressed: this.companies.isSuppressed(supp, lead.company) };
  }

  @Get('leads/:id') @Need('leads:read')
  one(@CurrentUser() u: AuthUser, @Param('id') id: string) { return this.detail(u.tenantId, id); }

  @Patch('leads/:id') @Need('leads:write')
  async update(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() b: unknown) {
    const lead = await this.mustLead(u.tenantId, id);
    const d = parse(updateLead, b) as Record<string, any>;
    const cdata = this.companyData(d);
    if (cdata.cnpj && cdata.cnpj !== lead.company.cnpj) {
      const key = dedupeKey({ name: d.name ?? lead.company.name, cnpj: cdata.cnpj });
      const clash = await this.prisma.company.findUnique({ where: { tenantId_dedupeKey: { tenantId: u.tenantId, dedupeKey: key } } });
      if (clash && clash.id !== lead.companyId) throw new HttpException({ code: 'DUPLICATE', message: 'Já existe outra empresa com este CNPJ' }, 409);
      cdata.dedupeKey = key;
    }
    await this.prisma.$transaction([
      ...(Object.keys(cdata).length ? [this.prisma.company.update({ where: { id: lead.companyId }, data: cdata })] : []),
      this.prisma.lead.update({
        where: { id },
        data: {
          status: lead.blocked ? undefined : d.status, nextAction: d.nextAction, nextActionAt: d.nextActionAt ? new Date(d.nextActionAt) : d.nextActionAt === null ? null : undefined,
          confirmedNeeds: d.confirmedNeeds,
        },
      }),
    ]);
    await this.score.rescore(u.tenantId, id, 'Dados do lead alterados');
    await this.audit.log({ tenantId: u.tenantId, userId: u.id, action: 'lead.update', entity: 'Lead', entityId: id, meta: { fields: Object.keys(d) } });
    return this.detail(u.tenantId, id);
  }

  @Delete('leads/:id') @Need('leads:delete')
  async remove(@CurrentUser() u: AuthUser, @Param('id') id: string) {
    const lead = await this.mustLead(u.tenantId, id);
    await this.prisma.$transaction([
      this.prisma.activity.deleteMany({ where: { tenantId: u.tenantId, leadId: id } }),
      this.prisma.lead.delete({ where: { id } }),
    ]);
    await this.audit.log({ tenantId: u.tenantId, userId: u.id, action: 'lead.delete', entity: 'Lead', entityId: id, meta: { company: lead.company.name } });
    return { ok: true };
  }

  @Post('leads/:id/score') @Need('leads:write')
  async rescore(@CurrentUser() u: AuthUser, @Param('id') id: string) {
    await this.mustLead(u.tenantId, id);
    return this.score.rescore(u.tenantId, id, 'Recalculo manual', { force: true });
  }

  @Post('leads/assign') @Need('leads:assign')
  async assign(@CurrentUser() u: AuthUser, @Body() b: unknown) {
    const d = parse(z.object({ leadIds: z.array(uuid).min(1).max(1000), ownerId: uuid.nullable().optional(), ownerIds: z.array(uuid).min(1).max(50).optional() }), b);
    const ids = d.ownerIds ?? (d.ownerId ? [d.ownerId] : []);
    if (ids.length) {
      const n = await this.prisma.user.count({ where: { id: { in: ids }, tenantId: u.tenantId, active: true } });
      if (n !== new Set(ids).size) throw new BadRequestException({ code: 'INVALID_OWNER', message: 'Responsável inválido para esta empresa' });
    }
    const leads = await this.prisma.lead.findMany({ where: { tenantId: u.tenantId, id: { in: d.leadIds } }, select: { id: true }, orderBy: { id: 'asc' } });
    await this.prisma.$transaction(
      leads.map((l, i) => this.prisma.lead.update({ where: { id: l.id }, data: { ownerId: ids.length ? ids[i % ids.length] : null } })),
    );
    await this.audit.log({ tenantId: u.tenantId, userId: u.id, action: 'lead.assign', meta: { count: leads.length, owners: ids.length } });
    return { assigned: leads.length };
  }

  // ── Contatos do lead ──
  @Post('leads/:id/contacts') @Need('leads:write')
  async addContact(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() b: unknown) {
    await this.mustLead(u.tenantId, id);
    const d = parse(contactSchema, b);
    if (d.email && !validEmail(d.email)) throw new BadRequestException({ code: 'VALIDATION', message: 'E-mail inválido' });
    if (d.phone && !validPhone(d.phone)) throw new BadRequestException({ code: 'VALIDATION', message: 'Telefone inválido' });
    return this.prisma.contact.create({ data: { tenantId: u.tenantId, leadId: id, name: d.name, role: d.role ?? null, phone: d.phone ?? null, email: d.email ?? null, isDecisionMaker: d.isDecisionMaker, source: d.source, sourceUrl: d.sourceUrl ?? null } });
  }

  @Delete('contacts/:id') @Need('leads:write')
  async delContact(@CurrentUser() u: AuthUser, @Param('id') id: string) {
    parse(uuid, id);
    const r = await this.prisma.contact.deleteMany({ where: { id, tenantId: u.tenantId } });
    if (!r.count) throw new NotFoundException({ code: 'NOT_FOUND', message: 'Contato não encontrado' });
    return { ok: true };
  }

  // ── Bloqueio e supressão ──
  @Post('leads/:id/block') @Need('leads:write')
  async block(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() b: unknown) {
    const lead = await this.mustLead(u.tenantId, id);
    const { reason } = parse(z.object({ reason: z.string().trim().max(300).optional() }), b ?? {});
    const contacts = await this.prisma.contact.findMany({ where: { tenantId: u.tenantId, leadId: id } });
    const keys = [lead.company, ...contacts].flatMap((c: any) => suppressionKeys(c));
    await this.prisma.$transaction([
      ...keys.map((k) => this.prisma.suppression.upsert({ where: { tenantId_kind_value: { tenantId: u.tenantId, kind: k.kind, value: k.value } }, update: {}, create: { tenantId: u.tenantId, kind: k.kind, value: k.value, reason: reason ?? 'Contato bloqueado' } })),
      this.prisma.lead.update({ where: { id }, data: { blocked: true, blockedReason: reason ?? 'Contato bloqueado', status: 'BLOCKED' } }),
      this.prisma.campaignLead.updateMany({ where: { tenantId: u.tenantId, leadId: id, status: { notIn: ['REPLIED', 'POSITIVE'] } }, data: { status: 'SUPPRESSED', note: 'Contato bloqueado' } }),
      this.prisma.activity.create({ data: { tenantId: u.tenantId, leadId: id, userId: u.id, type: 'SYSTEM', content: `Contato bloqueado${reason ? `: ${reason}` : ''}` } }),
    ]);
    await this.audit.log({ tenantId: u.tenantId, userId: u.id, action: 'lead.block', entity: 'Lead', entityId: id });
    return this.detail(u.tenantId, id);
  }

  @Post('leads/:id/unblock') @Need('leads:assign')
  async unblock(@CurrentUser() u: AuthUser, @Param('id') id: string) {
    const lead = await this.mustLead(u.tenantId, id);
    const contacts = await this.prisma.contact.findMany({ where: { tenantId: u.tenantId, leadId: id } });
    const keys = [lead.company, ...contacts].flatMap((c: any) => suppressionKeys(c));
    await this.prisma.$transaction([
      ...(keys.length ? [this.prisma.suppression.deleteMany({ where: { tenantId: u.tenantId, OR: keys.map((k) => ({ kind: k.kind, value: k.value })) } })] : []),
      this.prisma.lead.update({ where: { id }, data: { blocked: false, blockedReason: null, status: 'IN_ANALYSIS' } }),
      this.prisma.activity.create({ data: { tenantId: u.tenantId, leadId: id, userId: u.id, type: 'SYSTEM', content: 'Bloqueio removido' } }),
    ]);
    await this.audit.log({ tenantId: u.tenantId, userId: u.id, action: 'lead.unblock', entity: 'Lead', entityId: id });
    return this.detail(u.tenantId, id);
  }

  /** Registra um contato realizado. Contatos bloqueados/suprimidos são recusados. */
  @Post('leads/:id/contact-log') @Need('activities:write')
  async contactLog(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() b: unknown) {
    const lead = await this.mustLead(u.tenantId, id);
    const d = parse(z.object({ channel: z.enum(['CALL', 'EMAIL', 'WHATSAPP', 'MEETING', 'OTHER']), content: z.string().trim().min(1).max(2000), outcome: z.enum(['NO_ANSWER', 'REPLIED', 'POSITIVE', 'NEGATIVE', 'TEST']).optional() }), b);
    const supp = await this.companies.suppressedSet(u.tenantId, [lead.company]);
    if (lead.blocked || this.companies.isSuppressed(supp, lead.company)) throw new HttpException({ code: 'SUPPRESSED', message: 'Contato bloqueado ou suprimido: não é permitido registrar nem realizar abordagem' }, 422);
    await this.prisma.$transaction([
      this.prisma.activity.create({ data: { tenantId: u.tenantId, leadId: id, userId: u.id, type: 'CONTACT_LOG', content: `[${d.channel}] ${d.content}`, outcome: d.outcome, doneAt: new Date() } }),
      this.prisma.lead.update({ where: { id }, data: { lastContactAt: new Date(), status: ['NEW', 'IN_ANALYSIS', 'QUALIFIED'].includes(lead.status) ? 'CONTACTED' : undefined } }),
      ...(d.outcome === 'REPLIED' || d.outcome === 'POSITIVE'
        ? [this.prisma.campaignLead.updateMany({ where: { tenantId: u.tenantId, leadId: id, status: { in: ['PENDING', 'APPROVED', 'CONTACTED'] } }, data: { status: d.outcome === 'POSITIVE' ? 'POSITIVE' : 'REPLIED' } })]
        : [this.prisma.campaignLead.updateMany({ where: { tenantId: u.tenantId, leadId: id, status: { in: ['PENDING', 'APPROVED'] } }, data: { status: 'CONTACTED' } })]),
    ]);
    await this.score.rescore(u.tenantId, id, 'Interação registrada');
    return this.detail(u.tenantId, id);
  }

  // ── Atividades ──
  @Get('activities') @Need('leads:read')
  async activities(@CurrentUser() u: AuthUser, @Query() q: Record<string, string>) {
    const where: Prisma.ActivityWhereInput = { tenantId: u.tenantId, type: { not: 'SYSTEM' } };
    if (q.leadId) where.leadId = parse(uuid, q.leadId);
    if (q.type) where.type = q.type as any;
    if (q.pending === 'true') { where.doneAt = null; where.type = 'TASK'; }
    if (q.mine === 'true') where.userId = u.id;
    const page = Math.max(1, Number(q.page) || 1);
    const [total, items] = await Promise.all([
      this.prisma.activity.count({ where }),
      this.prisma.activity.findMany({ where, orderBy: [{ dueAt: { sort: 'asc', nulls: 'last' } }, { createdAt: 'desc' }], skip: (page - 1) * 25, take: 25 }),
    ]);
    const leadIds = [...new Set(items.map((i) => i.leadId).filter(Boolean))] as string[];
    const leads = await this.prisma.lead.findMany({ where: { tenantId: u.tenantId, id: { in: leadIds } }, select: { id: true, company: { select: { name: true } } } });
    return { total, page, items: items.map((i) => ({ ...i, leadName: leads.find((l) => l.id === i.leadId)?.company.name ?? null })) };
  }

  @Post('activities') @Need('activities:write')
  async createActivity(@CurrentUser() u: AuthUser, @Body() b: unknown) {
    const d = parse(activitySchema, b);
    if (d.leadId && !(await this.prisma.lead.findFirst({ where: { id: d.leadId, tenantId: u.tenantId } }))) throw new NotFoundException({ code: 'NOT_FOUND', message: 'Lead não encontrado' });
    const a = await this.prisma.activity.create({ data: { tenantId: u.tenantId, userId: u.id, leadId: d.leadId, opportunityId: d.opportunityId, type: d.type, content: d.content, dueAt: d.dueAt ? new Date(d.dueAt) : null, doneAt: d.type === 'TASK' ? null : new Date() } });
    if (d.leadId) await this.score.rescore(u.tenantId, d.leadId, 'Atividade registrada');
    return a;
  }

  @Patch('activities/:id') @Need('activities:write')
  async patchActivity(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() b: unknown) {
    parse(uuid, id);
    const d = parse(z.object({ done: z.boolean().optional(), content: z.string().trim().min(1).max(2000).optional(), dueAt: z.string().datetime().nullish() }), b);
    const r = await this.prisma.activity.updateMany({ where: { id, tenantId: u.tenantId }, data: { doneAt: d.done === undefined ? undefined : d.done ? new Date() : null, content: d.content, dueAt: d.dueAt ? new Date(d.dueAt) : d.dueAt === null ? null : undefined } });
    if (!r.count) throw new NotFoundException({ code: 'NOT_FOUND', message: 'Atividade não encontrada' });
    return this.prisma.activity.findUniqueOrThrow({ where: { id } });
  }

  // ── Listas ──
  @Get('lists') @Need('leads:read')
  async lists(@CurrentUser() u: AuthUser) {
    const lists = await this.prisma.list.findMany({ where: { tenantId: u.tenantId }, orderBy: { createdAt: 'desc' }, include: { _count: { select: { items: true } } } });
    return lists.map((l) => ({ id: l.id, name: l.name, description: l.description, createdAt: l.createdAt, count: l._count.items }));
  }

  @Post('lists') @Need('lists:write')
  async createList(@CurrentUser() u: AuthUser, @Body() b: unknown) {
    const d = parse(listSchema, b);
    return this.prisma.list.create({ data: { tenantId: u.tenantId, name: d.name, description: d.description ?? null } });
  }

  private async mustList(tenantId: string, id: string) {
    parse(uuid, id);
    const l = await this.prisma.list.findFirst({ where: { id, tenantId } });
    if (!l) throw new NotFoundException({ code: 'NOT_FOUND', message: 'Lista não encontrada' });
    return l;
  }

  @Patch('lists/:id') @Need('lists:write')
  async editList(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() b: unknown) {
    await this.mustList(u.tenantId, id);
    const d = parsePatch(listSchema, b);
    return this.prisma.list.update({ where: { id }, data: { name: d.name, description: d.description ?? undefined } });
  }

  @Delete('lists/:id') @Need('lists:write')
  async delList(@CurrentUser() u: AuthUser, @Param('id') id: string) {
    await this.mustList(u.tenantId, id);
    await this.prisma.$transaction([this.prisma.campaign.updateMany({ where: { tenantId: u.tenantId, listId: id }, data: { listId: null } }), this.prisma.list.delete({ where: { id } })]);
    await this.audit.log({ tenantId: u.tenantId, userId: u.id, action: 'list.delete', entity: 'List', entityId: id });
    return { ok: true };
  }

  @Post('lists/:id/clone') @Need('lists:write')
  async cloneList(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() b: unknown) {
    const src = await this.mustList(u.tenantId, id);
    const { name } = parse(z.object({ name: z.string().trim().min(2).max(120).optional() }), b ?? {});
    let newName = name ?? `${src.name} (cópia)`;
    for (let i = 2; await this.prisma.list.findUnique({ where: { tenantId_name: { tenantId: u.tenantId, name: newName } } }); i++) newName = `${name ?? src.name + ' (cópia)'} ${i}`;
    const items = await this.prisma.listLead.findMany({ where: { listId: id, tenantId: u.tenantId } });
    const copy = await this.prisma.list.create({ data: { tenantId: u.tenantId, name: newName, description: src.description } });
    await this.prisma.listLead.createMany({ data: items.map((i) => ({ listId: copy.id, leadId: i.leadId, tenantId: u.tenantId })) });
    return copy;
  }

  @Get('lists/:id') @Need('leads:read')
  async getList(@CurrentUser() u: AuthUser, @Param('id') id: string, @Query() q: Record<string, string>) {
    const list = await this.mustList(u.tenantId, id);
    const res = await this.list(u, { ...q, listId: id });
    return { list, ...res };
  }

  @Post('lists/:id/leads') @Need('lists:write')
  async addToList(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() b: unknown) {
    await this.mustList(u.tenantId, id);
    const { leadIds } = parse(z.object({ leadIds: z.array(uuid).min(1).max(1000) }), b);
    const valid = await this.prisma.lead.findMany({ where: { tenantId: u.tenantId, id: { in: leadIds } }, select: { id: true } });
    const r = await this.prisma.listLead.createMany({ data: valid.map((l) => ({ listId: id, leadId: l.id, tenantId: u.tenantId })), skipDuplicates: true });
    return { added: r.count };
  }

  @Delete('lists/:id/leads/:leadId') @Need('lists:write')
  async removeFromList(@CurrentUser() u: AuthUser, @Param('id') id: string, @Param('leadId') leadId: string) {
    await this.mustList(u.tenantId, id);
    parse(uuid, leadId);
    const r = await this.prisma.listLead.deleteMany({ where: { listId: id, leadId, tenantId: u.tenantId } });
    return { removed: r.count };
  }

  /** Duplicidades dentro da lista: mesmo telefone, CNPJ ou domínio. */
  @Get('lists/:id/duplicates') @Need('leads:read')
  async duplicates(@CurrentUser() u: AuthUser, @Param('id') id: string) {
    await this.mustList(u.tenantId, id);
    const items = await this.prisma.listLead.findMany({ where: { listId: id, tenantId: u.tenantId } });
    const leads = await this.prisma.lead.findMany({ where: { tenantId: u.tenantId, id: { in: items.map((i) => i.leadId) } }, include: { company: true } });
    const groups = new Map<string, typeof leads>();
    for (const l of leads) {
      for (const k of suppressionKeys(l.company)) {
        if (k.kind === 'EMAIL') continue;
        const key = `${k.kind}:${k.value}`;
        groups.set(key, [...(groups.get(key) ?? []), l]);
      }
    }
    return [...groups.entries()].filter(([, v]) => v.length > 1).map(([key, v]) => ({ key, leads: v.map((l) => ({ id: l.id, name: l.company.name })) }));
  }
}

@Module({ imports: [SearchModule], controllers: [LeadsController] })
export class LeadsModule {}

export const _domainOf = domainOf;
