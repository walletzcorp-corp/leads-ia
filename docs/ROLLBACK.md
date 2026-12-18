# Plano de rollback

## Princípios

* Todo deploy é precedido de **backup** (`pg_dump -Fc`) e de uma **tag** Git do estado anterior.
* Migrations são **aditivas** sempre que possível (novas colunas/tabelas); evitar `DROP`/mudança de tipo no mesmo release em que o código passa a depender delas.
* Restauração de dados é sempre feita **primeiro em um banco paralelo** para conferência, nunca por cima do banco ativo.

## Rollback de aplicação (sem mudança de esquema)

1. `git checkout <tag-anterior>`; `npm ci`; `npm run build`.
2. `node scripts/stack.mjs restart all`.
3. Conferir `GET /api/v1/health` e o login.

## Rollback com mudança de esquema

1. Colocar a aplicação em manutenção (parar a Web/API).
2. Restaurar o backup anterior em um banco paralelo: `node scripts/db.mjs restore <arquivo.dump>` (gera `walletz_leads_restore`).
3. Conferir contagens (`Tenant`, `User`, `Lead`, `Opportunity`) entre o banco restaurado e o esperado.
4. Com a decisão do responsável: apontar `DATABASE_URL` para o banco restaurado **ou** renomear bancos (`ALTER DATABASE … RENAME`) — passo manual e consciente.
5. Subir a versão anterior do código e validar.

## O que foi comprovado nesta entrega

| Item | Evidência |
|---|---|
| Backup gera arquivo válido | CT113 (E2E) e execução manual |
| Restauração isolada com contagens idênticas | execução manual (6 empresas / 5 usuários) e CT114 |
| Retorno de versão (CT115) | **Procedimento documentado e ensaiado de forma parcial:** o reinício da API/Web pelo `stack.mjs` com os artefatos de build anteriores funciona, mas **não houve ensaio completo de migration reversa em ambiente externo** — pendente de homologação |

Migrations não possuem *down* automático (Prisma); o caminho de volta do esquema é a restauração do backup.
