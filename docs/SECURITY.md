# Segurança

## Controles implementados

| Tema | Controle | Verificado por |
|---|---|---|
| Autenticação | Senha com política (≥10 caracteres, letras e números), `bcrypt` (custo 11), JWT em cookie `httpOnly`, `sameSite=lax`, `secure` em produção, expiração de 12 h | `auth.spec.ts`, E2E CT001–CT008 |
| Sessão | `sessionEpoch`: logout, troca de senha e desativação invalidam sessões **no servidor** | CT005, CT008 |
| Força bruta | Bloqueio temporário da conta após tentativas inválidas + limite de requisições por IP; mensagem genérica (não revela se o e-mail existe) | CT093, CT094 |
| Recuperação de acesso | Token aleatório de uso único, somente o *hash* é gravado, expira; resposta idêntica para e-mail inexistente | CT006 |
| Autorização | Matriz de permissões no backend (7 papéis); menus/ações ocultos na interface são apenas conveniência | CT089 |
| Isolamento | Todas as consultas filtram por `tenantId`; recurso de outra empresa → 404; exportações e relatórios restritos | CT088, CT090, CT091 (Empresas A e B) |
| CSRF | Origem validada em mutações + cookie `sameSite` | `auth.spec.ts` |
| Cabeçalhos | `helmet`; CORS restrito a `WEB_ORIGIN`; `robots.txt` bloqueia indexação | — |
| Injeção | Prisma parametrizado; Zod em toda entrada; pesquisa por IA devolve **filtros estruturados validados**, nunca SQL | CT048 |
| Prompt injection | Dados de empresas são tratados como dados; instruções contidas neles não alteram pesos nem regras | CT047 |
| Logs | Logger JSON com máscara de e-mail/telefone e chaves sensíveis (`password`, `token`, …); auditoria com máscara | CT092 |
| Segredos | Nenhum segredo no repositório (varredura executada); `JWT_SECRET` **obrigatório (≥32 caracteres) em produção** — a API não inicia sem ele | teste `auth.spec.ts` |
| Upload | Limite de 10 MB, extensões CSV/XLSX/TXT, máximo de 20.000 linhas/lote | CT025 |
| Auditoria | Eventos de login, usuários, produtos, leads, oportunidades, exportações, limites e agência | `GET /audit` |

## Riscos conhecidos / pendências

1. **Sem SMTP** a recuperação de acesso por e-mail não está operante em produção.
2. **Sem varredura externa** (SAST/DAST/dependências): foi feita apenas revisão interna e `npm audit` não foi executado em rede corporativa — recomendável antes do GO.
3. Cookie `secure` e HSTS dependem de o produto ficar atrás de HTTPS (proxy reverso) — ver [DEPLOYMENT.md](DEPLOYMENT.md).
4. Não há 2FA nem SSO nesta versão.
5. Rate limit em memória (instância única); para múltiplas instâncias use armazenamento compartilhado.
6. Não houve teste de intrusão independente.
