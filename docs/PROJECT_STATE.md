# Estado do projeto — Walletz Leads AI

Atualizado em 2026-12-18.

## Onde está o código

* Pasta local: `C:\Users\emman\Desktop\walletz-leads-ai` — branch `feat/leads-ai-v1` (commits locais).
* Repositório remoto indicado: `https://github.com/walletzcorp-corp/leads-ia` (estava **vazio**). **Nada foi enviado (push)** — aguardando decisão de Emmanuel. Não há merge em branch protegida.
* Não foram alterados Agent Studio, Walletz Med, Radar de Licitações nem o site de produção (somente leitura para referência visual).

## Ambiente local em execução

| Serviço | Endereço | Como gerenciar |
|---|---|---|
| PostgreSQL isolado | `127.0.0.1:5443` (bancos `walletz_leads`, `walletz_leads_test`, `walletz_leads_restore`) | `node scripts/db.mjs …` |
| API | `http://localhost:4010` | `node scripts/stack.mjs … api` |
| Web | `http://localhost:3015` | `node scripts/stack.mjs … web` |

A porta 3010 pertence a **outro aplicativo (Walletz Med)** e não foi tocada.

## Entregue

API completa, 16 módulos de interface, seeds, scripts, 99 testes de API, suíte E2E/visual/desempenho, 15 documentos. Veredito: **NO GO — PENDÊNCIA DE HOMOLOGAÇÃO** ([COMMERCIAL_READINESS.md](COMMERCIAL_READINESS.md)).

## Dados de teste no banco local

Empresas/usuários de teste criados pelos testes (`@e2e.walletz.test`, `@perf.walletz.test`), uma empresa de demonstração fictícia e um SUPER_ADMIN de teste (`super.e2e@walletz.test`). **Tudo é descartável**; não existem dados reais de prospects.

## Próximos passos recomendados

1. Emmanuel decide: push da branch para `leads-ia` e abertura de PR (sem merge).
2. Fornecer referência oficial do Agent Studio e comparar identidade.
3. Decidir o provedor de IA (Ollama local funciona, porém lento e genérico) e calibrar prompts.
4. Provisionar homologação externa + SMTP; repetir a suíte.
5. Jurídico/DPO sobre LGPD.
