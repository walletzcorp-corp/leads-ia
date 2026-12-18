# Changelog

## 1.0.0-rc.1 — 2026-12-18 (candidata a homologação)

### Adicionado
* API NestJS multiempresa: autenticação, 7 papéis, ICP/portfólio, empresas (BrasilAPI, OpenStreetMap, CSV/XLSX), leads, listas, Lead Score, IA com guarda-corpos, campanhas com revisão humana, funil com controle otimista, agenda com exclusão de sobreposição, relatórios (JSON/PDF/XLSX/CSV), cotas de uso, auditoria, agência e super administrador.
* Aplicação web (Next.js) com identidade visual Neural/Walletz e os 16 módulos.
* Scripts: banco local isolado (backup/restore), stack, seed de demonstração fictício, `prisma/seed.ts` (SUPER_ADMIN por variáveis de ambiente), desempenho, geração de rotas e matriz de rastreabilidade.
* 99 testes de API, 68 testes E2E/visuais (Playwright; 67 aprovados e 1 ignorado declarado) e relatório de desempenho (100/1.000/10.000).

### Corrigido durante os testes
* `PATCH` com Zod 4 reaplicava valores padrão e zerava campos omitidos (`parsePatch`).
* Reagendar reunião informando horário local **era ignorado** (a reunião não mudava) — corrigido e coberto por teste.
* Importação de 10.000 linhas falhava (limite de parâmetros do PostgreSQL na checagem de supressão) e o lote ficava preso em "processando" — consulta em blocos; falha definitiva agora marca o lote como `FAILED`.
* Formulário de login enviado antes da hidratação colocava credenciais na URL — `method="post"` em todos os formulários de acesso.
* Leads criados a partir de empresas ficavam brevemente sem score — pontuação imediata na criação.
* Deadlock entre reservas simultâneas de horário podia virar erro 500 — tratado como conflito 409.
* `JWT_SECRET` ausente/fraco em produção agora impede a inicialização.
* Aceite dos termos no cadastro passa a ser registrado na auditoria.
* PDF com página em branco extra; relatório de vendedores sem linha "sem responsável"; `/tenant` sem ICP padrão quebrava o onboarding.

### Limitações conhecidas
Veja [COMMERCIAL_READINESS.md](COMMERCIAL_READINESS.md).
