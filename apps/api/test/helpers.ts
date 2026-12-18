import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import supertest from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/bootstrap';
import { PrismaService } from '../src/common/prisma.service';
import { JobService } from '../src/common/jobs.service';
import { AiProvider, AiService } from '../src/modules/ai/providers';
import { HTTP_FETCH } from '../src/modules/search/connectors';

export type FetchImpl = (url: any, init?: any) => Promise<Response>;

export class FakeAi implements AiProvider {
  id = 'fake';
  up = true;
  calls: { system: string; user: string }[] = [];
  responder: (req: { system: string; user: string; json?: boolean }) => string = () => '{}';
  model = () => 'fake-model';
  async available() { return this.up; }
  async complete(req: { system: string; user: string; json?: boolean }) {
    if (!this.up) throw new Error('down');
    this.calls.push(req);
    return { text: this.responder(req), inputTokens: 100, outputTokens: 50, model: 'fake-model' };
  }
}

export type Harness = {
  app: INestApplication; prisma: PrismaService; jobs: JobService; ai: FakeAi; http: { impl: FetchImpl };
  agent: () => ReturnType<typeof supertest.agent>; close: () => Promise<void>;
};

export async function boot(): Promise<Harness> {
  const http = { impl: (async () => { throw new Error('fetch não mockado'); }) as FetchImpl };
  const fakeAi = new FakeAi();
  const mod = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(HTTP_FETCH).useValue(((u: any, i: any) => http.impl(u, i)) as any)
    .compile();
  const app = mod.createNestApplication({ logger: false });
  configureApp(app);
  await app.init();
  mod.get(AiService).setProvider(fakeAi);
  return {
    app, prisma: mod.get(PrismaService), jobs: mod.get(JobService), ai: fakeAi, http,
    agent: () => supertest.agent(app.getHttpServer()).set('Origin', 'http://localhost:3010'),
    close: () => app.close(),
  };
}

export async function resetDb(prisma: PrismaService) {
  const tables = await prisma.$queryRaw<{ tablename: string }[]>`SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`;
  await prisma.$executeRawUnsafe(`TRUNCATE ${tables.map((t) => `"${t.tablename}"`).join(', ')} RESTART IDENTITY CASCADE`);
}

export const PASSWORD = 'Senha-Forte-123';
let counter = 0;

/** Cria empresa + admin via API pública e devolve um agente autenticado. */
export async function signup(h: Harness, companyName: string, email?: string) {
  const agent = h.agent();
  const mail = email ?? `admin${++counter}-${Date.now()}@teste.walletz.dev`;
  const res = await agent.post('/api/v1/auth/register').send({ companyName, name: `Admin ${companyName}`, email: mail, password: PASSWORD });
  if (res.status !== 201) throw new Error(`signup falhou: ${res.status} ${JSON.stringify(res.body)}`);
  return { agent, email: mail, tenantId: res.body.tenant.id as string, userId: res.body.user.id as string };
}

export async function createUser(admin: { agent: ReturnType<typeof supertest.agent> }, h: Harness, role: string, name = `User ${role}`) {
  const email = `${role.toLowerCase()}${++counter}-${Date.now()}@teste.walletz.dev`;
  const r = await admin.agent.post('/api/v1/users').send({ name, email, password: PASSWORD, role });
  if (r.status !== 201) throw new Error(`createUser falhou: ${r.status} ${JSON.stringify(r.body)}`);
  const agent = h.agent();
  const l = await agent.post('/api/v1/auth/login').send({ email, password: PASSWORD });
  if (l.status !== 200) throw new Error('login falhou');
  return { agent, id: r.body.id as string, email };
}

export const api = (p: string) => `/api/v1${p}`;
