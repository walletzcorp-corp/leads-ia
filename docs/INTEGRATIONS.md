# Integrações

Princípio: **nenhuma integração é declarada funcional sem comprovação.** O painel *Integrações* mostra o status real de cada item, e a API (`GET /integrations`) devolve o mesmo.

| Integração | Situação | Evidência / pendência |
|---|---|---|
| **BrasilAPI — consulta de CNPJ (Receita Federal)** | ✅ Funcional | Consulta real exercitada em teste E2E (CT022) com registro de origem, URL e licença; falha da fonte gera erro explícito (CT110), nunca sucesso falso |
| **OpenStreetMap / Overpass (descoberta por categoria e cidade)** | ✅ Funcional, com ressalvas | Dados abertos (ODbL), com `User-Agent` identificado, deduplicação e retomada de job; o serviço público às vezes está sobrecarregado — falha vira erro/reprocessamento, e cobertura de telefone/e-mail é baixa |
| **Importação CSV/XLSX** | ✅ Funcional | Pré-visualização, mapeamento, deduplicação, histórico, erros por linha (CT023–CT030) |
| **IA — Ollama (local)** | ✅ Funcional (validado em 2026-12-18) | Modelos locais `qwen3:8b` (padrão), `gemma3:4b` e `bge-m3`. Teste real: análise comercial (≈148 s na 1ª chamada, com carga do modelo) e abordagem de 1º contato (≈69 s) geradas, com consumo registrado e custo zero. Qualidade: hipóteses saíram **sem evidências vinculadas** e a abordagem ficou genérica — precisa de calibragem de prompts/modelo. Os testes automatizados continuam usando provedor simulado (`FakeAi`) para validar as regras (evidência, descarte, cotas) |
| IA — Claude / OpenAI / Gemini | ⛔ Não validado | Adaptadores implementados; exigem `ANTHROPIC_API_KEY` / `OPENAI_API_KEY` / `GEMINI_API_KEY`. Nenhuma chave foi usada (sem custos sem autorização) |
| Google Places, Apollo, Lusha, MailerFind | ⛔ Bloqueado | Pagos/exigem credencial; **não implementados** — nenhum dado desses serviços é simulado |
| Google Calendar / Microsoft 365 | ⛔ Bloqueado | Exige credenciais OAuth da Walletz. A agenda interna funciona; nenhum agendamento é "confirmado externamente" (CT080 comprova que o status é *pendente*) |
| E-mail transacional (SMTP) | ⛔ Bloqueado | Sem provedor configurado. Em homologação, o link de recuperação de acesso pode ser exibido na tela (`DEV_EXPOSE_RESET_LINK=1`, desativado em produção) |
| Envio de mensagens (e-mail/WhatsApp) | 🚫 Intencionalmente inexistente | A plataforma gera rascunhos; o contato é feito pelo vendedor fora da plataforma e registrado manualmente |

## Provedores de IA

Seleção por `AI_PROVIDER` (`ollama`, `claude`, `openai`, `gemini`). Sem nenhum provedor disponível, as funções de IA respondem `503 AI_UNAVAILABLE` e o restante do produto continua operando. Preço por token opcional (`AI_PRICE_IN_MICROS_PER_MTOK`, `AI_PRICE_OUT_MICROS_PER_MTOK`) para registro de custo.

## Variáveis de ambiente

Veja `.env.example`. Nunca versione `.env`.
