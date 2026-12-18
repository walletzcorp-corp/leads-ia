#!/usr/bin/env node
// Teste de desempenho contra a API local (100 / 1.000 / 10.000 registros). Gera docs/qa/performance/*.
// Cria uma empresa de teste por volume (dados 100% fictícios, e-mails em @perf.walletz.test).
// Uso: E2E=1 node scripts/stack.mjs restart api   (limites de requisição relaxados) e depois: node scripts/perf.mjs
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const API = process.env.API_URL ?? 'http://localhost:4010/api/v1';
const ORIGIN = 'http://localhost:3015';
const SIZES = (process.env.PERF_SIZES ?? '100,1000,10000').split(',').map(Number);
const PASSWORD = 'Senha!Perf2026x';

const pct = (a, p) => { const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.ceil((p / 100) * s.length) - 1)]; };
const ms = (n) => Math.round(n * 10) / 10;

function client() {
  let cookie = '';
  const call = async (method, path, body, extra = {}) => {
    const t0 = performance.now();
    const res = await fetch(API + path, { method, headers: { cookie, origin: ORIGIN, ...(body && !(body instanceof FormData) ? { 'content-type': 'application/json' } : {}) }, body: body instanceof FormData ? body : body ? JSON.stringify(body) : undefined, ...extra });
    const sc = res.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
    const buf = Buffer.from(await res.arrayBuffer());
    return { status: res.status, ms: performance.now() - t0, bytes: buf.length, json: () => JSON.parse(buf.toString('utf8')), buf };
  };
  return call;
}

async function timed(label, n, fn) {
  const t = [];
  for (let i = 0; i < n; i++) { const r = await fn(i); if (r.status >= 400) throw new Error(`${label}: HTTP ${r.status}`); t.push(r.ms); }
  return { label, runs: n, p50: ms(pct(t, 50)), p95: ms(pct(t, 95)), max: ms(Math.max(...t)) };
}

function csv(n, tag) {
  const seg = ['Oficina mecânica', 'Pizzaria', 'Clínica odontológica', 'Mercado', 'Academia', 'Escritório de contabilidade'];
  const cities = [['Curitiba', 'PR'], ['Joinville', 'SC'], ['Londrina', 'PR'], ['Porto Alegre', 'RS'], ['Recife', 'PE']];
  const rows = ['empresa;cidade;uf;segmento;telefone;email;porte'];
  for (let i = 0; i < n; i++) {
    const [c, u] = cities[i % cities.length];
    rows.push([`Empresa Fictícia ${tag} ${String(i + 1).padStart(5, '0')}`, c, u, seg[i % seg.length], `(41) 9${String(1000 + (i % 9000)).padStart(4, '0')}-${String(1000 + ((i * 7) % 9000))}`, `contato${i}.${tag}@perf.walletz.test`, ['MEI', 'ME', 'EPP'][i % 3]].join(';'));
  }
  return '﻿' + rows.join('\n');
}

const out = { generatedAt: new Date().toISOString(), node: process.version, api: API, note: 'Medições locais (PostgreSQL 18 isolado, API NestJS e cliente na mesma máquina). Não representam produção.', volumes: [] };

for (const n of SIZES) {
  const call = client();
  const tag = `v${n}`;
  const reg = await call('POST', '/auth/register', { companyName: `Perf ${tag} ${Date.now().toString(36)}`, name: 'Perf Teste', email: `perf.${tag}.${Date.now().toString(36)}@perf.walletz.test`, password: PASSWORD });
  if (reg.status !== 201) throw new Error('register ' + reg.status);

  const fd = new FormData(); fd.append('file', new Blob([csv(n, tag)], { type: 'text/csv' }), `perf-${n}.csv`);
  const prev = await call('POST', '/imports/preview', fd); const pj = prev.json();
  const tImp = performance.now();
  const conf = await call('POST', `/imports/${pj.batchId}/confirm`, { mapping: pj.suggestedMapping });
  if (conf.status >= 400) throw new Error('confirm ' + conf.status);
  let batch;
  for (let i = 0; i < 600; i++) { batch = (await call('GET', `/imports/${pj.batchId}`)).json(); if (['DONE', 'FAILED'].includes(batch.status)) break; await new Promise((r) => setTimeout(r, 250)); }
  const importMs = performance.now() - tImp;
  const total = (await call('GET', '/companies?pageSize=1')).json().total;

  const tLead = performance.now();
  let ids = []; for (let page = 1; ids.length < Math.min(n, 5000); page++) { const j = (await call('GET', `/companies?pageSize=100&page=${page}`)).json(); ids.push(...j.items.map((c) => c.id)); if (j.items.length < 100) break; }
  ids = ids.slice(0, Math.min(n, 2000));
  for (let i = 0; i < ids.length; i += 500) await call('POST', '/leads/from-companies', { companyIds: ids.slice(i, i + 500) });
  const leadMs = performance.now() - tLead;

  const ep = [];
  ep.push(await timed('GET /companies (página 1, 25 itens)', 20, () => call('GET', '/companies?pageSize=25')));
  ep.push(await timed('GET /companies?q= (busca por nome)', 20, (i) => call('GET', `/companies?q=${encodeURIComponent(`${tag} ${String((i * 37) % n + 1).padStart(5, '0')}`)}`)));
  ep.push(await timed('GET /companies (segmento+UF+porte)', 20, () => call('GET', '/companies?segment=Pizzaria&state=PR&size=ME&pageSize=25')));
  ep.push(await timed('GET /companies (última página)', 10, () => call('GET', `/companies?pageSize=25&page=${Math.max(1, Math.ceil(total / 25))}`)));
  ep.push(await timed('GET /leads (ordenado por score)', 20, () => call('GET', '/leads?pageSize=25')));
  ep.push(await timed('GET /dashboard', 20, () => call('GET', '/dashboard')));
  ep.push(await timed('GET /opportunities (funil)', 10, () => call('GET', '/opportunities')));
  const exports = [];
  for (const [label, path] of [['CSV leads', '/export/leads?format=csv'], ['Relatório executivo PDF', '/reports/executive/export?format=pdf'], ['Relatório executivo XLSX', '/reports/executive/export?format=xlsx'], ['Relatório por segmento CSV', '/reports/segment/export?format=csv']]) {
    const r = await call('GET', path);
    exports.push({ label, status: r.status, ms: ms(r.ms), kb: Math.round(r.bytes / 1024) });
  }
  out.volumes.push({ records: n, companiesStored: total, importStatus: batch?.status, importCreated: batch?.created, importSeconds: ms(importMs / 1000), importRecordsPerSecond: Math.round(n / (importMs / 1000)), leadsCreated: ids.length, leadsSeconds: ms(leadMs / 1000), endpoints: ep, exports });
  console.log(`✔ ${n}: importação ${ms(importMs / 1000)}s (${Math.round(n / (importMs / 1000))}/s), empresas ${total}`);
}

const dir = join(root, 'docs', 'qa', 'performance');
mkdirSync(dir, { recursive: true });
writeFileSync(join(dir, 'performance-results.json'), JSON.stringify(out, null, 2));
let md = `# Resultados de desempenho\n\nGerado em ${out.generatedAt} · Node ${out.node}\n\n> ${out.note}\n\n`;
for (const v of out.volumes) {
  md += `## ${v.records.toLocaleString('pt-BR')} registros\n\n- Importação (job assíncrono): **${v.importSeconds}s** (${v.importRecordsPerSecond} registros/s) — status ${v.importStatus}, ${v.companiesStored} empresas gravadas\n- Conversão em leads (${v.leadsCreated}): **${v.leadsSeconds}s**\n\n| Endpoint | execuções | p50 (ms) | p95 (ms) | máx (ms) |\n|---|---:|---:|---:|---:|\n`;
  for (const e of v.endpoints) md += `| ${e.label} | ${e.runs} | ${e.p50} | ${e.p95} | ${e.max} |\n`;
  md += `\n| Exportação | HTTP | tempo (ms) | tamanho (KB) |\n|---|---:|---:|---:|\n`;
  for (const e of v.exports) md += `| ${e.label} | ${e.status} | ${e.ms} | ${e.kb} |\n`;
  md += '\n';
}
writeFileSync(join(dir, 'PERFORMANCE.md'), md);
console.log('Relatório em docs/qa/performance/');
