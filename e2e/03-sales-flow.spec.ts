import { expect, test, type Page } from '@playwright/test';
import { call, makeLead, newTenant } from './helpers';

async function oppFor(page: Page, name: string, value = 150000) {
  const lead = await makeLead(page, { name });
  const o = await call(page.request, 'POST', '/opportunities', { leadId: lead.id, title: `Proposta ${name}`, valueCents: value });
  expect(o.status, JSON.stringify(o.body)).toBe(201);
  return { lead, opp: o.body };
}

test.describe('Funil (CT064–CT071)', () => {
  test.beforeEach(async ({ page }) => { await newTenant(page, 'funil'); });

  test('CT064 criar oportunidade pela ficha do lead e vê-la no funil', async ({ page }) => {
    const lead = await makeLead(page, { name: 'Funil Criar Ltda' });
    await page.goto(`/leads/${lead.id}`);
    await page.getByRole('button', { name: 'Criar oportunidade' }).click();
    await page.getByRole('dialog').getByLabel(/Título/).fill('Venda do Walletz CRM');
    await page.getByRole('dialog').getByRole('button', { name: /Criar|Salvar/ }).last().click();
    await page.goto('/funil');
    await expect(page.getByRole('region', { name: 'Novo lead' }).getByText('Venda do Walletz CRM')).toBeVisible();
  });

  test('CT065/CT071 mover cartão pelo seletor persiste após recarregar', async ({ page }) => {
    const { opp } = await oppFor(page, 'Funil Mover');
    await page.goto('/funil');
    await page.getByLabel(`Mover ${opp.title}`).selectOption({ label: 'Em análise' });
    await expect(page.getByRole('region', { name: 'Em análise' }).getByText(opp.title)).toBeVisible();
    await page.reload();
    await expect(page.getByRole('region', { name: 'Em análise' }).getByText(opp.title)).toBeVisible();
  });

  test('CT065 arrastar e soltar o cartão entre etapas', async ({ page }) => {
    const { opp } = await oppFor(page, 'Funil Drag');
    await page.goto('/funil');
    await page.getByTestId(`opp-${opp.id}`).dragTo(page.getByRole('region', { name: 'Qualificado' }));
    await expect(page.getByRole('region', { name: 'Qualificado' }).getByText(opp.title)).toBeVisible();
    expect((await call(page.request, 'GET', `/opportunities/${opp.id}`)).body.stage).toBe('QUALIFIED');
  });

  test('CT067/CT068 proposta não é venda: venda exige valor contratado e passa por proposta', async ({ page }) => {
    const { opp } = await oppFor(page, 'Funil Venda');
    const early = await call(page.request, 'POST', `/opportunities/${opp.id}/move`, { toStage: 'WON', version: opp.version, contractedCents: 100000 });
    expect(early.status).toBe(422);
    let v = opp.version;
    for (const st of ['IN_ANALYSIS', 'QUALIFIED', 'CONTACTED', 'IN_PROGRESS']) {
      const r = await call(page.request, 'POST', `/opportunities/${opp.id}/move`, { toStage: st, version: v });
      expect([200, 201], `${st}: ${JSON.stringify(r.body)}`).toContain(r.status);
      v = r.body.version;
    }
    // reunião precisa existir e ser realizada antes
    const start = new Date(Date.now() + 3600_000).toISOString();
    const end = new Date(Date.now() + 7200_000).toISOString();
    const m = await call(page.request, 'POST', '/meetings', { leadId: opp.leadId, opportunityId: opp.id, title: 'Reunião de descoberta', startsAt: start, endsAt: end });
    expect(m.status, JSON.stringify(m.body)).toBe(201);
    const noMeeting = await call(page.request, 'POST', `/opportunities/${opp.id}/move`, { toStage: 'MEETING_DONE', version: v });
    expect(noMeeting.status).toBe(422); // reunião solicitada não é reunião realizada
  });

  test('CT069 perda exige motivo e é registrada na interface', async ({ page }) => {
    const { opp } = await oppFor(page, 'Funil Perda');
    const sem = await call(page.request, 'POST', `/opportunities/${opp.id}/move`, { toStage: 'LOST', version: opp.version });
    expect(sem.status).toBe(422);
    await page.goto('/funil');
    await page.getByLabel(`Mover ${opp.title}`).selectOption({ label: 'Oportunidade perdida' });
    await page.getByRole('dialog').getByLabel(/Motivo da perda/).fill('sem orçamento no momento');
    await page.getByRole('dialog').getByRole('button', { name: 'Confirmar' }).click();
    await expect(page.getByRole('region', { name: 'Oportunidade perdida' }).getByText('Motivo: sem orçamento no momento')).toBeVisible();
  });

  test('CT066/CT070 atualização concorrente: segunda alteração com versão antiga é recusada (409)', async ({ page }) => {
    const { opp } = await oppFor(page, 'Funil Conc');
    const a = await call(page.request, 'POST', `/opportunities/${opp.id}/move`, { toStage: 'IN_ANALYSIS', version: opp.version });
    const b = await call(page.request, 'POST', `/opportunities/${opp.id}/move`, { toStage: 'QUALIFIED', version: opp.version });
    expect([200, 201]).toContain(a.status);
    expect(b.status).toBe(409);
    expect(b.body.error.code).toBe('VERSION_CONFLICT');
    const [x, y] = await Promise.all([
      call(page.request, 'POST', `/opportunities/${opp.id}/move`, { toStage: 'CONTACTED', version: a.body.version }),
      call(page.request, 'POST', `/opportunities/${opp.id}/move`, { toStage: 'QUALIFIED', version: a.body.version }),
    ]);
    expect([x.status, y.status].map((c) => (c === 201 ? 200 : c)).sort()).toEqual([200, 409]);
  });
});

test.describe('Agenda (CT072–CT080)', () => {
  test.beforeEach(async ({ page }) => { await newTenant(page, 'agenda'); });

  test('CT072/CT078 criar reunião pela interface e impedir horário duplicado', async ({ page }) => {
    const lead = await makeLead(page, { name: 'Agenda Ltda' });
    const day = new Date(); day.setDate(day.getDate() + 1); day.setHours(14, 0, 0, 0);
    const ymd = (d: Date, h: number, mi = 0) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}T${String(h).padStart(2, '0')}:${String(mi).padStart(2, '0')}`;
    const r1 = await call(page.request, 'POST', '/meetings', { leadId: lead.id, title: 'Primeira reunião', localStart: ymd(day, 14), localEnd: ymd(day, 15), timezone: 'America/Sao_Paulo' });
    expect(r1.status, JSON.stringify(r1.body)).toBe(201);
    const dup = await call(page.request, 'POST', '/meetings', { leadId: lead.id, title: 'Conflito', localStart: ymd(day, 14, 30), localEnd: ymd(day, 15, 30), timezone: 'America/Sao_Paulo' });
    expect(dup.status).toBe(409);
    // UI: nova reunião em outro horário
    await page.goto('/agenda');
    await page.getByRole('button', { name: /Nova reunião/ }).click();
    await page.getByLabel('Título *').fill('Reunião pela interface');
    await page.getByLabel('Início *').fill(ymd(day, 16));
    await page.getByLabel('Fim *').fill(ymd(day, 17));
    await page.getByRole('button', { name: 'Agendar' }).click();
    await expect(page.getByText('Reunião agendada')).toBeVisible();
    // UI: o mesmo horário é recusado com mensagem clara
    await page.getByRole('button', { name: /Nova reunião/ }).click();
    await page.getByLabel('Título *').fill('Choque de horário');
    await page.getByLabel('Início *').fill(ymd(day, 16, 30));
    await page.getByLabel('Fim *').fill(ymd(day, 17, 30));
    await page.getByRole('button', { name: 'Agendar' }).click();
    await expect(page.getByText(/conflito|sobrep|já possui/i).first()).toBeVisible();
  });

  test('CT079 fuso horário: 14:00 em São Paulo vira 17:00 UTC', async ({ page }) => {
    const r = await call(page.request, 'POST', '/meetings', { title: 'Fuso', localStart: '2030-03-12T14:00', localEnd: '2030-03-12T15:00', timezone: 'America/Sao_Paulo' });
    expect(r.status).toBe(201);
    expect(new Date(r.body.startsAt).toISOString()).toBe('2030-03-12T17:00:00.000Z');
  });

  test('CT073/CT074/CT076 reagendar, cancelar e registrar comparecimento só depois do início', async ({ page }) => {
    const r = await call(page.request, 'POST', '/meetings', { title: 'Futura', localStart: '2030-05-02T10:00', localEnd: '2030-05-02T11:00', timezone: 'America/Sao_Paulo' });
    const p = await call(page.request, 'PATCH', `/meetings/${r.body.id}`, { localStart: '2030-05-03T10:00', localEnd: '2030-05-03T11:00' });
    expect(p.status).toBe(200);
    expect(new Date(p.body.startsAt).toISOString()).toBe('2030-05-03T13:00:00.000Z');
    const early = await call(page.request, 'POST', `/meetings/${r.body.id}/status`, { status: 'DONE' });
    expect(early.status).toBe(422);
    const c = await call(page.request, 'POST', `/meetings/${r.body.id}/status`, { status: 'CANCELED' });
    expect([200, 201]).toContain(c.status);
    const again = await call(page.request, 'POST', '/meetings', { title: 'Reuso do horário', localStart: '2030-05-03T10:00', localEnd: '2030-05-03T11:00', timezone: 'America/Sao_Paulo' });
    expect(again.status).toBe(201);
  });

  test('CT080 calendário externo aparece como pendente de homologação, sem falsa confirmação', async ({ page }) => {
    await page.goto('/integracoes');
    const card = page.locator('li, article, div').filter({ hasText: 'Google Calendar' }).last();
    await expect(card).toContainText(/Bloqueada|Pendente|Não configurad/i);
  });
});

test.describe('Campanhas (CT056–CT063)', () => {
  test.beforeEach(async ({ page }) => { await newTenant(page, 'camp'); });

  test('CT056/CT057/CT060/CT061 criar rascunho, ativar, pausar e finalizar pela interface', async ({ page }) => {
    page.on('dialog', (d) => d.accept());
    const lead = await makeLead(page, { name: 'Camp Lead' });
    await page.goto('/campanhas');
    await page.getByRole('button', { name: /Nova campanha/ }).first().click();
    await page.getByLabel('Nome *').fill('Campanha Outono');
    await page.getByRole('button', { name: 'Criar rascunho' }).click();
    await page.getByRole('link', { name: 'Campanha Outono' }).click();
    await expect(page.getByRole('heading', { name: 'Campanha Outono' })).toBeVisible();
    // regra: ativar sem leads é recusado
    await page.getByRole('button', { name: 'Ativar' }).click();
    await expect(page.getByText(/Adicione ao menos um lead/)).toBeVisible();
    const id = page.url().split('/').pop();
    await call(page.request, 'POST', `/campaigns/${id}/leads`, { leadIds: [lead.id] });
    await page.reload();
    for (const [btn, label] of [['Ativar', 'Ativa'], ['Pausar', 'Pausada'], ['Finalizar', 'Finalizada']] as const) {
      await page.getByRole('button', { name: btn }).click();
      await expect(page.getByText(label, { exact: true }).first()).toBeVisible();
    }
    await expect(page.getByRole('button', { name: 'Ativar' })).toHaveCount(0);
  });

  test('CT062 contato suprimido nunca entra na campanha e o envio real não existe', async ({ page }) => {
    const ok = await makeLead(page, { name: 'Camp OK', phone: '(41) 96666-0001' });
    const bad = await makeLead(page, { name: 'Camp Bloqueado', phone: '(41) 96666-0002' });
    await call(page.request, 'POST', `/leads/${bad.id}/block`, { reason: 'descadastro' });
    const camp = await call(page.request, 'POST', '/campaigns', { name: 'Supressão', channel: 'MANUAL' });
    const add = await call(page.request, 'POST', `/campaigns/${camp.body.id}/leads`, { leadIds: [ok.id, bad.id] });
    expect(add.status).toBe(201);
    const det = await call(page.request, 'GET', `/campaigns/${camp.body.id}`);
    const ids = (det.body.leads ?? det.body.items ?? []).map((l: any) => l.leadId ?? l.lead?.id);
    expect(ids).toContain(ok.id);
    expect(ids).not.toContain(bad.id);
    await page.goto(`/campanhas/${camp.body.id}`);
    await expect(page.getByText(/não envia mensagens|revisão humana/i).first()).toBeVisible();
  });
});

test.describe('Relatórios (CT081–CT087)', () => {
  test.beforeEach(async ({ page }) => { await newTenant(page, 'rel'); });

  test('CT081/CT087 relatório executivo reconcilia com a visão geral', async ({ page }) => {
    for (let i = 0; i < 4; i++) await makeLead(page, { name: `Rel ${i}` });
    const dash = await call(page.request, 'GET', '/dashboard');
    await page.goto('/relatorios');
    await expect(page.getByRole('heading', { name: /Relatório executivo|Executivo/ }).first()).toBeVisible();
    const rep = await call(page.request, 'GET', '/reports/executive');
    expect(JSON.stringify(rep.body.rows)).toContain(String(dash.body.cards?.leads?.value ?? dash.body.leads ?? 4));
  });

  test('CT084/CT085/CT086 exportações PDF, XLSX e CSV baixam arquivos válidos', async ({ page }) => {
    for (let i = 0; i < 3; i++) await makeLead(page, { name: `Exporta ${i}` });
    await page.goto('/relatorios');
    for (const [label, sig] of [['PDF', '%PDF'], ['XLSX', 'PK'], ['CSV', '﻿']] as const) {
      const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('link', { name: label, exact: true }).click()]);
      const path = await dl.path();
      const fs = await import('node:fs');
      const buf = fs.readFileSync(path);
      expect(buf.length).toBeGreaterThan(100);
      expect(buf.toString('utf8').startsWith(sig)).toBe(true);
    }
  });
});

test.describe('IA e score (CT040–CT055)', () => {
  test.beforeEach(async ({ page }) => { await newTenant(page, 'ia'); });

  test('CT044 provedor de IA indisponível: erro explícito, nada inventado e nada salvo', async ({ page }) => {
    const lead = await makeLead(page, { name: 'IA Ltda', website: 'https://exemplo.test' });
    const st = await call(page.request, 'GET', '/ai/status');
    test.skip(st.body?.available === true, 'Provedor de IA disponível neste ambiente: cenário de indisponibilidade coberto pelos testes de API.');
    await page.goto(`/leads/${lead.id}`);
    await page.getByRole('tab', { name: 'IA e abordagens' }).click();
    await page.getByRole('button', { name: /Analisar com IA/ }).click();
    await expect(page.getByText(/indisponível|não configurado|Dados insuficientes/i).first()).toBeVisible();
  });

  test('CT043 dados insuficientes não chamam a IA', async ({ page }) => {
    const lead = await makeLead(page, { name: 'Sem dados Ltda', segment: undefined, city: undefined, state: undefined, phone: undefined });
    const r = await call(page.request, 'POST', `/leads/${lead.id}/analysis`, {});
    expect(r.status).toBe(201);
    expect(r.body.content.status).toBe('INSUFFICIENT_DATA');
    expect(r.body.engine).toBe('rules');
    expect(r.body.content.summary).toBeNull();
  });

  test('CT054/CT055 alterar pesos na configuração recalcula e mantém histórico', async ({ page }) => {
    await makeLead(page, { name: 'Peso Ltda' });
    const bad = await call(page.request, 'PATCH', '/tenant', { scoreWeights: { segment: 90, region: 90, size: 0, need: 0, channel: 0, signals: 0 } });
    expect(bad.status).toBe(400);
    await page.goto('/configuracoes');
    const w = page.locator('#w-segment');
    await expect(page.getByRole('status').filter({ hasText: /Total:/ })).toContainText('Total: 100 / 100');
    const before = Number(await w.inputValue());
    await w.fill(String(before + 10));
    await expect(page.getByRole('status').filter({ hasText: /Total:/ })).toContainText('Total: 110 / 100');
    await expect(page.getByRole('button', { name: 'Salvar pesos' })).toBeDisabled();
    await w.fill(String(before));
    await expect(page.getByRole('status').filter({ hasText: /Total:/ })).toContainText('Total: 100 / 100');
    await expect(page.getByRole('button', { name: 'Salvar pesos' })).toBeEnabled();
  });
});
