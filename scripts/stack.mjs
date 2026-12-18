#!/usr/bin/env node
// Sobe/derruba API e Web locais de forma controlada (PID em .local/*.pid). Sem Docker.
// Uso: node scripts/stack.mjs <start|stop|restart|status> [api|web|all]
// Variáveis: API_PORT (4010), WEB_PORT (3015), E2E=1 relaxa limites de requisição (apenas homologação).
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, openSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const local = join(root, '.local');
mkdirSync(local, { recursive: true });
const API_PORT = process.env.API_PORT ?? '4010';
const WEB_PORT = process.env.WEB_PORT ?? '3015';

const svc = {
  api: { cwd: join(root, 'apps', 'api'), cmd: process.execPath, args: ['dist/main.js'], env: { ...(process.env.E2E ? { AUTH_RATE_LIMIT: '1000', RATE_LIMIT: '100000', DEV_EXPOSE_RESET_LINK: '1' } : {}) }, port: API_PORT, health: `http://localhost:${API_PORT}/api/v1/health` },
  web: { cwd: join(root, 'apps', 'web'), cmd: process.execPath, args: [join(root, 'node_modules', 'next', 'dist', 'bin', 'next'), 'start', '-p', WEB_PORT], env: {}, port: WEB_PORT, health: `http://localhost:${WEB_PORT}/login` },
};
const pidFile = (n) => join(local, `${n}.pid`);
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
const readPid = (n) => (existsSync(pidFile(n)) ? Number(readFileSync(pidFile(n), 'utf8')) : null);

async function up(url, tries = 40) {
  for (let i = 0; i < tries; i++) { try { const r = await fetch(url); if (r.ok) return true; } catch { /* aguardando */ } await new Promise((r) => setTimeout(r, 500)); }
  return false;
}

async function start(n) {
  const s = svc[n];
  const old = readPid(n);
  if (old && alive(old)) { console.log(`${n}: já em execução (pid ${old})`); return; }
  const out = openSync(join(local, `${n}.log`), 'a');
  const child = spawn(s.cmd, s.args, { cwd: s.cwd, env: { ...process.env, ...s.env }, detached: true, stdio: ['ignore', out, out], windowsHide: true });
  child.unref();
  writeFileSync(pidFile(n), String(child.pid));
  console.log(`${n}: iniciado (pid ${child.pid}) — ${(await up(s.health)) ? 'saudável' : 'NÃO respondeu ao health-check'}`);
}

function stop(n) {
  const pid = readPid(n);
  if (!pid) { console.log(`${n}: sem pid registrado`); return; }
  if (alive(pid)) spawnSync(process.platform === 'win32' ? 'taskkill' : 'kill', process.platform === 'win32' ? ['/PID', String(pid), '/T', '/F'] : ['-TERM', String(pid)], { stdio: 'ignore' });
  rmSync(pidFile(n), { force: true });
  console.log(`${n}: encerrado (pid ${pid})`);
}

async function status(n) {
  const pid = readPid(n);
  console.log(`${n}: pid ${pid ?? '-'} ${pid && alive(pid) ? 'vivo' : 'parado'} · health ${(await up(svc[n].health, 1)) ? 'ok' : 'falha'}`);
}

const [cmd, which = 'all'] = process.argv.slice(2);
const names = which === 'all' ? ['api', 'web'] : [which];
for (const n of names) {
  if (!svc[n]) { console.error('serviço inválido'); process.exit(2); }
  if (cmd === 'start') await start(n);
  else if (cmd === 'stop') stop(n);
  else if (cmd === 'restart') { stop(n); await new Promise((r) => setTimeout(r, 1000)); await start(n); }
  else if (cmd === 'status') await status(n);
  else { console.error('uso: node scripts/stack.mjs <start|stop|restart|status> [api|web|all]'); process.exit(2); }
}
