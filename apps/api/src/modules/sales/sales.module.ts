import { BadRequestException, Body, Controller, Get, HttpException, Module, NotFoundException, Param, Patch, Post, Query, Delete } from '@nestjs/common';
import { Prisma, Stage } from '@prisma/client';
import { z } from 'zod';
import { AuthUser, CurrentUser, Need } from '../../common/auth';
import { AuditService } from '../../common/audit.service';
import { PrismaService } from '../../common/prisma.service';
import { parse, parsePatch, uuid } from '../../common/zod';
import { CompaniesService } from '../search/companies.service';

export const STAGES: Stage[] = ['NEW_LEAD', 'IN_ANALYSIS', 'QUALIFIED', 'CONTACTED', 'IN_PROGRESS', 'MEETING_SCHEDULED', 'MEETING_DONE', 'PROPOSAL_SENT', 'NEGOTIATION', 'WON', 'LOST'];
export const STAGE_LABEL: Record<Stage, string> = {
  NEW_LEAD: 'Novo lead', IN_ANALYSIS: 'Em análise', QUALIFIED: 'Qualificado', CONTACTED: 'Contato realizado', IN_PROGRESS: 'Em atendimento',
  MEETING_SCHEDULED: 'Reunião agendada', MEETING_DONE: 'Reunião realizada', PROPOSAL_SENT: 'Proposta enviada', NEGOTIATION: 'Negociação', WON: 'Venda realizada', LOST: 'Oportunidade perdida',
};

/** Regras puras de transição do funil (testáveis sem banco). */
export function checkTransition(
  opp: { stage: Stage; valueCents: number },
  to: Stage,
  ctx: { hasOpenMeeting: boolean; hasDoneMeeting: boolean; lostReason?: string | null; contractedCents?: number | null },
): string | null {
  if (opp.stage === to) return 'A oportunidade já está nesta etapa';
  if (opp.stage === 'WON' || opp.stage === 'LOST') return 'Oportunidade encerrada: use "Reabrir" para movimentá-la';
  if (to === 'MEETING_SCHEDULED' && !ctx.hasOpenMeeting) return 'Agende uma reunião na agenda antes de mover para "Reunião agendada"';
  if (to === 'MEETING_DONE' && !ctx.hasDoneMeeting) return 'Reunião solicitada ou agendada não conta como realizada: registre o comparecimento na agenda';
  if (to === 'PROPOSAL_SENT' && opp.valueCents <= 0) return 'Informe o valor potencial antes de registrar a proposta';
  if (to === 'WON') {
    if (!['PROPOSAL_SENT', 'NEGOTIATION'].includes(opp.stage)) return 'Uma venda só pode ser registrada após proposta enviada ou negociação (proposta não é venda)';
    if (!ctx.contractedCents || ctx.contractedCents <= 0) return 'Informe o valor contratado para registrar a venda';
  }
  if (to === 'LOST' && !ctx.lostReason?.trim()) return 'Informe o motivo da perda';
  return null;
}

const LEAD_STATUS_FOR_STAGE: Partial<Record<Stage, any>> = { IN_ANALYSIS: 'IN_ANALYSIS', QUALIFIED: 'QUALIFIED', CONTACTED: 'CONTACTED', IN_PROGRESS: 'IN_PROGRESS' };

const oppCreate = z.object({
  leadId: uuid, productId: uuid.optional(), ownerId: uuid.optional(), title: z.string().trim().min(2).max(200),
  valueCents: z.number().int().min(0).max(1e11).default(0), expectedCloseAt: z.string().datetime().optional(),
});
const oppPatch = z.object({
  version: z.number().int().min(1),
  title: z.string().trim().min(2).max(200).optional(), valueCents: z.number().int().min(0).max(1e11).optional(),
  ownerId: uuid.nullable().optional(), productId: uuid.nullable().optional(), expectedCloseAt: z.string().datetime().nullable().optional(), nextStepAt: z.string().datetime().nullable().optional(),
});
const oppMove = z.object({
  version: z.number().int().min(1), toStage: z.enum(STAGES as [Stage, ...Stage[]]), lostReason: z.string().trim().max(300).optional(),
  contractedCents: z.number().int().min(0).max(1e11).optional(), note: z.string().trim().max(500).optional(),
});

export function zonedToUtc(local: string, timeZone: string): Date {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/.test(local)) throw new BadRequestException({ code: 'VALIDATION', message: 'Data/hora local inválida' });
  try { new Intl.DateTimeFormat('en-US', { timeZone }); } catch { throw new BadRequestException({ code: 'VALIDATION', message: 'Fuso horário inválido' }); }
  const asUtc = new Date(`${local.length === 16 ? local + ':00' : local}Z`);
  const fmt = new Intl.DateTimeFormat('en-US', { timeZone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' });
  const offsetAt = (d: Date) => {
    const p = Object.fromEntries(fmt.formatToParts(d).map((x) => [x.type, x.value]));
    return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second) - d.getTime();
  };
  let guess = new Date(asUtc.getTime() - offsetAt(asUtc));
  guess = new Date(asUtc.getTime() - offsetAt(guess));
  return guess;
}

const meetingBase = z.object({
  leadId: uuid.optional(), opportunityId: uuid.optional(), ownerId: uuid.optional(), title: z.string().trim().min(2).max(200),
  startsAt: z.string().datetime({ offset: true }).optional(), endsAt: z.string().datetime({ offset: true }).optional(),
  localStart: z.string().optional(), localEnd: z.string().optional(), timezone: z.string().default('America/Sao_Paulo'),
  resource: z.string().trim().max(80).default(''), participants: z.array(z.object({ name: z.string().max(120), email: z.string().max(200).optional() })).max(30).default([]),
  notes: z.string().trim().max(2000).optional(), retroactive: z.boolean().default(false),
});

function resolveRange(d: { startsAt?: string; endsAt?: string; localStart?: string; localEnd?: string; timezone: string }) {
  const start = d.startsAt ? new Date(d.startsAt) : d.localStart ? zonedToUtc(d.localStart, d.timezone) : null;
  const end = d.endsAt ? new Date(d.endsAt) : d.localEnd ? zonedToUtc(d.localEnd, d.timezone) : null;
  if (!start || !end) throw new BadRequestException({ code: 'VALIDATION', message: 'Informe início e término da reunião' });
  if (!(end > start)) throw new BadRequestException({ code: 'VALIDATION', message: 'O término deve ser posterior ao início' });
  if (end.getTime() - start.getTime() > 12 * 3600000) throw new BadRequestException({ code: 'VALIDATION', message: 'Duração máxima de 12 horas' });
  return { start, end };
}

function isSlotConflict(e: any) {
  const msg = String(e?.message ?? '');
  // 23P01 = violação da restrição de exclusão; 40P01/P2034 = deadlock entre reservas simultâneas (a perdedora é abortada pelo banco)
  return e?.code === '23P01' || e?.code === 'P2034' || msg.includes('no_overlap') || msg.includes('23P01') || msg.includes('40P01') || e?.meta?.code === '23P01' || e?.meta?.code === '40P01';
}

const campaignSchema = z.object({
  name: z.string().trim().min(2).max(160), objective: z.string().trim().max(500).nullish(), productId: uuid.nullish(), audience: z.string().trim().max(500).nullish(),
  listId: uuid.nullish(), channel: z.enum(['MANUAL', 'EMAIL', 'WHATSAPP', 'PHONE', 'LINKEDIN']).default('MANUAL'), ownerId: uuid.nullish(),
  budgetCents: z.number().int().min(0).max(1e11).default(0), spentCents: z.number().int().min(0).max(1e11).default(0),
  startsAt: z.string().datetime().nullish(), endsAt: z.string().datetime().nullish(),
});

@Controller()
export class SalesController {
  constructor(private prisma: PrismaService, private audit: AuditService, private companies: CompaniesService) {}

  private async mustOpp(tenantId: string, id: string) {
    parse(uuid, id);
    const o = await this.prisma.opportunity.findFirst({ where: { id, tenantId } });
    if (!o) throw new NotFoundException({ code: 'NOT_FOUND', message: 'Oportunidade não encontrada' });
    return o;
  }
  private async checkRefs(tenantId: string, r: { leadId?: string | null; productId?: string | null; ownerId?: string | null; listId?: string | null }) {
    if (r.leadId && !(await this.prisma.lead.findFirst({ where: { id: r.leadId, tenantId }, select: { id: true } }))) throw new NotFoundException({ code: 'NOT_FOUND', message: 'Lead não encontrado' });
    if (r.productId && !(await this.prisma.product.findFirst({ where: { id: r.productId, tenantId }, select: { id: true } }))) throw new NotFoundException({ code: 'NOT_FOUND', message: 'Produto não encontrado' });
    if (r.ownerId && !(await this.prisma.user.findFirst({ where: { id: r.ownerId, tenantId, active: true }, select: { id: true } }))) throw new BadRequestException({ code: 'INVALID_OWNER', message: 'Responsável inválido para esta empresa' });
    if (r.listId && !(await this.prisma.list.findFirst({ where: { id: r.listId, tenantId }, select: { id: true } }))) throw new NotFoundException({ code: 'NOT_FOUND', message: 'Lista não encontrada' });
  }

  // ── Oportunidades / Funil ──
  @Get('opportunities') @Need('leads:read')
  async opps(@CurrentUser() u: AuthUser, @Query() q: Record<string, string>) {
    const where: Prisma.OpportunityWhereInput = { tenantId: u.tenantId };
    if (q.stage) where.stage = q.stage as Stage;
    if (q.ownerId) where.ownerId = parse(uuid, q.ownerId);
    if (q.productId) where.productId = parse(uuid, q.productId);
    if (q.q) where.title = { contains: q.q, mode: 'insensitive' };
    const items = await this.prisma.opportunity.findMany({ where, orderBy: { updatedAt: 'desc' }, take: 500 });
    const leads = await this.prisma.lead.findMany({ where: { tenantId: u.tenantId, id: { in: [...new Set(items.map((i) => i.leadId))] } }, select: { id: true, score: true, company: { select: { name: true, city: true } } } });
    return { stages: STAGES.map((s) => ({ stage: s, label: STAGE_LABEL[s] })), items: items.map((o) => ({ ...o, lead: leads.find((l) => l.id === o.leadId) ?? null })) };
  }

  @Post('opportunities') @Need('funnel:write')
  async createOpp(@CurrentUser() u: AuthUser, @Body() b: unknown) {
    const d = parse(oppCreate, b);
    await this.checkRefs(u.tenantId, d);
    const lead = await this.prisma.lead.findFirstOrThrow({ where: { id: d.leadId, tenantId: u.tenantId } });
    if (lead.blocked) throw new HttpException({ code: 'SUPPRESSED', message: 'Lead bloqueado: não é possível criar oportunidade' }, 422);
    const o = await this.prisma.$transaction(async (tx) => {
      const opp = await tx.opportunity.create({ data: { tenantId: u.tenantId, leadId: d.leadId, productId: d.productId, ownerId: d.ownerId ?? lead.ownerId ?? u.id, title: d.title, valueCents: d.valueCents, expectedCloseAt: d.expectedCloseAt ? new Date(d.expectedCloseAt) : null } });
      await tx.opportunityHistory.create({ data: { tenantId: u.tenantId, opportunityId: opp.id, toStage: 'NEW_LEAD', userId: u.id, note: 'Oportunidade criada' } });
      await tx.activity.create({ data: { tenantId: u.tenantId, leadId: d.leadId, opportunityId: opp.id, userId: u.id, type: 'SYSTEM', content: `Oportunidade criada: ${d.title}` } });
      return opp;
    });
    await this.audit.log({ tenantId: u.tenantId, userId: u.id, action: 'opportunity.create', entity: 'Opportunity', entityId: o.id });
    return o;
  }

  @Get('opportunities/:id') @Need('leads:read')
  async oneOpp(@CurrentUser() u: AuthUser, @Param('id') id: string) {
    const o = await this.mustOpp(u.tenantId, id);
    const [history, activities, meetings, lead] = await Promise.all([
      this.prisma.opportunityHistory.findMany({ where: { tenantId: u.tenantId, opportunityId: id }, orderBy: { createdAt: 'desc' } }),
      this.prisma.activity.findMany({ where: { tenantId: u.tenantId, opportunityId: id }, orderBy: { createdAt: 'desc' }, take: 50 }),
      this.prisma.meeting.findMany({ where: { tenantId: u.tenantId, OR: [{ opportunityId: id }, { leadId: o.leadId }] }, orderBy: { startsAt: 'desc' } }),
      this.prisma.lead.findFirst({ where: { id: o.leadId, tenantId: u.tenantId }, include: { company: true } }),
    ]);
    return { ...o, history, activities, meetings, lead };
  }

  @Patch('opportunities/:id') @Need('funnel:write')
  async patchOpp(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() b: unknown) {
    const cur = await this.mustOpp(u.tenantId, id);
    const { version, ...d } = parse(oppPatch, b);
    await this.checkRefs(u.tenantId, d);
    const r = await this.prisma.opportunity.updateMany({
      where: { id, tenantId: u.tenantId, version },
      data: {
        title: d.title, valueCents: d.valueCents, ownerId: d.ownerId, productId: d.productId, version: { increment: 1 },
        expectedCloseAt: d.expectedCloseAt ? new Date(d.expectedCloseAt) : d.expectedCloseAt === null ? null : undefined,
        nextStepAt: d.nextStepAt ? new Date(d.nextStepAt) : d.nextStepAt === null ? null : undefined,
      },
    });
    if (!r.count) throw new HttpException({ code: 'VERSION_CONFLICT', message: 'Esta oportunidade foi alterada por outro usuário. Atualize e tente novamente.', details: { current: await this.prisma.opportunity.findUnique({ where: { id } }) } }, 409);
    if (d.ownerId !== undefined && d.ownerId !== cur.ownerId) {
      await this.prisma.activity.create({ data: { tenantId: u.tenantId, leadId: cur.leadId, opportunityId: id, userId: u.id, type: 'SYSTEM', content: 'Responsável da oportunidade alterado' } });
    }
    return this.prisma.opportunity.findUniqueOrThrow({ where: { id } });
  }

  @Post('opportunities/:id/move') @Need('funnel:write')
  async move(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() b: unknown) {
    const opp = await this.mustOpp(u.tenantId, id);
    const d = parse(oppMove, b);
    if (opp.version !== d.version) throw new HttpException({ code: 'VERSION_CONFLICT', message: 'Esta oportunidade foi alterada por outro usuário. Atualize e tente novamente.', details: { current: opp } }, 409);
    const meetings = await this.prisma.meeting.findMany({ where: { tenantId: u.tenantId, OR: [{ opportunityId: id }, { leadId: opp.leadId }] }, select: { status: true } });
    const err = checkTransition(opp, d.toStage, {
      hasOpenMeeting: meetings.some((m) => ['SCHEDULED', 'CONFIRMED'].includes(m.status)), hasDoneMeeting: meetings.some((m) => m.status === 'DONE'),
      lostReason: d.lostReason, contractedCents: d.contractedCents,
    });
    if (err) throw new HttpException({ code: 'INVALID_TRANSITION', message: err }, 422);
    const closing = d.toStage === 'WON' || d.toStage === 'LOST';
    const r = await this.prisma.opportunity.updateMany({
      where: { id, tenantId: u.tenantId, version: d.version },
      data: { stage: d.toStage, version: { increment: 1 }, lostReason: d.toStage === 'LOST' ? d.lostReason : null, contractedCents: d.toStage === 'WON' ? d.contractedCents : undefined, closedAt: closing ? new Date() : null },
    });
    if (!r.count) throw new HttpException({ code: 'VERSION_CONFLICT', message: 'Esta oportunidade foi alterada por outro usuário. Atualize e tente novamente.', details: { current: await this.prisma.opportunity.findUnique({ where: { id } }) } }, 409);
    await this.prisma.$transaction([
      this.prisma.opportunityHistory.create({ data: { tenantId: u.tenantId, opportunityId: id, fromStage: opp.stage, toStage: d.toStage, userId: u.id, note: d.note ?? d.lostReason ?? null } }),
      this.prisma.activity.create({ data: { tenantId: u.tenantId, leadId: opp.leadId, opportunityId: id, userId: u.id, type: 'STAGE_CHANGE', content: `${STAGE_LABEL[opp.stage]} → ${STAGE_LABEL[d.toStage]}${d.note ? ` (${d.note})` : ''}` } }),
      ...(LEAD_STATUS_FOR_STAGE[d.toStage] ? [this.prisma.lead.updateMany({ where: { id: opp.leadId, tenantId: u.tenantId, blocked: false }, data: { status: LEAD_STATUS_FOR_STAGE[d.toStage] } })] : []),
    ]);
    await this.audit.log({ tenantId: u.tenantId, userId: u.id, action: 'opportunity.move', entity: 'Opportunity', entityId: id, meta: { from: opp.stage, to: d.toStage } });
    return this.prisma.opportunity.findUniqueOrThrow({ where: { id } });
  }

  @Post('opportunities/:id/reopen') @Need('leads:assign')
  async reopen(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() b: unknown) {
    const opp = await this.mustOpp(u.tenantId, id);
    const d = parse(z.object({ version: z.number().int(), toStage: z.enum(['QUALIFIED', 'IN_PROGRESS', 'NEGOTIATION']).default('IN_PROGRESS') }), b);
    if (!['WON', 'LOST'].includes(opp.stage)) throw new HttpException({ code: 'INVALID_TRANSITION', message: 'Somente oportunidades encerradas podem ser reabertas' }, 422);
    const r = await this.prisma.opportunity.updateMany({ where: { id, tenantId: u.tenantId, version: d.version }, data: { stage: d.toStage, closedAt: null, lostReason: null, contractedCents: 0, version: { increment: 1 } } });
    if (!r.count) throw new HttpException({ code: 'VERSION_CONFLICT', message: 'Esta oportunidade foi alterada por outro usuário.' }, 409);
    await this.prisma.opportunityHistory.create({ data: { tenantId: u.tenantId, opportunityId: id, fromStage: opp.stage, toStage: d.toStage, userId: u.id, note: 'Reaberta' } });
    await this.audit.log({ tenantId: u.tenantId, userId: u.id, action: 'opportunity.reopen', entity: 'Opportunity', entityId: id });
    return this.prisma.opportunity.findUniqueOrThrow({ where: { id } });
  }

  // ── Agenda ──
  @Get('meetings') @Need('leads:read')
  async meetings(@CurrentUser() u: AuthUser, @Query() q: Record<string, string>) {
    const where: Prisma.MeetingWhereInput = { tenantId: u.tenantId };
    if (q.from || q.to) where.startsAt = { ...(q.from ? { gte: new Date(q.from) } : {}), ...(q.to ? { lt: new Date(q.to) } : {}) };
    if (q.ownerId) where.ownerId = parse(uuid, q.ownerId);
    if (q.leadId) where.leadId = parse(uuid, q.leadId);
    if (q.status) where.status = q.status as any;
    const items = await this.prisma.meeting.findMany({ where, orderBy: { startsAt: 'asc' }, take: 500 });
    const leads = await this.prisma.lead.findMany({ where: { tenantId: u.tenantId, id: { in: items.map((i) => i.leadId).filter(Boolean) as string[] } }, select: { id: true, company: { select: { name: true } } } });
    return items.map((m) => ({ ...m, leadName: leads.find((l) => l.id === m.leadId)?.company.name ?? null }));
  }

  @Post('meetings') @Need('agenda:write')
  async createMeeting(@CurrentUser() u: AuthUser, @Body() b: unknown) {
    const d = parse(meetingBase, b);
    const { start, end } = resolveRange(d);
    const ownerId = d.ownerId ?? u.id;
    await this.checkRefs(u.tenantId, { leadId: d.leadId, ownerId });
    if (d.opportunityId) await this.mustOpp(u.tenantId, d.opportunityId);
    if (start.getTime() < Date.now() - 60000) {
      if (!(d.retroactive && ['COMPANY_ADMIN', 'SALES_MANAGER', 'SUPER_ADMIN'].includes(u.role))) {
        throw new HttpException({ code: 'PAST_DATE', message: 'Não é possível agendar no passado. Registro retroativo exige perfil de gestor.' }, 422);
      }
    }
    if (d.leadId) {
      const lead = await this.prisma.lead.findFirstOrThrow({ where: { id: d.leadId, tenantId: u.tenantId } });
      if (lead.blocked) throw new HttpException({ code: 'SUPPRESSED', message: 'Lead bloqueado: não é possível agendar' }, 422);
    }
    try {
      const m = await this.prisma.meeting.create({
        data: { tenantId: u.tenantId, leadId: d.leadId, opportunityId: d.opportunityId, ownerId, title: d.title, startsAt: start, endsAt: end, timezone: d.timezone, resource: d.resource, participants: d.participants, notes: d.notes },
      });
      if (d.leadId) await this.prisma.activity.create({ data: { tenantId: u.tenantId, leadId: d.leadId, userId: u.id, type: 'SYSTEM', content: `Reunião agendada: ${d.title}` } });
      await this.audit.log({ tenantId: u.tenantId, userId: u.id, action: 'meeting.create', entity: 'Meeting', entityId: m.id });
      return m;
    } catch (e: any) {
      if (isSlotConflict(e)) throw new HttpException({ code: 'SLOT_CONFLICT', message: 'Horário indisponível: já existe reunião para este responsável ou recurso no período.' }, 409);
      throw e;
    }
  }

  @Patch('meetings/:id') @Need('agenda:write')
  async patchMeeting(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() b: unknown) {
    parse(uuid, id);
    const cur = await this.prisma.meeting.findFirst({ where: { id, tenantId: u.tenantId } });
    if (!cur) throw new NotFoundException({ code: 'NOT_FOUND', message: 'Reunião não encontrada' });
    if (!['SCHEDULED', 'CONFIRMED'].includes(cur.status)) throw new HttpException({ code: 'INVALID_TRANSITION', message: 'Reuniões encerradas ou canceladas não podem ser alteradas' }, 422);
    const d = parsePatch(meetingBase, b);
    const timeChange = d.startsAt || d.endsAt || d.localStart || d.localEnd;
    const range = timeChange ? resolveRange({ startsAt: d.startsAt ?? (d.localStart ? undefined : cur.startsAt.toISOString()), endsAt: d.endsAt ?? (d.localEnd ? undefined : cur.endsAt.toISOString()), localStart: d.localStart, localEnd: d.localEnd, timezone: d.timezone ?? cur.timezone }) : null;
    if (d.localStart && !d.localEnd && range) { /* mantém a duração quando só o início muda */ }
    if (d.ownerId) await this.checkRefs(u.tenantId, { ownerId: d.ownerId });
    try {
      const m = await this.prisma.meeting.update({
        where: { id },
        data: { title: d.title, ownerId: d.ownerId, resource: d.resource, notes: d.notes, participants: d.participants, timezone: d.timezone, ...(range ? { startsAt: range.start, endsAt: range.end } : {}), ...(range || d.ownerId ? { status: 'SCHEDULED' } : {}) },
      });
      await this.audit.log({ tenantId: u.tenantId, userId: u.id, action: range ? 'meeting.reschedule' : 'meeting.update', entity: 'Meeting', entityId: id });
      return m;
    } catch (e: any) {
      if (isSlotConflict(e)) throw new HttpException({ code: 'SLOT_CONFLICT', message: 'Horário indisponível: já existe reunião para este responsável ou recurso no período.' }, 409);
      throw e;
    }
  }

  @Post('meetings/:id/status') @Need('agenda:write')
  async meetingStatus(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() b: unknown) {
    parse(uuid, id);
    const { status } = parse(z.object({ status: z.enum(['CONFIRMED', 'DONE', 'NO_SHOW', 'CANCELED']) }), b);
    const cur = await this.prisma.meeting.findFirst({ where: { id, tenantId: u.tenantId } });
    if (!cur) throw new NotFoundException({ code: 'NOT_FOUND', message: 'Reunião não encontrada' });
    if (!['SCHEDULED', 'CONFIRMED'].includes(cur.status)) throw new HttpException({ code: 'INVALID_TRANSITION', message: 'Esta reunião já foi encerrada ou cancelada' }, 422);
    if ((status === 'DONE' || status === 'NO_SHOW') && cur.startsAt.getTime() > Date.now()) throw new HttpException({ code: 'FUTURE_MEETING', message: 'Comparecimento/ausência só pode ser registrado após o início da reunião' }, 422);
    const m = await this.prisma.meeting.update({ where: { id }, data: { status } });
    if (cur.leadId) {
      const label = { CONFIRMED: 'confirmada', DONE: 'realizada (comparecimento registrado)', NO_SHOW: 'não realizada (ausência registrada)', CANCELED: 'cancelada' }[status];
      await this.prisma.activity.create({ data: { tenantId: u.tenantId, leadId: cur.leadId, userId: u.id, type: 'MEETING', content: `Reunião "${cur.title}" ${label}`, doneAt: status === 'DONE' ? new Date() : null } });
      if (status === 'DONE') await this.prisma.lead.updateMany({ where: { id: cur.leadId, tenantId: u.tenantId }, data: { lastContactAt: new Date() } });
    }
    await this.audit.log({ tenantId: u.tenantId, userId: u.id, action: `meeting.${status.toLowerCase()}`, entity: 'Meeting', entityId: id });
    return m;
  }

  // ── Campanhas ──
  @Get('campaigns') @Need('leads:read')
  async campaigns(@CurrentUser() u: AuthUser) {
    const cs = await this.prisma.campaign.findMany({ where: { tenantId: u.tenantId }, orderBy: { createdAt: 'desc' } });
    const counts = await this.prisma.campaignLead.groupBy({ by: ['campaignId', 'status'], where: { tenantId: u.tenantId }, _count: true });
    return cs.map((c) => ({ ...c, results: this.results(counts.filter((x) => x.campaignId === c.id)) }));
  }

  private results(rows: { status: string; _count: number }[]) {
    const n = (s: string) => rows.find((r) => r.status === s)?._count ?? 0;
    const total = rows.reduce((a, r) => a + r._count, 0);
    return { total, pending: n('PENDING'), approved: n('APPROVED'), contacted: n('CONTACTED'), replied: n('REPLIED'), positive: n('POSITIVE'), suppressed: n('SUPPRESSED') };
  }

  @Post('campaigns') @Need('campaigns:write')
  async createCampaign(@CurrentUser() u: AuthUser, @Body() b: unknown) {
    const d = parse(campaignSchema, b);
    await this.checkRefs(u.tenantId, d);
    if (d.startsAt && d.endsAt && new Date(d.endsAt) < new Date(d.startsAt)) throw new BadRequestException({ code: 'VALIDATION', message: 'A data de encerramento deve ser posterior ao início' });
    const c = await this.prisma.campaign.create({ data: { tenantId: u.tenantId, ...d, startsAt: d.startsAt ? new Date(d.startsAt) : null, endsAt: d.endsAt ? new Date(d.endsAt) : null } });
    if (d.listId) await this.addLeads(u.tenantId, c.id, (await this.prisma.listLead.findMany({ where: { tenantId: u.tenantId, listId: d.listId } })).map((x) => x.leadId));
    return c;
  }

  private async mustCampaign(tenantId: string, id: string) {
    parse(uuid, id);
    const c = await this.prisma.campaign.findFirst({ where: { id, tenantId } });
    if (!c) throw new NotFoundException({ code: 'NOT_FOUND', message: 'Campanha não encontrada' });
    return c;
  }

  private async addLeads(tenantId: string, campaignId: string, leadIds: string[]) {
    const leads = await this.prisma.lead.findMany({ where: { tenantId, id: { in: leadIds } }, include: { company: true } });
    const supp = await this.companies.suppressedSet(tenantId, leads.map((l) => l.company));
    const ok = leads.filter((l) => !l.blocked && !this.companies.isSuppressed(supp, l.company));
    const r = await this.prisma.campaignLead.createMany({ data: ok.map((l) => ({ campaignId, leadId: l.id, tenantId })), skipDuplicates: true });
    return { added: r.count, rejectedSuppressed: leads.length - ok.length };
  }

  @Get('campaigns/:id') @Need('leads:read')
  async oneCampaign(@CurrentUser() u: AuthUser, @Param('id') id: string) {
    const c = await this.mustCampaign(u.tenantId, id);
    const items = await this.prisma.campaignLead.findMany({ where: { campaignId: id, tenantId: u.tenantId } });
    const leads = await this.prisma.lead.findMany({ where: { tenantId: u.tenantId, id: { in: items.map((i) => i.leadId) } }, select: { id: true, score: true, blocked: true, company: { select: { name: true, city: true } } } });
    const approaches = await this.prisma.approach.findMany({ where: { tenantId: u.tenantId, leadId: { in: items.map((i) => i.leadId) }, status: 'APPROVED' }, select: { leadId: true } });
    const groups = new Map<string, number>();
    for (const i of items) groups.set(i.status, (groups.get(i.status) ?? 0) + 1);
    return {
      ...c, results: this.results([...groups.entries()].map(([status, _count]) => ({ status, _count }))),
      leads: items.map((i) => ({ ...i, lead: leads.find((l) => l.id === i.leadId) ?? null, hasApprovedApproach: approaches.some((a) => a.leadId === i.leadId) })),
    };
  }

  @Patch('campaigns/:id') @Need('campaigns:write')
  async patchCampaign(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() b: unknown) {
    const cur = await this.mustCampaign(u.tenantId, id);
    if (cur.status === 'FINISHED') throw new HttpException({ code: 'INVALID_TRANSITION', message: 'Campanha finalizada não pode ser editada' }, 422);
    const d = parsePatch(campaignSchema, b);
    await this.checkRefs(u.tenantId, d);
    return this.prisma.campaign.update({
      where: { id },
      data: { ...d, startsAt: d.startsAt ? new Date(d.startsAt) : d.startsAt === null ? null : undefined, endsAt: d.endsAt ? new Date(d.endsAt) : d.endsAt === null ? null : undefined },
    });
  }

  @Post('campaigns/:id/status') @Need('campaigns:write')
  async campaignStatus(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() b: unknown) {
    const c = await this.mustCampaign(u.tenantId, id);
    const { status } = parse(z.object({ status: z.enum(['ACTIVE', 'PAUSED', 'FINISHED']) }), b);
    const allowed: Record<string, string[]> = { DRAFT: ['ACTIVE'], ACTIVE: ['PAUSED', 'FINISHED'], PAUSED: ['ACTIVE', 'FINISHED'], FINISHED: [] };
    if (!allowed[c.status].includes(status)) throw new HttpException({ code: 'INVALID_TRANSITION', message: `Não é possível ir de ${c.status} para ${status}` }, 422);
    if (status === 'ACTIVE' && c.status === 'DRAFT' && !(await this.prisma.campaignLead.count({ where: { campaignId: id, tenantId: u.tenantId } }))) {
      throw new HttpException({ code: 'INVALID_TRANSITION', message: 'Adicione ao menos um lead antes de ativar a campanha' }, 422);
    }
    await this.audit.log({ tenantId: u.tenantId, userId: u.id, action: `campaign.${status.toLowerCase()}`, entity: 'Campaign', entityId: id });
    return this.prisma.campaign.update({ where: { id }, data: { status } });
  }

  @Post('campaigns/:id/leads') @Need('campaigns:write')
  async campaignAddLeads(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() b: unknown) {
    const c = await this.mustCampaign(u.tenantId, id);
    if (c.status === 'FINISHED') throw new HttpException({ code: 'INVALID_TRANSITION', message: 'Campanha finalizada' }, 422);
    const d = parse(z.object({ leadIds: z.array(uuid).max(1000).optional(), listId: uuid.optional() }), b);
    let ids = d.leadIds ?? [];
    if (d.listId) ids = [...ids, ...(await this.prisma.listLead.findMany({ where: { tenantId: u.tenantId, listId: d.listId } })).map((x) => x.leadId)];
    if (!ids.length) throw new BadRequestException({ code: 'VALIDATION', message: 'Informe leads ou uma lista' });
    return this.addLeads(u.tenantId, id, ids);
  }

  @Delete('campaigns/:id/leads/:leadId') @Need('campaigns:write')
  async campaignRemoveLead(@CurrentUser() u: AuthUser, @Param('id') id: string, @Param('leadId') leadId: string) {
    await this.mustCampaign(u.tenantId, id);
    parse(uuid, leadId);
    const r = await this.prisma.campaignLead.deleteMany({ where: { campaignId: id, leadId, tenantId: u.tenantId } });
    return { removed: r.count };
  }

  /** Aprovação humana do lead na campanha: exige abordagem aprovada. Nenhum envio é realizado pelo sistema. */
  @Post('campaigns/:id/leads/:leadId/approve') @Need('campaigns:write')
  async campaignApprove(@CurrentUser() u: AuthUser, @Param('id') id: string, @Param('leadId') leadId: string) {
    const c = await this.mustCampaign(u.tenantId, id);
    parse(uuid, leadId);
    if (c.status !== 'ACTIVE') throw new HttpException({ code: 'INVALID_TRANSITION', message: 'A campanha precisa estar ativa' }, 422);
    const cl = await this.prisma.campaignLead.findFirst({ where: { campaignId: id, leadId, tenantId: u.tenantId } });
    if (!cl) throw new NotFoundException({ code: 'NOT_FOUND', message: 'Lead não faz parte da campanha' });
    if (cl.status === 'SUPPRESSED') throw new HttpException({ code: 'SUPPRESSED', message: 'Contato suprimido: não pode ser aprovado para contato' }, 422);
    if (!(await this.prisma.approach.count({ where: { tenantId: u.tenantId, leadId, status: 'APPROVED' } }))) throw new HttpException({ code: 'REVIEW_REQUIRED', message: 'Aprove uma abordagem (revisão humana) antes de liberar o contato' }, 422);
    return this.prisma.campaignLead.update({ where: { campaignId_leadId: { campaignId: id, leadId } }, data: { status: 'APPROVED' } });
  }
}

@Module({ controllers: [SalesController], providers: [CompaniesService] })
export class SalesModule {}
