'use client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Download, Plus, X } from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { useCan, useToast } from '@/components/providers';
import { Badge, Button, Card, Empty, ErrorState, Input, Modal, PageHeader, ScoreChip, Spinner, Table } from '@/components/ui';
import { api, ApiError, qs } from '@/lib/api';
import { LEAD_STATUS } from '@/lib/format';

type Detail = { list: { id: string; name: string; description?: string }; total: number; items: { id: string; status: string; score: number | null; blocked: boolean; company: { name: string; city?: string; state?: string } }[] };

export default function ListaDetalhe() {
  const { id } = useParams<{ id: string }>();
  const can = useCan();
  const toast = useToast();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [term, setTerm] = useState('');
  const q = useQuery<Detail, ApiError>({ queryKey: ['list', id], queryFn: () => api(`/lists/${id}?pageSize=200`) });
  const dups = useQuery<any>({ queryKey: ['list-dups', id], queryFn: () => api(`/lists/${id}/duplicates`) });
  const candidates = useQuery<{ items: { id: string; company: { name: string } }[] }>({ queryKey: ['leads', 'pick', term], enabled: open, queryFn: () => api(`/leads${qs({ q: term, pageSize: 20, blocked: 'false' })}`) });
  const inv = () => { qc.invalidateQueries({ queryKey: ['list', id] }); qc.invalidateQueries({ queryKey: ['lists'] }); qc.invalidateQueries({ queryKey: ['list-dups', id] }); };
  const add = useMutation({ mutationFn: (leadId: string) => api(`/lists/${id}/leads`, { body: { leadIds: [leadId] } }), onSuccess: () => { toast.ok('Lead adicionado.'); inv(); }, onError: toast.err });
  const rm = useMutation({ mutationFn: (leadId: string) => api(`/lists/${id}/leads/${leadId}`, { method: 'DELETE' }), onSuccess: () => { toast.ok('Lead removido da lista.'); inv(); }, onError: toast.err });

  if (q.isLoading) return <Spinner />;
  if (q.error) return q.error.status === 404 ? <Empty title="Lista não encontrada" action={<Link href="/listas" className="btn-primary rounded-md px-4 py-2 text-sm">Voltar</Link>} /> : <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const d = q.data!;
  const groups: any[] = Array.isArray(dups.data) ? dups.data : dups.data?.groups ?? [];

  return (
    <>
      <Link href="/listas" className="mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="h-4 w-4" />Listas</Link>
      <PageHeader title={d.list.name} subtitle={d.list.description || `${d.total} lead(s) nesta lista`}
        actions={<>{can('export') && <a className="btn-ghost inline-flex items-center gap-2 rounded-md px-4 py-2 text-sm" href={`/api/v1/export/leads?listId=${id}&format=csv`}><Download className="h-4 w-4" />Exportar CSV</a>}{can('lists:write') && <Button onClick={() => setOpen(true)}><Plus className="h-4 w-4" />Adicionar leads</Button>}</>} />
      {groups.length > 0 && <div role="status" className="mb-4 rounded-md border border-neural-warning/40 bg-neural-warning/10 px-4 py-3 text-sm">{groups.length} grupo(s) com possíveis duplicidades (mesmo telefone, CNPJ ou domínio): {groups.map((g) => g.leads?.map((l: any) => l.name ?? l.company?.name).join(' = ')).join('; ')}</div>}
      <Card>
        {d.items.length === 0 ? <Empty title="Lista vazia" hint="Adicione leads para começar." /> : (
          <Table>
            <thead><tr><th>Score</th><th>Empresa</th><th>Local</th><th>Status</th><th /></tr></thead>
            <tbody>{d.items.map((l) => (
              <tr key={l.id}>
                <td>{l.score != null ? <ScoreChip score={l.score} /> : '—'}</td>
                <td><Link className="font-medium text-foreground hover:underline" href={`/leads/${l.id}`}>{l.company.name}</Link></td>
                <td>{[l.company.city, l.company.state].filter(Boolean).join(' / ') || '—'}</td>
                <td>{l.blocked ? <Badge tone="danger">Bloqueado</Badge> : <Badge tone="muted">{LEAD_STATUS[l.status]}</Badge>}</td>
                <td className="text-right">{can('lists:write') && <button aria-label={`Remover ${l.company.name} da lista`} onClick={() => rm.mutate(l.id)} className="rounded p-1.5 text-muted-foreground hover:bg-surface-2 hover:text-destructive"><X className="h-4 w-4" /></button>}</td>
              </tr>
            ))}</tbody>
          </Table>
        )}
      </Card>
      <Modal open={open} onClose={() => setOpen(false)} title="Adicionar leads à lista">
        <Input aria-label="Buscar lead" placeholder="Buscar por nome…" value={term} onChange={(e) => setTerm(e.target.value)} />
        <ul className="mt-3 max-h-72 divide-y divide-border overflow-y-auto">
          {candidates.data?.items.map((l) => <li key={l.id} className="flex items-center justify-between gap-2 py-2 text-sm"><span>{l.company.name}</span><Button size="sm" variant="ghost" onClick={() => add.mutate(l.id)} disabled={d.items.some((i) => i.id === l.id)}>{d.items.some((i) => i.id === l.id) ? 'Na lista' : 'Adicionar'}</Button></li>)}
          {candidates.data?.items.length === 0 && <li className="py-4 text-center text-sm text-muted-foreground">Nenhum lead encontrado.</li>}
        </ul>
      </Modal>
    </>
  );
}
