/** Logger estruturado (JSON) com mascaramento de dados sensíveis. */
const SENSITIVE_KEYS = /pass|senha|token|secret|authorization|cookie|api[-_]?key|hash/i;
const EMAIL = /([A-Za-z0-9._%+-])[A-Za-z0-9._%+-]*@([A-Za-z0-9.-]+\.[A-Za-z]{2,})/g;
const PHONE = /(\+?\d{2}[\s-]?)?\(?\d{2}\)?[\s-]?\d{4,5}[\s-]?(\d{4})/g;

export function maskString(s: string): string {
  return s.replace(EMAIL, '$1***@$2').replace(PHONE, (_m, _a, last) => `****-${last}`);
}

export function mask(value: unknown, depth = 0): unknown {
  if (depth > 6) return '[depth]';
  if (typeof value === 'string') return maskString(value);
  if (Array.isArray(value)) return value.map((v) => mask(v, depth + 1));
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = SENSITIVE_KEYS.test(k) ? '[REDACTED]' : mask(v, depth + 1);
    }
    return out;
  }
  return value;
}

export const sink: { lines: string[] | null } = { lines: null };

export function log(level: 'info' | 'warn' | 'error', msg: string, ctx: Record<string, unknown> = {}) {
  const line = JSON.stringify({ t: new Date().toISOString(), level, msg: maskString(msg), ...(mask(ctx) as object) });
  if (sink.lines) sink.lines.push(line);
  if (process.env.NODE_ENV === 'test' && !process.env.LOG_IN_TEST) return;
  (level === 'error' ? console.error : console.log)(line);
}
