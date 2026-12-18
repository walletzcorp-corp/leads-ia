#!/usr/bin/env node
// Gera a matriz CT001–CT120 → testes automatizados (a partir das referências "CTnnn" nos arquivos de teste).
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const names = {};
for (const l of readFileSync(join(root, 'docs', 'qa', 'CT-catalogo.txt'), 'utf8').split('\n')) { const m = l.match(/^(CT\d{3}) - (.*?)\.?$/); if (m) names[m[1]] = m[2]; }
const files = [
  ...readdirSync(join(root, 'apps', 'api', 'test')).filter((f) => f.endsWith('.spec.ts')).map((f) => ['API (Vitest)', `apps/api/test/${f}`]),
  ...readdirSync(join(root, 'e2e')).filter((f) => f.endsWith('.spec.ts')).map((f) => ['E2E (Playwright)', `e2e/${f}`]),
];
const ev = {};
const add = (id, kind, file) => { (ev[id] ??= new Map()).set(`${kind}|${file}`, [kind, file]); };
for (const [kind, rel] of files) {
  const src = readFileSync(join(root, rel), 'utf8');
  for (const m of src.matchAll(/CT(\d{3})(?:\s*[–-]\s*CT(\d{3}))?/g)) {
    const a = Number(m[1]); const b = m[2] ? Number(m[2]) : a;
    for (let n = a; n <= b; n++) add(`CT${String(n).padStart(3, '0')}`, kind, rel);
  }
}
const lines = ['| ID | Cenário | Evidência automatizada | Situação |', '|---|---|---|---|'];
let covered = 0;
for (let n = 1; n <= 120; n++) {
  const id = `CT${String(n).padStart(3, '0')}`;
  const e = [...(ev[id]?.values() ?? [])];
  const ok = e.length > 0; if (ok) covered++;
  lines.push(`| ${id} | ${names[id] ?? ''} | ${ok ? e.map(([k, f]) => `${k}: \`${f}\``).join('<br>') : '—'} | ${ok ? 'Coberto' : 'SEM teste automatizado'} |`);
}
writeFileSync(join(root, 'docs', '_ct-matrix.generated.md'), lines.join('\n') + '\n');
console.log(`${covered}/120 cenários com evidência automatizada`);
console.log('Sem evidência:', Array.from({ length: 120 }, (_, i) => `CT${String(i + 1).padStart(3, '0')}`).filter((id) => !ev[id]).join(', ') || '(nenhum)');
