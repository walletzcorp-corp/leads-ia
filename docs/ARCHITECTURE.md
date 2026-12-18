# Arquitetura

## Visão geral

```
Navegador ──► Next.js (apps/web, :3015) ──/api/* (rewrite)──► NestJS (apps/api, :4010) ──► PostgreSQL
                                                                 │
                                                                 ├─ Fila de jobs (tabela Job, SKIP LOCKED)
                                                                 ├─ Provedores de IA (adaptadores)
                                                                 └─ Fontes de dados (BrasilAPI, Overpass/OSM)
```

* **Mesma origem:** o Next.js reescreve `/api/:path*` para a API. O cookie de sessão (`wl_session`) é `httpOnly`, `sameSite=lax` e `secure` em produção. Mutações validam o cabeçalho `Origin` contra `WEB_ORIGIN` (defesa CSRF).
* **Monorepo** com npm workspaces: `apps/api`, `apps/web`; scripts de operação em `scripts/`; testes E2E em `e2e/`.

## Backend (módulos NestJS)

| Módulo | Responsabilidade |
|---|---|
| `auth` | Cadastro de empresa, login, logout, recuperação de acesso, sessão (JWT com `sessionEpoch`), bloqueio por tentativas |
| `tenant` | Empresa, ICP, pesos do score, usuários, portfólio de produtos |
| `search` | Empresas, filtros, importação CSV/XLSX, descoberta (CNPJ/OSM), pesquisas salvas, jobs |
| `leads` | Leads, contatos, listas, atividades, bloqueio/supressão, distribuição |
| `ai` | Análise comercial, abordagens, pesquisa em linguagem natural, radar de concorrentes |
| `sales` | Oportunidades (funil), reuniões (agenda), campanhas |
| `reports` | Painel, relatórios (JSON/PDF/XLSX/CSV), exportação de leads |
| `admin` | Saúde, consumo/limites, integrações, auditoria, agência (empresas contratantes), super administrador |

Serviços transversais (`apps/api/src/common`): `AuthGuard` global, matriz `ROLE_PERMS`, `parse`/`parsePatch` (Zod), `JobService`, `UsageService` (cotas), `AuditService` (com máscara de dados sensíveis), logger JSON com máscara.

## Decisões de projeto

1. **Multitenancy por coluna `tenantId`** em todas as tabelas de negócio; toda consulta filtra por tenant e acesso a recurso de outra empresa devolve 404 (não vaza existência). Empresas contratantes de agência têm `agencyId`; a agência só enxerga **totais agregados**.
2. **Fila em PostgreSQL** (sem Redis): `FOR UPDATE SKIP LOCKED`, tentativas com *backoff* exponencial, chave de idempotência por `(tenantId, idempotencyKey)`, recuperação de jobs travados após reinício, estados `QUEUED/RUNNING/DONE/FAILED/DEAD`.
3. **Concorrência:** reuniões usam restrição de exclusão `btree_gist` (mesmo responsável/recurso não sobrepõe); oportunidades usam controle otimista (`version`) → HTTP 409 `VERSION_CONFLICT`.
4. **Lead Score determinístico** (nunca decidido por IA): pesos configuráveis somando 100 (padrão: segmento 25, região 10, porte 10, necessidade 30, canal 10, sinais 15); faixas 90+ prioridade máxima, 75+ alta, 60+ média, 40+ baixa, abaixo disso pouca aderência. Dado ausente **não gera pontos**. Cada pontuação guarda histórico e a quebra por critério fica visível ao usuário.
5. **IA com guarda-corpos:** a IA recebe apenas fatos rastreáveis; saídas são validadas por Zod; identificadores (telefone, e-mail, CNPJ, URL) que não existam nos fatos fazem a resposta ser **descartada**; dados insuficientes não chamam a IA; indisponibilidade gera erro explícito (503) sem registro de consumo. Abordagens são **rascunhos com revisão humana obrigatória** — a plataforma não envia mensagens.
6. **Relatórios com fonte única:** um construtor de relatório gera JSON, PDF, XLSX e CSV a partir da mesma estrutura, o que garante que os totais reconciliem com o painel.
7. **Controle de custo:** `UsageEvent`/`UsageLimit` por tipo; alerta aos 80% e bloqueio aos 100%; fontes gratuitas e IA local têm custo zero.

## Frontend

App Router do Next.js; layout autenticado `(app)` com `AppShell` (16 módulos, gaveta no mobile), páginas em `(auth)` para acesso. Dados via TanStack Query (retry apenas em 5xx), formulários com React Hook Form + Zod. Identidade visual "Neural Design System" (tokens em `globals.css`/`tailwind.config.ts`), sempre escuro. O Kanban usa drag-and-drop HTML5 **e** um seletor "Mover para…" (acessível por teclado).
