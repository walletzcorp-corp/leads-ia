'use client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ShieldAlert } from 'lucide-react';
import { useCan, useToast } from '@/components/providers';
import { Badge, Button, Card, Empty, ErrorState, PageHeader, Spinner, Table } from '@/components/ui';
import { api } from '@/lib/api';
import { dateBR } from '@/lib/format';

type T = { id: string; name: string; slug: string; kind: string; active: boolean; createdAt: string; _count: { users: number } };

export default function AdministracaoPage() {
  const can = useCan();
  const toast = useToast();
  const qc = useQueryClient();
  const q = useQuery<T[]>({ queryKey: ['admin-tenants'], queryFn: () => api('/admin/tenants'), enabled: can('admin') });
  const health = useQuery<any>({ queryKey: ['health'], queryFn: () => api('/health'), refetchInterval: 15000 });
  const toggle = useMutation({ mutationFn: (t: T) => api(`/admin/tenants/${t.id}`, { method: 'PATCH', body: { active: !t.active } }), onSuccess: () => { toast.ok('Empresa atualizada.'); qc.invalidateQueries({ queryKey: ['admin-tenants'] }); }, onError: toast.err });
  if (!can('admin')) return <Empty icon={<ShieldAlert className="h-8 w-8" />} title="Acesso restrito" hint="A administração da plataforma é exclusiva de super administradores." />;
  return (
    <>
      <PageHeader title="Administração" subtitle="Visão da plataforma: empresas cadastradas, saúde do serviço e fila de processamento." />
      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        <div className="stat-card"><p className="text-xs text-muted-foreground">API</p><p className="font-display text-xl font-bold">{health.data?.status === 'ok' ? 'Operacional' : 'Indisponível'}</p></div>
        <div className="stat-card"><p className="text-xs text-muted-foreground">Banco de dados</p><p className="font-display text-xl font-bold">{health.data?.db === 'ok' ? 'Conectado' : 'Falha'}</p></div>
        <div className="stat-card"><p className="text-xs text-muted-foreground">Fila de jobs</p><p className="text-sm">{Object.entries(health.data?.jobs ?? {}).map(([k, v]) => `${k}: ${v}`).join(' · ') || 'vazia'}</p></div>
      </div>
      <Card>
        <h2 className="mb-3 font-semibold">Empresas</h2>
        {q.isLoading && <Spinner />}
        {q.error && <ErrorState error={q.error} onRetry={() => q.refetch()} />}
        {q.data && <Table><thead><tr><th>Empresa</th><th>Tipo</th><th>Usuários</th><th>Criada</th><th>Status</th><th /></tr></thead><tbody>{q.data.map((t) => <tr key={t.id}><td className="font-medium text-foreground">{t.name}</td><td>{t.kind === 'OWN' ? 'Operadora' : 'Contratante'}</td><td>{t._count.users}</td><td>{dateBR(t.createdAt)}</td><td><Badge tone={t.active ? 'success' : 'muted'}>{t.active ? 'Ativa' : 'Desativada'}</Badge></td><td className="text-right"><Button size="sm" variant={t.active ? 'danger' : 'ghost'} onClick={() => { if (!t.active || confirm(`Desativar “${t.name}”? Os usuários perderão o acesso imediatamente.`)) toggle.mutate(t); }}>{t.active ? 'Desativar' : 'Reativar'}</Button></td></tr>)}</tbody></Table>}
      </Card>
    </>
  );
}
