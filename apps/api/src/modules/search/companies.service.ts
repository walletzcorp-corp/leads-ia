import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { PrismaService } from '../../common/prisma.service';
import { dedupeKey, domainOf, norm, normalizePhone, onlyDigits } from '../../domain/utils';
import { CompanyDraft } from './connectors';

const bool = z.union([z.boolean(), z.enum(['true', 'false']).transform((v) => v === 'true')]);

export const filtersSchema = z.object({
  q: z.string().trim().max(200).optional(),
  cnpj: z.string().trim().max(20).optional(),
  cnae: z.string().trim().max(20).optional(),
  segment: z.string().trim().max(120).optional(),
  country: z.string().trim().max(2).optional(),
  state: z.string().trim().max(2).optional(),
  city: z.string().trim().max(120).optional(),
  neighborhood: z.string().trim().max(120).optional(),
  zip: z.string().trim().max(10).optional(),
  size: z.string().trim().max(20).optional(),
  registrationStatus: z.string().trim().max(60).optional(),
  openedFrom: z.string().optional(),
  openedTo: z.string().optional(),
  capitalMin: z.coerce.number().optional(),
  capitalMax: z.coerce.number().optional(),
  employeesMin: z.coerce.number().int().optional(),
  employeesMax: z.coerce.number().int().optional(),
  websiteStatus: z.enum(['UNKNOWN', 'FOUND', 'NOT_IDENTIFIED']).optional(),
  hasSocial: bool.optional(),
  hasChannel: bool.optional(),
  newlyOpened: bool.optional(),
  notWorked: bool.optional(),
  noRecentContact: bool.optional(),
  lowDigital: bool.optional(),
  automationPotential: bool.optional(),
  source: z.string().max(30).optional(),
  radius: z
    .object({
      lat: z.coerce.number().min(-90).max(90),
      lng: z.coerce.number().min(-180).max(180),
      km: z.coerce.number().min(0.1).max(500),
    })
    .optional(),
});
export type Filters = z.infer<typeof filtersSchema>;

export const searchQuerySchema = z.object({
  filters: filtersSchema.default({}),
  sort: z.enum(['name', 'city', 'createdAt', 'openedAt', 'score']).default('name'),
  order: z.enum(['asc', 'desc']).default('asc'),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(200).default(25),
});

type Contactable = { phone?: string | null; email?: string | null; cnpj?: string | null; website?: string | null };

export function suppressionKeys(c: Contactable) {
  const keys: { kind: 'PHONE' | 'EMAIL' | 'CNPJ' | 'DOMAIN'; value: string }[] = [];
  const p = normalizePhone(c.phone);
  if (p) keys.push({ kind: 'PHONE', value: p });
  if (c.email) keys.push({ kind: 'EMAIL', value: c.email.toLowerCase() });
  const cn = onlyDigits(c.cnpj);
  if (cn.length === 14) keys.push({ kind: 'CNPJ', value: cn });
  const d = domainOf(c.website);
  if (d) keys.push({ kind: 'DOMAIN', value: d });
  return keys;
}

@Injectable()
export class CompaniesService {
  constructor(private prisma: PrismaService) {}

  async suppressedSet(tenantId: string, companies: Contactable[]) {
    const keys = companies.flatMap(suppressionKeys);
    if (!keys.length) return new Set<string>();
    const uniq = [...new Map(keys.map((k) => [`${k.kind}:${k.value}`, k])).values()];
    // Em blocos: lotes grandes (10 mil linhas) estourariam o limite de parâmetros do PostgreSQL numa única consulta.
    const found = new Set<string>();
    for (let i = 0; i < uniq.length; i += 500) {
      const rows = await this.prisma.suppression.findMany({
        where: { tenantId, OR: uniq.slice(i, i + 500).map((k) => ({ kind: k.kind, value: k.value })) },
      });
      for (const r of rows) found.add(`${r.kind}:${r.value}`);
    }
    return found;
  }

  isSuppressed(set: Set<string>, c: Contactable) {
    return suppressionKeys(c).some((k) => set.has(`${k.kind}:${k.value}`));
  }

  /** Grava (ou mescla) uma empresa descoberta. Nunca sobrescreve dado existente com vazio. */
  async upsert(tenantId: string, d: CompanyDraft, opts: { authoritative?: boolean } = {}) {
    const key = dedupeKey(d);
    const data: Prisma.CompanyUncheckedCreateInput = {
      tenantId,
      name: d.name.trim(),
      tradeName: d.tradeName ?? null,
      cnpj: d.cnpj ? onlyDigits(d.cnpj) : null,
      cnae: d.cnae ?? null,
      cnaeDescription: d.cnaeDescription ?? null,
      segment: d.segment ?? null,
      state: d.state?.toUpperCase() ?? null,
      city: d.city ?? null,
      neighborhood: d.neighborhood ?? null,
      zip: d.zip ?? null,
      street: d.street ?? null,
      lat: d.lat ?? null,
      lng: d.lng ?? null,
      size: d.size ?? null,
      openedAt: d.openedAt ?? null,
      registrationStatus: d.registrationStatus ?? null,
      capital: d.capital ?? null,
      website: d.website ?? null,
      websiteStatus: d.websiteStatus ?? 'UNKNOWN',
      social: d.social ?? {},
      phone: d.phone ?? null,
      email: d.email ?? null,
      source: d.source,
      sourceRef: d.sourceRef ?? null,
      sourceUrl: d.sourceUrl ?? null,
      sourceLicense: d.sourceLicense ?? null,
      dedupeKey: key,
    };
    let existing = await this.prisma.company.findUnique({ where: { tenantId_dedupeKey: { tenantId, dedupeKey: key } } });
    if (!existing && d.phone) {
      const byPhone = await this.prisma.company.findFirst({ where: { tenantId, phone: d.phone } });
      if (byPhone && norm(byPhone.name) === norm(d.name)) existing = byPhone;
    }
    if (!existing) {
      try {
        return { company: await this.prisma.company.create({ data }), created: true };
      } catch (e: any) {
        if (e.code !== 'P2002') throw e; // corrida: outro processo criou a mesma empresa
        existing = await this.prisma.company.findUniqueOrThrow({ where: { tenantId_dedupeKey: { tenantId, dedupeKey: key } } });
      }
    }
    const patch: Record<string, unknown> = { fetchedAt: new Date() };
    // Fonte oficial (Receita Federal): campos cadastrais oficiais prevalecem; contatos informados pelo usuário são preservados.
    const REGISTRY = ['name', 'tradeName', 'cnpj', 'cnae', 'cnaeDescription', 'state', 'city', 'neighborhood', 'zip', 'street', 'size', 'openedAt', 'registrationStatus', 'capital'];
    if (opts.authoritative) Object.assign(patch, { source: d.source, sourceRef: d.sourceRef ?? null, sourceUrl: d.sourceUrl ?? null, sourceLicense: d.sourceLicense ?? null });
    for (const [k, v] of Object.entries(data)) {
      if (['tenantId', 'dedupeKey', 'source', 'sourceRef', 'sourceUrl', 'sourceLicense'].includes(k)) continue;
      if (opts.authoritative && REGISTRY.includes(k) && v !== null && v !== undefined && v !== '') { patch[k] = v; continue; }
      const cur = (existing as any)[k];
      const empty =
        cur === null || cur === undefined || cur === '' ||
        (k === 'websiteStatus' && cur === 'UNKNOWN') ||
        (k === 'social' && Object.keys(cur ?? {}).length === 0);
      if (empty && v !== null && v !== undefined && v !== '' && !(k === 'websiteStatus' && v === 'UNKNOWN')) patch[k] = v;
    }
    if (d.cnpj && existing.dedupeKey.startsWith('name:')) patch.dedupeKey = key; // promove a chave quando o CNPJ chega
    const updated = await this.prisma.company.update({ where: { id: existing.id }, data: patch as any });
    return { company: updated, created: false };
  }

  buildWhere(tenantId: string, f: Filters): Prisma.CompanyWhereInput {
    const and: Prisma.CompanyWhereInput[] = [{ tenantId }];
    const ci = (field: string, v: string) => ({ [field]: { contains: v, mode: 'insensitive' } }) as Prisma.CompanyWhereInput;
    if (f.q) {
      const digits = onlyDigits(f.q);
      and.push({ OR: [ci('name', f.q), ci('tradeName', f.q), ...(digits.length >= 4 ? [{ cnpj: { contains: digits } }] : [])] });
    }
    if (f.cnpj) and.push({ cnpj: { contains: onlyDigits(f.cnpj) } });
    if (f.cnae) and.push({ cnae: { startsWith: onlyDigits(f.cnae) } });
    if (f.segment) and.push({ OR: [ci('segment', f.segment), ci('cnaeDescription', f.segment)] });
    if (f.country) and.push({ country: f.country.toUpperCase() });
    if (f.state) and.push({ state: f.state.toUpperCase() });
    if (f.city) and.push(ci('city', f.city));
    if (f.neighborhood) and.push(ci('neighborhood', f.neighborhood));
    if (f.zip) and.push({ zip: { startsWith: onlyDigits(f.zip) } });
    if (f.size) and.push({ size: f.size.toUpperCase() });
    if (f.registrationStatus) and.push(ci('registrationStatus', f.registrationStatus));
    if (f.openedFrom) and.push({ openedAt: { gte: new Date(f.openedFrom) } });
    if (f.openedTo) and.push({ openedAt: { lte: new Date(f.openedTo) } });
    if (f.capitalMin !== undefined) and.push({ capital: { gte: f.capitalMin } });
    if (f.capitalMax !== undefined) and.push({ capital: { lte: f.capitalMax } });
    if (f.employeesMin !== undefined) and.push({ employees: { gte: f.employeesMin } });
    if (f.employeesMax !== undefined) and.push({ employees: { lte: f.employeesMax } });
    if (f.websiteStatus) and.push({ websiteStatus: f.websiteStatus });
    if (f.source) and.push({ source: f.source });
    if (f.hasSocial === true) and.push({ NOT: { social: { equals: {} } } });
    if (f.hasSocial === false) and.push({ social: { equals: {} } });
    if (f.hasChannel === true) and.push({ OR: [{ phone: { not: null } }, { email: { not: null } }] });
    if (f.hasChannel === false) and.push({ phone: null, email: null });
    if (f.newlyOpened) {
      const d = new Date();
      d.setMonth(d.getMonth() - 24);
      and.push({ openedAt: { gte: d } });
    }
    if (f.notWorked) and.push({ OR: [{ lead: null }, { lead: { status: 'NEW', lastContactAt: null } }] });
    if (f.noRecentContact) {
      const d = new Date(Date.now() - 30 * 86400000);
      and.push({ OR: [{ lead: null }, { lead: { lastContactAt: null } }, { lead: { lastContactAt: { lt: d } } }] });
    }
    if (f.lowDigital) and.push({ signals: { array_contains: [{ key: 'low_digital_activity' }] } });
    if (f.automationPotential) and.push({ signals: { array_contains: [{ key: 'automation_potential' }] } });
    return { AND: and };
  }

  async radiusIds(tenantId: string, r: { lat: number; lng: number; km: number }) {
    const rows = await this.prisma.$queryRaw<{ id: string }[]>`
      SELECT id FROM "Company" WHERE "tenantId" = ${tenantId}::uuid AND lat IS NOT NULL AND lng IS NOT NULL
      AND 6371 * 2 * asin(sqrt(power(sin(radians(lat - ${r.lat}) / 2), 2) + cos(radians(${r.lat})) * cos(radians(lat)) * power(sin(radians(lng - ${r.lng}) / 2), 2))) <= ${r.km}`;
    return rows.map((x) => x.id);
  }

  async search(tenantId: string, q: z.infer<typeof searchQuerySchema>) {
    const where = this.buildWhere(tenantId, q.filters);
    if (q.filters.radius) (where.AND as Prisma.CompanyWhereInput[]).push({ id: { in: await this.radiusIds(tenantId, q.filters.radius) } });
    const orderBy: Prisma.CompanyOrderByWithRelationInput =
      q.sort === 'score' ? { lead: { score: { sort: q.order, nulls: 'last' } } } : { [q.sort]: q.order };
    const [total, items] = await Promise.all([
      this.prisma.company.count({ where }),
      this.prisma.company.findMany({
        where,
        orderBy: [orderBy, { id: 'asc' }],
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
        include: { lead: { select: { id: true, status: true, score: true, blocked: true, ownerId: true } } },
      }),
    ]);
    const supp = await this.suppressedSet(tenantId, items);
    return {
      total,
      page: q.page,
      pageSize: q.pageSize,
      pages: Math.max(1, Math.ceil(total / q.pageSize)),
      items: items.map((c) => ({ ...c, suppressed: this.isSuppressed(supp, c) })),
    };
  }
}
