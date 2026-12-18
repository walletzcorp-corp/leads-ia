import { BadRequestException } from '@nestjs/common';
import { z, ZodTypeAny } from 'zod';

export function parse<S extends ZodTypeAny>(schema: S, data: unknown): z.infer<S> {
  const r = schema.safeParse(data);
  if (!r.success) {
    throw new BadRequestException({
      code: 'VALIDATION',
      message: 'Dados inválidos',
      details: r.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
    });
  }
  return r.data;
}

export const uuid = z.string().uuid();
export const pageQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(200).default(25),
});

/**
 * Validação de PATCH: em Zod 4, `.partial()` ainda aplica `.default()` aos campos ausentes,
 * o que zeraria silenciosamente dados existentes. Aqui só as chaves enviadas são mantidas.
 */
export function parsePatch<S extends z.ZodObject<any>>(schema: S, data: unknown): Partial<z.infer<S>> {
  const out = parse(schema.partial(), data) as Record<string, unknown>;
  const sent = data && typeof data === 'object' ? (data as Record<string, unknown>) : {};
  for (const k of Object.keys(out)) if (!(k in sent)) delete out[k];
  return out as Partial<z.infer<S>>;
}
