#!/usr/bin/env node
// Cria um ambiente de DEMONSTRAÇÃO via API (a API precisa estar rodando).
// Todos os dados são FICTÍCIOS e identificados como tal ("(Demo)"); não representam empresas reais.
// Uso: node scripts/seed-demo.mjs   (SEED_PASSWORD define a senha; padrão: gerada e exibida uma vez)
import crypto from 'node:crypto';

const API = process.env.API_URL ?? 'http://localhost:4010/api/v1';
const ORIGIN = process.env.WEB_ORIGIN ?? 'http://localhost:3015';
const password = process.env.SEED_PASSWORD ?? `Wl!${crypto.randomBytes(6).toString('hex')}9a`;

async function call(method, path, body, cookie) {
  const res = await fetch(API + path, {
    method, headers: { 'content-type': 'application/json', origin: ORIGIN, ...(cookie ? { cookie } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json; try { json = JSON.parse(text); } catch { json = text; }
  if (!res.ok) throw new Error(`${method} ${path} -> ${res.status} ${text.slice(0, 300)}`);
  return { json, cookie: (res.headers.getSetCookie?.() ?? []).map((c) => c.split(';')[0]).join('; ') };
}

const stamp = Date.now().toString(36);
const email = (n) => `${n}.${stamp}@demo.walletz.test`;

const owner = await call('POST', '/auth/register', { name: 'Admin Demo', email: email('admin'), password, companyName: `Walletz Corp (Demo ${stamp})` });
const cookie = owner.cookie;
await call('POST', '/products/seed-walletz', undefined, cookie);
for (const [n, role] of [['gerente', 'SALES_MANAGER'], ['sdr', 'SDR'], ['closer', 'CLOSER'], ['analista', 'ANALYST']]) {
  await call('POST', '/users', { name: `${n[0].toUpperCase()}${n.slice(1)} Demo`, email: email(n), role, password }, cookie);
}

const rows = [
  ['Oficina Mecânica Exemplo (Demo)', 'Curitiba', 'PR', 'Oficina mecânica', '(41) 90000-0001', '', ''],
  ['Clínica Odontológica Modelo (Demo)', 'Curitiba', 'PR', 'Clínica odontológica', '(41) 90000-0002', 'contato@clinica-modelo.example', 'https://clinica-modelo.example'],
  ['Pizzaria Fictícia (Demo)', 'São José dos Pinhais', 'PR', 'Pizzaria', '(41) 90000-0003', '', ''],
  ['Academia Exemplar (Demo)', 'Londrina', 'PR', 'Academia', '(43) 90000-0004', 'oi@academia-exemplar.example', ''],
  ['Escritório Contábil Teste (Demo)', 'Maringá', 'PR', 'Contabilidade', '(44) 90000-0005', 'contato@contabil-teste.example', 'https://contabil-teste.example'],
  ['Salão Beleza Demo', 'Florianópolis', 'SC', 'Salão de beleza', '(48) 90000-0006', '', ''],
];
const csv = ['empresa;cidade;uf;segmento;telefone;email;site', ...rows.map((r) => r.join(';'))].join('\n');
const form = new FormData();
form.append('file', new Blob(['﻿' + csv], { type: 'text/csv' }), 'demo-ficticio.csv');
const prev = await fetch(API + '/imports/preview', { method: 'POST', headers: { origin: ORIGIN, cookie }, body: form });
const pj = await prev.json();
if (!prev.ok) throw new Error('preview: ' + JSON.stringify(pj));
await call('POST', `/imports/${pj.batchId}/confirm`, { mapping: pj.suggestedMapping }, cookie);

console.log('Ambiente de demonstração criado (dados fictícios).');
console.log('Empresa:', `Walletz Corp (Demo ${stamp})`);
console.log('Usuários:', ['admin', 'gerente', 'sdr', 'closer', 'analista'].map(email).join(', '));
console.log('Senha (exibida uma única vez):', password);
