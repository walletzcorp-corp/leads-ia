export const norm = (s: string | null | undefined) =>
  (s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();

export const onlyDigits = (s: string | null | undefined) => (s ?? '').replace(/\D/g, '');

export function normalizePhone(p?: string | null): string | null {
  let d = onlyDigits(p);
  if (!d) return null;
  if (d.startsWith('55') && d.length >= 12) d = d.slice(2);
  d = d.replace(/^0+/, '');
  return d.length === 10 || d.length === 11 ? d : d || null;
}

export function formatPhone(p?: string | null): string | null {
  const d = normalizePhone(p);
  if (!d) return null;
  if (d.length === 11) return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
  if (d.length === 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return d;
}

export function isValidCnpj(input?: string | null): boolean {
  const c = onlyDigits(input);
  if (c.length !== 14 || /^(\d)\1+$/.test(c)) return false;
  const calc = (len: number) => {
    let sum = 0;
    let pos = len - 7;
    for (let i = len; i >= 1; i--) {
      sum += Number(c[len - i]) * pos--;
      if (pos < 2) pos = 9;
    }
    const r = sum % 11;
    return r < 2 ? 0 : 11 - r;
  };
  return calc(12) === Number(c[12]) && calc(13) === Number(c[13]);
}

export const formatCnpj = (c: string) => onlyDigits(c).replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5');

export function dedupeKey(c: { cnpj?: string | null; name: string; city?: string | null }): string {
  const cnpj = onlyDigits(c.cnpj);
  if (cnpj.length === 14) return `cnpj:${cnpj}`;
  return `name:${norm(c.name)}|${norm(c.city)}`;
}

export function domainOf(url?: string | null): string | null {
  if (!url) return null;
  try {
    const u = new URL(/^https?:\/\//i.test(url) ? url : `https://${url}`);
    return u.hostname.replace(/^www\./, '').toLowerCase();
  } catch {
    return null;
  }
}

export function normalizeUrl(url?: string | null): string | null {
  if (!url) return null;
  const t = url.trim();
  if (!t) return null;
  return /^https?:\/\//i.test(t) ? t : `https://${t}`;
}

export const PORTE_MAP: Record<string, string> = {
  'micro empresa': 'ME', me: 'ME', microempresa: 'ME', mei: 'MEI',
  'empresa de pequeno porte': 'EPP', epp: 'EPP', pequeno: 'EPP', demais: 'DEMAIS', medio: 'DEMAIS', grande: 'DEMAIS',
};
export const normalizeSize = (s?: string | null) => (s ? PORTE_MAP[norm(s)] ?? s.trim().toUpperCase() : null);
