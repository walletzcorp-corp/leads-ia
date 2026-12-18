import ExcelJS from 'exceljs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CompaniesService } from '../src/modules/search/companies.service';
import { api, boot, createUser, Harness, resetDb, signup } from './helpers';

let h: Harness;
let A: Awaited<ReturnType<typeof signup>>;
let B: Awaited<ReturnType<typeof signup>>;

beforeAll(async () => {
  h = await boot();
  await resetDb(h.prisma);
  A = await signup(h, 'Empresa A');
  B = await signup(h, 'Empresa B');
});
afterAll(async () => { await h.close(); });

const csv = (rows: string[][]) => Buffer.from(rows.map((r) => r.join(',')).join('\n'), 'utf8');

async function importCsv(agent: any, content: Buffer, name = 'leads.csv') {
  const p = await agent.post(api('/imports/preview')).attach('file', content, name);
  if (p.status !== 201) return { preview: p };
  const c = await agent.post(api(`/imports/${p.body.batchId}/confirm`)).send({ mapping: p.body.suggestedMapping });
  await h.jobs.runOnce(10);
  const done = c.status === 201 ? await agent.get(api(`/imports/${p.body.batchId}`)) : null;
  return { preview: p, confirm: c, done };
}

describe('Importação CSV/XLSX', () => {
  const header = ['Razão Social', 'CNPJ', 'Cidade', 'UF', 'Segmento', 'Telefone', 'E-mail', 'Site', 'Porte'];

  it('CT023 importa CSV com mapeamento sugerido, validação e histórico (CT030)', async () => {
    const file = csv([
      header,
      ['Oficina Alfa Ltda', '00.000.000/0001-91', 'Curitiba', 'PR', 'Oficina mecânica', '(41) 3333-4444', 'contato@alfa.com.br', '', 'ME'],
      ['Oficina Beta', '', 'Curitiba', 'PR', 'Oficina mecânica', '(41) 99999-1111', '', 'betaoficina.com.br', 'EPP'],
      ['Clínica Gama', '', 'Joinville', 'SC', 'Clínica odontológica', '(47) 3030-2020', 'gama@clinicagama.com.br', '', 'ME'],
    ]);
    const r = await importCsv(A.agent, file);
    expect(r.preview.body.suggestedMapping.name).toBe('Razão Social');
    expect(r.preview.body.totalRows).toBe(3);
    expect(r.done!.body).toMatchObject({ status: 'DONE', created: 3, duplicates: 0, invalid: 0 });
    const hist = await A.agent.get(api('/imports'));
    expect(hist.body).toHaveLength(1);
    expect(hist.body[0].filename).toBe('leads.csv');
  });

  it('CT027/CT029 reimportação não duplica e avisa que o arquivo já foi importado', async () => {
    const file = csv([header, ['Oficina Alfa Ltda', '00.000.000/0001-91', 'Curitiba', 'PR', 'Oficina mecânica', '(41) 3333-4444', 'contato@alfa.com.br', '', 'ME']]);
    const first = await importCsv(A.agent, file, 'reimport.csv');
    expect(first.done!.body.duplicates).toBe(1);
    const second = await importCsv(A.agent, file, 'reimport.csv');
    expect(second.preview.body.alreadyImportedAt).toBeTruthy();
    expect(second.done!.body.created).toBe(0);
    expect((await A.agent.get(api('/companies?q=Alfa'))).body.total).toBe(1);
  });

  it('CT025/CT026/CT028 arquivo inválido, colunas ausentes e registros incompletos', async () => {
    const bad = await A.agent.post(api('/imports/preview')).attach('file', Buffer.from('%PDF-1.4 não é planilha'), 'doc.pdf');
    expect(bad.status).toBe(400);
    const empty = await A.agent.post(api('/imports/preview')).attach('file', Buffer.from('   '), 'vazio.csv');
    expect(empty.status).toBe(400);
    const noName = await importCsv(A.agent, csv([['Cidade', 'UF'], ['Curitiba', 'PR']]), 'sem-nome.csv');
    expect(noName.preview.body.missingRequired).toEqual(['name']);
    const confirm = await A.agent.post(api(`/imports/${noName.preview.body.batchId}/confirm`)).send({ mapping: { city: 'Cidade' } });
    expect(confirm.status).toBe(400);
    expect(confirm.body.error.code).toBe('MISSING_COLUMNS');
    const mixed = await importCsv(A.agent, csv([
      header,
      ['', '', 'Curitiba', 'PR', '', '', '', '', ''],
      ['Empresa CNPJ Ruim', '11.111.111/1111-11', 'Curitiba', 'PR', '', '', '', '', ''],
      ['Empresa Email Ruim', '', 'Curitiba', 'PR', '', '', 'nao-e-email', '', ''],
      ['Empresa Boa Ltda', '', 'Curitiba', 'PR', 'Padaria', '', '', '', ''],
    ]), 'misto.csv');
    expect(mixed.done!.body).toMatchObject({ created: 1, invalid: 3 });
    expect(mixed.done!.body.errors.map((e: any) => e.row)).toEqual([2, 3, 4]);
    const errs = await A.agent.get(api(`/imports/${mixed.preview.body.batchId}/errors.csv`));
    expect(errs.status).toBe(200);
    expect(errs.text).toContain('CNPJ inválido');
  });

  it('CT024 importa XLSX real', async () => {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('Leads');
    ws.addRow(['Empresa', 'Cidade', 'UF', 'Segmento', 'Telefone']);
    ws.addRow(['Pizzaria São Paulo Ltda', 'Foz do Iguaçu', 'PR', 'Pizzaria', '(45) 3523-1010']);
    ws.addRow(['Restaurante Ação & Sabor', 'Foz do Iguaçu', 'PR', 'Restaurante', '(45) 99988-7766']);
    const buf = Buffer.from(await wb.xlsx.writeBuffer());
    const r = await importCsv(A.agent, buf, 'planilha.xlsx');
    expect(r.preview.body.format).toBe('xlsx');
    expect(r.done!.body.created).toBe(2);
    const res = await A.agent.get(api('/companies?q=Ação'));
    expect(res.body.items[0].name).toBe('Restaurante Ação & Sabor'); // acentuação preservada
    const bad = await A.agent.post(api('/imports/preview')).attach('file', Buffer.from('PK nao-e-xlsx-de-verdade'), 'quebrado.xlsx');
    expect(bad.status).toBe(400);
  });

  it('CT112 confirmar o mesmo lote duas vezes não duplica o processamento', async () => {
    const p = await A.agent.post(api('/imports/preview')).attach('file', csv([['Empresa'], ['Duplo Clique Ltda']]), 'duplo.csv');
    const m = p.body.suggestedMapping;
    const [c1, c2] = await Promise.all([
      A.agent.post(api(`/imports/${p.body.batchId}/confirm`)).send({ mapping: m }),
      A.agent.post(api(`/imports/${p.body.batchId}/confirm`)).send({ mapping: m }),
    ]);
    expect([c1.status, c2.status].sort()).toEqual([201, 409]);
    await h.jobs.runOnce(10);
    expect((await A.agent.get(api('/companies?q=Duplo Clique'))).body.total).toBe(1);
  });
});

describe('Escala da importação', () => {
  it('CT029b consulta de supressão em lote grande (10 mil linhas) não estoura o limite de parâmetros do PostgreSQL', async () => {
    const svc = new CompaniesService(h.prisma);
    await h.prisma.suppression.create({ data: { tenantId: A.tenantId, kind: 'PHONE', value: '41999990007', reason: 'teste' } });
    const drafts = Array.from({ length: 10000 }, (_, i) => ({ phone: `(41) 9${String(9000 + (i % 1000)).padStart(4, '0')}-${String(i).padStart(4, '0')}`, email: `escala${i}@teste.walletz.dev` }));
    drafts.push({ phone: '(41) 99999-0007', email: '' });
    const set = await svc.suppressedSet(A.tenantId, drafts);
    expect(set.has('PHONE:41999990007')).toBe(true);
    expect(set.size).toBe(1);
  }, 60_000);
});

describe('Pesquisa de empresas', () => {
  it('CT009–CT016 filtros por nome, CNPJ, CNAE, segmento, cidade, estado, porte e combinação', async () => {
    const get = async (qs: string) => (await A.agent.get(api(`/companies?${qs}`))).body;
    expect((await get('q=alfa')).total).toBe(1);
    expect((await get('cnpj=00000000000191')).total).toBe(1);
    await h.prisma.company.updateMany({ where: { tenantId: A.tenantId, name: 'Oficina Beta' }, data: { cnae: '4520001' } });
    expect((await get('cnae=4520')).items.map((c: any) => c.name)).toEqual(['Oficina Beta']);
    expect((await get('segment=odontol')).total).toBe(1);
    expect((await get('city=curitiba')).total).toBeGreaterThanOrEqual(3);
    expect((await get('state=SC')).items[0].name).toBe('Clínica Gama');
    expect((await get('size=EPP')).total).toBe(1);
    const combo = await get('state=PR&city=Curitiba&size=ME&segment=oficina');
    expect(combo.items.map((c: any) => c.name)).toEqual(['Oficina Alfa Ltda']);
  });

  it('CT017/CT018 sem resultados e limpeza dos filtros', async () => {
    const none = await A.agent.get(api('/companies?q=zzzinexistente'));
    expect(none.body.total).toBe(0);
    expect(none.body.items).toEqual([]);
    const all = await A.agent.get(api('/companies'));
    expect(all.body.total).toBeGreaterThan(5);
  });

  it('CT020/CT021 paginação e ordenação', async () => {
    const p1 = await A.agent.get(api('/companies?pageSize=3&page=1&sort=name&order=asc'));
    const p2 = await A.agent.get(api('/companies?pageSize=3&page=2&sort=name&order=asc'));
    expect(p1.body.items).toHaveLength(3);
    expect(p1.body.pages).toBeGreaterThan(1);
    const names = [...p1.body.items, ...p2.body.items].map((c: any) => c.name);
    expect(new Set(names).size).toBe(names.length);
    expect(names.slice(0, 3)).toEqual([...names.slice(0, 3)].sort((a, b) => a.localeCompare(b, 'pt')));
    const desc = await A.agent.get(api('/companies?pageSize=1&sort=name&order=desc'));
    expect(desc.body.items[0].name >= p1.body.items[0].name).toBe(true);
    expect((await A.agent.get(api('/companies?pageSize=9999'))).status).toBe(400);
  });

  it('CT019 pesquisa salva pode ser repetida', async () => {
    const s = await A.agent.post(api('/saved-searches')).send({ name: 'Oficinas em Curitiba', filters: { city: 'Curitiba', segment: 'oficina' } });
    expect(s.status).toBe(201);
    const run = await A.agent.post(api(`/saved-searches/${s.body.id}/run`));
    expect(run.body.total).toBe(2);
    expect((await A.agent.get(api('/saved-searches'))).body[0].lastCount).toBe(2);
  });

  it('filtros especiais: sem site, com canal, ainda não trabalhadas', async () => {
    await h.prisma.company.updateMany({ where: { tenantId: A.tenantId, name: 'Clínica Gama' }, data: { websiteStatus: 'NOT_IDENTIFIED' } });
    expect((await A.agent.get(api('/companies?websiteStatus=NOT_IDENTIFIED'))).body.items.map((c: any) => c.name)).toContain('Clínica Gama');
    expect((await A.agent.get(api('/companies?hasChannel=true'))).body.total).toBeGreaterThan(3);
    expect((await A.agent.get(api('/companies?notWorked=true'))).body.total).toBeGreaterThan(3);
  });

  it('CT022 consulta CNPJ na fonte real (BrasilAPI) grava empresa com origem e licença', async () => {
    h.http.impl = async (url: any) => {
      expect(String(url)).toContain('brasilapi.com.br/api/cnpj/v1/00000000000191');
      return new Response(JSON.stringify({
        cnpj: '00000000000191', razao_social: 'BANCO DO BRASIL SA', nome_fantasia: 'DIRECAO GERAL', cnae_fiscal: 6422100, cnae_fiscal_descricao: 'Bancos múltiplos, com carteira comercial',
        uf: 'DF', municipio: 'BRASILIA', bairro: 'ASA SUL', cep: '70040912', porte: 'DEMAIS', data_inicio_atividade: '1966-08-01', descricao_situacao_cadastral: 'ATIVA',
        capital_social: 120000000000, ddd_telefone_1: '6134939002', qsa: [{ nome_socio: 'FULANO DE TAL', qualificacao_socio: 'Diretor' }],
      }), { status: 200 });
    };
    const r = await A.agent.post(api('/discovery/cnpj')).send({ cnpj: '00.000.000/0001-91' });
    expect(r.status).toBe(201);
    expect(r.body.company).toMatchObject({ cnpj: '00000000000191', city: 'BRASILIA', source: 'brasilapi', size: 'DEMAIS' });
    expect(r.body.company.sourceLicense).toMatch(/Receita Federal/);
    expect(r.body.created).toBe(false); // mescla com a Oficina Alfa já importada (mesmo CNPJ)
    expect(r.body.company.phone).toBe('(41) 3333-4444'); // contato informado pelo usuário é preservado
    expect((await A.agent.post(api('/discovery/cnpj')).send({ cnpj: '11.111.111/1111-11' })).status).toBe(400);
  });

  it('CT110 falha da fonte externa não gera sucesso falso', async () => {
    h.http.impl = async () => { throw new Error('ECONNRESET'); };
    const r = await A.agent.post(api('/discovery/cnpj')).send({ cnpj: '33.000.167/0001-01' });
    expect(r.status).toBe(502);
    expect(r.body.error.code).toBe('SOURCE_UNAVAILABLE');
    h.http.impl = async () => new Response('{}', { status: 404 });
    expect((await A.agent.post(api('/discovery/cnpj')).send({ cnpj: '33.000.167/0001-01' })).status).toBe(404);
  });

  it('descoberta OSM: job assíncrono, deduplicação e retomada após falha (CT111)', async () => {
    process.env.OVERPASS_URLS = 'https://overpass.teste/api';
    const osm = (n: number) => new Response(JSON.stringify({ elements: Array.from({ length: n }, (_, i) => ({ type: 'node', id: 1000 + i, lat: -25.43, lon: -49.27, tags: { name: `Auto Mecânica OSM ${i}`, shop: 'car_repair', phone: '+55 41 3030-000' + i, 'addr:suburb': 'Centro' } })) }), { status: 200 });
    let calls = 0;
    h.http.impl = async (_u: any, init: any) => {
      calls++;
      expect(String(init.body)).toContain('car_repair');
      if (calls === 1) throw new Error('timeout');
      return osm(3);
    };
    const start = await A.agent.post(api('/discovery/search')).send({ segment: 'oficina mecânica', city: 'Curitiba', state: 'PR', limit: 10, idempotencyKey: 'k1' });
    expect(start.status).toBe(201);
    const again = await A.agent.post(api('/discovery/search')).send({ segment: 'oficina mecânica', city: 'Curitiba', state: 'PR', limit: 10, idempotencyKey: 'k1' });
    expect(again.body.jobId).toBe(start.body.jobId);
    expect(again.body.duplicate).toBe(true);
    await h.jobs.runOnce();
    let job = (await A.agent.get(api(`/jobs/${start.body.jobId}`))).body;
    expect(job.status).toBe('QUEUED'); // falhou e foi reagendada com backoff
    expect(job.lastError).toMatch(/indisponível/);
    await h.prisma.job.update({ where: { id: start.body.jobId }, data: { runAt: new Date() } });
    await h.jobs.runOnce();
    job = (await A.agent.get(api(`/jobs/${start.body.jobId}`))).body;
    expect(job).toMatchObject({ status: 'DONE', result: { found: 3, created: 3 } });
    const found = await A.agent.get(api('/companies?source=osm'));
    expect(found.body.total).toBe(3);
    expect(found.body.items[0]).toMatchObject({ sourceLicense: expect.stringContaining('OpenStreetMap'), websiteStatus: 'NOT_IDENTIFIED' });
    // novo job idêntico não duplica empresas
    const second = await A.agent.post(api('/discovery/search')).send({ segment: 'oficina mecânica', city: 'Curitiba', state: 'PR', limit: 10, idempotencyKey: 'k2' });
    await h.jobs.runOnce();
    expect((await A.agent.get(api(`/jobs/${second.body.jobId}`))).body.result).toMatchObject({ created: 0, updated: 3 });
    expect((await A.agent.get(api('/companies?source=osm'))).body.total).toBe(3);
  });

  it('segmento sem mapeamento falha de forma definitiva e explicada', async () => {
    const s = await A.agent.post(api('/discovery/search')).send({ segment: 'fabricação de foguetes', city: 'Curitiba', state: 'PR', limit: 5 });
    await h.jobs.runOnce();
    const job = (await A.agent.get(api(`/jobs/${s.body.jobId}`))).body;
    expect(job.status).toBe('FAILED');
    expect(job.lastError).toMatch(/mapeamento/);
  });
});

describe('Leads, listas e bloqueio', () => {
  let leadId: string;

  it('CT031 cadastro manual valida entradas e calcula score', async () => {
    await A.agent.patch(api('/tenant')).send({ icp: { segments: ['oficina'], cnaePrefixes: [], states: ['PR'], cities: ['Curitiba'], sizes: ['ME'] } });
    const r = await A.agent.post(api('/leads')).send({ name: 'Mecânica do Zé', city: 'Curitiba', state: 'PR', segment: 'Oficina mecânica', size: 'ME', phone: '(41) 3222-1111', email: 'ze@mecanicaze.com.br' });
    expect(r.status).toBe(201);
    leadId = r.body.id;
    expect(r.body.score).toBe(50);
    expect(r.body.scoreBreakdown.band).toBe('LOW');
    expect(r.body.scoreHistory).toHaveLength(1);
    expect((await A.agent.post(api('/leads')).send({ name: 'X' })).status).toBe(400);
    expect((await A.agent.post(api('/leads')).send({ name: 'Mecânica do Zé', city: 'Curitiba' })).status).toBe(409);
    expect((await A.agent.post(api('/leads')).send({ name: 'Ruim Ltda', phone: '123' })).status).toBe(400);
  });

  it('CT032/CT037 edição persiste e gera histórico de pontuação', async () => {
    const r = await A.agent.patch(api(`/leads/${leadId}`)).send({ website: 'mecanicaze.com.br', status: 'QUALIFIED', nextAction: 'Ligar na segunda' });
    expect(r.body.company.website).toBe('https://mecanicaze.com.br');
    const fresh = await A.agent.get(api(`/leads/${leadId}`));
    expect(fresh.body.status).toBe('QUALIFIED');
    expect(fresh.body.nextAction).toBe('Ligar na segunda');
    const needs = await A.agent.patch(api(`/leads/${leadId}`)).send({ confirmedNeeds: ['no_social', 'automation_potential'] });
    expect(needs.body.scoreHistory.length).toBeGreaterThanOrEqual(2);
    expect(needs.body.scoreBreakdown.needs.every((n: any) => n.confirmed || n.key !== 'automation_potential')).toBe(true);
  });

  it('CT034/CT035 listas: criar, adicionar, remover, clonar e duplicidades', async () => {
    const list = await A.agent.post(api('/lists')).send({ name: 'Curitiba Prioridade' });
    expect(list.status).toBe(201);
    const comp = await A.agent.get(api('/companies?q=Oficina Beta'));
    const conv = await A.agent.post(api('/leads/from-companies')).send({ companyIds: [comp.body.items[0].id], listId: list.body.id });
    expect(conv.body).toMatchObject({ created: 1, existing: 0 });
    await A.agent.post(api(`/lists/${list.body.id}/leads`)).send({ leadIds: [leadId] });
    expect((await A.agent.get(api(`/lists/${list.body.id}`))).body.total).toBeGreaterThanOrEqual(1);
    const clone = await A.agent.post(api(`/lists/${list.body.id}/clone`)).send({});
    expect(clone.body.name).toBe('Curitiba Prioridade (cópia)');
    expect((await A.agent.get(api('/lists'))).body.find((l: any) => l.id === clone.body.id).count).toBeGreaterThanOrEqual(1);
    const rm = await A.agent.delete(api(`/lists/${list.body.id}/leads/${leadId}`));
    expect(rm.body.removed).toBe(1);
    expect((await A.agent.post(api('/lists')).send({ name: 'Curitiba Prioridade' })).status).toBe(409);
    expect((await A.agent.delete(api(`/lists/${clone.body.id}`))).status).toBe(200);
  });

  it('CT036 distribuição entre vendedores (round-robin) e validação de responsável', async () => {
    const s1 = await createUser(A, h, 'SDR', 'Vendedor Um');
    const s2 = await createUser(A, h, 'SDR', 'Vendedor Dois');
    const all = await A.agent.get(api('/leads?pageSize=50'));
    const ids = all.body.items.map((l: any) => l.id);
    const r = await A.agent.post(api('/leads/assign')).send({ leadIds: ids, ownerIds: [s1.id, s2.id] });
    expect(r.body.assigned).toBe(ids.length);
    const mine = await s1.agent.get(api(`/leads?ownerId=${s1.id}`));
    expect(Math.abs(mine.body.total - (ids.length - mine.body.total))).toBeLessThanOrEqual(1);
    expect((await s1.agent.post(api('/leads/assign')).send({ leadIds: ids, ownerId: s1.id })).status).toBe(403); // SDR não distribui
    const foreign = await A.agent.post(api('/leads/assign')).send({ leadIds: ids, ownerId: B.userId });
    expect(foreign.status).toBe(400); // responsável de outra empresa
  });

  it('CT038/CT039/CT062 bloqueio suprime contato, recusa registro e reimportação', async () => {
    const lead = await A.agent.get(api(`/leads/${leadId}`));
    const blocked = await A.agent.post(api(`/leads/${leadId}/block`)).send({ reason: 'Pediu para não ser contatado' });
    expect(blocked.body).toMatchObject({ blocked: true, status: 'BLOCKED', suppressed: true });
    const log = await A.agent.post(api(`/leads/${leadId}/contact-log`)).send({ channel: 'CALL', content: 'tentativa' });
    expect(log.status).toBe(422);
    expect(log.body.error.code).toBe('SUPPRESSED');
    expect((await A.agent.post(api(`/leads/${leadId}/approaches`)).send({ kind: 'FIRST_CONTACT', tone: 'DIRECT' })).status).toBe(422);
    expect((await A.agent.post(api('/opportunities')).send({ leadId, title: 'Teste' })).status).toBe(422);
    const re = await importCsv(A.agent, csv([['Empresa', 'Telefone'], ['Nome Diferente Ltda', lead.body.company.phone]]), 'reimport-bloqueado.csv');
    expect(re.done!.body).toMatchObject({ blocked: 1, created: 0 });
    expect((await A.agent.post(api('/leads')).send({ name: 'Outro Nome Ltda', phone: lead.body.company.phone })).status).toBe(422);
    const exported = await A.agent.get(api('/export/leads?format=csv'));
    expect(exported.text).not.toContain('Mecânica do Zé');
    const un = await A.agent.post(api(`/leads/${leadId}/unblock`));
    expect(un.body).toMatchObject({ blocked: false, suppressed: false });
  });

  it('CT033 exclusão exige permissão e confirma remoção', async () => {
    const mgr = await createUser(A, h, 'SALES_MANAGER');
    const sdr = await createUser(A, h, 'SDR');
    const tmp = await A.agent.post(api('/leads')).send({ name: 'Para Excluir Ltda', city: 'Curitiba' });
    expect((await sdr.agent.delete(api(`/leads/${tmp.body.id}`))).status).toBe(403);
    expect((await mgr.agent.delete(api(`/leads/${tmp.body.id}`))).status).toBe(200);
    expect((await A.agent.get(api(`/leads/${tmp.body.id}`))).status).toBe(404);
  });
});

describe('Isolamento entre empresas (CT088–CT091)', () => {
  it('Empresa B não enxerga nem altera dados da Empresa A em nenhuma rota', async () => {
    const lead = (await A.agent.get(api('/leads?pageSize=1'))).body.items[0];
    const company = lead.company;
    const list = (await A.agent.get(api('/lists'))).body[0] ?? (await A.agent.post(api('/lists')).send({ name: 'Lista Privada A' })).body;
    const opp = (await A.agent.post(api('/opportunities')).send({ leadId: lead.id, title: 'Oportunidade privada A', valueCents: 100000 })).body;

    // listagens de B não contêm nada de A
    expect((await B.agent.get(api('/leads'))).body.total).toBe(0);
    expect((await B.agent.get(api('/companies'))).body.total).toBe(0);
    expect((await B.agent.get(api('/lists'))).body).toHaveLength(0);
    expect((await B.agent.get(api('/opportunities'))).body.items).toHaveLength(0);
    expect((await B.agent.get(api('/campaigns'))).body).toHaveLength(0);
    expect((await B.agent.get(api('/imports'))).body).toHaveLength(0);
    expect((await B.agent.get(api('/saved-searches'))).body).toHaveLength(0);
    expect((await B.agent.get(api('/dashboard'))).body.cards.find((c: any) => c.key === 'leads').value).toBe(0);
    expect((await B.agent.get(api('/users'))).body).toHaveLength(1);

    // acesso direto por ID devolve 404 (não 403, para não revelar existência)
    for (const [m, url, body] of [
      ['get', `/leads/${lead.id}`], ['get', `/companies/${company.id}`], ['get', `/lists/${list.id}`], ['get', `/opportunities/${opp.id}`],
      ['patch', `/leads/${lead.id}`, { status: 'QUALIFIED' }], ['delete', `/leads/${lead.id}`], ['post', `/leads/${lead.id}/block`, {}],
      ['post', `/leads/${lead.id}/analysis`, {}], ['post', `/opportunities/${opp.id}/move`, { version: 1, toStage: 'QUALIFIED' }],
      ['patch', `/opportunities/${opp.id}`, { version: 1, title: 'hack' }], ['post', `/lists/${list.id}/clone`, {}], ['delete', `/lists/${list.id}`],
      ['patch', `/users/${A.userId}`, { active: false }],
    ] as any[]) {
      const r = await (B.agent as any)[m](api(url)).send(body ?? undefined);
      expect([404, 400]).toContain(r.status);
    }
    // payload malicioso com IDs de A em operações de B
    const add = await B.agent.post(api('/leads/from-companies')).send({ companyIds: [company.id] });
    expect(add.body).toMatchObject({ created: 0, existing: 0 });
    const asg = await B.agent.post(api('/leads/assign')).send({ leadIds: [lead.id], ownerId: B.userId });
    expect(asg.body.assigned).toBe(0);
    const mtg = await B.agent.post(api('/meetings')).send({ leadId: lead.id, title: 'Invasão', startsAt: new Date(Date.now() + 86400000).toISOString(), endsAt: new Date(Date.now() + 90000000).toISOString() });
    expect(mtg.status).toBe(404);
    const act = await B.agent.post(api('/activities')).send({ leadId: lead.id, type: 'NOTE', content: 'x' });
    expect(act.status).toBe(404);

    // exportações de B não contêm dados de A
    const exp = await B.agent.get(api('/export/leads?format=csv'));
    expect(exp.text).not.toContain(company.name);
    const rep = await B.agent.get(api('/reports/opportunities'));
    expect(rep.body.rows).toHaveLength(0);
    // dados de A permanecem intactos
    expect((await A.agent.get(api(`/leads/${lead.id}`))).status).toBe(200);
    // consulta direta ao banco: nenhum registro de A ganhou tenantId de B
    expect(await h.prisma.lead.count({ where: { tenantId: B.tenantId } })).toBe(0);
  });
});
