import { Card, PageHeader } from '@/components/ui';

export default function AjudaPage() {
  return (
    <>
      <PageHeader title="Ajuda" subtitle="Como a plataforma funciona e quais são seus limites." />
      <div className="grid gap-4 md:grid-cols-2">
        <Card><h2 className="mb-2 font-semibold">Lead Score</h2><p className="text-sm text-[hsl(var(--text-secondary))]">O score (0–100) mede a <strong>aderência comercial</strong> da empresa ao seu público-alvo (ICP): segmento, região, porte, necessidade evidenciada, canal comercial e sinais recentes. Não é probabilidade de venda. Dado ausente nunca gera pontos.</p></Card>
        <Card><h2 className="mb-2 font-semibold">Mensagens e campanhas</h2><p className="text-sm text-[hsl(var(--text-secondary))]">A plataforma não envia mensagens. A IA gera rascunhos que precisam ser aprovados por uma pessoa; o contato é feito manualmente por você e registrado em “Registrar contato realizado”.</p></Card>
        <Card><h2 className="mb-2 font-semibold">Fontes de dados</h2><p className="text-sm text-[hsl(var(--text-secondary))]">Descoberta por OpenStreetMap (dados abertos), consulta por CNPJ via BrasilAPI (Receita Federal) e importação de planilhas. Fontes pagas ficam bloqueadas até autorização. Cada empresa mostra sua origem.</p></Card>
        <Card><h2 className="mb-2 font-semibold">LGPD e supressão</h2><p className="text-sm text-[hsl(var(--text-secondary))]">Ao bloquear um contato, telefone, e-mail, CNPJ e domínio entram na lista de supressão e não podem ser importados, abordados ou incluídos em campanhas. Dados sensíveis são mascarados nos registros técnicos.</p></Card>
      </div>
    </>
  );
}
