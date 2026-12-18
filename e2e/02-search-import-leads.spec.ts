import ExcelJS from 'exceljs';
import { expect, test, type Page } from '@playwright/test';
import { call, csvBuffer, makeLead, newTenant, uid } from './helpers';

const HEADER = ['empresa', 'cidade', 'uf', 'segmento', 'telefone', 'email', 'cnpj', 'porte'];
const rows = (n: number, tag: string) => Array.from({ length: n }, (_, i) => [`${tag} Empresa ${String(i + 1).padStart(2, '0')}`, i % 2 ? 'Londrina' : 'Curitiba', i % 2 ? 'PR' : 'SC', i % 3 ? 'Pizzaria' : 'Oficina mecânica', `(41) 9${String(8000 + i).padStart(4, '0')}-${String(1000 + i)}`, `contato${i}.${tag.toLowerCase()}@exemplo.test`, '', i % 2 ? 'ME' : 'EPP']);

async function importCsv(page: Page, buf: Buffer, name = 'planilha.csv') {
  await page.goto('/empresas');
  await page.getByRole('button', { name: 'Importar planilha' }).click();
  await page.getByTestId('import-file').setInputFiles({ name, mimeType: 'text/csv', buffer: buf });
  await expect(page.getByText('Pré-visualização (10 primeiras linhas)')).toBeVisible();
  await page.getByRole('button', { name: 'Confirmar importação' }).click();
  await expect(page.getByTestId('import-result')).toBeVisible({ timeout: 30_000 });
  const text = await page.getByTestId('import-result').innerText();
  await page.getByRole('dialog').getByRole('button', { name: 'Fechar', exact: true }).last().click();
  return text;
}

test.describe('Importação e pesquisa (CT009–CT030)', () => {
  test.beforeEach(async ({ page }) => { await newTenant(page, 'imp'); });

  test('CT023/CT030 importa CSV pela interface com pré-visualização e fica no histórico', async ({ page }) => {
    const res = await importCsv(page, csvBuffer([HEADER, ...rows(30, 'Alfa')]));
    expect(res).toContain('30 criada(s)');
    const h = await call(page.request, 'GET', '/imports');
    expect(h.body[0]).toMatchObject({ status: 'DONE', created: 30, filename: 'planilha.csv' });
  });

  test('CT009–CT016/CT017/CT018/CT020/CT021 busca por nome, segmento, cidade, UF, porte; sem resultado; limpar; paginação e ordenação', async ({ page }) => {
    await importCsv(page, csvBuffer([HEADER, ...rows(30, 'Beta')]));
    await page.goto('/empresas');
    await expect(page.getByText('30 empresa(s) encontrada(s)')).toBeVisible();
    // CT020 paginação
    await expect(page.getByText('página 1 de 2')).toBeVisible();
    await page.getByRole('button', { name: 'Próxima' }).click();
    await expect(page.getByText('página 2 de 2')).toBeVisible();
    // CT009 nome
    await page.getByLabel('Busca livre').fill('Beta Empresa 07');
    await page.getByRole('button', { name: 'Buscar' }).click();
    await expect(page.getByText('1 empresa(s) encontrada(s)')).toBeVisible();
    await expect(page.getByRole('cell', { name: /Beta Empresa 07/ }).first()).toBeVisible();
    // CT017 sem resultados + CT018 limpar
    await page.getByLabel('Busca livre').fill('inexistente-zzz');
    await page.getByRole('button', { name: 'Buscar' }).click();
    await expect(page.getByText('Nenhuma empresa encontrada')).toBeVisible();
    await page.getByRole('button', { name: 'Limpar' }).click();
    await expect(page.getByText('30 empresa(s) encontrada(s)')).toBeVisible();
    // CT012/CT013/CT014/CT015 e CT016 combinação
    await page.getByLabel('Segmento').fill('Pizzaria');
    await page.getByLabel('Cidade').fill('Londrina');
    await page.getByLabel('UF').fill('PR');
    await page.getByLabel('Porte').selectOption('ME');
    await page.getByRole('button', { name: 'Buscar' }).click();
    const api = await call(page.request, 'GET', '/companies?segment=Pizzaria&city=Londrina&state=PR&size=ME&pageSize=100');
    await expect(page.getByText(`${api.body.total} empresa(s) encontrada(s)`)).toBeVisible();
    expect(api.body.total).toBeGreaterThan(0);
    for (const c of api.body.items) expect(c).toMatchObject({ city: 'Londrina', state: 'PR', size: 'ME' });
    // CT021 ordenação (API)
    const asc = await call(page.request, 'GET', '/companies?sort=name&order=asc&pageSize=3');
    const desc = await call(page.request, 'GET', '/companies?sort=name&order=desc&pageSize=3');
    expect(asc.body.items[0].name).toBe('Beta Empresa 01');
    expect(desc.body.items[0].name).toBe('Beta Empresa 30');
  });

  test('CT019 salvar e reaplicar uma pesquisa', async ({ page }) => {
    await importCsv(page, csvBuffer([HEADER, ...rows(6, 'Gama')]));
    await page.goto('/empresas');
    await page.getByLabel('Segmento').fill('Pizzaria');
    await page.getByRole('button', { name: 'Buscar' }).click();
    await page.getByRole('button', { name: 'Salvar pesquisa' }).click();
    await page.getByLabel('Nome da pesquisa').fill('Pizzarias');
    await page.getByRole('button', { name: 'Salvar', exact: true }).click();
    await page.getByRole('button', { name: 'Limpar' }).click();
    await page.getByLabel('Pesquisas salvas').selectOption({ label: 'Pizzarias' });
    await expect(page.getByLabel('Segmento')).toHaveValue('Pizzaria');
  });

  test('CT024 importa XLSX real', async ({ page }) => {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('Empresas');
    ws.addRow(HEADER);
    for (const r of rows(5, 'Delta')) ws.addRow(r);
    const buf = Buffer.from(await wb.xlsx.writeBuffer());
    await page.goto('/empresas');
    await page.getByRole('button', { name: 'Importar planilha' }).click();
    await page.getByTestId('import-file').setInputFiles({ name: 'empresas.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer: buf });
    await page.getByRole('button', { name: 'Confirmar importação' }).click();
    await expect(page.getByTestId('import-result')).toContainText('5 criada(s)', { timeout: 30_000 });
  });

  test('CT025/CT026 arquivo inválido e coluna obrigatória ausente', async ({ page }) => {
    await page.goto('/empresas');
    await page.getByRole('button', { name: 'Importar planilha' }).click();
    await page.getByTestId('import-file').setInputFiles({ name: 'foto.png', mimeType: 'image/png', buffer: Buffer.from('nao e planilha') });
    await expect(page.getByText(/Formato não suportado/).first()).toBeVisible();
    await page.getByTestId('import-file').setInputFiles({ name: 'sem-nome.csv', mimeType: 'text/csv', buffer: csvBuffer([['cidade', 'uf'], ['Curitiba', 'PR']]) });
    await expect(page.getByText('Mapeie a coluna do nome da empresa para continuar.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Confirmar importação' })).toBeDisabled();
  });

  test('CT027/CT028/CT029 duplicados, incompletos e reimportação do mesmo arquivo', async ({ page }) => {
    const base = [HEADER, ['Repetida Ltda', 'Curitiba', 'PR', 'Oficina', '(41) 98888-7777', '', '', 'ME'], ['Repetida Ltda', 'Curitiba', 'PR', 'Oficina', '(41) 98888-7777', '', '', 'ME'], ['', 'Curitiba', 'PR', 'Oficina', '', '', '', ''], ['Telefone Ruim', 'Curitiba', 'PR', 'Oficina', '123', '', '', '']];
    const r1 = await importCsv(page, csvBuffer(base), 'dups.csv');
    expect(r1).toMatch(/1 criada\(s\)/);
    expect(r1).toMatch(/1 duplicada\(s\)/);
    expect(r1).toMatch(/[12] inválida\(s\)/);
    await page.goto('/empresas');
    await page.getByRole('button', { name: 'Importar planilha' }).click();
    await page.getByTestId('import-file').setInputFiles({ name: 'dups.csv', mimeType: 'text/csv', buffer: csvBuffer(base) });
    await expect(page.getByText(/já foi importado antes/)).toBeVisible();
    await page.getByRole('button', { name: 'Confirmar importação' }).click();
    await expect(page.getByTestId('import-result')).toContainText('0 criada(s)', { timeout: 30_000 });
  });

  test('CT022 consulta CNPJ na fonte real autorizada (BrasilAPI) e mostra origem', async ({ page }) => {
    await page.goto('/empresas');
    await page.getByRole('button', { name: 'Consultar CNPJ' }).click();
    await page.getByRole('dialog').getByLabel('CNPJ').fill('00.000.000/0001-91');
    await page.getByRole('dialog').getByRole('button', { name: 'Consultar', exact: true }).click();
    await expect(page.getByTestId('cnpj-result')).toContainText(/BANCO DO BRASIL/i, { timeout: 30_000 });
    await expect(page.getByTestId('cnpj-result')).toContainText(/brasilapi/i);
    // CNPJ inválido é recusado
    await page.getByRole('dialog').getByLabel('CNPJ').fill('11.111.111/1111-11');
    await page.getByRole('dialog').getByRole('button', { name: 'Consultar', exact: true }).click();
    await expect(page.getByText(/CNPJ inválido|Dados inválidos/).first()).toBeVisible();
  });
});

test.describe('Leads (CT031–CT039)', () => {
  test.beforeEach(async ({ page }) => { await newTenant(page, 'lead'); });

  test('CT031 cadastro manual pela interface valida entradas e calcula score', async ({ page }) => {
    await page.goto('/leads');
    await page.getByRole('button', { name: 'Novo lead' }).click();
    await page.getByRole('button', { name: 'Salvar lead' }).click();
    await expect(page.getByText('Informe o nome da empresa')).toBeVisible();
    await page.getByLabel('Nome da empresa *').fill('Padaria Pão Quente');
    await page.getByLabel('Telefone').fill('123');
    await page.getByRole('button', { name: 'Salvar lead' }).click();
    await expect(page.getByText(/Telefone inválido/)).toBeVisible();
    await page.getByLabel('Telefone').fill('(41) 99876-5432');
    await page.getByLabel('Cidade').fill('Curitiba');
    await page.getByRole('button', { name: 'Salvar lead' }).click();
    await expect(page.getByRole('link', { name: 'Padaria Pão Quente' })).toBeVisible();
  });

  test('CT032/CT037 editar dados atualiza o lead e registra histórico de score', async ({ page }) => {
    const lead = await makeLead(page, { name: 'Editar Ltda', segment: undefined });
    await page.goto(`/leads/${lead.id}`);
    await page.getByRole('button', { name: 'Editar dados' }).click();
    await page.getByLabel('Segmento').fill('Pizzaria');
    await page.getByLabel('Site').fill('https://editar.example.com');
    await page.getByRole('button', { name: 'Salvar', exact: true }).click();
    await expect(page.getByText('Pizzaria').first()).toBeVisible();
    const d = await call(page.request, 'GET', `/leads/${lead.id}`);
    expect(d.body.company.segment).toBe('Pizzaria');
    expect(d.body.scoreHistory.length).toBeGreaterThanOrEqual(1);
  });

  test('CT034/CT035/CT036 listas e distribuição para vendedor', async ({ page }) => {
    const a = await makeLead(page, { name: 'Lista A' });
    const b = await makeLead(page, { name: 'Lista B' });
    await page.goto('/listas');
    await page.getByRole('button', { name: 'Nova lista' }).first().click();
    await page.getByLabel('Nome *').fill('Prioritárias');
    await page.getByRole('button', { name: 'Criar' }).click();
    await page.getByRole('link', { name: 'Prioritárias' }).click();
    await page.getByRole('button', { name: 'Adicionar leads' }).click();
    await page.getByRole('row', { name: /Lista A|Lista B/ }).first();
    await page.getByRole('listitem').filter({ hasText: 'Lista A' }).getByRole('button', { name: 'Adicionar' }).click();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('link', { name: 'Lista A' })).toBeVisible();
    await page.getByRole('button', { name: 'Remover Lista A da lista' }).click();
    await expect(page.getByText('Lista vazia')).toBeVisible();
    // CT036 distribuição
    await page.goto('/leads');
    await page.getByRole('checkbox', { name: 'Selecionar todos' }).check();
    await page.getByRole('button', { name: /Atribuir 2 selecionado/ }).click();
    await page.getByRole('button', { name: 'Distribuir igualmente (rodízio)' }).click();
    await expect(page.getByText('Leads atribuídos.')).toBeVisible();
    const d = await call(page.request, 'GET', `/leads/${a.id}`);
    expect(d.body.ownerId).toBeTruthy();
    void b;
  });

  test('CT038/CT039 bloquear contato e impedir reimportação do mesmo contato', async ({ page }) => {
    const lead = await makeLead(page, { name: 'Bloquear Ltda', phone: '(41) 97777-6666' });
    await page.goto(`/leads/${lead.id}`);
    await page.getByRole('button', { name: 'Bloquear contato' }).click();
    await page.getByLabel('Motivo (opcional)').fill('pediu descadastro');
    await page.getByRole('button', { name: 'Bloquear', exact: true }).click();
    await expect(page.getByText(/Bloqueado — não contatar/)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Criar oportunidade' })).toHaveCount(0);
    // reimportação do mesmo telefone é barrada
    await page.goto('/empresas');
    await page.getByRole('button', { name: 'Importar planilha' }).click();
    await page.getByTestId('import-file').setInputFiles({ name: 'reimport.csv', mimeType: 'text/csv', buffer: csvBuffer([['empresa', 'telefone'], ['Bloquear Ltda Nova', '(41) 97777-6666']]) });
    await page.getByRole('button', { name: 'Confirmar importação' }).click();
    await expect(page.getByTestId('import-result')).toContainText('1 bloqueada(s) por supressão', { timeout: 30_000 });
    // registro de contato é recusado pela API
    const r = await call(page.request, 'POST', `/leads/${lead.id}/contact-log`, { channel: 'WHATSAPP', content: 'tentativa' });
    expect(r.status).toBe(422);
  });

  test('CT033 exclusão exige permissão (vendedor SDR não exclui; administrador sim)', async ({ page, browser }) => {
    const lead = await makeLead(page, { name: 'Excluir Ltda' });
    const sdr = `sdr.${uid()}@e2e.walletz.test`;
    await call(page.request, 'POST', '/users', { name: 'SDR', email: sdr, role: 'SDR', password: 'Senha!Teste2026' });
    const c2 = await browser.newContext({ baseURL: 'http://localhost:3015' });
    const p2 = await c2.newPage();
    await call(p2.request, 'POST', '/auth/login', { email: sdr, password: 'Senha!Teste2026' });
    expect((await call(p2.request, 'DELETE', `/leads/${lead.id}`)).status).toBe(403);
    await c2.close();
    expect((await call(page.request, 'DELETE', `/leads/${lead.id}`)).status).toBe(200);
    expect((await call(page.request, 'GET', `/leads/${lead.id}`)).status).toBe(404);
  });
});
