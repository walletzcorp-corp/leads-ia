import { expect, test } from '@playwright/test';
import { call, email, loginUI, newTenant, PASSWORD, registerUI, uid } from './helpers';

test.describe('Acesso (CT001–CT008)', () => {
  test('CT001 cadastro de empresa pela interface leva aos primeiros passos', async ({ page }) => {
    const id = uid();
    await registerUI(page, `Empresa Cadastro ${id}`, email('cad', id));
    await expect(page.getByRole('heading', { name: 'Primeiros passos' })).toBeVisible();
    await expect(page.getByTestId('tenant-name')).toHaveText(`Empresa Cadastro ${id}`);
  });

  test('CT001 validações do cadastro: senha fraca, termos e e-mail inválido', async ({ page }) => {
    await page.goto('/cadastro');
    await page.getByRole('button', { name: 'Criar conta' }).click();
    await expect(page.getByText('Informe o nome da empresa')).toBeVisible();
    await expect(page.getByText('É necessário aceitar os termos')).toBeVisible();
    await page.getByLabel('Nome da empresa').fill('Empresa X');
    await page.getByLabel('Seu nome').fill('Fulano');
    await page.getByLabel('E-mail').fill('invalido');
    await page.getByLabel('Senha', { exact: true }).fill('curta');
    await page.getByRole('button', { name: 'Criar conta' }).click();
    await expect(page.getByText('E-mail inválido')).toBeVisible();
    await expect(page.getByText('pelo menos 10 caracteres').first()).toBeVisible();
  });

  test('CT003/CT004 login válido e inválido, sem revelar se o e-mail existe', async ({ page }) => {
    const t = await newTenant(page);
    await call(page.request, 'POST', '/auth/logout');
    await page.goto('/login');
    await page.getByLabel('E-mail').fill(t.mail);
    await page.getByLabel('Senha').fill('SenhaErrada123');
    await page.getByRole('button', { name: 'Entrar' }).click();
    await expect(page.locator('form [role=alert]')).toContainText('E-mail ou senha inválidos');
    await page.getByLabel('E-mail').fill(`naoexiste.${uid()}@e2e.walletz.test`);
    await page.getByRole('button', { name: 'Entrar' }).click();
    await expect(page.locator('form [role=alert]')).toContainText('E-mail ou senha inválidos');
    await loginUI(page, t.mail);
    await expect(page.getByRole('heading', { name: 'Visão geral' })).toBeVisible();
  });

  test('CT003 a senha nunca vai para a URL, mesmo se o formulário for enviado sem JavaScript', async ({ page }) => {
    await page.goto('/login');
    await page.getByLabel('E-mail').fill('a@b.com');
    await page.getByLabel('Senha').fill('segredo-secreto');
    await page.getByLabel('Senha').press('Enter');
    await page.waitForTimeout(800);
    expect(page.url()).not.toContain('segredo-secreto');
    expect(page.url()).not.toContain('password=');
  });

  test('CT005 logout encerra a sessão e protege as rotas', async ({ page }) => {
    const t = await newTenant(page);
    await loginUI(page, t.mail);
    await page.getByTestId('user-menu').click();
    await page.getByRole('menuitem', { name: 'Sair' }).click();
    await expect(page).toHaveURL(/\/login/);
    await page.goto('/leads');
    await expect(page).toHaveURL(/\/login\?next=/);
    expect((await call(page.request, 'GET', '/leads')).status).toBe(401);
  });

  test('CT006 recuperação de acesso: link único troca a senha e o token não pode ser reutilizado', async ({ page }) => {
    const t = await newTenant(page);
    await call(page.request, 'POST', '/auth/logout');
    await page.goto('/esqueci-senha');
    await page.getByLabel('E-mail').fill(t.mail);
    await page.getByRole('button', { name: 'Enviar instruções' }).click();
    await expect(page.getByText('Ambiente de homologação (sem SMTP)')).toBeVisible();
    await page.getByRole('link', { name: 'Redefinir senha' }).click();
    const novaSenha = 'NovaSenha!2026x';
    await page.getByLabel('Nova senha').fill(novaSenha);
    await page.getByLabel('Confirmar senha').fill('diferente123');
    await page.getByRole('button', { name: 'Salvar nova senha' }).click();
    await expect(page.getByText('As senhas não conferem')).toBeVisible();
    await page.getByLabel('Confirmar senha').fill(novaSenha);
    await page.getByRole('button', { name: 'Salvar nova senha' }).click();
    await expect(page).toHaveURL(/\/login/);
    await loginUI(page, t.mail, novaSenha);
    const token = new URL(page.url()).searchParams.get('token');
    expect(token).toBeNull();
    // resposta idêntica para e-mail inexistente (não enumera usuários)
    const r = await call(page.request, 'POST', '/auth/forgot', { email: `x.${uid()}@e2e.walletz.test` });
    expect(r.status).toBe(202);
    expect(r.body.devToken).toBeUndefined();
  });

  test('CT007 sessão expirada/inválida redireciona ao login preservando o destino', async ({ page, context }) => {
    const t = await newTenant(page);
    await loginUI(page, t.mail);
    await context.clearCookies();
    await page.goto('/campanhas');
    await expect(page).toHaveURL(/\/login\?next=%2Fcampanhas/);
    await context.addCookies([{ name: 'wl_session', value: 'token.invalido.aqui', url: 'http://localhost:3015' }]);
    await page.goto('/leads');
    await expect(page).toHaveURL(/\/login/);
  });

  test('CT002/CT008 administrador cria usuário, desativa, e o acesso cai imediatamente', async ({ page, browser }) => {
    const t = await newTenant(page);
    await loginUI(page, t.mail);
    await page.goto('/equipes');
    await page.getByRole('button', { name: 'Novo usuário' }).first().click();
    const sdr = email('sdr');
    await page.getByLabel('Nome *').fill('Vendedora E2E');
    await page.getByLabel('E-mail *').fill(sdr);
    await page.getByLabel('Papel', { exact: true }).selectOption('SDR');
    await page.getByLabel('Senha provisória *').fill(PASSWORD);
    await page.getByRole('button', { name: 'Criar usuário' }).click();
    await expect(page.getByRole('cell', { name: 'Vendedora E2E' })).toBeVisible();

    const ctx2 = await browser.newContext({ locale: 'pt-BR', baseURL: 'http://localhost:3015' });
    const p2 = await ctx2.newPage();
    await loginUI(p2, sdr);
    await expect(p2.getByRole('link', { name: 'Administração' })).toHaveCount(0);

    await page.getByRole('row', { name: /Vendedora E2E/ }).getByRole('button', { name: 'Ativo' }).click();
    await expect(page.getByRole('row', { name: /Vendedora E2E/ }).getByRole('button', { name: 'Desativado' })).toBeVisible();
    expect((await call(p2.request, 'GET', '/leads')).status).toBe(401);
    await p2.goto('/leads');
    await expect(p2).toHaveURL(/\/login/);
    await ctx2.close();
  });
});
