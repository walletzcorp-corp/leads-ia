# Banco de dados

PostgreSQL (testado com 18.6; compatível com 16+). ORM: Prisma 6. Esquema em `apps/api/prisma/schema.prisma`; migrations versionadas em `apps/api/prisma/migrations/`:

| Migration | Conteúdo |
|---|---|
| `20261218131357_init` | Esquema inicial completo, extensão `btree_gist`, restrições de exclusão da agenda |
| `20261218131700_lead_confirmed_needs` | Necessidades confirmadas pelo usuário no lead (entram no score) |

Aplicação: `npm run -w @walletz/leads-api db:migrate` (`prisma migrate deploy`). **Nunca** execute `migrate dev`/`reset` fora de ambiente local, e nenhuma migration foi executada em produção.

## Modelos

| Grupo | Modelos |
|---|---|
| Acesso | `Tenant` (kind `OWN`/`CLIENT`, `agencyId`, ICP, pesos do score), `User` (7 papéis, `sessionEpoch`, bloqueio por tentativas), `PasswordReset` (somente *hash* do token) |
| Dados de empresas | `Company` (com `source`, `sourceUrl`, `sourceLicense`, `fetchedAt`, `dedupeKey` único por tenant), `ImportBatch`, `SavedSearch`, `Competitor` |
| Leads | `Lead`, `Contact`, `Suppression` (telefone/e-mail/CNPJ/domínio), `List`, `ListLead`, `ScoreHistory`, `Analysis`, `Approach` |
| Vendas | `Opportunity` (`version`), `OpportunityHistory`, `Meeting` (exclusão `btree_gist`), `Campaign`, `CampaignLead`, `Activity` |
| Operação | `Job`, `UsageEvent`, `UsageLimit`, `AuditLog`, `ExportLog` |

## Regras de integridade relevantes

* `Company(tenantId, dedupeKey)` único → importação idempotente e sem duplicatas; `Lead.companyId` único → uma empresa vira no máximo um lead.
* `Job(tenantId, idempotencyKey)` único → confirmar o mesmo lote duas vezes não duplica o processamento.
* `Meeting`: restrição de exclusão impede sobreposição de horário para o mesmo responsável ou recurso (os cancelados/encerrados liberam o horário).
* `Suppression(tenantId, kind, value)` único; a supressão é consultada na importação, na criação de lead, na campanha e no registro de contato.
* Horários são gravados em UTC; a interface converte para `America/Sao_Paulo`.

## Backup e restauração

```powershell
node scripts/db.mjs backup      # .local/backups/walletz_leads-<data>.dump  (pg_dump -Fc)
node scripts/db.mjs restore     # restaura em walletz_leads_restore (nunca no banco ativo)
```

Prova executada nesta entrega: backup do banco de demonstração restaurado em `walletz_leads_restore` com contagens idênticas (6 empresas, 5 usuários nos dois bancos). Veja [ROLLBACK.md](ROLLBACK.md).

## Volumes testados

100, 1.000 e 10.000 empresas por empresa-cliente — resultados em [docs/qa/performance/PERFORMANCE.md](qa/performance/PERFORMANCE.md). Principais índices: `(tenantId, state, city)`, `(tenantId, cnae)`, `(tenantId, name)`, `(tenantId, cnpj)`.
