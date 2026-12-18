import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Browser } from '@playwright/test';
import { call, csvBuffer, email, loginUI, makeLead, newTenant, PASSWORD, uid } from './helpers';

const root = join(__dirname, '..');
const stack = (cmd: string, which: string) => execFileSync(process.execPath, [join(root, 'scripts', 'stack.mjs'), cmd, which], { env: { ...process.env, E2E: '1' }, encoding: 'utf8' });
// Credenciais de TESTE do SUPER_ADMIN local (criadas por prisma/seed.ts a partir de variáveis de ambiente; existem só no banco local).
const SUPER = { email: process.env.E2E_SUPER_EMAIL ?? 'super.e2e@walletz.test', password: process.env.E2E_SUPER_PASSWORD ?? 'Super!Senha2026e2e' };

async function asUser(browser: Browser, mail: string, pw = PASSWORD) {
  const ctx = await browser.newContext({ baseURL: 'http://localhost:3015', locale: 'pt-BR' });
  const page = await ctx.newPage();
  const r = await call(page.request, 'POST', '/auth/login', { email: mail, password: pw });
  expect(r.status, JSON.stringify(r.body)).toBe(200);
  return { ctx, page };
}

test.describe('Segurança e isolamento (CT088–CT094)', () => {
  test('CT088/CT090/CT091 Empresa A não enxerga, edita, exporta nem apaga dados da Empresa B', async ({ page, browser }) => {
    const a = await newTenant(page, 'A');
    const la = await makeLead(page, { name: 'Lead Exclusivo da A', phone: '(41) 95555-0001' });
    const oppA = (await call(page.request, 'POST', '/opportunities', { leadId: la.id, title: 'Opp da A', valueCents: 1000 })).body;
    const listA = (await call(page.request, 'POST', '/lists', { name: 'Lista da A' })).body;

    const b = await asNew(browser, 'B');
    // B não lista dados de A
    const leadsB = await call(b.page.request, 'GET', '/leads');
    expect(JSON.stringify(leadsB.body)).not.toContain('Lead Exclusivo da A');
    // acesso direto por ID → 404 (não vaza existência) em todos os recursos
    for (const [m, p] of [['GET', `/leads/${la.id}`], ['GET', `/opportunities/${oppA.id}`], ['GET', `/lists/${listA.id}`], ['DELETE', `/leads/${la.id}`]] as const) {
      expect((await call(b.page.request, m, p)).status, `${m} ${p}`).toBe(404);
    }
    expect((await call(b.page.request, 'PATCH', `/leads/${la.id}`, { status: 'QUALIFIED' })).status).toBe(404);
    expect((await call(b.page.request, 'POST', `/opportunities/${oppA.id}/move`, { toStage: 'IN_ANALYSIS', version: oppA.version })).status).toBe(404);
    // exportação de B não contém A
    const exp = await b.page.request.get('/api/v1/export/leads?format=csv');
    expect((await exp.text())).not.toContain('Lead Exclusivo da A');
    // URL direta na interface mostra “não encontrado”, não dados
    await b.page.goto(`/leads/${la.id}`);
    await expect(b.page.getByText(/não encontrad/i).first()).toBeVisible();
    // A continua intacta
    expect((await call(page.request, 'GET', `/leads/${la.id}`)).status).toBe(200);
    expect(a.id).not.toBe(b.id);
    await b.ctx.close();
  });

  async function asNew(browser: Browser, tag: string) {
    const ctx = await browser.newContext({ baseURL: 'http://localhost:3015', locale: 'pt-BR' });
    const page = await ctx.newPage();
    const t = await newTenant(page, tag);
    return { ctx, page, id: t.id };
  }

  test('CT089 permissões por perfil: menus e ações escondidos e bloqueados no backend', async ({ page, browser }) => {
    await newTenant(page, 'perm');
    const lead = await makeLead(page, { name: 'Perm Ltda' });
    const mk = async (role: string) => { const m = email(role.toLowerCase()); expect((await call(page.request, 'POST', '/users', { name: `Perfil ${role}`, email: m, role, password: PASSWORD })).status).toBe(201); return m; };
    const analyst = await mk('ANALYST');
    const client = await mk('AGENCY_CLIENT');
    const sdr = await mk('SDR');

    const an = await asUser(browser, analyst);
    expect((await call(an.page.request, 'POST', '/opportunities', { leadId: lead.id, title: 'x1' })).status).toBe(403);
    expect((await call(an.page.request, 'POST', '/campaigns', { name: 'Não pode' })).status).toBe(403);
    expect((await call(an.page.request, 'GET', '/users')).status).toBe(403);
    expect((await call(an.page.request, 'POST', '/meetings', { title: 'Nao pode', localStart: '2030-01-01T10:00', localEnd: '2030-01-01T11:00' })).status).toBe(403);
    await an.page.goto('/funil');
    await expect(an.page.getByRole('combobox', { name: /Mover/ })).toHaveCount(0);
    await an.ctx.close();

    const cl = await asUser(browser, client);
    expect((await call(cl.page.request, 'POST', '/leads', { name: 'Cliente não cria' })).status).toBe(403);
    expect((await call(cl.page.request, 'GET', '/export/leads?format=csv')).status).toBe(403);
    expect((await call(cl.page.request, 'GET', '/reports/executive')).status).toBe(200);
    await cl.ctx.close();

    const s = await asUser(browser, sdr);
    expect((await call(s.page.request, 'PATCH', '/tenant', { name: 'Invadida' })).status).toBe(403);
    expect((await call(s.page.request, 'GET', '/admin/tenants')).status).toBe(403);
    await s.page.goto('/administracao');
    await expect(s.page.getByText(/sem permissão|Acesso restrito|não autorizado/i).first()).toBeVisible();
    await s.ctx.close();
  });

  test('CT092 logs e auditoria não guardam senhas, tokens nem documentos em claro', async ({ page }) => {
    const t = await newTenant(page, 'logs');
    await call(page.request, 'POST', '/auth/login', { email: t.mail, password: 'SenhaErrada!999' });
    await call(page.request, 'POST', '/auth/forgot', { email: t.mail });
    const audit = JSON.stringify((await call(page.request, 'GET', '/audit')).body);
    expect(audit).not.toContain(PASSWORD);
    expect(audit).not.toContain('SenhaErrada!999');
    expect(audit).not.toMatch(/passwordHash|\$2[aby]\$/);
    const log = readFileSync(join(root, '.local', 'api.log'), 'utf8');
    expect(log).not.toContain(PASSWORD);
    expect(log).not.toContain('SenhaErrada!999');
  });

  test('CT093/CT094 credencial inválida é genérica e há bloqueio por tentativas e limite de requisições', async ({ page }) => {
    const t = await newTenant(page, 'lock');
    await call(page.request, 'POST', '/auth/logout');
    const generic = new Set<string>();
    for (let i = 0; i < 6; i++) {
      const r = await call(page.request, 'POST', '/auth/login', { email: t.mail, password: `errada-${i}-Abc12345` });
      generic.add(JSON.stringify([r.status, r.body?.error?.message]));
    }
    // a conta fica temporariamente bloqueada, mesmo com a senha correta
    const locked = await call(page.request, 'POST', '/auth/login', { email: t.mail, password: PASSWORD });
    expect([401, 423, 429]).toContain(locked.status);
    expect(locked.status).not.toBe(200);
    expect(generic.size).toBeLessThanOrEqual(2);
  });
});

test.describe('Interface (CT095–CT106)', () => {
  test('CT095/CT098 navegação completa: todos os menus abrem sem erro e com título', async ({ page }) => {
    await newTenant(page, 'nav');
    await page.goto('/');
    const nav = page.getByRole('navigation', { name: 'Navegação principal' });
    await expect(nav.getByRole('link', { name: 'Configurações' })).toBeVisible();
    const links = await nav.getByRole('link').all();
    const hrefs = [...new Set(await Promise.all(links.map((l) => l.getAttribute('href'))))].filter(Boolean) as string[];
    expect(hrefs.length).toBeGreaterThanOrEqual(15);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(`${e.message}`));
    for (const h of hrefs) {
      await page.goto(h);
      await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
      await expect(page.getByText('Algo deu errado')).toHaveCount(0);
    }
    expect(errors).toEqual([]);
  });

  test('CT097 navegação por teclado: skip-link, foco visível e modal com Esc', async ({ page }) => {
    await newTenant(page, 'kb');
    await page.goto('/leads');
    await page.keyboard.press('Tab');
    await expect(page.getByRole('link', { name: 'Pular para o conteúdo' })).toBeFocused();
    await page.getByRole('button', { name: 'Novo lead' }).focus();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
  });

  test('CT101/CT102/CT103/CT104 modais, mensagens de erro, estados vazios e carregamento', async ({ page }) => {
    await newTenant(page, 'ui');
    for (const [url, vazio] of [['/leads', /Nenhum lead/i], ['/funil', /Nenhuma oportunidade/i], ['/campanhas', /Nenhuma campanha/i], ['/listas', /Nenhuma lista/i]] as const) {
      await page.goto(url);
      await expect(page.getByText(vazio).first()).toBeVisible();
    }
    // carregamento e erro de API controlados por um único handler
    let mode: 'slow' | 'fail' | 'ok' = 'slow';
    await page.route('**/api/v1/leads*', async (route) => {
      if (mode === 'slow') { await new Promise((r) => setTimeout(r, 1500)); return route.continue().catch(() => undefined); }
      if (mode === 'fail') return route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ error: { code: 'INTERNAL', message: 'Erro interno' } }) });
      return route.continue();
    });
    await page.goto('/leads');
    await expect(page.getByRole('status').or(page.getByText(/Carregando/i)).first()).toBeVisible();
    mode = 'fail';
    await page.goto('/leads');
    await expect(page.getByRole('button', { name: /Tentar novamente/ })).toBeVisible({ timeout: 20_000 });
    mode = 'ok';
    await page.getByRole('button', { name: /Tentar novamente/ }).click();
    await expect(page.getByText(/Nenhum lead/i).first()).toBeVisible();
  });

  test('CT105 acentuação e textos: nenhuma tela mostra caracteres corrompidos ou textos de desenvolvimento', async ({ page }) => {
    await newTenant(page, 'txt');
    for (const url of ['/', '/empresas', '/leads', '/pesquisa-ia', '/listas', '/concorrentes', '/campanhas', '/funil', '/agenda', '/atividades', '/oportunidades', '/relatorios', '/integracoes', '/equipes', '/configuracoes', '/ajuda']) {
      await page.goto(url);
      await page.waitForLoadState('networkidle');
      const text = await page.locator('body').innerText();
      const moji = text.match(/.{0,30}(Ã[\u0080-\u00BF]|Â[\u0080-\u00BF]|\uFFFD).{0,30}/);
      const dev = text.match(/.{0,30}\b(undefined|NaN|\[object Object\]|lorem ipsum|TODO|FIXME)\b.{0,30}/i);
      expect(moji?.[0] ?? dev?.[0] ?? null, url).toBeNull();
    }
  });

  test('CT096/CT106 mobile: sem rolagem horizontal e menu em gaveta', async ({ page }) => {
    await newTenant(page, 'mob');
    await page.setViewportSize({ width: 390, height: 844 });
    for (const url of ['/', '/leads', '/funil', '/agenda', '/relatorios']) {
      await page.goto(url);
      await page.waitForLoadState('networkidle');
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow, `${url} estoura a largura`).toBeLessThanOrEqual(1);
    }
    await page.getByRole('button', { name: /Abrir menu/ }).click();
    await expect(page.getByRole('navigation', { name: 'Navegação principal' }).first()).toBeVisible();
  });
});

test.describe('Resiliência (CT107–CT115)', () => {
  test.describe.configure({ mode: 'serial' });

  test('CT107/CT109 reinício do backend preserva dados e sessão', async ({ page }) => {
    const t = await newTenant(page, 'rst');
    const lead = await makeLead(page, { name: 'Persistente Ltda' });
    stack('restart', 'api');
    expect((await call(page.request, 'GET', `/leads/${lead.id}`)).status).toBe(200); // sessão JWT continua válida
    await loginUI(page, t.mail);
    await page.goto('/leads');
    await expect(page.getByRole('link', { name: 'Persistente Ltda' })).toBeVisible();
  });

  test('CT108 reinício do frontend: a interface volta e o usuário continua autenticado', async ({ page }) => {
    await newTenant(page, 'rstweb');
    stack('restart', 'web');
    await page.goto('/leads');
    await expect(page.getByRole('heading', { level: 1, name: /Meus leads/ })).toBeVisible();
  });

  test('CT110 falha de integração externa: erro explícito e nada salvo como sucesso', async ({ page }) => {
    await newTenant(page, 'ext');
    const r = await call(page.request, 'POST', '/discovery/cnpj', { cnpj: '00.000.000/0000-00' });
    expect(r.status).toBeGreaterThanOrEqual(400);
    expect(r.body?.error?.code).toBeTruthy();
  });

  test('CT111/CT112 retomada de processamento e operação duplicada (idempotência)', async ({ page }) => {
    await newTenant(page, 'idem');
    const csv = csvBuffer([['empresa', 'cidade'], ['Idem 1', 'Curitiba'], ['Idem 2', 'Curitiba']]).toString('utf8');
    const pv = await page.request.post('/api/v1/imports/preview', { multipart: { file: { name: 'i.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) } } });
    expect(pv.status()).toBeLessThan(300);
    const prev = { body: await pv.json() };
    const confirm = () => call(page.request, 'POST', `/imports/${prev.body.batchId}/confirm`, { mapping: prev.body.suggestedMapping });
    const [x, y] = await Promise.all([confirm(), confirm()]);
    expect([x.status, y.status].every((s) => s < 500)).toBe(true);
    await expect.poll(async () => (await call(page.request, 'GET', '/companies?pageSize=100')).body.total, { timeout: 30_000 }).toBe(2);
  });

  test('CT113/CT114 backup e restauração isolada: contagens idênticas e o banco ativo não é tocado', async () => {
    const PGBIN = process.env.PGBIN ?? 'C:/Users/emman/scoop/apps/postgresql/current/bin';
    const env = { ...process.env, PGBIN };
    const db = (...args: string[]) => execFileSync(process.execPath, [join(root, 'scripts', 'db.mjs'), ...args], { encoding: 'utf8', env });
    const count = (database: string, table: string) => Number(execFileSync(join(PGBIN, 'psql.exe'), ['-h', '127.0.0.1', '-p', '5443', '-U', 'leads', '-d', database, '-At', '-c', `SELECT count(*) FROM "${table}"`], { encoding: 'utf8' }).trim());
    const out = db('backup');
    const file = out.match(/backup: (.+\.dump)/)?.[1]?.trim();
    expect(file).toBeTruthy();
    const before = { Tenant: count('walletz_leads', 'Tenant'), User: count('walletz_leads', 'User'), Company: count('walletz_leads', 'Company') };
    expect(db('restore', file!)).toMatch(/restaurado em walletz_leads_restore/);
    for (const t of Object.keys(before) as (keyof typeof before)[]) expect(count('walletz_leads_restore', t), t).toBe(before[t]);
    // o banco ativo continua intacto (o backup/restore não alterou contagens)
    expect(count('walletz_leads', 'Tenant')).toBeGreaterThanOrEqual(before.Tenant);
  });

});

test.describe('Jornadas comerciais (CT116–CT120)', () => {
  test('CT116/CT117/CT118/CT120 Jornada 1 — Walletz Corp: do cadastro à venda e ao relatório', async ({ page }) => {
    test.setTimeout(180_000);
    // 1. Cadastro e onboarding
    const id = uid();
    await page.goto('/cadastro');
    await page.getByLabel('Nome da empresa').fill(`Walletz Corp Jornada ${id}`);
    await page.getByLabel('Seu nome').fill('Gestora Jornada');
    await page.getByLabel('E-mail').fill(email('jornada1', id));
    await page.getByLabel('Senha', { exact: true }).fill(PASSWORD);
    await page.getByRole('checkbox').check();
    await page.getByRole('button', { name: 'Criar conta' }).click();
    await expect(page).toHaveURL(/primeiros-passos/);
    // 2. Portfólio (CT117) e ICP
    expect((await call(page.request, 'POST', '/products/seed-walletz')).status).toBeLessThan(300);
    expect((await call(page.request, 'PATCH', '/tenant', { icp: { segments: ['Oficina mecânica'], cnaePrefixes: [], states: ['PR'], cities: [], sizes: ['ME', 'EPP'], keywords: [] }, onboarded: true })).status).toBe(200);
    // 3. Importa empresas (CT118)
    await page.goto('/empresas');
    await page.getByRole('button', { name: 'Importar planilha' }).click();
    await page.getByTestId('import-file').setInputFiles({ name: 'jornada.csv', mimeType: 'text/csv', buffer: csvBuffer([['empresa', 'cidade', 'uf', 'segmento', 'telefone', 'porte'], ['Auto Center Alfa (Teste)', 'Curitiba', 'PR', 'Oficina mecânica', '(41) 93333-0001', 'ME'], ['Auto Center Beta (Teste)', 'Curitiba', 'PR', 'Oficina mecânica', '(41) 93333-0002', 'EPP'], ['Mercado Gama (Teste)', 'Recife', 'PE', 'Mercado', '(81) 93333-0003', 'ME']]) });
    await page.getByRole('button', { name: 'Confirmar importação' }).click();
    await expect(page.getByTestId('import-result')).toContainText('3 criada(s)', { timeout: 30_000 });
    await page.getByRole('dialog').getByRole('button', { name: 'Fechar', exact: true }).last().click();
    // 4. Transforma em leads e confere scores coerentes com o ICP
    await page.getByRole('checkbox', { name: 'Selecionar todas' }).check();
    await page.getByRole('button', { name: /Transformar 3/ }).click();
    await expect.poll(async () => (await call(page.request, 'GET', '/leads?pageSize=50')).body.total, { timeout: 20_000 }).toBe(3);
    await expect.poll(async () => (await call(page.request, 'GET', '/leads?pageSize=50')).body.items.every((l: any) => typeof l.score === 'number'), { timeout: 20_000 }).toBe(true);
    const leads = (await call(page.request, 'GET', '/leads?pageSize=50')).body.items;
    const alfa = leads.find((l: any) => l.company.name.includes('Alfa'));
    const gama = leads.find((l: any) => l.company.name.includes('Gama'));
    expect(alfa.score).toBeGreaterThan(gama.score);
    // 5. Lista + campanha com revisão humana (sem envio real)
    const lista = (await call(page.request, 'POST', '/lists', { name: 'Oficinas PR' })).body;
    await call(page.request, 'POST', `/lists/${lista.id}/leads`, { leadIds: [alfa.id] });
    const camp = (await call(page.request, 'POST', '/campaigns', { name: 'Jornada 1', listId: lista.id })).body;
    expect((await call(page.request, 'POST', `/campaigns/${camp.id}/status`, { status: 'ACTIVE' })).status).toBeLessThan(300);
    // 6. Oportunidade → reunião → realizada → proposta → venda
    const opp = (await call(page.request, 'POST', '/opportunities', { leadId: alfa.id, title: 'Walletz Pay para Auto Center Alfa', valueCents: 480000 })).body;
    let v = opp.version;
    const mv = async (toStage: string, extra: object = {}) => { const r = await call(page.request, 'POST', `/opportunities/${opp.id}/move`, { toStage, version: v, ...extra }); expect(r.status, `${toStage}: ${JSON.stringify(r.body)}`).toBeLessThan(300); v = r.body.version; };
    for (const st of ['IN_ANALYSIS', 'QUALIFIED', 'CONTACTED', 'IN_PROGRESS']) await mv(st);
    const past = { leadId: alfa.id, opportunityId: opp.id, title: 'Reunião de descoberta', startsAt: new Date(Date.now() - 7200_000).toISOString(), endsAt: new Date(Date.now() - 3600_000).toISOString(), retroactive: true };
    const meet = await call(page.request, 'POST', '/meetings', past);
    expect(meet.status, JSON.stringify(meet.body)).toBe(201);
    expect((await call(page.request, 'POST', `/meetings/${meet.body.id}/status`, { status: 'DONE' })).status).toBeLessThan(300);
    await mv('MEETING_DONE'); await mv('PROPOSAL_SENT'); await mv('NEGOTIATION'); await mv('WON', { contractedCents: 450000 });
    // 7. A visão geral e o relatório refletem exatamente o que aconteceu
    const dash = (await call(page.request, 'GET', '/dashboard')).body;
    const flat = JSON.stringify(dash);
    expect(flat).toContain('4500');
    await page.goto('/');
    await expect(page.getByText(/R\$\s*4\.500,00/).first()).toBeVisible();
    await page.goto('/funil');
    await expect(page.getByRole('region', { name: 'Venda realizada' }).getByText(/Contratado R\$\s*4\.500,00/)).toBeVisible();
    const rep = (await call(page.request, 'GET', '/reports/executive')).body;
    expect(JSON.stringify(rep)).toContain('450000');
  });

  test('CT119 Jornada 2 — Agência: empresa contratante isolada e relatório agregado por cliente', async ({ page, browser }) => {
    test.setTimeout(120_000);
    const sup = await call(page.request, 'POST', '/auth/login', { email: SUPER.email, password: SUPER.password });
    test.skip(sup.status !== 200, 'SUPER_ADMIN de teste não existe neste banco (execute o seed com variáveis de ambiente).');
    const cid = uid();
    const adminMail = email('cliente', cid);
    const created = await call(page.request, 'POST', '/agency/clients', { name: `Cliente Agência ${cid}`, adminName: 'Gestor do Cliente', adminEmail: adminMail, adminPassword: PASSWORD });
    expect(created.status, JSON.stringify(created.body)).toBeLessThan(300);
    const clientApp = await asUser(browser, adminMail);
    const own = await makeLeadAs(clientApp.page, 'Lead do Cliente');
    // o cliente enxerga apenas o seu; a agência vê só totais agregados, sem acessar os leads dele
    expect(JSON.stringify((await call(page.request, 'GET', '/leads')).body)).not.toContain('Lead do Cliente');
    expect((await call(page.request, 'GET', `/leads/${own.id}`)).status).toBe(404);
    const agg = await call(page.request, 'GET', '/reports/tenant');
    expect(JSON.stringify(agg.body)).toContain(`Cliente Agência ${cid}`);
    expect(JSON.stringify(agg.body)).not.toContain('Lead do Cliente');
    // o cliente não consegue cadastrar outras empresas (não é operador)
    expect((await call(clientApp.page.request, 'POST', '/agency/clients', { name: 'Intruso', adminName: 'Intruso X', adminEmail: email('intruso'), adminPassword: PASSWORD })).status).toBe(403);
    // Administração: SUPER_ADMIN vê as empresas na interface
    await loginUI(page, SUPER.email, SUPER.password);
    await page.goto('/administracao');
    await expect(page.getByText(`Cliente Agência ${cid}`)).toBeVisible();
    await clientApp.ctx.close();
  });

  test('CT120 Jornada 3 — Falha e recuperação: IA indisponível não trava a operação; backend reinicia sem perder o trabalho', async ({ page }) => {
    test.setTimeout(180_000);
    await newTenant(page, 'falha');
    const lead = await makeLead(page, { name: 'Jornada Falha Ltda', website: 'https://falha.example.test' });
    const ai = await call(page.request, 'POST', `/leads/${lead.id}/analysis`, {});
    expect([201, 503]).toContain(ai.status); // 503 explícito se a IA não estiver disponível; nunca sucesso falso
    if (ai.status === 503) expect(ai.body.error.code).toBe('AI_UNAVAILABLE');
    const opp = (await call(page.request, 'POST', '/opportunities', { leadId: lead.id, title: 'Falha e recuperação', valueCents: 10000 })).body;
    await call(page.request, 'POST', `/opportunities/${opp.id}/move`, { toStage: 'IN_ANALYSIS', version: opp.version });
    stack('restart', 'api');
    const after = await call(page.request, 'GET', `/opportunities/${opp.id}`);
    expect(after.status).toBe(200);
    expect(after.body.stage).toBe('IN_ANALYSIS');
    await page.goto('/funil');
    await expect(page.getByRole('region', { name: 'Em análise' }).getByText('Falha e recuperação')).toBeVisible();
  });

  async function makeLeadAs(page: import('@playwright/test').Page, name: string) { return makeLead(page, { name }); }
});
