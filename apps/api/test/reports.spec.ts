import ExcelJS from 'exceljs';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/** Abre o PDF com um parser independente em processo Node puro. */
async function pdfParse(buf: Buffer): Promise<{ text: string; numpages: number }> {
  const f = join(mkdtempSync(join(tmpdir(), 'wl-pdf-')), 'r.pdf');
  writeFileSync(f, buf);
  return JSON.parse(execFileSync(process.execPath, [join(__dirname, 'pdf-check.cjs'), f], { encoding: 'utf8', maxBuffer: 50_000_000 }));
}
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { log, mask, sink } from '../src/common/logger';
import { api, boot, createUser, Harness, PASSWORD, resetDb, signup } from './helpers';

let h: Harness;
let R: Awaited<ReturnType<typeof signup>>;
const day = (n: number, hour = 14) => { const d = new Date(Date.now() + n * 86400000); d.setUTCHours(hour, 0, 0, 0); return d.toISOString(); };

beforeAll(async () => {
  h = await boot();
  await resetDb(h.prisma);
  R = await signup(h, 'Relatórios & Cia Ltda');
  const seller = await createUser(R, h, 'SDR', 'Vendedora Ana');
  const mk = async (name: string, extra: object = {}) => (await R.agent.post(api('/leads')).send({ name, city: 'Curitiba', state: 'PR', segment: 'Restaurante', phone: `(41) 3${Math.floor(100 + Math.random() * 800)}-${Math.floor(1000 + Math.random() * 8000)}`, ...extra })).body;
  const leads = [await mk('Cantina Ação Ltda'), await mk('Pizzaria Maré Ltda'), await mk('Bistrô Ñandú'), await mk('Café Açaí'), await mk('Padaria Pão & Cia', { segment: 'Padaria' }), await mk('Clínica Bem-Estar', { segment: 'Clínica' })];
  await R.agent.post(api('/leads/assign')).send({ leadIds: leads.slice(0, 3).map((l: any) => l.id), ownerId: seller.id });
  for (const l of leads.slice(0, 3)) await R.agent.patch(api(`/leads/${l.id}`)).send({ status: 'QUALIFIED' });
  await R.agent.post(api(`/leads/${leads[0].id}/contact-log`)).send({ channel: 'WHATSAPP', content: 'Contato de teste', outcome: 'TEST' });
  await R.agent.post(api(`/leads/${leads[1].id}/contact-log`)).send({ channel: 'CALL', content: 'Respondeu', outcome: 'REPLIED' });
  await R.agent.post(api(`/leads/${leads[2].id}/contact-log`)).send({ channel: 'EMAIL', content: 'Positivo', outcome: 'POSITIVE' });
  const mtg = async (lead: any, days: number, status?: string) => {
    const m = (await R.agent.post(api('/meetings')).send({ leadId: lead.id, ownerId: seller.id, title: `Reunião ${lead.company.name}`, startsAt: day(days, 13), endsAt: day(days, 14), retroactive: true })).body;
    if (status) await R.agent.post(api(`/meetings/${m.id}/status`)).send({ status });
  };
  await mtg(leads[0], -3, 'DONE'); await mtg(leads[1], -4, 'DONE'); await mtg(leads[2], -5, 'NO_SHOW'); await mtg(leads[3], 6); await mtg(leads[4], 7, 'CANCELED');
  const opp = async (lead: any, value: number) => (await R.agent.post(api('/opportunities')).send({ leadId: lead.id, ownerId: seller.id, title: `Opp ${lead.company.name}`, valueCents: value })).body;
  const mv = (o: any, toStage: string, version: number, extra: object = {}) => R.agent.post(api(`/opportunities/${o.id}/move`)).send({ toStage, version, ...extra });
  const o1 = await opp(leads[0], 450000);
  await mv(o1, 'PROPOSAL_SENT', 1); await mv(o1, 'WON', 2, { contractedCents: 420050 });
  const o2 = await opp(leads[1], 200000); await mv(o2, 'PROPOSAL_SENT', 1);
  const o3 = await opp(leads[2], 90000); await mv(o3, 'LOST', 1, { lostReason: 'Sem orçamento' });
  await opp(leads[5], 120000);
  await R.agent.post(api('/campaigns')).send({ name: 'Campanha Gastro', budgetCents: 50000, spentCents: 12000 });
});
afterAll(async () => { await h.close(); });

const card = (cards: any[], k: string) => cards.find((c) => c.key === k).value;

describe('Dashboard (CT087 conferência de totais)', () => {
  it('cada indicador coincide com os registros do banco e é clicável', async () => {
    const d = (await R.agent.get(api('/dashboard'))).body;
    const t = R.tenantId;
    expect(card(d.cards, 'leads')).toBe(await h.prisma.lead.count({ where: { tenantId: t } }));
    expect(card(d.cards, 'companiesFound')).toBe(await h.prisma.company.count({ where: { tenantId: t } }));
    expect(card(d.cards, 'meetingsDone')).toBe(await h.prisma.meeting.count({ where: { tenantId: t, status: 'DONE' } }));
    expect(card(d.cards, 'noShow')).toBe(1);
    expect(card(d.cards, 'canceled')).toBe(1);
    expect(card(d.cards, 'meetingsBooked')).toBe(4); // 2 realizadas + 1 ausência + 1 futura (cancelada fora)
    expect(card(d.cards, 'proposals')).toBe(2);
    expect(card(d.cards, 'sales')).toBe(1);
    expect(card(d.cards, 'revenue')).toBe(420050);
    expect(card(d.cards, 'potential')).toBe(200000 + 120000); // propostas e novas em aberto; ganha e perdida fora
    expect(card(d.cards, 'responses')).toBe(2);
    expect(card(d.cards, 'positive')).toBe(1);
    expect(card(d.cards, 'conversion')).toBe(16.7); // 1 de 6
    expect(card(d.cards, 'costPerLead')).toBe(Math.round(12000 / 6));
    expect(card(d.cards, 'costPerMeeting')).toBe(6000);
    expect(d.testActivities).toBe(1);
    for (const c of d.cards) expect(c.href).toMatch(/^\//);
    expect(d.funnel.find((f: any) => f.stage === 'WON').count).toBe(1);
  });

  it('sem dados, indicadores de custo e conversão não são inventados (nulos)', async () => {
    const empty = await signup(h, 'Empresa Vazia');
    const d = (await empty.agent.get(api('/dashboard'))).body;
    expect(card(d.cards, 'leads')).toBe(0);
    expect(card(d.cards, 'conversion')).toBeNull();
    expect(card(d.cards, 'costPerLead')).toBeNull();
    expect(card(d.cards, 'costPerMeeting')).toBeNull();
  });

  it('filtros por período, responsável, segmento e cidade', async () => {
    const seller = (await R.agent.get(api('/team'))).body.find((u: any) => u.name === 'Vendedora Ana');
    const mine = (await R.agent.get(api(`/dashboard?ownerId=${seller.id}`))).body.cards;
    expect(card(mine, 'leads')).toBe(3);
    expect(card(mine, 'sales')).toBe(1);
    const padaria = (await R.agent.get(api('/dashboard?segment=padaria'))).body.cards;
    expect(card(padaria, 'leads')).toBe(1);
    expect(card(padaria, 'sales')).toBe(0);
    const city = (await R.agent.get(api('/dashboard?city=Curitiba'))).body.cards;
    expect(card(city, 'leads')).toBe(6);
    expect(card((await R.agent.get(api('/dashboard?city=Manaus'))).body.cards, 'leads')).toBe(0);
    const future = new Date(Date.now() + 10 * 86400000).toISOString().slice(0, 10);
    const none = (await R.agent.get(api(`/dashboard?from=${future}`))).body.cards;
    expect(card(none, 'leads')).toBe(0);
    expect(card(none, 'revenue')).toBe(0);
    const today = new Date().toISOString().slice(0, 10);
    expect(card((await R.agent.get(api(`/dashboard?from=${today}&to=${today}`))).body.cards, 'leads')).toBe(6);
    expect((await R.agent.get(api('/dashboard?ownerId=nao-uuid'))).status).toBe(400);
  });
});

describe('Relatórios (CT081–CT083, CT087)', () => {
  it('CT081 relatório executivo reproduz exatamente os números do dashboard', async () => {
    const exec = (await R.agent.get(api('/reports/executive'))).body;
    const d = (await R.agent.get(api('/dashboard'))).body.cards;
    for (const c of d) expect(exec.rows.find((r: any) => r.label === c.label).raw).toBe(c.value);
    expect(exec.notes[0]).toMatch(/teste/);
  });

  it('totais por vendedor, produto, segmento e período conferem com a receita do dashboard', async () => {
    const rev = card((await R.agent.get(api('/dashboard'))).body.cards, 'revenue');
    expect((await R.agent.get(api('/reports/seller'))).body.totals.revenue).toBe(rev);
    expect((await R.agent.get(api('/reports/period'))).body.totals.revenue).toBe(rev);
    expect((await R.agent.get(api('/reports/revenue'))).body.totals.contracted).toBe(rev);
    expect((await R.agent.get(api('/reports/segment'))).body.totals.leads).toBe(6);
    expect((await R.agent.get(api('/reports/conversion'))).body.totals.count).toBe(4);
    expect((await R.agent.get(api('/reports/costs'))).body.rows.find((r: any) => r.item.startsWith('Campanhas')).cost).toBe(12000);
    expect((await R.agent.get(api('/reports/invalido'))).status).toBe(400);
  });

  it('CT082 filtro por período restringe as linhas', async () => {
    const all = (await R.agent.get(api('/reports/meetings'))).body;
    expect(all.rows).toHaveLength(5);
    const recent = (await R.agent.get(api(`/reports/meetings?from=${day(-4).slice(0, 10)}&to=${day(8).slice(0, 10)}`))).body;
    expect(recent.rows.length).toBeLessThan(all.rows.length);
    expect(recent.filters.from).toBeTruthy();
  });

  it('CT083 relatório por empresa contratante (agência) agrega apenas os clientes da agência', async () => {
    await h.prisma.tenant.update({ where: { id: R.tenantId }, data: { kind: 'OWN' } });
    const created = await R.agent.post(api('/agency/clients')).send({ name: 'Cliente Agência Beta', adminName: 'Gestor Beta', adminEmail: 'beta@cliente.walletz.dev', adminPassword: PASSWORD });
    expect(created.status).toBe(201);
    const beta = h.agent();
    await beta.post(api('/auth/login')).send({ email: 'beta@cliente.walletz.dev', password: PASSWORD });
    await beta.post(api('/leads')).send({ name: 'Lead do Cliente Beta', city: 'Joinville' });
    const rep = (await R.agent.get(api('/reports/tenant'))).body;
    expect(rep.rows.map((r: any) => r.company).sort()).toEqual(['Cliente Agência Beta', 'Relatórios & Cia Ltda (própria)']);
    expect(rep.rows.find((r: any) => r.company === 'Cliente Agência Beta').leads).toBe(1);
    // isolamento: a agência não lê os leads do cliente e o cliente não lê os da agência
    expect((await R.agent.get(api('/leads?q=Cliente Beta'))).body.total).toBe(0);
    expect((await beta.get(api('/leads?q=Cantina'))).body.total).toBe(0);
    expect((await beta.get(api('/reports/tenant'))).body.rows).toHaveLength(1);
    // cliente não pode cadastrar outros clientes
    expect((await beta.post(api('/agency/clients')).send({ name: 'X Y', adminName: 'A B', adminEmail: 'x@y.walletz.dev', adminPassword: PASSWORD })).status).toBe(403);
    await h.prisma.tenant.update({ where: { id: R.tenantId }, data: { kind: 'CLIENT' } });
  });
});

describe('Exportações (CT084–CT086)', () => {
  const bin = (r: any) => Buffer.isBuffer(r.body) ? r.body : Buffer.from(r.body);
  const get = (url: string) => R.agent.get(api(url)).buffer(true).parse((res, cb) => { const c: Buffer[] = []; res.on('data', (d: Buffer) => c.push(d)); res.on('end', () => cb(null, Buffer.concat(c))); });

  it('CT084 PDF válido, com identidade Walletz, acentos, totais e sem texto inválido', async () => {
    const r = await get('/reports/seller/export?format=pdf');
    expect(r.status).toBe(200);
    expect(r.headers['content-type']).toBe('application/pdf');
    expect(r.headers['content-disposition']).toMatch(/\.pdf/);
    const buf = bin(r);
    expect(buf.subarray(0, 5).toString()).toBe('%PDF-');
    const pdf = await pdfParse(buf);
    expect(pdf.numpages).toBeGreaterThanOrEqual(1);
    for (const t of ['Walletz', 'LEADS AI', 'Desempenho por vendedor', 'Relatórios & Cia Ltda', 'Vendedora Ana', 'Reuniões realizadas', 'Receita contratada', 'R$ 4.200,50', 'TOTAL']) expect(pdf.text).toContain(t);
    expect(pdf.text).not.toMatch(/undefined|NaN|\[object/);
    const exec = await pdfParse(bin(await get('/reports/executive/export?format=pdf')));
    expect(exec.text).toContain('Relatório executivo');
    expect(exec.text).toContain('16,7%');
    const many = await pdfParse(bin(await get('/reports/meetings/export?format=pdf')));
    expect(many.text).toContain('Reunião Cantina Ação Ltda');
  });

  it('CT085 XLSX abre, mantém cabeçalhos, tipos numéricos, moeda e totais', async () => {
    const r = await get('/reports/seller/export?format=xlsx');
    expect(r.headers['content-type']).toContain('spreadsheetml');
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(bin(r) as any);
    const ws = wb.worksheets[0];
    expect(ws.getRow(1).getCell(1).value).toBe('Walletz Leads AI');
    expect(String(ws.getRow(2).getCell(1).value)).toContain('Relatórios & Cia Ltda');
    const header = (ws.getRow(5).values as any[]).slice(1);
    expect(header).toEqual(['Vendedor', 'Leads', 'Contatados', 'Reuniões realizadas', 'Propostas', 'Vendas', 'Receita contratada']);
    const ana = ws.getRows(6, 5)!.find((row) => row.getCell(1).value === 'Vendedora Ana')!;
    expect(ana.getCell(7).value).toBe(4200.5);
    expect(ana.getCell(7).numFmt).toContain('R$');
    expect(typeof ana.getCell(2).value).toBe('number');
    const total = ws.getRows(6, 6)!.find((row) => row.getCell(1).value === 'TOTAL')!;
    expect(total.getCell(7).value).toBe(4200.5);
    expect(total.getCell(2).value).toBe(6);
  });

  it('CT086 CSV com BOM UTF-8, separador ;, acentuação e vírgula decimal', async () => {
    const r = await get('/reports/seller/export?format=csv');
    const buf = bin(r);
    expect([...buf.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    const text = buf.toString('utf8').slice(1);
    const lines = text.trim().split('\r\n');
    expect(lines[0]).toBe('Vendedor;Leads;Contatados;Reuniões realizadas;Propostas;Vendas;Receita contratada');
    expect(lines.find((l: string) => l.startsWith('Vendedora Ana'))).toBe('Vendedora Ana;3;3;2;2;1;4200,50');
    expect(lines.at(-1)!.startsWith('TOTAL;6;')).toBe(true);
    const leads = (await get('/export/leads?format=csv')).body.toString('utf8');
    expect(leads).toContain('Bistrô Ñandú');
    expect(leads).toContain('Cantina Ação Ltda');
    const logs = await h.prisma.exportLog.count({ where: { tenantId: R.tenantId } });
    expect(logs).toBeGreaterThanOrEqual(6);
  });

  it('exportação respeita permissão e limite de uso', async () => {
    const sdr = await createUser(R, h, 'SDR');
    expect((await sdr.agent.get(api('/reports/seller/export?format=csv'))).status).toBe(403);
    expect((await R.agent.get(api('/reports/seller/export?format=docx'))).status).toBe(400);
    await R.agent.put(api('/usage/limits')).send({ kind: 'EXPORT', monthlyLimit: 1 });
    const blocked = await R.agent.get(api('/reports/seller/export?format=csv'));
    expect(blocked.status).toBe(402);
    await R.agent.put(api('/usage/limits')).send({ kind: 'EXPORT', monthlyLimit: 1000 });
  });
});

describe('Logs e auditoria sensíveis (CT092)', () => {
  it('logger mascara e-mails, telefones e segredos', () => {
    sink.lines = [];
    log('info', 'login de maria@empresa.com.br fone (41) 99999-8888', { password: 'Senha-Forte-123', token: 'abc', authorization: 'Bearer x', nested: { email: 'joao@x.com', apiKey: 'sk-1' } });
    const line = sink.lines.join('\n');
    sink.lines = null;
    expect(line).not.toContain('maria@empresa');
    expect(line).not.toContain('99999-8888');
    expect(line).not.toContain('Senha-Forte-123');
    expect(line).not.toContain('sk-1');
    expect(line).toContain('[REDACTED]');
    expect(JSON.stringify(mask({ a: 'contato@dominio.com' }))).toContain('c***@dominio.com');
  });

  it('trilha de auditoria não guarda senhas nem tokens de recuperação', async () => {
    const f = await h.agent().post(api('/auth/forgot')).send({ email: R.email });
    const rows = JSON.stringify(await h.prisma.auditLog.findMany({ where: { tenantId: R.tenantId } }));
    expect(rows).not.toContain(PASSWORD);
    expect(rows).not.toContain(f.body.devToken);
    expect(await h.prisma.auditLog.count({ where: { tenantId: R.tenantId, action: 'export' } })).toBeGreaterThan(0);
    const hashOnly = await h.prisma.passwordReset.findMany();
    expect(hashOnly.every((p) => p.tokenHash !== f.body.devToken && p.tokenHash.length === 64)).toBe(true);
  });
});
