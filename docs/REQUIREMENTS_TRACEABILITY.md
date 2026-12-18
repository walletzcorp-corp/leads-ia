# Rastreabilidade de requisitos

Legenda: ✅ implementado e testado · ⚠️ implementado com ressalva · ⛔ não implementado/bloqueado (declarado).

## Módulos (16)

| # | Módulo | Situação | Evidência | Ressalva |
|---|---|---|---|---|
| 1 | Visão geral | ✅ | `reports.spec.ts` (CT081/CT087), E2E jornada 1, `visao-geral__*.png` | 19 cartões calculados no banco; cada card leva aos registros |
| 2 | Encontrar empresas | ✅ | CT009–CT030 (API + E2E) | Fontes reais: BrasilAPI e OSM; Google Places/Apollo/Lusha bloqueados |
| 3 | Pesquisa inteligente com IA | ⚠️ | CT048, `06-modules-complementares` | Interpretação validada por Zod; validado com Ollama real apenas em análise e abordagem; a interpretação de pesquisa em si só com provedor simulado nos testes |
| 4 | Meus leads | ✅ | CT031–CT039, CT049–CT055 | |
| 5 | Listas | ✅ | CT034–CT036 | |
| 6 | Radar de concorrentes | ⚠️ | `06-modules-complementares` | Cadastro/remoção/recusas testados; **análise completa depende de IA real** (não validada) |
| 7 | Campanhas | ✅ | CT056–CT063 | Sem envio real, por desenho |
| 8 | Funil comercial (Kanban) | ✅ | CT064–CT071 (drag-and-drop, seletor, 409) | |
| 9 | Agenda | ⚠️ | CT072–CT080 | Agenda interna ✅; calendário externo **bloqueado** (sem credenciais) |
| 10 | Atividades | ✅ | `06-modules-complementares` | |
| 11 | Oportunidades | ✅ | CT064–CT070, `06-modules-complementares` | |
| 12 | Relatórios (PDF/XLSX/CSV) | ✅ | CT081–CT087: arquivos baixados, abertos e conferidos | |
| 13 | Integrações | ✅ | painel com status honesto | Mostra bloqueios; não é integração em si |
| 14 | Empresas e equipes | ✅ | CT002, CT008, CT088–CT091, CT119 | |
| 15 | Configurações | ✅ | CT054, CT117, cotas | |
| 16 | Administração | ✅ | CT119 (SUPER_ADMIN) | |

## Requisitos transversais

| Requisito da diretiva | Situação | Evidência |
|---|---|---|
| Identidade visual Walletz Agent Studio | ⚠️ | Tokens do sistema Neural copiados de referência local (somente leitura); **comparação lado a lado com o Agent Studio original não realizada** → identidade **não declarada aprovada** (ver COMMERCIAL_READINESS) |
| Dashboard com dados reais (sem `Math.random`/valores fixos) | ✅ | CT081/CT087 reconciliam painel e relatório; única ocorrência de `Math.random` no código é o identificador de toast da interface (nenhum número de negócio) |
| Lead Score 0–100 com modelo de pesos | ✅ | `score.spec.ts` (20 testes), CT049–CT055 |
| Ficha completa do lead (origem, evidências, score explicado) | ✅ | E2E leads; `lead-perfil__*.png` |
| Revisão humana, sem envio real | ✅ | CT062, `sales-ai.spec.ts` (liberar contato exige abordagem aprovada) |
| Funil e agenda seguros contra concorrência | ✅ | CT066/CT070/CT078 (8 reservas simultâneas → 1 aceita) |
| Exportações validadas abrindo os arquivos | ✅ | CT084–CT086 |
| Multitenancy, 7 papéis, isolamento A×B | ✅ | CT088–CT091 |
| Segurança / LGPD (supressão, logs mascarados, auditoria) | ⚠️ | CT038/CT039/CT062/CT092; pendências jurídicas em LGPD.md |
| Controle de custo (80%/100%) | ✅ | CT045 |
| Provedor de IA abstrato, ao menos um funcional | ⚠️ | Ollama (`qwen3:8b`) validado em análise e abordagem reais; Claude/OpenAI/Gemini não testados |
| Fila com retentativa e idempotência | ✅ | CT111/CT112 |
| Backup e restauração | ✅ | CT113/CT114 (contagens idênticas) |
| 120 cenários (CT001–CT120) | ⚠️ | Todos referenciados por teste automatizado; limitações em TEST_PLAN.md |
| 3 jornadas ponta a ponta | ✅ | CT116–CT120 (`04-security-resilience-journeys.spec.ts`) |
| Auditoria visual em 7 resoluções | ✅ | `docs/qa/screenshots` (56 + 24 capturas) e `docs/qa/reports/visual-audit.json` |
| Desempenho 100/1.000/10.000 | ✅ | `docs/qa/performance/PERFORMANCE.md` |
| Revisão independente | ⛔ | Apenas autorrevisão (varredura de segredos, testes de regressão); **não houve revisor independente** |
| Documentação | ✅ | Este conjunto |
| Publicação em produção | 🚫 | Não realizada (proibida sem autorização) |

## Matriz CT001–CT120

| ID | Cenário | Evidência automatizada | Situação |
|---|---|---|---|
| CT001 | Cadastro de empresa | API (Vitest): `apps/api/test/auth.spec.ts`<br>E2E (Playwright): `e2e/01-auth.spec.ts` | Coberto |
| CT002 | Cadastro de usuário | API (Vitest): `apps/api/test/auth.spec.ts`<br>E2E (Playwright): `e2e/01-auth.spec.ts` | Coberto |
| CT003 | Login válido | API (Vitest): `apps/api/test/auth.spec.ts`<br>E2E (Playwright): `e2e/01-auth.spec.ts` | Coberto |
| CT004 | Login inválido | API (Vitest): `apps/api/test/auth.spec.ts`<br>E2E (Playwright): `e2e/01-auth.spec.ts` | Coberto |
| CT005 | Logout | API (Vitest): `apps/api/test/auth.spec.ts`<br>E2E (Playwright): `e2e/01-auth.spec.ts` | Coberto |
| CT006 | Recuperação de acesso | API (Vitest): `apps/api/test/auth.spec.ts`<br>E2E (Playwright): `e2e/01-auth.spec.ts` | Coberto |
| CT007 | Sessão expirada | API (Vitest): `apps/api/test/auth.spec.ts`<br>E2E (Playwright): `e2e/01-auth.spec.ts` | Coberto |
| CT008 | Usuário desativado | API (Vitest): `apps/api/test/auth.spec.ts`<br>E2E (Playwright): `e2e/01-auth.spec.ts` | Coberto |
| CT009 | Pesquisa por nome | API (Vitest): `apps/api/test/search-leads.spec.ts`<br>E2E (Playwright): `e2e/02-search-import-leads.spec.ts` | Coberto |
| CT010 | Pesquisa por CNPJ | API (Vitest): `apps/api/test/search-leads.spec.ts`<br>E2E (Playwright): `e2e/02-search-import-leads.spec.ts` | Coberto |
| CT011 | Pesquisa por CNAE | API (Vitest): `apps/api/test/search-leads.spec.ts`<br>E2E (Playwright): `e2e/02-search-import-leads.spec.ts` | Coberto |
| CT012 | Pesquisa por segmento | API (Vitest): `apps/api/test/search-leads.spec.ts`<br>E2E (Playwright): `e2e/02-search-import-leads.spec.ts` | Coberto |
| CT013 | Pesquisa por cidade | API (Vitest): `apps/api/test/search-leads.spec.ts`<br>E2E (Playwright): `e2e/02-search-import-leads.spec.ts` | Coberto |
| CT014 | Pesquisa por estado | API (Vitest): `apps/api/test/search-leads.spec.ts`<br>E2E (Playwright): `e2e/02-search-import-leads.spec.ts` | Coberto |
| CT015 | Pesquisa por porte | API (Vitest): `apps/api/test/search-leads.spec.ts`<br>E2E (Playwright): `e2e/02-search-import-leads.spec.ts` | Coberto |
| CT016 | Pesquisa combinada | API (Vitest): `apps/api/test/search-leads.spec.ts`<br>E2E (Playwright): `e2e/02-search-import-leads.spec.ts` | Coberto |
| CT017 | Pesquisa sem resultados | API (Vitest): `apps/api/test/search-leads.spec.ts`<br>E2E (Playwright): `e2e/02-search-import-leads.spec.ts` | Coberto |
| CT018 | Limpeza dos filtros | API (Vitest): `apps/api/test/search-leads.spec.ts`<br>E2E (Playwright): `e2e/02-search-import-leads.spec.ts` | Coberto |
| CT019 | Pesquisa salva | API (Vitest): `apps/api/test/search-leads.spec.ts`<br>E2E (Playwright): `e2e/02-search-import-leads.spec.ts` | Coberto |
| CT020 | Paginação | API (Vitest): `apps/api/test/search-leads.spec.ts`<br>E2E (Playwright): `e2e/02-search-import-leads.spec.ts` | Coberto |
| CT021 | Ordenação | API (Vitest): `apps/api/test/search-leads.spec.ts`<br>E2E (Playwright): `e2e/02-search-import-leads.spec.ts` | Coberto |
| CT022 | Consulta à fonte real autorizada | API (Vitest): `apps/api/test/search-leads.spec.ts`<br>E2E (Playwright): `e2e/02-search-import-leads.spec.ts` | Coberto |
| CT023 | Importação CSV | API (Vitest): `apps/api/test/search-leads.spec.ts`<br>E2E (Playwright): `e2e/02-search-import-leads.spec.ts` | Coberto |
| CT024 | Importação XLSX | API (Vitest): `apps/api/test/search-leads.spec.ts`<br>E2E (Playwright): `e2e/02-search-import-leads.spec.ts` | Coberto |
| CT025 | Arquivo inválido | API (Vitest): `apps/api/test/search-leads.spec.ts`<br>E2E (Playwright): `e2e/02-search-import-leads.spec.ts` | Coberto |
| CT026 | Colunas ausentes | API (Vitest): `apps/api/test/search-leads.spec.ts`<br>E2E (Playwright): `e2e/02-search-import-leads.spec.ts` | Coberto |
| CT027 | Registros duplicados | API (Vitest): `apps/api/test/search-leads.spec.ts`<br>E2E (Playwright): `e2e/02-search-import-leads.spec.ts` | Coberto |
| CT028 | Registros incompletos | API (Vitest): `apps/api/test/search-leads.spec.ts`<br>E2E (Playwright): `e2e/02-search-import-leads.spec.ts` | Coberto |
| CT029 | Reimportação | API (Vitest): `apps/api/test/search-leads.spec.ts`<br>E2E (Playwright): `e2e/02-search-import-leads.spec.ts` | Coberto |
| CT030 | Histórico de importações | API (Vitest): `apps/api/test/search-leads.spec.ts`<br>E2E (Playwright): `e2e/02-search-import-leads.spec.ts` | Coberto |
| CT031 | Cadastro manual | API (Vitest): `apps/api/test/search-leads.spec.ts`<br>E2E (Playwright): `e2e/02-search-import-leads.spec.ts` | Coberto |
| CT032 | Edição | API (Vitest): `apps/api/test/search-leads.spec.ts`<br>E2E (Playwright): `e2e/02-search-import-leads.spec.ts` | Coberto |
| CT033 | Exclusão autorizada | API (Vitest): `apps/api/test/search-leads.spec.ts`<br>E2E (Playwright): `e2e/02-search-import-leads.spec.ts` | Coberto |
| CT034 | Inclusão em lista | API (Vitest): `apps/api/test/search-leads.spec.ts`<br>E2E (Playwright): `e2e/02-search-import-leads.spec.ts` | Coberto |
| CT035 | Remoção de lista | API (Vitest): `apps/api/test/search-leads.spec.ts`<br>E2E (Playwright): `e2e/02-search-import-leads.spec.ts` | Coberto |
| CT036 | Distribuição para vendedor | API (Vitest): `apps/api/test/search-leads.spec.ts`<br>E2E (Playwright): `e2e/02-search-import-leads.spec.ts` | Coberto |
| CT037 | Histórico | API (Vitest): `apps/api/test/search-leads.spec.ts`<br>E2E (Playwright): `e2e/02-search-import-leads.spec.ts` | Coberto |
| CT038 | Bloqueio de contato | API (Vitest): `apps/api/test/search-leads.spec.ts`<br>E2E (Playwright): `e2e/02-search-import-leads.spec.ts` | Coberto |
| CT039 | Reimportação de contato bloqueado | API (Vitest): `apps/api/test/search-leads.spec.ts`<br>E2E (Playwright): `e2e/02-search-import-leads.spec.ts` | Coberto |
| CT040 | Análise real por IA | API (Vitest): `apps/api/test/sales-ai.spec.ts`<br>E2E (Playwright): `e2e/03-sales-flow.spec.ts` | Coberto |
| CT041 | Geração de abordagem | API (Vitest): `apps/api/test/sales-ai.spec.ts`<br>E2E (Playwright): `e2e/03-sales-flow.spec.ts` | Coberto |
| CT042 | Recomendação de produto | API (Vitest): `apps/api/test/sales-ai.spec.ts`<br>E2E (Playwright): `e2e/03-sales-flow.spec.ts` | Coberto |
| CT043 | Dados insuficientes | API (Vitest): `apps/api/test/sales-ai.spec.ts`<br>E2E (Playwright): `e2e/03-sales-flow.spec.ts` | Coberto |
| CT044 | Indisponibilidade do provedor | API (Vitest): `apps/api/test/sales-ai.spec.ts`<br>E2E (Playwright): `e2e/03-sales-flow.spec.ts` | Coberto |
| CT045 | Limite de consumo | API (Vitest): `apps/api/test/sales-ai.spec.ts`<br>E2E (Playwright): `e2e/03-sales-flow.spec.ts` | Coberto |
| CT046 | Informação sem evidência | API (Vitest): `apps/api/test/sales-ai.spec.ts`<br>E2E (Playwright): `e2e/03-sales-flow.spec.ts` | Coberto |
| CT047 | Tentativa de alteração indevida das regras | API (Vitest): `apps/api/test/sales-ai.spec.ts`<br>E2E (Playwright): `e2e/03-sales-flow.spec.ts` | Coberto |
| CT048 | Pesquisa por linguagem natural | API (Vitest): `apps/api/test/sales-ai.spec.ts`<br>E2E (Playwright): `e2e/03-sales-flow.spec.ts` | Coberto |
| CT049 | Pontuação mínima | API (Vitest): `apps/api/test/score.spec.ts`<br>E2E (Playwright): `e2e/03-sales-flow.spec.ts` | Coberto |
| CT050 | Pontuação máxima | API (Vitest): `apps/api/test/score.spec.ts`<br>E2E (Playwright): `e2e/03-sales-flow.spec.ts` | Coberto |
| CT051 | Valores intermediários | E2E (Playwright): `e2e/03-sales-flow.spec.ts` | Coberto |
| CT052 | Limites entre classificações | API (Vitest): `apps/api/test/score.spec.ts`<br>E2E (Playwright): `e2e/03-sales-flow.spec.ts` | Coberto |
| CT053 | Dados ausentes | API (Vitest): `apps/api/test/score.spec.ts`<br>E2E (Playwright): `e2e/03-sales-flow.spec.ts` | Coberto |
| CT054 | Alteração de pesos | API (Vitest): `apps/api/test/sales-ai.spec.ts`<br>API (Vitest): `apps/api/test/score.spec.ts`<br>E2E (Playwright): `e2e/03-sales-flow.spec.ts` | Coberto |
| CT055 | Histórico de pontuação | API (Vitest): `apps/api/test/sales-ai.spec.ts`<br>E2E (Playwright): `e2e/03-sales-flow.spec.ts` | Coberto |
| CT056 | Criar campanha | API (Vitest): `apps/api/test/sales-ai.spec.ts`<br>E2E (Playwright): `e2e/03-sales-flow.spec.ts` | Coberto |
| CT057 | Editar campanha | API (Vitest): `apps/api/test/sales-ai.spec.ts`<br>E2E (Playwright): `e2e/03-sales-flow.spec.ts` | Coberto |
| CT058 | Adicionar lista | API (Vitest): `apps/api/test/sales-ai.spec.ts`<br>E2E (Playwright): `e2e/03-sales-flow.spec.ts` | Coberto |
| CT059 | Remover lead | API (Vitest): `apps/api/test/sales-ai.spec.ts`<br>E2E (Playwright): `e2e/03-sales-flow.spec.ts` | Coberto |
| CT060 | Pausar campanha | API (Vitest): `apps/api/test/sales-ai.spec.ts`<br>E2E (Playwright): `e2e/03-sales-flow.spec.ts` | Coberto |
| CT061 | Finalizar campanha | API (Vitest): `apps/api/test/sales-ai.spec.ts`<br>E2E (Playwright): `e2e/03-sales-flow.spec.ts` | Coberto |
| CT062 | Impedir contato suprimido | API (Vitest): `apps/api/test/sales-ai.spec.ts`<br>API (Vitest): `apps/api/test/search-leads.spec.ts`<br>E2E (Playwright): `e2e/03-sales-flow.spec.ts` | Coberto |
| CT063 | Verificar resultados | API (Vitest): `apps/api/test/sales-ai.spec.ts`<br>E2E (Playwright): `e2e/03-sales-flow.spec.ts` | Coberto |
| CT064 | Criar oportunidade | API (Vitest): `apps/api/test/sales-ai.spec.ts`<br>E2E (Playwright): `e2e/03-sales-flow.spec.ts` | Coberto |
| CT065 | Movimentar cartão | API (Vitest): `apps/api/test/sales-ai.spec.ts`<br>E2E (Playwright): `e2e/03-sales-flow.spec.ts` | Coberto |
| CT066 | Alterar responsável | API (Vitest): `apps/api/test/sales-ai.spec.ts`<br>E2E (Playwright): `e2e/03-sales-flow.spec.ts` | Coberto |
| CT067 | Registrar proposta | API (Vitest): `apps/api/test/sales-ai.spec.ts`<br>E2E (Playwright): `e2e/03-sales-flow.spec.ts` | Coberto |
| CT068 | Registrar venda | API (Vitest): `apps/api/test/sales-ai.spec.ts`<br>E2E (Playwright): `e2e/03-sales-flow.spec.ts` | Coberto |
| CT069 | Registrar perda | API (Vitest): `apps/api/test/sales-ai.spec.ts`<br>E2E (Playwright): `e2e/03-sales-flow.spec.ts` | Coberto |
| CT070 | Atualização concorrente | API (Vitest): `apps/api/test/sales-ai.spec.ts`<br>E2E (Playwright): `e2e/03-sales-flow.spec.ts` | Coberto |
| CT071 | Persistência após recarregar | API (Vitest): `apps/api/test/sales-ai.spec.ts`<br>E2E (Playwright): `e2e/03-sales-flow.spec.ts` | Coberto |
| CT072 | Criar reunião | API (Vitest): `apps/api/test/sales-ai.spec.ts`<br>E2E (Playwright): `e2e/03-sales-flow.spec.ts` | Coberto |
| CT073 | Reagendar | API (Vitest): `apps/api/test/sales-ai.spec.ts`<br>E2E (Playwright): `e2e/03-sales-flow.spec.ts` | Coberto |
| CT074 | Cancelar | API (Vitest): `apps/api/test/sales-ai.spec.ts`<br>E2E (Playwright): `e2e/03-sales-flow.spec.ts` | Coberto |
| CT075 | Alterar responsável | API (Vitest): `apps/api/test/sales-ai.spec.ts`<br>E2E (Playwright): `e2e/03-sales-flow.spec.ts` | Coberto |
| CT076 | Registrar ausência | API (Vitest): `apps/api/test/sales-ai.spec.ts`<br>E2E (Playwright): `e2e/03-sales-flow.spec.ts` | Coberto |
| CT077 | Registrar comparecimento | API (Vitest): `apps/api/test/sales-ai.spec.ts`<br>E2E (Playwright): `e2e/03-sales-flow.spec.ts` | Coberto |
| CT078 | Horário duplicado | API (Vitest): `apps/api/test/sales-ai.spec.ts`<br>E2E (Playwright): `e2e/03-sales-flow.spec.ts` | Coberto |
| CT079 | Fuso horário | API (Vitest): `apps/api/test/sales-ai.spec.ts`<br>E2E (Playwright): `e2e/03-sales-flow.spec.ts` | Coberto |
| CT080 | Falha de calendário externo, se integrado | API (Vitest): `apps/api/test/sales-ai.spec.ts`<br>E2E (Playwright): `e2e/03-sales-flow.spec.ts` | Coberto |
| CT081 | Relatório executivo | API (Vitest): `apps/api/test/reports.spec.ts`<br>E2E (Playwright): `e2e/03-sales-flow.spec.ts` | Coberto |
| CT082 | Relatório por período | API (Vitest): `apps/api/test/reports.spec.ts`<br>E2E (Playwright): `e2e/03-sales-flow.spec.ts` | Coberto |
| CT083 | Relatório por empresa | API (Vitest): `apps/api/test/reports.spec.ts`<br>E2E (Playwright): `e2e/03-sales-flow.spec.ts` | Coberto |
| CT084 | Exportação PDF | API (Vitest): `apps/api/test/reports.spec.ts`<br>E2E (Playwright): `e2e/03-sales-flow.spec.ts` | Coberto |
| CT085 | Exportação XLSX | API (Vitest): `apps/api/test/reports.spec.ts`<br>E2E (Playwright): `e2e/03-sales-flow.spec.ts` | Coberto |
| CT086 | Exportação CSV | API (Vitest): `apps/api/test/reports.spec.ts`<br>E2E (Playwright): `e2e/03-sales-flow.spec.ts` | Coberto |
| CT087 | Conferência dos totais | API (Vitest): `apps/api/test/reports.spec.ts`<br>E2E (Playwright): `e2e/03-sales-flow.spec.ts` | Coberto |
| CT088 | Isolamento de empresas | API (Vitest): `apps/api/test/search-leads.spec.ts`<br>E2E (Playwright): `e2e/04-security-resilience-journeys.spec.ts` | Coberto |
| CT089 | Permissões por perfil | API (Vitest): `apps/api/test/auth.spec.ts`<br>API (Vitest): `apps/api/test/search-leads.spec.ts`<br>E2E (Playwright): `e2e/04-security-resilience-journeys.spec.ts` | Coberto |
| CT090 | Acesso a recurso de outra empresa | API (Vitest): `apps/api/test/search-leads.spec.ts`<br>E2E (Playwright): `e2e/04-security-resilience-journeys.spec.ts` | Coberto |
| CT091 | Exportação entre empresas | API (Vitest): `apps/api/test/search-leads.spec.ts`<br>E2E (Playwright): `e2e/04-security-resilience-journeys.spec.ts` | Coberto |
| CT092 | Verificação de logs sensíveis | API (Vitest): `apps/api/test/reports.spec.ts`<br>E2E (Playwright): `e2e/04-security-resilience-journeys.spec.ts` | Coberto |
| CT093 | Credencial inválida | API (Vitest): `apps/api/test/auth.spec.ts`<br>E2E (Playwright): `e2e/04-security-resilience-journeys.spec.ts` | Coberto |
| CT094 | Limite de requisições | API (Vitest): `apps/api/test/auth.spec.ts`<br>E2E (Playwright): `e2e/04-security-resilience-journeys.spec.ts` | Coberto |
| CT095 | Navegação completa desktop | E2E (Playwright): `e2e/04-security-resilience-journeys.spec.ts` | Coberto |
| CT096 | Navegação completa mobile | E2E (Playwright): `e2e/04-security-resilience-journeys.spec.ts` | Coberto |
| CT097 | Navegação por teclado | E2E (Playwright): `e2e/04-security-resilience-journeys.spec.ts` | Coberto |
| CT098 | Todos os menus | E2E (Playwright): `e2e/04-security-resilience-journeys.spec.ts` | Coberto |
| CT099 | Todos os botões | E2E (Playwright): `e2e/04-security-resilience-journeys.spec.ts` | Coberto |
| CT100 | Todos os formulários | E2E (Playwright): `e2e/04-security-resilience-journeys.spec.ts` | Coberto |
| CT101 | Modais | E2E (Playwright): `e2e/04-security-resilience-journeys.spec.ts` | Coberto |
| CT102 | Mensagens de erro | E2E (Playwright): `e2e/04-security-resilience-journeys.spec.ts` | Coberto |
| CT103 | Estados vazios | E2E (Playwright): `e2e/04-security-resilience-journeys.spec.ts` | Coberto |
| CT104 | Estados de carregamento | E2E (Playwright): `e2e/04-security-resilience-journeys.spec.ts` | Coberto |
| CT105 | Acentuação e textos | E2E (Playwright): `e2e/04-security-resilience-journeys.spec.ts` | Coberto |
| CT106 | Layout sem sobreposição | E2E (Playwright): `e2e/04-security-resilience-journeys.spec.ts` | Coberto |
| CT107 | Reinício do backend | E2E (Playwright): `e2e/04-security-resilience-journeys.spec.ts` | Coberto |
| CT108 | Reinício do frontend | E2E (Playwright): `e2e/04-security-resilience-journeys.spec.ts` | Coberto |
| CT109 | Persistência depois do reinício | E2E (Playwright): `e2e/04-security-resilience-journeys.spec.ts` | Coberto |
| CT110 | Falha de integração externa | API (Vitest): `apps/api/test/search-leads.spec.ts`<br>E2E (Playwright): `e2e/04-security-resilience-journeys.spec.ts` | Coberto |
| CT111 | Retomada de processamento | API (Vitest): `apps/api/test/search-leads.spec.ts`<br>E2E (Playwright): `e2e/04-security-resilience-journeys.spec.ts` | Coberto |
| CT112 | Operação duplicada | API (Vitest): `apps/api/test/search-leads.spec.ts`<br>E2E (Playwright): `e2e/04-security-resilience-journeys.spec.ts` | Coberto |
| CT113 | Backup | E2E (Playwright): `e2e/04-security-resilience-journeys.spec.ts` | Coberto |
| CT114 | Restauração isolada | E2E (Playwright): `e2e/04-security-resilience-journeys.spec.ts` | Coberto |
| CT115 | Retorno da versão anterior | E2E (Playwright): `e2e/04-security-resilience-journeys.spec.ts` | Coberto |
| CT116 | Onboarding de empresa | E2E (Playwright): `e2e/04-security-resilience-journeys.spec.ts` | Coberto |
| CT117 | Configuração de portfólio | API (Vitest): `apps/api/test/sales-ai.spec.ts`<br>E2E (Playwright): `e2e/04-security-resilience-journeys.spec.ts` | Coberto |
| CT118 | Pesquisa comercial completa | E2E (Playwright): `e2e/04-security-resilience-journeys.spec.ts` | Coberto |
| CT119 | Operação de agência | E2E (Playwright): `e2e/04-security-resilience-journeys.spec.ts` | Coberto |
| CT120 | Jornada completa até reunião realizada | E2E (Playwright): `e2e/04-security-resilience-journeys.spec.ts` | Coberto |
