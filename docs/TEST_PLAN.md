# Plano de testes

## Estratégia

| Camada | Ferramenta | O que cobre | Onde |
|---|---|---|---|
| Unitário / regra de negócio | Vitest | Lead Score (faixas, pesos, dados ausentes), utilidades, transições do funil | `apps/api/test/score.spec.ts`, `utils.spec.ts` |
| API / integração com banco real | Vitest + Supertest + PostgreSQL de teste | Autenticação, isolamento entre empresas, busca/importação/leads, vendas/IA/agenda, relatórios (PDF/XLSX/CSV abertos e conferidos) | `apps/api/test/*.spec.ts` |
| E2E de navegador | Playwright (Microsoft Edge) | Fluxos reais pela interface, 3 jornadas, resiliência (reinício de API/Web), segurança | `e2e/01…04-*.spec.ts` |
| Auditoria visual | Playwright | 7 resoluções, sem rolagem horizontal/elementos cortados, evidência em PNG | `e2e/05-visual-audit.spec.ts`, `docs/qa/screenshots` |
| Desempenho | `scripts/perf.mjs` | 100 / 1.000 / 10.000 registros | `docs/qa/performance` |
| Estático | `tsc`, ESLint (`--max-warnings 0`) | API e Web | `npm run typecheck`, `npm run lint` |

## Ambiente e dados

* PostgreSQL local isolado (porta 5443): `walletz_leads` (uso), `walletz_leads_test` (Vitest), `walletz_leads_restore` (prova de restauração).
* Cada teste E2E cria **suas próprias empresas** (e-mails `@e2e.walletz.test`) — não reutiliza nem altera dados existentes.
* Dados de demonstração são fictícios e rotulados "(Demo)"/"(Teste)"/"(Visual)". Nenhum dado fictício é apresentado como real.
* Nenhuma mensagem real é enviada (a plataforma não envia); nenhuma API paga é chamada; IA usa provedor simulado nos testes automatizados.
* Para os testes E2E a API sobe com limites de requisição relaxados (`E2E=1`); o teste de bloqueio de conta (CT093) continua exercitando o mecanismo real.

## Critérios de aceitação

1. 100% dos testes automatizados passando na execução final registrada em [TEST_RESULTS.md](TEST_RESULTS.md) e [E2E_RESULTS.md](E2E_RESULTS.md); falhas e itens ignorados são declarados.
2. Lint e typecheck sem erros nos dois projetos.
3. Todo cenário CT001–CT120 com ao menos um teste automatizado referenciado — **e** a limitação de cobertura declarada quando o teste não esgota o cenário (ver coluna de observações abaixo).
4. Nenhum erro 5xx nos fluxos felizes; nenhuma tela de erro nas 17 rotas principais; sem rolagem horizontal em 360–1920 px.

## Matriz CT001–CT120

A tabela completa (gerada automaticamente por `node scripts/gen-traceability.mjs`) está em [REQUIREMENTS_TRACEABILITY.md](REQUIREMENTS_TRACEABILITY.md#matriz-ct001ct120).

## Cobertura parcial declarada

| Cenário | Limitação |
|---|---|
| CT040, CT041, CT042 | Validados com provedor de IA **simulado**; análise real com modelo generativo não foi executada (sem modelo/chave) |
| CT044 | Cenário E2E pode ficar *ignorado* se houver provedor disponível; a indisponibilidade está coberta por Vitest |
| CT080 | Calendário externo **não está integrado**; o teste prova que o status é "pendente", não uma sincronização |
| CT099, CT100 | "Todos os botões/formulários": coberto por navegação das 17 rotas + formulários principais (cadastro, login, recuperação, lead, lista, campanha, reunião, importação, CNPJ, pesos, usuário, perda/venda). **Não há inventário exaustivo clique a clique** |
| CT106 | Verificação automática de rolagem horizontal/elementos cortados e inspeção visual de amostras; **sobreposição fina de elementos não é detectada automaticamente** |
| CT115 | Procedimento documentado; ensaio de retorno completo em ambiente externo pendente |
| CT116 | Onboarding cobrado até o seed do portfólio Walletz e ICP; sem validação com usuário real |
| CT119 | Jornada de agência executada com um SUPER_ADMIN de teste local |
