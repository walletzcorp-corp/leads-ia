# Resultados E2E (Playwright, Microsoft Edge)

Execução final em 2026-12-18 contra API `:4010` e Web `:3015` locais (API com limites de requisição relaxados via `E2E=1`). Bruto: `docs/qa/reports/playwright-results.json` e `docs/qa/reports/playwright-html/`.

## Resumo

**68 testes: 67 aprovados, 1 ignorado, 0 falhas, 0 instáveis** (duração total ≈ 4,5 min).

| Arquivo | Escopo | Testes | Aprovados | Ignorados |
|---|---|---:|---:|---:|
| `e2e/01-auth.spec.ts` | CT001–CT008 acesso | 8 | 8 | 0 |
| `e2e/02-search-import-leads.spec.ts` | CT009–CT039 pesquisa, importação, leads | 12 | 12 | 0 |
| `e2e/03-sales-flow.spec.ts` | CT040–CT087 IA/score, campanhas, funil, agenda, relatórios | 17 | 16 | 1 |
| `e2e/04-security-resilience-journeys.spec.ts` | CT088–CT120 segurança, interface, resiliência, jornadas | 17 | 17 | 0 |
| `e2e/05-visual-audit.spec.ts` | Auditoria visual (7 resoluções) | 9 | 9 | 0 |
| `e2e/06-modules-complementares.spec.ts` | Concorrentes, atividades, oportunidades, IA, administração | 5 | 5 | 0 |

## Teste ignorado (declarado)

* **CT044 (E2E)** — só roda quando o provedor de IA está indisponível; neste ambiente o Ollama responde, então o teste de interface é ignorado. A indisponibilidade do provedor é coberta em `apps/api/test/sales-ai.spec.ts` (CT044) e a jornada 3 (CT120) aceita `AI_UNAVAILABLE` explícito.

## Jornadas

| Jornada | Teste | Resultado |
|---|---|---|
| 1 — Walletz Corp | Cadastro → portfólio e ICP → importação CSV → leads com score coerente → lista → campanha → oportunidade → reunião realizada → proposta → venda (R$ 4.500,00) → painel, funil e relatório reconciliam | ✅ |
| 2 — Agência | SUPER_ADMIN cria empresa contratante; isolamento total; relatório agregado sem expor leads; cliente não cria outras empresas; Administração lista a empresa | ✅ |
| 3 — Falha e recuperação | IA indisponível não trava; reinício do backend preserva oportunidade e sessão | ✅ |

## Auditoria visual

7 resoluções (360×800, 390×844, 430×932, 768×1024, 1366×768, 1440×900, 1920×1080); 80 verificações (8 telas principais × 7 resoluções + 12 demais módulos × 2 resoluções) com **0 falhas** de rolagem horizontal, elemento cortado ou tela de erro. Evidências: `docs/qa/screenshots/*.png`; dados: `docs/qa/reports/visual-audit.json`. Limite: a detecção automática não pega sobreposição sutil de elementos nem avalia estética; amostras foram inspecionadas manualmente (painel 1440×900, funil 390×844). Identidade × Agent Studio: [VISUAL_IDENTITY.md](qa/reports/VISUAL_IDENTITY.md) (**não aprovada**).

## Defeitos encontrados pelos testes E2E (corrigidos)

Reagendamento por horário local sem efeito; importação de 10 mil linhas travada; leads exibidos sem score por instantes; onboarding quebrado por ICP ausente em `/tenant`; deadlock de reservas simultâneas. Detalhes no [CHANGELOG](CHANGELOG.md).

## Como reproduzir

```powershell
node scripts/db.mjs start
$env:E2E="1"; node scripts/stack.mjs restart all
npx playwright test
```
