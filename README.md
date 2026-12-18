# Walletz Leads AI — v1.0 (candidata a homologação)

Plataforma B2B de inteligência comercial: descoberta de empresas, qualificação (Lead Score 0–100), gestão de leads, listas, campanhas com revisão humana, funil Kanban, agenda, relatórios e administração multiempresa.

> **Situação honesta:** o produto está funcional e testado em ambiente local, mas o veredito comercial é **NO GO — PENDÊNCIA DE HOMOLOGAÇÃO**. Veja [COMMERCIAL_READINESS.md](docs/COMMERCIAL_READINESS.md). Nada foi publicado em produção e nenhuma mensagem real foi enviada.

## Stack

| Camada | Tecnologias |
|---|---|
| Web (`apps/web`) | Next.js 15, React 19, Tailwind 3, TanStack Query 5, React Hook Form + Zod |
| API (`apps/api`) | NestJS 10, Prisma 6, PostgreSQL, Zod, fila de jobs em PostgreSQL (SKIP LOCKED) |
| IA | Abstração de provedores (Ollama, Claude, OpenAI, Gemini) — veja [INTEGRATIONS.md](docs/INTEGRATIONS.md) |
| Testes | Vitest + Supertest (API), Playwright com Microsoft Edge (E2E/visual) |

## Rodando localmente (sem Docker)

Pré-requisitos: Node 22+ (testado com 24), PostgreSQL 16+ instalado (binários no `PATH` ou em `PGBIN`).

```powershell
npm install
copy .env.example apps\api\.env          # ajuste DATABASE_URL e JWT_SECRET
npm run -w @walletz/leads-api db:generate
npm run -w @walletz/leads-api db:migrate # prisma migrate deploy
node scripts/db.mjs start                # cluster PostgreSQL isolado na porta 5443 (opcional)
npm run -w @walletz/leads-api build
npm run -w @walletz/leads-web build
node scripts/stack.mjs start all         # API :4010, Web :3015 (PIDs em .local/)
```

Abra <http://localhost:3015/cadastro> para criar a primeira empresa. Para um ambiente de demonstração com dados **claramente fictícios**: `node scripts/seed-demo.mjs`.
Para criar o SUPER_ADMIN e a empresa operadora (agência), use variáveis de ambiente — nada é fixo no repositório:

```powershell
$env:SEED_ADMIN_EMAIL="voce@empresa.com"; $env:SEED_ADMIN_PASSWORD="<senha forte>"
npm run -w @walletz/leads-api db:seed
```

## Scripts úteis

| Comando | Função |
|---|---|
| `node scripts/stack.mjs <start\|stop\|restart\|status> [api\|web\|all]` | Sobe/derruba API e Web (somente os PIDs que o script iniciou) |
| `node scripts/db.mjs <start\|stop\|status\|backup\|restore>` | Banco local isolado; `restore` grava em `walletz_leads_restore`, nunca no banco ativo |
| `npm test -w @walletz/leads-api` | 99 testes de API |
| `npx playwright test` | Suíte E2E + auditoria visual (`E2E=1` na API relaxa limites de requisição) |
| `node scripts/perf.mjs` | Desempenho com 100 / 1.000 / 10.000 registros |
| `node scripts/gen-api-doc.mjs` / `gen-traceability.mjs` | Regeneram as tabelas de rotas e de cenários |

## Documentação

[ARCHITECTURE](docs/ARCHITECTURE.md) · [DATABASE](docs/DATABASE.md) · [API](docs/API.md) · [INTEGRATIONS](docs/INTEGRATIONS.md) · [SECURITY](docs/SECURITY.md) · [LGPD](docs/LGPD.md) · [DEPLOYMENT](docs/DEPLOYMENT.md) · [ROLLBACK](docs/ROLLBACK.md) · [CHANGELOG](docs/CHANGELOG.md) · [TEST_PLAN](docs/TEST_PLAN.md) · [TEST_RESULTS](docs/TEST_RESULTS.md) · [E2E_RESULTS](docs/E2E_RESULTS.md) · [REQUIREMENTS_TRACEABILITY](docs/REQUIREMENTS_TRACEABILITY.md) · [COMMERCIAL_READINESS](docs/COMMERCIAL_READINESS.md) · [PROJECT_STATE](docs/PROJECT_STATE.md)

## Regras de segurança do projeto

Sem publicação em produção, sem migrations em produção, sem merge em branch protegida e sem envio de mensagens a prospects reais sem autorização expressa. Segredos nunca entram no repositório.
