# Resultados dos testes (API e estáticos)

Execução final em 2026-12-18, máquina local (Windows 11, Node 24, PostgreSQL 18.6 isolado). Bruto: `docs/qa/reports/vitest-results.json`.

## Resumo

| Verificação | Resultado |
|---|---|
| API — `tsc --noEmit` | ✅ sem erros |
| API — ESLint `--max-warnings 0` | ✅ sem avisos |
| Web — `tsc --noEmit` | ✅ sem erros |
| Web — ESLint `--max-warnings 0` | ✅ sem avisos |
| Web — `next build` | ✅ 26 rotas geradas |
| API — Vitest | ✅ **99/99 testes passando** |

## Vitest por arquivo

| Arquivo | Testes | Aprovados |
|---|---:|---:|
| `apps/api/test/auth.spec.ts` | 13 | 13 |
| `apps/api/test/reports.spec.ts` | 13 | 13 |
| `apps/api/test/sales-ai.spec.ts` | 27 | 27 |
| `apps/api/test/score.spec.ts` | 20 | 20 |
| `apps/api/test/search-leads.spec.ts` | 22 | 22 |
| `apps/api/test/utils.spec.ts` | 4 | 4 |

## Observações honestas

* Os testes de API usam um provedor de IA **simulado** (`FakeAi`) para validar regras (evidência, descarte, cotas, revisão humana). **Não** validam a qualidade de um modelo real.
* As consultas externas reais (BrasilAPI) são exercitadas no E2E (CT022); nos testes de API as fontes são simuladas para não depender de rede.
* Durante o ciclo final ocorreu **uma falha isolada e não reproduzida** em `reservas concorrentes para o mesmo horário` (logo após um build, com a máquina sob carga). A causa mais provável é deadlock do PostgreSQL entre as 8 reservas simultâneas virando erro 500; o tratamento foi endurecido (`P2034`/`40P01` → 409) e a suíte completa foi repetida **8 vezes seguidas (mais 3 execuções do arquivo isolado) sem falhas**. Não foi possível reproduzir a falha original para provar a causa.
* Bugs reais encontrados e corrigidos com teste de regressão: reagendamento por horário local, consulta de supressão em 10 mil linhas, `JWT_SECRET` fraco em produção, `PATCH` com valores padrão (ver CHANGELOG).

## Desempenho

Veja `docs/qa/performance/PERFORMANCE.md` (medições locais; não representam produção).
