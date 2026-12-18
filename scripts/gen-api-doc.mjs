#!/usr/bin/env node
// Gera a tabela de rotas de docs/API.md a partir dos controllers (fonte única da verdade).
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const modDir = join(root, 'apps', 'api', 'src', 'modules');
const rows = [];
for (const m of readdirSync(modDir)) {
  const dir = join(modDir, m);
  for (const f of readdirSync(dir).filter((x) => x.endsWith('.ts'))) {
    const src = readFileSync(join(dir, f), 'utf8');
    let prefix = '';
    for (const line of src.split('\n')) {
      const c = line.match(/@Controller\((?:'([^']*)')?\)/);
      if (c) prefix = c[1] ? `/${c[1]}` : '';
      const r = line.match(/@(Get|Post|Patch|Put|Delete)\((?:'([^']*)')?\)(.*)/);
      if (!r) continue;
      const need = line.match(/@Need\(([^)]*)\)/);
      const pub = /@Public\(\)/.test(line);
      const path = `${prefix}${r[2] ? `/${r[2]}` : ''}` || '/';
      rows.push({ module: m, method: r[1].toUpperCase(), path: `/api/v1${path}`, auth: pub ? 'pública' : need ? need[1].replace(/'/g, '').replace(/\s+/g, ' ') : 'sessão' });
    }
  }
}
rows.sort((a, b) => a.module.localeCompare(b.module) || a.path.localeCompare(b.path));
const table = ['| Módulo | Método | Rota | Permissão exigida |', '|---|---|---|---|', ...rows.map((r) => `| ${r.module} | ${r.method} | \`${r.path}\` | ${r.auth} |`)].join('\n');
const out = join(root, 'docs', '_api-routes.generated.md');
writeFileSync(out, `${table}\n`);
console.log(`${rows.length} rotas → docs/_api-routes.generated.md`);
