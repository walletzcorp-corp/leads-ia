# LGPD e proteção de dados

> Documento técnico de apoio — **não substitui parecer jurídico**. O enquadramento (base legal, RIPD, encarregado) precisa ser validado pelo jurídico/DPO da Walletz antes do uso comercial.

## Princípios aplicados no produto

* **Finalidade e minimização:** a plataforma lida com dados de **pessoas jurídicas** e de contatos empresariais. Só coleta o que alimenta a prospecção B2B.
* **Origem rastreável:** cada empresa guarda `source`, `sourceUrl`, `sourceLicense` e data da coleta. Fontes: dados abertos (Receita Federal via BrasilAPI, OpenStreetMap/ODbL) e arquivos fornecidos pelo próprio usuário.
* **Sem dado inventado:** a IA não pode citar telefone/e-mail/CNPJ sem evidência; dado ausente permanece "não informado".
* **Supressão (opt-out):** bloqueio de contato por telefone, e-mail, CNPJ ou domínio. Contato bloqueado **não entra** em importação, lista de campanha nem pode ser registrado como contactado (CT038, CT039, CT062).
* **Revisão humana:** nenhuma abordagem é enviada pela plataforma; todo rascunho exige aprovação humana.
* **Consentimento nos termos:** o cadastro exige aceite dos termos/política (registrado), e o link de ajuda explica o tratamento de dados.
* **Registro e auditoria:** exportações e ações sensíveis são auditadas; logs não guardam senhas, tokens, e-mails ou telefones completos.
* **Isolamento por empresa** e papéis com privilégio mínimo (inclusive `AGENCY_CLIENT`, somente leitura).
* **Exportação** controlada por permissão e registrada (`ExportLog`).

## Pendências para o jurídico / DPO

1. Definir a base legal (legítimo interesse) e registrar o **LIA/RIPD**.
2. Publicar política de privacidade e termos definitivos (os textos atuais são de homologação).
3. Procedimento operacional para atender direitos de titulares (acesso, correção, eliminação): a plataforma tem bloqueio/supressão, mas **não há ainda um fluxo de eliminação definitiva automatizado** de um titular em todas as tabelas.
4. Política de retenção e descarte de dados e de backups.
5. Contratos de operador/controlador com empresas-clientes da agência.
6. Avaliar o uso de provedores de IA externos (transferência internacional de dados) antes de habilitar Claude/OpenAI/Gemini.
