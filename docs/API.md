# API

Base: `/api/v1` (no ambiente local, `http://localhost:4010/api/v1`; o navegador acessa pelo proxy do Next.js em `/api/v1`). Documentação interativa OpenAPI: `/api/docs` (Swagger).

## Convenções

* **Autenticação:** cookie `httpOnly` `wl_session` (ou `Authorization: Bearer` para integrações). Rotas "públicas" são apenas login, cadastro, recuperação de acesso e `health`.
* **Erros:** `{ "error": { "code": "VALIDATION", "message": "…", "details": [...] } }`. Códigos usados: `VALIDATION`, `UNAUTHENTICATED`, `SESSION_EXPIRED`, `INVALID_SESSION`, `FORBIDDEN`, `CSRF`, `NOT_FOUND`, `VERSION_CONFLICT` (409), `SLOT_CONFLICT` (409), `INVALID_TRANSITION` (422), `SUPPRESSED` (422), `QUOTA_EXCEEDED`, `AI_UNAVAILABLE` (503), `AI_INVALID_OUTPUT`/`AI_UNSUPPORTED_CLAIM` (502), `EMAIL_IN_USE`, entre outros.
* **Paginação:** `?page=&pageSize=` (máx. 100) → `{ items, total, page, pageSize }`; ordenação por `sort`/`order`.
* **Validação:** Zod em toda entrada. `PATCH` altera somente as chaves enviadas (`parsePatch`).
* **Permissões:** matriz por papel em `apps/api/src/common/permissions.ts`; negação devolve 403, e recurso de outra empresa devolve 404.
* **Concorrência:** `POST /opportunities/:id/move` exige `version`; versão antiga → 409.
* **Limite de requisições:** `@nestjs/throttler` (padrão por IP; mais rígido em rotas de autenticação) e bloqueio temporário de conta após tentativas inválidas.

## Papéis

`SUPER_ADMIN`, `COMPANY_ADMIN`, `SALES_MANAGER`, `SDR`, `CLOSER`, `ANALYST`, `AGENCY_CLIENT` — permissões:

| Papel | Permissões |
|---|---|
| SUPER_ADMIN | todas + `admin` |
| COMPANY_ADMIN | todas (exceto `admin`) |
| SALES_MANAGER | todas menos `settings:write` e `users:write` |
| SDR | leitura/escrita de leads, pesquisa, importação, listas, funil, agenda, atividades, IA, relatórios (leitura) |
| CLOSER | leads, funil, agenda, atividades, IA, relatórios (leitura) |
| ANALYST | leitura, pesquisa, IA, relatórios (leitura), concorrentes |
| AGENCY_CLIENT | leitura de leads e relatórios (somente) |

## Rotas

Tabela gerada por `node scripts/gen-api-doc.mjs` a partir dos controllers:

| Módulo | Método | Rota | Permissão exigida |
|---|---|---|---|
| admin | GET | `/api/v1/admin/tenants` | admin |
| admin | PATCH | `/api/v1/admin/tenants/:id` | admin |
| admin | GET | `/api/v1/agency/clients` | settings:write |
| admin | POST | `/api/v1/agency/clients` | settings:write |
| admin | GET | `/api/v1/audit` | settings:write |
| admin | GET | `/api/v1/health` | pública |
| admin | GET | `/api/v1/integrations` | leads:read |
| admin | GET | `/api/v1/usage` | usage:read |
| admin | PUT | `/api/v1/usage/limits` | settings:write |
| ai | POST | `/api/v1/ai/search` | ai:use |
| ai | GET | `/api/v1/ai/status` | leads:read |
| ai | PATCH | `/api/v1/approaches/:id` | ai:use |
| ai | GET | `/api/v1/competitors` | leads:read |
| ai | POST | `/api/v1/competitors` | competitors:write |
| ai | DELETE | `/api/v1/competitors/:id` | competitors:write |
| ai | POST | `/api/v1/competitors/:id/analyze` | competitors:write |
| ai | POST | `/api/v1/leads/:id/analysis` | ai:use |
| ai | POST | `/api/v1/leads/:id/approaches` | ai:use |
| auth | POST | `/api/v1/auth/forgot` | pública |
| auth | POST | `/api/v1/auth/login` | pública |
| auth | POST | `/api/v1/auth/logout` | sessão |
| auth | GET | `/api/v1/auth/me` | sessão |
| auth | POST | `/api/v1/auth/register` | pública |
| auth | POST | `/api/v1/auth/reset` | pública |
| leads | GET | `/api/v1/activities` | leads:read |
| leads | POST | `/api/v1/activities` | activities:write |
| leads | PATCH | `/api/v1/activities/:id` | activities:write |
| leads | DELETE | `/api/v1/contacts/:id` | leads:write |
| leads | GET | `/api/v1/leads` | leads:read |
| leads | POST | `/api/v1/leads` | leads:write |
| leads | GET | `/api/v1/leads/:id` | leads:read |
| leads | PATCH | `/api/v1/leads/:id` | leads:write |
| leads | DELETE | `/api/v1/leads/:id` | leads:delete |
| leads | POST | `/api/v1/leads/:id/block` | leads:write |
| leads | POST | `/api/v1/leads/:id/contact-log` | activities:write |
| leads | POST | `/api/v1/leads/:id/contacts` | leads:write |
| leads | POST | `/api/v1/leads/:id/score` | leads:write |
| leads | POST | `/api/v1/leads/:id/unblock` | leads:assign |
| leads | POST | `/api/v1/leads/assign` | leads:assign |
| leads | POST | `/api/v1/leads/from-companies` | leads:write |
| leads | GET | `/api/v1/lists` | leads:read |
| leads | POST | `/api/v1/lists` | lists:write |
| leads | PATCH | `/api/v1/lists/:id` | lists:write |
| leads | DELETE | `/api/v1/lists/:id` | lists:write |
| leads | GET | `/api/v1/lists/:id` | leads:read |
| leads | POST | `/api/v1/lists/:id/clone` | lists:write |
| leads | GET | `/api/v1/lists/:id/duplicates` | leads:read |
| leads | POST | `/api/v1/lists/:id/leads` | lists:write |
| leads | DELETE | `/api/v1/lists/:id/leads/:leadId` | lists:write |
| reports | GET | `/api/v1/dashboard` | reports:read |
| reports | GET | `/api/v1/export/leads` | export |
| reports | GET | `/api/v1/reports` | reports:read |
| reports | GET | `/api/v1/reports/:type` | reports:read |
| reports | GET | `/api/v1/reports/:type/export` | reports:read, export |
| sales | GET | `/api/v1/campaigns` | leads:read |
| sales | POST | `/api/v1/campaigns` | campaigns:write |
| sales | GET | `/api/v1/campaigns/:id` | leads:read |
| sales | PATCH | `/api/v1/campaigns/:id` | campaigns:write |
| sales | POST | `/api/v1/campaigns/:id/leads` | campaigns:write |
| sales | DELETE | `/api/v1/campaigns/:id/leads/:leadId` | campaigns:write |
| sales | POST | `/api/v1/campaigns/:id/leads/:leadId/approve` | campaigns:write |
| sales | POST | `/api/v1/campaigns/:id/status` | campaigns:write |
| sales | GET | `/api/v1/meetings` | leads:read |
| sales | POST | `/api/v1/meetings` | agenda:write |
| sales | PATCH | `/api/v1/meetings/:id` | agenda:write |
| sales | POST | `/api/v1/meetings/:id/status` | agenda:write |
| sales | GET | `/api/v1/opportunities` | leads:read |
| sales | POST | `/api/v1/opportunities` | funnel:write |
| sales | GET | `/api/v1/opportunities/:id` | leads:read |
| sales | PATCH | `/api/v1/opportunities/:id` | funnel:write |
| sales | POST | `/api/v1/opportunities/:id/move` | funnel:write |
| sales | POST | `/api/v1/opportunities/:id/reopen` | leads:assign |
| search | GET | `/api/v1/companies` | search:run |
| search | GET | `/api/v1/companies/:id` | search:run |
| search | POST | `/api/v1/companies/search` | search:run |
| search | GET | `/api/v1/discovery/categories` | search:run |
| search | POST | `/api/v1/discovery/cnpj` | search:run |
| search | POST | `/api/v1/discovery/search` | search:run |
| search | GET | `/api/v1/discovery/sources` | search:run |
| search | GET | `/api/v1/imports` | import:run |
| search | GET | `/api/v1/imports/:id` | import:run |
| search | POST | `/api/v1/imports/:id/confirm` | import:run |
| search | GET | `/api/v1/imports/:id/errors.csv` | import:run |
| search | POST | `/api/v1/imports/preview` | import:run |
| search | GET | `/api/v1/jobs/:id` | search:run |
| search | POST | `/api/v1/jobs/:id/retry` | search:run |
| search | GET | `/api/v1/saved-searches` | search:run |
| search | POST | `/api/v1/saved-searches` | search:run |
| search | DELETE | `/api/v1/saved-searches/:id` | search:run |
| search | POST | `/api/v1/saved-searches/:id/run` | search:run |
| tenant | GET | `/api/v1/products` | leads:read |
| tenant | POST | `/api/v1/products` | settings:write |
| tenant | PATCH | `/api/v1/products/:id` | settings:write |
| tenant | DELETE | `/api/v1/products/:id` | settings:write |
| tenant | POST | `/api/v1/products/seed-walletz` | settings:write |
| tenant | GET | `/api/v1/team` | leads:read |
| tenant | GET | `/api/v1/tenant` | leads:read |
| tenant | PATCH | `/api/v1/tenant` | settings:write |
| tenant | GET | `/api/v1/users` | users:write |
| tenant | POST | `/api/v1/users` | users:write |
| tenant | PATCH | `/api/v1/users/:id` | users:write |
