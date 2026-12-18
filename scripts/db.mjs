#!/usr/bin/env node
// Gerencia o PostgreSQL local isolado do projeto (sem Docker).
// Uso: node scripts/db.mjs <start|stop|status|backup|restore> [arquivo]
// Variáveis opcionais: PGBIN (pasta dos binários do PostgreSQL), PGPORT (padrão 5443).
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const data = join(root, '.local', 'pgdata');
const port = process.env.PGPORT ?? '5443';
const exe = process.platform === 'win32' ? '.exe' : '';
const bin = (n) => (process.env.PGBIN ? join(process.env.PGBIN, n + exe) : n + exe);
const run = (n, args, opts = {}) => spawnSync(bin(n), args, { stdio: 'inherit', ...opts });

const [cmd, arg] = process.argv.slice(2);
switch (cmd) {
  case 'start':
    if (!existsSync(data)) {
      mkdirSync(dirname(data), { recursive: true });
      run('initdb', ['-D', data, '-U', 'leads', '-A', 'trust', '-E', 'UTF8', '--locale=C']);
    }
    run('pg_ctl', ['-D', data, '-o', `-p ${port} -c listen_addresses=127.0.0.1`, '-l', join(root, '.local', 'pg.log'), 'start']);
    for (const db of ['walletz_leads', 'walletz_leads_test']) run('createdb', ['-h', '127.0.0.1', '-p', port, '-U', 'leads', db], { stdio: 'ignore' });
    break;
  case 'stop':
    run('pg_ctl', ['-D', data, 'stop', '-m', 'fast']);
    break;
  case 'status':
    run('pg_isready', ['-h', '127.0.0.1', '-p', port]);
    break;
  case 'backup': {
    const dir = join(root, '.local', 'backups');
    mkdirSync(dir, { recursive: true });
    const file = arg ?? join(dir, `walletz_leads-${new Date().toISOString().replace(/[:.]/g, '-')}.dump`);
    const r = run('pg_dump', ['-h', '127.0.0.1', '-p', port, '-U', 'leads', '-Fc', '-f', file, 'walletz_leads']);
    if (r.status !== 0) process.exit(r.status ?? 1);
    console.log('backup:', file);
    break;
  }
  case 'restore': {
    // Restaura em um banco NOVO (walletz_leads_restore) para conferência — nunca sobrescreve o banco ativo.
    const dir = join(root, '.local', 'backups');
    const file = arg ?? join(dir, readdirSync(dir).filter((f) => f.endsWith('.dump')).sort().pop() ?? '');
    run('dropdb', ['-h', '127.0.0.1', '-p', port, '-U', 'leads', '--if-exists', 'walletz_leads_restore']);
    execFileSync(bin('createdb'), ['-h', '127.0.0.1', '-p', port, '-U', 'leads', 'walletz_leads_restore']);
    const r = run('pg_restore', ['-h', '127.0.0.1', '-p', port, '-U', 'leads', '-d', 'walletz_leads_restore', '--no-owner', file]);
    if (r.status !== 0) process.exit(r.status ?? 1);
    console.log('restaurado em walletz_leads_restore a partir de', file);
    break;
  }
  default:
    console.error('uso: node scripts/db.mjs <start|stop|status|backup|restore> [arquivo]');
    process.exit(2);
}
