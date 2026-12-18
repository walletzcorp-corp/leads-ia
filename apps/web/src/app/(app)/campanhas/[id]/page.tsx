'use client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Check, Pause, Play, Square, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { useCan, useToast } from '@/components/providers';
import { Badge, Button, Card, Empty, ErrorState, PageHeader, ScoreChip, Select, Spinner, Table } from '@/components/ui';
import { api, ApiError } from '@/lib/api';
import { CAMP_STATUS, money } from '@/lib/format';

const CL: Record<string, string> = { PENDING: 'Pendente de revisão', APPROVED: 'Aprovado para contato', CONTACTED: 'Contatado', REPLIED: 'Respondeu', POSITIVE: 'Resposta positiva', SUPPRESSED: 'Suprimido', REMOVED: 'Removido' };
type D = {
  id: string; name: string; objective?: string; status: string; channel: string; budgetCents: number; spentCents: number;
  results: { total: number; pending: number; approved: number; contacted: number; replied: number; positive: number; suppressed: number };
  leads: { id: string; leadId: string; status: string; hasApprovedApproach: boolean; lead: { id: string; score: number | null; blocked: boolean; company: { name: string; city?: string } } | null }[];
};

export default function CampanhaDetalhe() {
  const { id } = useParams<{ id: string }>();
  const can = useCan();
  const toast = useToast();
  const qc = useQueryClient();
  const [listId, setListId] = useState('');
  const q = useQuery<D, ApiError>({ queryKey: ['campaign', id], queryFn: () => api(`/campaigns/${id}`) });
  const lists = useQuery<{ id: string; name: string }[]>({ queryKey: ['lists'], queryFn: () => api('/lists') });
  const inv = () => { qc.invalidateQueries({ queryKey: ['campaign', id] }); qc.invalidateQueries({ queryKey: ['campaigns'] }); };
  const status = useMutation({ mutationFn: (s: string) => api(`/campaigns/${id}/status`, { body: { status: s } }), onSuccess: () => { toast.ok('Status atualizado.'); inv(); }, onError: toast.err });
  const addList = useMutation({ mutationFn: () => api(`/campaigns/${id}/leads`, { body: { listId } }), onSuccess: () => { toast.ok('Leads adicionados.'); inv(); }, onError: toast.err });
  const approve = useMutation({ mutationFn: (leadId: string) => api(`/campaigns/${id}/leads/${leadId}/approve`, { method: 'POST' }), onSuccess: () => { toast.ok('Liberado para contato manual.'); inv(); }, onError: toast.err });
  const remove = useMutation({ mutationFn: (leadId: string) => api(`/campaigns/${id}/leads/${leadId}`, { method: 'DELETE' }), onSuccess: () => { toast.ok('Lead removido da campanha.'); inv(); }, onError: toast.err });

  if (q.isLoading) return <Spinner />;
  if (q.error) return q.error.status === 404 ? <Empty title="Campanha não encontrada" action={<Link href="/campanhas" className="btn-primary rounded-md px-4 py-2 text-sm">Voltar</Link>} /> : <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const c = q.data!;
  const st = CAMP_STATUS[c.status];
  const w = can('campaigns:write');

  return (
    <>
      <Link href="/campanhas" className="mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="h-4 w-4" />Campanhas</Link>
      <PageHeader title={c.name} subtitle={c.objective || undefined}
        actions={<>
          <Badge tone={st.tone}>{st.label}</Badge>
          {w && c.status === 'DRAFT' && <Button onClick={() => status.mutate('ACTIVE')}><Play className="h-4 w-4" />Ativar</Button>}
          {w && c.status === 'ACTIVE' && <Button variant="ghost" onClick={() => status.mutate('PAUSED')}><Pause className="h-4 w-4" />Pausar</Button>}
          {w && c.status === 'PAUSED' && <Button onClick={() => status.mutate('ACTIVE')}><Play className="h-4 w-4" />Retomar</Button>}
          {w && ['ACTIVE', 'PAUSED'].includes(c.status) && <Button variant="danger" onClick={() => { if (confirm('Finalizar a campanha? Ela não poderá ser editada depois.')) status.mutate('FINISHED'); }}><Square className="h-4 w-4" />Finalizar</Button>}
        </>} />
      <div role="note" className="mb-4 rounded-md border border-neural-blue/30 bg-neural-blue/10 px-4 py-3 text-sm">Esta plataforma <strong>não envia mensagens</strong>. “Liberar” significa que a abordagem foi revisada por uma pessoa e o contato pode ser feito manualmente por você, fora da plataforma.</div>
      <section aria-label="Resultados" className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-7">
        {([['Leads', c.results.total], ['Pendentes', c.results.pending], ['Liberados', c.results.approved], ['Contatados', c.results.contacted], ['Respostas', c.results.replied], ['Positivas', c.results.positive], ['Suprimidos', c.results.suppressed]] as [string, number][]).map(([k, n]) => <div key={k} className="stat-card !p-4"><p className="text-xs text-muted-foreground">{k}</p><p className="font-display text-2xl font-bold">{n}</p></div>)}
      </section>
      <p className="mb-4 text-sm text-muted-foreground">Orçamento {money(c.budgetCents)} · gasto registrado {money(c.spentCents)}</p>
      <Card>
        <div className="section-header flex-wrap gap-2"><h2 className="font-semibold">Leads da campanha</h2>
          {w && c.status !== 'FINISHED' && <div className="flex gap-2"><Select aria-label="Adicionar lista" className="w-56" value={listId} onChange={(e) => setListId(e.target.value)}><option value="">Adicionar leads de uma lista…</option>{lists.data?.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</Select><Button variant="ghost" disabled={!listId} loading={addList.isPending} onClick={() => addList.mutate()}>Adicionar</Button></div>}</div>
        {c.leads.length === 0 ? <Empty title="Nenhum lead na campanha" hint="Adicione os leads de uma lista. Leads suprimidos serão recusados." /> : (
          <Table>
            <thead><tr><th>Score</th><th>Empresa</th><th>Situação</th><th>Abordagem</th><th /></tr></thead>
            <tbody>{c.leads.map((i) => (
              <tr key={i.id}>
                <td>{i.lead?.score != null ? <ScoreChip score={i.lead.score} /> : '—'}</td>
                <td><Link className="font-medium text-foreground hover:underline" href={`/leads/${i.leadId}`}>{i.lead?.company.name}</Link></td>
                <td><Badge tone={i.status === 'POSITIVE' ? 'success' : i.status === 'SUPPRESSED' ? 'danger' : 'muted'}>{CL[i.status]}</Badge></td>
                <td>{i.hasApprovedApproach ? <Badge tone="success">Aprovada</Badge> : <Link className="text-xs text-neural-blue hover:underline" href={`/leads/${i.leadId}`}>Criar e aprovar rascunho</Link>}</td>
                <td className="whitespace-nowrap text-right">
                  {w && i.status === 'PENDING' && <Button size="sm" onClick={() => approve.mutate(i.leadId)}><Check className="h-3 w-3" />Liberar contato</Button>}
                  {w && c.status !== 'FINISHED' && <button aria-label="Remover da campanha" onClick={() => remove.mutate(i.leadId)} className="ml-1 rounded p-1.5 text-muted-foreground hover:bg-surface-2 hover:text-destructive"><Trash2 className="h-4 w-4" /></button>}
                </td>
              </tr>
            ))}</tbody>
          </Table>
        )}
      </Card>
    </>
  );
}
