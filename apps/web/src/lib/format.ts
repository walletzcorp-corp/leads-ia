import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export const cn = (...i: ClassValue[]) => twMerge(clsx(i));

export const money = (cents: number | null | undefined) =>
  cents == null ? '—' : (cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
export const int = (n: number | null | undefined) => (n == null ? '—' : n.toLocaleString('pt-BR'));
export const pct = (n: number | null | undefined) => (n == null ? '—' : `${n.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`);
export const dateBR = (d: string | Date | null | undefined) =>
  d ? new Date(d).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' }) : '—';
export const dateTimeBR = (d: string | Date | null | undefined) =>
  d ? new Date(d).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' }) : '—';

export const ROLE_LABEL: Record<string, string> = {
  SUPER_ADMIN: 'Super administrador', COMPANY_ADMIN: 'Administrador', SALES_MANAGER: 'Gestor comercial',
  SDR: 'SDR', CLOSER: 'Closer', ANALYST: 'Analista', AGENCY_CLIENT: 'Cliente da agência',
};

export const STAGE_LABEL: Record<string, string> = {
  NEW_LEAD: 'Novo lead', IN_ANALYSIS: 'Em análise', QUALIFIED: 'Qualificado', CONTACTED: 'Contato realizado', IN_PROGRESS: 'Em atendimento',
  MEETING_SCHEDULED: 'Reunião agendada', MEETING_DONE: 'Reunião realizada', PROPOSAL_SENT: 'Proposta enviada', NEGOTIATION: 'Negociação', WON: 'Venda realizada', LOST: 'Oportunidade perdida',
};
export const STAGES = Object.keys(STAGE_LABEL);

export const BAND: Record<string, { label: string; cls: string }> = {
  MAX_PRIORITY: { label: 'Prioridade máxima', cls: 'badge-danger' },
  HIGH: { label: 'Alta', cls: 'badge-warning' },
  MEDIUM: { label: 'Média', cls: 'badge-primary' },
  LOW: { label: 'Baixa', cls: 'badge-blue' },
  POOR: { label: 'Pouco aderente', cls: 'badge-cyan' },
};
export const bandOf = (score: number) => (score >= 90 ? 'MAX_PRIORITY' : score >= 75 ? 'HIGH' : score >= 60 ? 'MEDIUM' : score >= 40 ? 'LOW' : 'POOR');

export const LEAD_STATUS: Record<string, string> = {
  NEW: 'Novo', IN_ANALYSIS: 'Em análise', QUALIFIED: 'Qualificado', CONTACTED: 'Contatado', IN_PROGRESS: 'Em atendimento', BLOCKED: 'Bloqueado', DISQUALIFIED: 'Desqualificado',
};

export const CAMP_STATUS: Record<string, { label: string; tone: 'muted' | 'success' | 'warning' | 'blue' }> = {
  DRAFT: { label: 'Rascunho', tone: 'muted' }, ACTIVE: { label: 'Ativa', tone: 'success' }, PAUSED: { label: 'Pausada', tone: 'warning' }, FINISHED: { label: 'Finalizada', tone: 'blue' },
};
