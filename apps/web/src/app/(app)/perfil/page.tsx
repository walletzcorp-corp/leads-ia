'use client';
import { Card, PageHeader } from '@/components/ui';
import { useMe } from '@/components/providers';
import { ROLE_LABEL } from '@/lib/format';

const PERM: Record<string, string> = {
  'leads:read': 'Ver leads', 'leads:write': 'Editar leads', 'leads:delete': 'Excluir leads', 'leads:assign': 'Atribuir leads', 'search:run': 'Buscar empresas', 'import:run': 'Importar planilhas',
  'lists:write': 'Gerenciar listas', 'campaigns:write': 'Gerenciar campanhas', 'funnel:write': 'Mover funil', 'agenda:write': 'Gerenciar agenda', 'activities:write': 'Registrar atividades', 'ai:use': 'Usar IA',
  'reports:read': 'Ver relatórios', export: 'Exportar dados', 'settings:write': 'Alterar configurações', 'users:write': 'Gerenciar usuários', 'competitors:write': 'Gerenciar concorrentes', 'usage:read': 'Ver consumo', admin: 'Administrar plataforma',
};

export default function PerfilPage() {
  const me = useMe().data;
  if (!me) return null;
  return (
    <>
      <PageHeader title="Meu perfil" />
      <Card className="max-w-2xl">
        <dl className="grid gap-3 text-sm sm:grid-cols-2">
          <div><dt className="text-xs text-muted-foreground">Nome</dt><dd>{me.user.name}</dd></div>
          <div><dt className="text-xs text-muted-foreground">E-mail</dt><dd>{me.user.email}</dd></div>
          <div><dt className="text-xs text-muted-foreground">Papel</dt><dd>{ROLE_LABEL[me.user.role] ?? me.user.role}</dd></div>
          <div><dt className="text-xs text-muted-foreground">Empresa</dt><dd>{me.tenant.name}</dd></div>
        </dl>
        <h2 className="mb-2 mt-6 font-semibold">Suas permissões</h2>
        <ul className="flex flex-wrap gap-2">{me.permissions.map((p) => <li key={p} className="rounded-full border border-border px-3 py-1 text-xs">{PERM[p] ?? p}</li>)}</ul>
      </Card>
    </>
  );
}
