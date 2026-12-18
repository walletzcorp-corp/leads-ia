import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { call, csvBuffer, email, PASSWORD, uid } from './helpers';

/**
 * Auditoria visual: captura evidências em 7 resoluções e verifica, de forma automática,
 * (1) ausência de rolagem horizontal, (2) nenhum elemento interativo cortado fora da tela à esquerda,
 * (3) nenhum texto de erro. A comparação estética com o Agent Studio é registrada em docs/qa/reports.
 */
const VIEWPORTS = [
  { name: '360x800', width: 360, height: 800 }, { name: '390x844', width: 390, height: 844 }, { name: '430x932', width: 430, height: 932 },
  { name: '768x1024', width: 768, height: 1024 }, { name: '1366x768', width: 1366, height: 768 }, { name: '1440x900', width: 1440, height: 900 }, { name: '1920x1080', width: 1920, height: 1080 },
];
const KEY = [['login', '/login', false], ['visao-geral', '/', true], ['leads', '/leads', true], ['lead-perfil', '@lead', true], ['funil', '/funil', true], ['agenda', '/agenda', true], ['relatorios', '/relatorios', true], ['configuracoes', '/configuracoes', true]] as const;
const OTHERS = [['empresas', '/empresas'], ['pesquisa-ia', '/pesquisa-ia'], ['listas', '/listas'], ['concorrentes', '/concorrentes'], ['campanhas', '/campanhas'], ['oportunidades', '/oportunidades'], ['atividades', '/atividades'], ['integracoes', '/integracoes'], ['equipes', '/equipes'], ['perfil', '/perfil'], ['ajuda', '/ajuda'], ['primeiros-passos', '/primeiros-passos']] as const;

const SHOTS = join(__dirname, '..', 'docs', 'qa', 'screenshots');
const results: { page: string; viewport: string; overflowPx: number; clipped: number; ok: boolean }[] = [];
let leadId = '';

const STATE = join(__dirname, '..', '.local', 'visual-state.json');
mkdirSync(join(__dirname, '..', '.local'), { recursive: true });
if (!existsSync(STATE)) writeFileSync(STATE, JSON.stringify({ cookies: [], origins: [] }));

test.describe.configure({ mode: 'serial' });

test.beforeAll(async ({ browser }) => {
  mkdirSync(SHOTS, { recursive: true });
  const ctx = await browser.newContext({ baseURL: 'http://localhost:3015' });
  const p = await ctx.newPage();
  const id = uid();
  await call(p.request, 'POST', '/auth/register', { companyName: `Walletz Corp (Visual ${id})`, name: 'Admin Visual', email: email('visual', id), password: PASSWORD });
  await call(p.request, 'POST', '/products/seed-walletz');
  await call(p.request, 'PATCH', '/tenant', { icp: { segments: ['Oficina mecânica', 'Pizzaria'], cnaePrefixes: [], states: ['PR', 'SC'], cities: [], sizes: ['ME', 'EPP'], keywords: [] }, onboarded: true });
  const rows = [['empresa', 'cidade', 'uf', 'segmento', 'telefone', 'email', 'porte']];
  for (let i = 0; i < 24; i++) rows.push([`Empresa Fictícia ${String(i + 1).padStart(2, '0')} (Visual)`, i % 2 ? 'Joinville' : 'Curitiba', i % 2 ? 'SC' : 'PR', i % 3 ? 'Pizzaria' : 'Oficina mecânica', `(41) 9${String(7000 + i)}-${String(2000 + i)}`, `contato${i}@visual.example.test`, i % 2 ? 'ME' : 'EPP']);
  const pv = await p.request.post('/api/v1/imports/preview', { multipart: { file: { name: 'visual.csv', mimeType: 'text/csv', buffer: csvBuffer(rows) } } });
  const prev = await pv.json();
  await call(p.request, 'POST', `/imports/${prev.batchId}/confirm`, { mapping: prev.suggestedMapping });
  let comps: any[] = [];
  for (let i = 0; i < 40 && comps.length < 24; i++) { await new Promise((r) => setTimeout(r, 500)); comps = (await call(p.request, 'GET', '/companies?pageSize=100')).body.items ?? []; }
  await call(p.request, 'POST', '/leads/from-companies', { companyIds: comps.map((c: any) => c.id) });
  const leads = (await call(p.request, 'GET', '/leads?pageSize=50')).body.items;
  leadId = leads[0].id;
  for (let i = 0; i < 6; i++) {
    const o = (await call(p.request, 'POST', '/opportunities', { leadId: leads[i].id, title: `Proposta ${leads[i].company.name}`, valueCents: 150000 + i * 40000 })).body;
    const stages = ['IN_ANALYSIS', 'QUALIFIED', 'CONTACTED'].slice(0, i % 4);
    let v = o.version;
    for (const st of stages) { const r = await call(p.request, 'POST', `/opportunities/${o.id}/move`, { toStage: st, version: v }); v = r.body.version; }
  }
  const day = new Date(); day.setDate(day.getDate() + 1);
  const ymd = (h: number) => `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}T${String(h).padStart(2, '0')}:00`;
  await call(p.request, 'POST', '/meetings', { leadId, title: 'Reunião de descoberta', localStart: ymd(10), localEnd: ymd(11), timezone: 'America/Sao_Paulo' });
  const lista = (await call(p.request, 'POST', '/lists', { name: 'Prioridade alta' })).body;
  await call(p.request, 'POST', `/lists/${lista.id}/leads`, { leadIds: leads.slice(0, 5).map((l: any) => l.id) });
  await call(p.request, 'POST', '/campaigns', { name: 'Campanha de outono', listId: lista.id, budgetCents: 200000 });
  await ctx.storageState({ path: join(__dirname, '..', '.local', 'visual-state.json') });
  await ctx.close();
});

test.use({ storageState: join(__dirname, '..', '.local', 'visual-state.json') });

async function audit(page: Page, name: string, url: string, vp: { name: string; width: number; height: number }, shot: boolean) {
  await page.setViewportSize({ width: vp.width, height: vp.height });
  await page.goto(url);
  await page.waitForLoadState('networkidle');
  await page.waitForTimeout(250);
  const m = await page.evaluate(() => {
    const overflow = document.documentElement.scrollWidth - document.documentElement.clientWidth;
    const clipped = [...document.querySelectorAll<HTMLElement>('a,button,input,select,textarea')].filter((el) => {
      const r = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && r.right < 0 && !el.closest('[aria-hidden="true"], .sr-only, [hidden]');
    }).length;
    return { overflow, clipped, err: /Algo deu errado|Application error/.test(document.body.innerText) };
  });
  if (shot) await page.screenshot({ path: join(SHOTS, `${name}__${vp.name}.png`), fullPage: false });
  const ok = m.overflow <= 1 && m.clipped === 0 && !m.err;
  results.push({ page: name, viewport: vp.name, overflowPx: m.overflow, clipped: m.clipped, ok });
  expect(m.err, `${name}@${vp.name}: tela de erro`).toBe(false);
  expect(m.overflow, `${name}@${vp.name}: rolagem horizontal`).toBeLessThanOrEqual(1);
  expect(m.clipped, `${name}@${vp.name}: elementos cortados`).toBe(0);
}

for (const vp of VIEWPORTS) {
  test(`Visual ${vp.name} — telas principais`, async ({ page, context }) => {
    test.setTimeout(240_000);
    const saved = await context.cookies();
    for (const [name, url, auth] of KEY) {
      if (!auth) { await context.clearCookies(); }
      const path = url === '@lead' ? `/leads/${leadId}` : url;
      await audit(page, name, path, vp, true);
      if (!auth) await context.addCookies(saved);
    }
  });
}

for (const vp of [VIEWPORTS[1], VIEWPORTS[5]]) {
  test(`Visual ${vp.name} — demais módulos`, async ({ page }) => {
    test.setTimeout(240_000);
    for (const [name, url] of OTHERS) await audit(page, name, url, vp, true);
  });
}

test.afterAll(async () => {
  const dir = join(__dirname, '..', 'docs', 'qa', 'reports');
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'visual-audit.json'), JSON.stringify({ generatedAt: new Date().toISOString(), viewports: VIEWPORTS.map((v) => v.name), checks: results }, null, 2));
});
