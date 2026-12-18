# Prontidão comercial — veredito

## **NO GO — PENDÊNCIA DE HOMOLOGAÇÃO**

O produto está **funcional e bem testado em ambiente local**, mas **não está liberado para uso comercial/produção**. As pendências abaixo dependem de decisões, credenciais ou validações que não podem ser concluídas sem a Walletz. Nada foi publicado em produção, nenhuma migration foi aplicada fora do ambiente local, nenhum custo foi gerado e nenhuma mensagem real foi enviada.

## O que está comprovado (evidências no repositório)

* 99 testes de API (Vitest + PostgreSQL real) passando, lint e typecheck limpos nos dois projetos — [TEST_RESULTS.md](TEST_RESULTS.md).
* Suíte E2E em navegador (Playwright/Edge) cobrindo CT001–CT120, 3 jornadas, resiliência e segurança — [E2E_RESULTS.md](E2E_RESULTS.md).
* Isolamento entre Empresa A e B, 7 papéis, supressão de contatos, concorrência (funil e agenda), exportações PDF/XLSX/CSV abertas e conferidas.
* Auditoria visual em 7 resoluções sem rolagem horizontal/elementos cortados — `docs/qa/screenshots`.
* Desempenho com 100 / 1.000 / 10.000 registros — `docs/qa/performance/PERFORMANCE.md`.
* Backup e restauração isolada com contagens idênticas.
* Bugs reais encontrados **pelos próprios testes** e corrigidos (ver [CHANGELOG.md](CHANGELOG.md)): reagendamento ignorado, importação de 10 mil linhas, `PATCH` zerando campos, deadlock em reservas, entre outros.

## Pendências que bloqueiam o GO

| # | Pendência | Responsável | Impacto |
|---|---|---|---|
| 1 | **Identidade visual** não comparada com o Agent Studio original (pasta de referência vazia; produção não pode ser tocada) | Design/Emmanuel | Aprovação de marca |
| 2 | **IA: funciona localmente, falta decidir qualidade/provedor.** O Ollama local (`qwen3:8b`) gerou análise e abordagem reais (lentas: 1–2,5 min; qualidade genérica, hipóteses sem evidência vinculada). Claude/OpenAI/Gemini não foram testados (sem chave/autorização de custo). Pesquisa em linguagem natural e radar de concorrentes ainda não foram exercitados com modelo real | Emmanuel (provedor/custo) + ajuste de prompts | Qualidade e velocidade da IA |
| 3 | **Fontes de dados pagas bloqueadas**: Google Places, Apollo, Lusha, MailerFind. Hoje a descoberta usa BrasilAPI (CNPJ) e OpenStreetMap (baixa cobertura de contatos) | Emmanuel (contratos) | Qualidade/volume de leads |
| 4 | **Calendários externos** (Google Calendar, Microsoft 365) sem credenciais OAuth; agenda interna funciona | TI Walletz | Sincronização de reuniões |
| 5 | **SMTP** não configurado — recuperação de acesso por e-mail inoperante em produção | TI Walletz | Acesso de usuários |
| 6 | **Sem ambiente externo de homologação** (HTTPS, domínio, banco gerenciado, backup agendado, monitoramento) | TI Walletz | Não houve teste fora da máquina local |
| 7 | **Revisão independente não realizada** (apenas autorrevisão) e **sem pentest/varredura de dependências** | Segurança | Risco residual |
| 8 | **Jurídico/LGPD**: base legal, RIPD, textos definitivos, fluxo de eliminação de titular — ver [LGPD.md](LGPD.md) | Jurídico/DPO | Conformidade |
| 9 | **Validação com dados e usuários reais** (ICP real da Walletz, calibragem do score) — os testes usaram dados fictícios | Comercial Walletz | Qualidade do score |
| 10 | Ensaio completo de **rollback de migration** em ambiente externo (CT115) | TI | Operação |

## Limitações técnicas conhecidas

* Importação: ~170 registros/s (10.000 linhas ≈ 1 min, assíncrono). Adequado para a escala atual; não otimizada em lote.
* Rate limit em memória (uma instância); sem 2FA/SSO.
* Pesquisa por texto usa `ILIKE`; sem busca full-text/fuzzy.
* "Todos os botões" (CT099/CT100) cobertos por amostragem dos fluxos principais, não por inventário exaustivo.
* Docker indisponível na máquina de desenvolvimento: sem `Dockerfile` validado.

## Condições para virar GO

Resolver 1–8 (itens 9–10 podem ser acompanhados em piloto controlado), repetir a suíte completa contra o ambiente de homologação externo e obter autorização expressa de Emmanuel para qualquer publicação.
