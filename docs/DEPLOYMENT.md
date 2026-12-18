# Implantação

> **Nada foi publicado em produção.** Este guia descreve como implantar **depois** da autorização expressa de Emmanuel e do GO comercial. Docker não está disponível na máquina de desenvolvimento, portanto não há `Dockerfile` testado; o guia usa processos Node + PostgreSQL.

## Requisitos

Node 22+; PostgreSQL 16+ com a extensão `btree_gist` (vem no pacote *contrib*); proxy reverso com HTTPS (Nginx/Caddy/Cloud Load Balancer); um usuário de banco dedicado.

## Variáveis de ambiente (API)

| Variável | Obrigatória | Observação |
|---|---|---|
| `DATABASE_URL` | sim | usuário com privilégios de migration só no momento do deploy |
| `JWT_SECRET` | **sim (≥32 caracteres)** | a API não inicia em produção sem ele |
| `NODE_ENV=production` | sim | ativa cookie `secure` e desliga o link de recuperação na tela |
| `WEB_ORIGIN` | sim | URL pública do frontend (CORS/CSRF) |
| `API_PORT` | não | padrão 4010 |
| `AI_PROVIDER` + chave/URL | não | sem provedor a IA fica indisponível (explicitamente) |
| `RATE_LIMIT`, `AUTH_RATE_LIMIT` | não | padrão 600/min e 10/min; **não** use os valores relaxados dos testes |

Web: o `next.config.mjs` reescreve `/api/*` para `http://localhost:4010`; em produção ajuste o destino (variável de build) ou deixe o proxy reverso rotear `/api` direto para a API.

## Passo a passo (homologação/produção)

1. **Backup** do banco atual: `pg_dump -Fc` (ver [ROLLBACK.md](ROLLBACK.md)).
2. `git checkout <tag>`; `npm ci`.
3. `npm run -w @walletz/leads-api db:generate` e `npm run -w @walletz/leads-api build`.
4. **Migrations:** `npm run -w @walletz/leads-api db:migrate` (`prisma migrate deploy`). Em produção só com autorização expressa.
5. `npm run -w @walletz/leads-web build`.
6. Subir API (`node apps/api/dist/main.js`) e Web (`next start -p 3015`) sob um supervisor (systemd/PM2/serviço Windows).
7. Seed inicial (uma vez): `SEED_ADMIN_EMAIL`/`SEED_ADMIN_PASSWORD` → `npm run -w @walletz/leads-api db:seed`.
8. **Verificação pós-deploy:** `GET /api/v1/health` → `{"status":"ok","db":"ok"}`; login; abrir cada módulo; rodar `npx playwright test` apontando `E2E_BASE_URL` para o ambiente **de homologação** (nunca produção, pois os testes criam empresas de teste).

## Operação local de referência

`node scripts/db.mjs start` (PostgreSQL isolado, porta 5443) · `node scripts/stack.mjs start all` · `node scripts/stack.mjs status`. O script só encerra processos cujo PID ele mesmo registrou em `.local/*.pid`.

## Pendências para o GO

Ambiente externo de homologação com HTTPS; SMTP; credenciais de IA aprovadas; varredura de segurança; parecer jurídico (LGPD); decisão sobre observabilidade (logs centralizados/alertas) e backup agendado.
