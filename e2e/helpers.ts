import { expect, type APIRequestContext, type Page } from '@playwright/test';

export const PASSWORD = 'Senha!Teste2026';
export const uid = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
export const email = (tag: string, id = uid()) => `${tag}.${id}@e2e.walletz.test`;

/** Chamada à API pelo mesmo proxy do navegador (cookies compartilhados com a página). */
export async function call<T = any>(req: APIRequestContext, method: string, path: string, data?: unknown): Promise<{ status: number; body: T }> {
  const r = await req.fetch(`/api/v1${path}`, { method, data: data as any, headers: data ? { 'content-type': 'application/json' } : undefined });
  const text = await r.text();
  let body: any = null; try { body = text ? JSON.parse(text) : null; } catch { body = text; }
  return { status: r.status(), body };
}

export async function registerUI(page: Page, company: string, mail: string, name = 'Admin E2E') {
  await page.goto('/cadastro');
  await page.getByLabel('Nome da empresa').fill(company);
  await page.getByLabel('Seu nome').fill(name);
  await page.getByLabel('E-mail').fill(mail);
  await page.getByLabel('Senha', { exact: true }).fill(PASSWORD);
  await page.getByRole('checkbox').check();
  await page.getByRole('button', { name: 'Criar conta' }).click();
  await expect(page).toHaveURL(/primeiros-passos/);
}

export async function loginUI(page: Page, mail: string, pw = PASSWORD) {
  await page.goto('/login');
  await page.getByLabel('E-mail').fill(mail);
  await page.getByLabel('Senha').fill(pw);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page.getByTestId('user-menu')).toBeVisible();
}

/** Cria empresa + admin via API e deixa a página autenticada. */
export async function newTenant(page: Page, tag = 'emp') {
  const id = uid();
  const mail = email(tag, id);
  const r = await call(page.request, 'POST', '/auth/register', { companyName: `Empresa ${tag} ${id}`, name: `Admin ${tag}`, email: mail, password: PASSWORD });
  expect(r.status).toBe(201);
  return { id, mail, company: `Empresa ${tag} ${id}`, me: r.body };
}

export async function makeLead(page: Page, over: Record<string, unknown> = {}) {
  const r = await call(page.request, 'POST', '/leads', { name: `Lead ${uid()}`, segment: 'Oficina mecânica', city: 'Curitiba', state: 'PR', phone: '(41) 99999-1234', ...over });
  expect(r.status, JSON.stringify(r.body)).toBe(201);
  return r.body;
}

export const csvBuffer = (rows: string[][]) => Buffer.from('\uFEFF' + rows.map((r) => r.join(';')).join('\n'), 'utf8');
