/**
 * Lead Score (0–100) — aderência comercial, NÃO probabilidade de venda.
 * Função pura e determinística: dado ausente nunca gera pontuação positiva.
 */
export type ScoreWeights = {
  segment: number;
  region: number;
  size: number;
  need: number;
  channel: number;
  signals: number;
};

export const DEFAULT_WEIGHTS: ScoreWeights = { segment: 25, region: 10, size: 10, need: 30, channel: 10, signals: 15 };

export type Band = 'MAX_PRIORITY' | 'HIGH' | 'MEDIUM' | 'LOW' | 'POOR';

export const BAND_LABEL: Record<Band, string> = {
  MAX_PRIORITY: 'Prioridade máxima',
  HIGH: 'Alta aderência',
  MEDIUM: 'Média aderência',
  LOW: 'Baixa aderência',
  POOR: 'Pouca aderência',
};

export function classify(score: number): Band {
  if (score >= 90) return 'MAX_PRIORITY';
  if (score >= 75) return 'HIGH';
  if (score >= 60) return 'MEDIUM';
  if (score >= 40) return 'LOW';
  return 'POOR';
}

export function validateWeights(w: ScoreWeights): string | null {
  const keys = Object.keys(DEFAULT_WEIGHTS) as (keyof ScoreWeights)[];
  for (const k of keys) {
    if (typeof w[k] !== 'number' || !Number.isFinite(w[k]) || w[k] < 0 || w[k] > 100) return `Peso inválido: ${k}`;
  }
  const sum = keys.reduce((a, k) => a + w[k], 0);
  if (Math.abs(sum - 100) > 1e-9) return `A soma dos pesos deve ser 100 (atual: ${sum})`;
  return null;
}

export type Icp = {
  segments?: string[]; // palavras-chave de segmento
  cnaePrefixes?: string[];
  states?: string[];
  cities?: string[];
  sizes?: string[];
};

export type ScoreCompany = {
  segment?: string | null;
  cnae?: string | null;
  cnaeDescription?: string | null;
  state?: string | null;
  city?: string | null;
  size?: string | null;
  openedAt?: Date | string | null;
  websiteStatus?: 'UNKNOWN' | 'FOUND' | 'NOT_IDENTIFIED';
  social?: Record<string, string | undefined> | null;
  phone?: string | null;
  email?: string | null;
  signals?: { key: string; label?: string }[] | null;
};

export type ScoreContext = {
  icp: Icp;
  now?: Date;
  recentActivityAt?: Date | null;
  /** Necessidades confirmadas manualmente por um usuário (fato, não hipótese) */
  confirmedNeeds?: string[];
};

export type Factor = {
  key: keyof ScoreWeights;
  label: string;
  max: number;
  points: number;
  positives: string[];
  missing: string[];
};

export type ScoreResult = {
  score: number;
  band: Band;
  bandLabel: string;
  factors: Factor[];
  positives: string[];
  missing: string[];
  needs: { key: string; label: string; confirmed: boolean }[];
};

const norm = (s: string | null | undefined) =>
  (s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

const digits = (s: string | null | undefined) => (s ?? '').replace(/\D/g, '');

const clamp01 = (n: number) => Math.max(0, Math.min(1, n));

export function validPhone(p?: string | null): boolean {
  const d = digits(p);
  const n = d.startsWith('55') && d.length > 11 ? d.slice(2) : d;
  return n.length === 10 || n.length === 11;
}

export function validEmail(e?: string | null): boolean {
  return !!e && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e);
}

const FREE_MAIL = ['gmail.com', 'hotmail.com', 'outlook.com', 'yahoo.com', 'yahoo.com.br', 'uol.com.br', 'bol.com.br', 'icloud.com'];

export function detectNeeds(c: ScoreCompany, confirmed: string[] = []) {
  const needs: { key: string; label: string; confirmed: boolean }[] = [];
  const add = (key: string, label: string, evidence: boolean) => {
    if (confirmed.includes(key)) needs.push({ key, label, confirmed: true });
    else if (evidence) needs.push({ key, label, confirmed: false });
  };
  add('no_website', 'Sem site identificado na fonte consultada', c.websiteStatus === 'NOT_IDENTIFIED');
  const social = c.social ?? {};
  const hasSocial = Object.values(social).some(Boolean);
  add('no_social', 'Sem redes sociais empresariais identificadas', c.websiteStatus !== undefined && c.websiteStatus !== 'UNKNOWN' && !hasSocial);
  for (const s of c.signals ?? []) {
    if (s.key === 'low_digital_activity') add('low_digital_activity', s.label ?? 'Baixa atividade digital observada', true);
    if (s.key === 'automation_potential') add('automation_potential', s.label ?? 'Potencial de automação', true);
  }
  for (const k of confirmed) if (!needs.some((n) => n.key === k)) needs.push({ key: k, label: k, confirmed: true });
  return needs;
}

export function computeScore(company: ScoreCompany, weights: ScoreWeights, ctx: ScoreContext): ScoreResult {
  const now = ctx.now ?? new Date();
  const icp = ctx.icp ?? {};
  const factors: Factor[] = [];
  const mk = (key: keyof ScoreWeights, label: string): Factor => ({ key, label, max: weights[key], points: 0, positives: [], missing: [] });

  // Segmento
  const f1 = mk('segment', 'Segmento');
  {
    const text = norm(`${company.segment ?? ''} ${company.cnaeDescription ?? ''}`);
    const cnae = digits(company.cnae);
    if (!text.trim() && !cnae) f1.missing.push('Segmento/CNAE não informado');
    else if (!(icp.segments?.length || icp.cnaePrefixes?.length)) f1.missing.push('ICP sem segmentos/CNAE definidos');
    else {
      const cnaeHit = !!cnae && (icp.cnaePrefixes ?? []).some((p) => cnae.startsWith(digits(p)) && digits(p).length > 0);
      const segHit = (icp.segments ?? []).some((s) => norm(s) && text.includes(norm(s)));
      if (cnaeHit) { f1.points = f1.max; f1.positives.push('CNAE dentro do público-alvo'); }
      else if (segHit) { f1.points = f1.max * 0.8; f1.positives.push('Segmento dentro do público-alvo'); }
    }
  }
  factors.push(f1);

  // Região
  const f2 = mk('region', 'Região');
  {
    const hasIcp = (icp.cities?.length ?? 0) + (icp.states?.length ?? 0) > 0;
    if (!company.city && !company.state) f2.missing.push('Localização não informada');
    else if (!hasIcp) f2.missing.push('ICP sem regiões definidas');
    else if (company.city && (icp.cities ?? []).some((c) => norm(c) === norm(company.city))) { f2.points = f2.max; f2.positives.push('Cidade-alvo'); }
    else if (company.state && (icp.states ?? []).some((s) => norm(s) === norm(company.state))) { f2.points = f2.max * 0.6; f2.positives.push('Estado-alvo'); }
  }
  factors.push(f2);

  // Porte
  const f3 = mk('size', 'Porte');
  {
    if (!company.size) f3.missing.push('Porte não informado');
    else if (!icp.sizes?.length) f3.missing.push('ICP sem portes definidos');
    else if (icp.sizes.some((s) => norm(s) === norm(company.size))) { f3.points = f3.max; f3.positives.push(`Porte ${company.size} dentro do público-alvo`); }
  }
  factors.push(f3);

  // Necessidade evidenciada: confirmada = 100% do peso do item, hipótese = 50%
  const needs = detectNeeds(company, ctx.confirmedNeeds);
  const f4 = mk('need', 'Necessidade evidenciada');
  {
    if (needs.length === 0) f4.missing.push('Nenhuma necessidade evidenciada');
    else {
      const raw = needs.reduce((a, n) => a + (n.confirmed ? 1 : 0.5), 0);
      f4.points = f4.max * clamp01(raw / 2); // 2 evidências confirmadas saturam o fator
      for (const n of needs) f4.positives.push(`${n.confirmed ? 'Confirmada' : 'Hipótese'}: ${n.label}`);
    }
  }
  factors.push(f4);

  // Canal corporativo validado (formato válido e informado pela fonte)
  const f5 = mk('channel', 'Canal corporativo');
  {
    const phoneOk = validPhone(company.phone);
    const emailOk = validEmail(company.email) && !FREE_MAIL.includes((company.email ?? '').split('@')[1]?.toLowerCase() ?? '');
    if (!company.phone && !company.email) f5.missing.push('Nenhum canal comercial informado');
    if (phoneOk) f5.positives.push('Telefone comercial com formato válido');
    else if (company.phone) f5.missing.push('Telefone com formato inválido');
    if (emailOk) f5.positives.push('E-mail corporativo');
    else if (company.email) f5.missing.push('E-mail inválido ou de provedor gratuito');
    f5.points = f5.max * (phoneOk && emailOk ? 1 : phoneOk || emailOk ? 0.6 : 0);
  }
  factors.push(f5);

  // Sinais recentes
  const f6 = mk('signals', 'Sinais recentes');
  {
    let s = 0;
    if (company.openedAt) {
      const months = (now.getTime() - new Date(company.openedAt).getTime()) / (30.44 * 86400000);
      if (months >= 0 && months <= 24) { s += 0.5; f6.positives.push('Empresa aberta nos últimos 24 meses'); }
    } else f6.missing.push('Data de abertura não informada');
    for (const sig of company.signals ?? []) if (sig.key === 'recent_signal') { s += 0.25; f6.positives.push(sig.label ?? 'Sinal recente'); }
    if (ctx.recentActivityAt && now.getTime() - ctx.recentActivityAt.getTime() <= 90 * 86400000) { s += 0.25; f6.positives.push('Interação registrada nos últimos 90 dias'); }
    f6.points = f6.max * clamp01(s);
  }
  factors.push(f6);

  const total = Math.round(factors.reduce((a, f) => a + f.points, 0));
  const score = Math.max(0, Math.min(100, total));
  const band = classify(score);
  return {
    score,
    band,
    bandLabel: BAND_LABEL[band],
    factors: factors.map((f) => ({ ...f, points: Math.round(f.points * 100) / 100 })),
    positives: factors.flatMap((f) => f.positives),
    missing: factors.flatMap((f) => f.missing),
    needs,
  };
}
