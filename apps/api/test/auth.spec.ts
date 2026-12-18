import jwt from 'jsonwebtoken';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { api, boot, createUser, Harness, PASSWORD, resetDb, signup } from './helpers';

let h: Harness;
beforeAll(async () => { h = await boot(); await resetDb(h.prisma); });
afterAll(async () => { await h.close(); });

import { jwtSecret } from '../src/common/auth';

describe('Autenticação', () => {
  it('CT001 cadastra empresa e já autentica o administrador', async () => {
    const s = await signup(h, 'Oficina Modelo Ltda');
    const me = await s.agent.get(api('/auth/me'));
    expect(me.status).toBe(200);
    expect(me.body.user.role).toBe('COMPANY_ADMIN');
    expect(me.body.tenant.name).toBe('Oficina Modelo Ltda');
  });

  it('CT001 recusa e-mail duplicado e senha fraca', async () => {
    const s = await signup(h, 'Empresa Dup');
    const dup = await h.agent().post(api('/auth/register')).send({ companyName: 'Outra', name: 'X Y', email: s.email, password: PASSWORD });
    expect(dup.status).toBe(400);
    const weak = await h.agent().post(api('/auth/register')).send({ companyName: 'Outra', name: 'X Y', email: 'fraca@teste.dev', password: '123' });
    expect(weak.status).toBe(400);
    expect(weak.body.error.code).toBe('VALIDATION');
  });

  it('CT002 administrador cadastra usuário e ele consegue entrar', async () => {
    const s = await signup(h, 'Empresa Usuarios');
    const sdr = await createUser(s, h, 'SDR');
    expect((await sdr.agent.get(api('/auth/me'))).body.user.role).toBe('SDR');
    const list = await s.agent.get(api('/users'));
    expect(list.body).toHaveLength(2);
  });

  it('CT003/CT004/CT093 login válido e inválido', async () => {
    const s = await signup(h, 'Empresa Login');
    const ok = await h.agent().post(api('/auth/login')).send({ email: s.email, password: PASSWORD });
    expect(ok.status).toBe(200);
    expect(ok.headers['set-cookie'][0]).toMatch(/HttpOnly/i);
    const bad = await h.agent().post(api('/auth/login')).send({ email: s.email, password: 'errada-errada-1' });
    expect(bad.status).toBe(401);
    expect(bad.body.error.code).toBe('INVALID_CREDENTIALS');
    const none = await h.agent().post(api('/auth/login')).send({ email: 'naoexiste@teste.dev', password: 'qualquer-coisa-1' });
    expect(none.status).toBe(401);
    expect(none.body.error.message).toBe(bad.body.error.message); // não revela se o e-mail existe
  });

  it('bloqueia a conta após 5 tentativas inválidas', async () => {
    const s = await signup(h, 'Empresa Lock');
    for (let i = 0; i < 5; i++) await h.agent().post(api('/auth/login')).send({ email: s.email, password: 'errada-errada-1' });
    const r = await h.agent().post(api('/auth/login')).send({ email: s.email, password: PASSWORD });
    expect(r.status).toBe(401);
    expect(r.body.error.code).toBe('ACCOUNT_LOCKED');
  });

  it('CT005 logout invalida a sessão no servidor', async () => {
    const s = await signup(h, 'Empresa Logout');
    const token = (await s.agent.get(api('/auth/me')).then(() => null), null);
    void token;
    const cookie = (await h.agent().post(api('/auth/login')).send({ email: s.email, password: PASSWORD })).headers['set-cookie'][0].split(';')[0];
    expect((await h.agent().get(api('/auth/me')).set('Cookie', cookie)).status).toBe(200);
    await h.agent().post(api('/auth/logout')).set('Cookie', cookie);
    const after = await h.agent().get(api('/auth/me')).set('Cookie', cookie);
    expect(after.status).toBe(401);
  });

  it('CT006 recuperação de acesso: token único, expira e troca a senha', async () => {
    const s = await signup(h, 'Empresa Reset');
    const f = await h.agent().post(api('/auth/forgot')).send({ email: s.email });
    expect(f.status).toBe(202);
    const token = f.body.devToken;
    expect(token).toBeTruthy();
    const weak = await h.agent().post(api('/auth/reset')).send({ token, password: 'curta' });
    expect(weak.status).toBe(400);
    const ok = await h.agent().post(api('/auth/reset')).send({ token, password: 'NovaSenha-Segura-9' });
    expect(ok.status).toBe(200);
    expect((await h.agent().post(api('/auth/reset')).send({ token, password: 'OutraSenha-Segura-9' })).status).toBe(400); // reuso
    expect((await h.agent().post(api('/auth/login')).send({ email: s.email, password: PASSWORD })).status).toBe(401);
    expect((await h.agent().post(api('/auth/login')).send({ email: s.email, password: 'NovaSenha-Segura-9' })).status).toBe(200);
    // e-mail inexistente recebe a mesma resposta (sem enumeração)
    const ghost = await h.agent().post(api('/auth/forgot')).send({ email: 'fantasma@teste.dev' });
    expect(ghost.status).toBe(202);
    expect(ghost.body.devToken).toBeUndefined();
  });

  it('CT007 sessão expirada é recusada com código específico', async () => {
    const s = await signup(h, 'Empresa Expira');
    const user = await h.prisma.user.findUniqueOrThrow({ where: { id: s.userId } });
    const expired = jwt.sign({ sub: user.id, tid: user.tenantId, ep: user.sessionEpoch }, 'test-secret', { expiresIn: -10 });
    const r = await h.agent().get(api('/auth/me')).set('Cookie', `wl_session=${expired}`);
    expect(r.status).toBe(401);
    expect(r.body.error.code).toBe('SESSION_EXPIRED');
  });

  it('CT008 usuário desativado perde acesso imediatamente e não consegue entrar', async () => {
    const s = await signup(h, 'Empresa Desativa');
    const sdr = await createUser(s, h, 'SDR');
    expect((await sdr.agent.get(api('/leads'))).status).toBe(200);
    expect((await s.agent.patch(api(`/users/${sdr.id}`)).send({ active: false })).status).toBe(200);
    expect((await sdr.agent.get(api('/leads'))).status).toBe(401);
    const login = await h.agent().post(api('/auth/login')).send({ email: sdr.email, password: PASSWORD });
    expect(login.status).toBe(401);
    expect(login.body.error.code).toBe('USER_DISABLED');
  });

  it('rotas protegidas exigem autenticação e bloqueiam origem externa (CSRF)', async () => {
    expect((await h.agent().get(api('/leads'))).status).toBe(401);
    const s = await signup(h, 'Empresa Csrf');
    const r = await s.agent.post(api('/lists')).set('Origin', 'https://evil.example').send({ name: 'x1' });
    expect(r.status).toBe(403);
    expect(r.body.error.code).toBe('CSRF');
  });

  it('CT089 permissões por perfil são verificadas no backend', async () => {
    const s = await signup(h, 'Empresa Perfis');
    const analyst = await createUser(s, h, 'ANALYST');
    const sdr = await createUser(s, h, 'SDR');
    const client = await createUser(s, h, 'AGENCY_CLIENT');
    expect((await analyst.agent.post(api('/leads')).send({ name: 'Empresa X' })).status).toBe(403);
    expect((await sdr.agent.post(api('/users')).send({ name: 'Zé Ninguém', email: 'z@teste.dev', password: PASSWORD, role: 'SDR' })).status).toBe(403);
    expect((await sdr.agent.get(api('/export/leads?format=csv'))).status).toBe(403);
    expect((await client.agent.get(api('/dashboard'))).status).toBe(200);
    expect((await client.agent.get(api('/companies'))).status).toBe(403);
    expect((await sdr.agent.patch(api('/tenant')).send({ name: 'Hack' })).status).toBe(403);
    expect((await sdr.agent.get(api('/admin/tenants'))).status).toBe(403);
  });
});

describe('Limite de requisições (CT094)', () => {
  it('limita tentativas de login por IP sem afetar outros IPs', async () => {
    process.env.AUTH_RATE_LIMIT = '6';
    try {
      const codes: number[] = [];
      for (let i = 0; i < 9; i++) codes.push((await h.agent().post(api('/auth/login')).set('X-Forwarded-For', '10.9.9.9').send({ email: 'rl@teste.dev', password: 'x-x-x-x-x-1' })).status);
      expect(codes.slice(0, 6).every((c) => c === 401)).toBe(true);
      expect(codes.slice(6).every((c) => c === 429)).toBe(true);
      const other = await h.agent().post(api('/auth/login')).set('X-Forwarded-For', '10.8.8.8').send({ email: 'rl@teste.dev', password: 'x-x-x-x-x-1' });
      expect(other.status).toBe(401);
    } finally { process.env.AUTH_RATE_LIMIT = '100000'; }
  });
});


describe('Segredo de sessão em produção', () => {
  it('recusa iniciar em produção sem JWT_SECRET forte', () => {
    const old = { n: process.env.NODE_ENV, j: process.env.JWT_SECRET };
    try {
      process.env.NODE_ENV = 'production';
      delete process.env.JWT_SECRET;
      expect(() => jwtSecret()).toThrow(/JWT_SECRET/);
      process.env.JWT_SECRET = 'curto';
      expect(() => jwtSecret()).toThrow(/JWT_SECRET/);
      process.env.JWT_SECRET = 'x'.repeat(40);
      expect(jwtSecret()).toHaveLength(40);
    } finally {
      process.env.NODE_ENV = old.n;
      if (old.j === undefined) delete process.env.JWT_SECRET; else process.env.JWT_SECRET = old.j;
    }
  });
});
