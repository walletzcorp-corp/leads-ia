import { HttpException, Injectable } from '@nestjs/common';
import { FetchFn } from '../search/connectors';

export type AiRequest = { system: string; user: string; json?: boolean; maxTokens?: number };
export type AiResponse = { text: string; inputTokens: number; outputTokens: number; model: string };

export interface AiProvider {
  readonly id: string;
  model(): string;
  available(): Promise<boolean>;
  complete(req: AiRequest): Promise<AiResponse>;
}

export const AI_PROVIDER = 'AI_PROVIDER_TOKEN';

const timeout = (ms: number) => AbortSignal.timeout(ms);

export class OllamaProvider implements AiProvider {
  readonly id = 'ollama';
  constructor(private f: FetchFn = fetch) {}
  private url = () => (process.env.OLLAMA_URL || 'http://127.0.0.1:11434').replace(/\/$/, '');
  model = () => process.env.OLLAMA_MODEL || 'qwen3:8b';
  async available() {
    try {
      const r = await this.f(`${this.url()}/api/tags`, { signal: timeout(3000) });
      if (!r.ok) return false;
      const j: any = await r.json();
      return (j.models ?? []).some((m: any) => m.name === this.model() || m.name === `${this.model()}:latest`);
    } catch {
      return false;
    }
  }
  async complete(req: AiRequest): Promise<AiResponse> {
    const r = await this.f(`${this.url()}/api/chat`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      signal: timeout(180000),
      body: JSON.stringify({
        model: this.model(), stream: false, think: false, ...(req.json ? { format: 'json' } : {}),
        options: { temperature: 0.2, num_predict: req.maxTokens ?? 1500 },
        messages: [{ role: 'system', content: req.system }, { role: 'user', content: req.user }],
      }),
    });
    if (!r.ok) throw new Error(`Ollama HTTP ${r.status}`);
    const j: any = await r.json();
    return { text: String(j.message?.content ?? '').replace(/<think>[\s\S]*?<\/think>/g, '').trim(), inputTokens: j.prompt_eval_count ?? 0, outputTokens: j.eval_count ?? 0, model: this.model() };
  }
}

export class ClaudeProvider implements AiProvider {
  readonly id = 'claude';
  constructor(private f: FetchFn = fetch) {}
  model = () => process.env.CLAUDE_MODEL || 'claude-sonnet-5-5';
  async available() { return !!process.env.ANTHROPIC_API_KEY; }
  async complete(req: AiRequest): Promise<AiResponse> {
    const r = await this.f('https://api.anthropic.com/v1/messages', {
      method: 'POST', signal: timeout(120000),
      headers: { 'content-type': 'application/json', 'x-api-key': process.env.ANTHROPIC_API_KEY!, 'anthropic-version': '2023-06-01' },
      body: JSON.stringify({ model: this.model(), max_tokens: req.maxTokens ?? 1500, temperature: 0.2, system: req.system, messages: [{ role: 'user', content: req.user }] }),
    });
    if (!r.ok) throw new Error(`Claude HTTP ${r.status}`);
    const j: any = await r.json();
    return { text: (j.content ?? []).map((c: any) => c.text ?? '').join(''), inputTokens: j.usage?.input_tokens ?? 0, outputTokens: j.usage?.output_tokens ?? 0, model: this.model() };
  }
}

export class OpenAiProvider implements AiProvider {
  readonly id = 'openai';
  constructor(private f: FetchFn = fetch) {}
  model = () => process.env.OPENAI_MODEL || 'gpt-4o-mini';
  async available() { return !!process.env.OPENAI_API_KEY; }
  async complete(req: AiRequest): Promise<AiResponse> {
    const r = await this.f('https://api.openai.com/v1/chat/completions', {
      method: 'POST', signal: timeout(120000),
      headers: { 'content-type': 'application/json', authorization: `Bearer ${process.env.OPENAI_API_KEY}` },
      body: JSON.stringify({ model: this.model(), temperature: 0.2, max_tokens: req.maxTokens ?? 1500, ...(req.json ? { response_format: { type: 'json_object' } } : {}), messages: [{ role: 'system', content: req.system }, { role: 'user', content: req.user }] }),
    });
    if (!r.ok) throw new Error(`OpenAI HTTP ${r.status}`);
    const j: any = await r.json();
    return { text: j.choices?.[0]?.message?.content ?? '', inputTokens: j.usage?.prompt_tokens ?? 0, outputTokens: j.usage?.completion_tokens ?? 0, model: this.model() };
  }
}

export class GeminiProvider implements AiProvider {
  readonly id = 'gemini';
  constructor(private f: FetchFn = fetch) {}
  model = () => process.env.GEMINI_MODEL || 'gemini-2.0-flash';
  async available() { return !!process.env.GEMINI_API_KEY; }
  async complete(req: AiRequest): Promise<AiResponse> {
    const r = await this.f(`https://generativelanguage.googleapis.com/v1beta/models/${this.model()}:generateContent`, {
      method: 'POST', signal: timeout(120000),
      headers: { 'content-type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY! },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: req.system }] }, contents: [{ role: 'user', parts: [{ text: req.user }] }],
        generationConfig: { temperature: 0.2, maxOutputTokens: req.maxTokens ?? 1500, ...(req.json ? { responseMimeType: 'application/json' } : {}) },
      }),
    });
    if (!r.ok) throw new Error(`Gemini HTTP ${r.status}`);
    const j: any = await r.json();
    return { text: (j.candidates?.[0]?.content?.parts ?? []).map((p: any) => p.text ?? '').join(''), inputTokens: j.usageMetadata?.promptTokenCount ?? 0, outputTokens: j.usageMetadata?.candidatesTokenCount ?? 0, model: this.model() };
  }
}

/** Seleciona o provedor configurado (AI_PROVIDER). Sem provedor disponível: erro explícito, sem simulação. */
@Injectable()
export class AiService {
  private override?: AiProvider;
  setProvider(p: AiProvider | undefined) { this.override = p; }

  provider(): AiProvider {
    if (this.override) return this.override;
    switch ((process.env.AI_PROVIDER || 'ollama').toLowerCase()) {
      case 'claude': return new ClaudeProvider();
      case 'openai': return new OpenAiProvider();
      case 'gemini': return new GeminiProvider();
      default: return new OllamaProvider();
    }
  }

  async status() {
    const p = this.provider();
    return { provider: p.id, model: p.model(), available: await p.available() };
  }

  /** Executa a chamada de IA; qualquer falha vira indisponibilidade explícita (nunca sucesso falso). */
  async run(req: AiRequest): Promise<AiResponse> {
    const p = this.provider();
    if (!(await p.available())) {
      throw new HttpException({ code: 'AI_UNAVAILABLE', message: `Provedor de IA "${p.id}" indisponível ou não configurado. Nenhum resultado foi gerado.` }, 503);
    }
    try {
      return await p.complete(req);
    } catch (e: any) {
      throw new HttpException({ code: 'AI_UNAVAILABLE', message: `Falha ao consultar o provedor de IA (${p.id}): ${String(e?.message ?? e).slice(0, 120)}. Tente novamente.` }, 503);
    }
  }
}

export function extractJson(text: string): unknown {
  const t = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  try { return JSON.parse(t); } catch { /* tenta extrair o primeiro objeto */ }
  const s = t.indexOf('{');
  const e = t.lastIndexOf('}');
  if (s >= 0 && e > s) { try { return JSON.parse(t.slice(s, e + 1)); } catch { /* ignora */ } }
  return null;
}

/** Detecta e-mails, telefones ou CNPJs presentes na saída da IA que NÃO existem nos fatos fornecidos. */
export function unsupportedIdentifiers(text: string, facts: string): string[] {
  const norm = (s: string) => s.replace(/\D/g, '');
  const factDigits = norm(facts);
  const bad: string[] = [];
  for (const m of text.match(/[\w.+-]+@[\w-]+\.[\w.-]+/g) ?? []) if (!facts.toLowerCase().includes(m.toLowerCase())) bad.push(m);
  for (const m of text.match(/\b\d{2}\.?\d{3}\.?\d{3}\/?\d{4}-?\d{2}\b/g) ?? []) if (!factDigits.includes(norm(m))) bad.push(m);
  for (const m of text.match(/(?:\+?55\s?)?\(?\d{2}\)?\s?9?\d{4}[-\s]?\d{4}/g) ?? []) {
    const d = norm(m);
    if (d.length >= 10 && !factDigits.includes(d.slice(-8))) bad.push(m);
  }
  return bad;
}
