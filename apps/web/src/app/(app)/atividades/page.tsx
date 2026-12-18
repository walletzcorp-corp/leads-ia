'use client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { useCan, useToast } from '@/components/providers';
import { Badge, Button, Card, Empty, ErrorState, Field, Input, Modal, PageHeader, Pager, Select, Spinner, Textarea } from '@/components/ui';
import { api, qs } from '@/lib/api';
import { dateTimeBR } from '@/lib/format';

const TYPE: Record<string, string> = { NOTE: 'Anotação', CALL: 'Ligação', EMAIL: 'E-mail', WHATSAPP: 'WhatsApp', MEETING: 'Reunião', TASK: 'Tarefa', CONTACT_LOG: 'Contato realizado', STAGE_CHANGE: 'Mudança de etapa' };
const OUT: Record<string, string> = { NO_ANSWER: 'Sem resposta', REPLIED: 'Respondeu', POSITIVE: 'Resposta positiva', NEGATIVE: 'Resposta negativa', TEST: 'Teste' };
type A = { id: string; type: string; content: string; outcome?: string; dueAt?: string; doneAt?: string; createdAt: string; leadId?: string; leadName?: string | null };

function Inner() {
  const can = useCan();
  const toast = useToast();
  const qc = useQueryClient();
  const sp = useSearchParams();
  const [type, setType] = useState('');
  const [pending, setPending] = useState(false);
  const [mine, setMine] = useState(false);
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState(false);
  const outcome = sp.get('outcome') ?? '';
  const q = useQuery<{ total: number; page: number; items: A[] }>({ queryKey: ['activities', type, pending, mine, page, outcome], queryFn: () => api(`/activities${qs({ type, pending: pending || undefined, mine: mine || undefined, page })}`) });
  const done = useMutation({ mutationFn: (a: A) => api(`/activities/${a.id}`, { method: 'PATCH', body: { done: !a.doneAt } }), onSuccess: () => qc.invalidateQueries({ queryKey: ['activities'] }), onError: toast.err });
  const items = (q.data?.items ?? []).filter((a) => !outcome || a.outcome === outcome);
  return (
    <>
      <PageHeader title="Atividades" subtitle="Tarefas, contatos realizados e anotações da equipe."
        actions={can('activities:write') && <Button onClick={() => setOpen(true)}><Plus className="h-4 w-4" />Nova tarefa</Button>} />
      <Card className="mb-4">
        <div className="flex flex-wrap items-end gap-3">
          <label className="text-xs text-muted-foreground">Tipo<Select value={type} onChange={(e) => { setType(e.target.value); setPage(1); }}><option value="">Todos</option>{Object.entries(TYPE).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></label>
          <label className="flex items-center gap-2 pb-2 text-sm"><input type="checkbox" checked={pending} onChange={(e) => { setPending(e.target.checked); setPage(1); }} />Somente tarefas pendentes</label>
          <label className="flex items-center gap-2 pb-2 text-sm"><input type="checkbox" checked={mine} onChange={(e) => { setMine(e.target.checked); setPage(1); }} />Somente minhas</label>
          {outcome && <Badge tone="primary">Filtro: {OUT[outcome] ?? outcome}</Badge>}
        </div>
      </Card>
      <Card>
        {q.isLoading && <Spinner />}
        {q.error && <ErrorState error={q.error} onRetry={() => q.refetch()} />}
        {q.data && items.length === 0 && <Empty title="Nenhuma atividade encontrada" />}
        <ul className="divide-y divide-border">
          {items.map((a) => (
            <li key={a.id} className="flex items-start gap-3 py-3 text-sm">
              {a.type === 'TASK' && can('activities:write') && <input type="checkbox" className="mt-1" aria-label={`Concluir: ${a.content}`} checked={!!a.doneAt} onChange={() => done.mutate(a)} />}
              <div className="min-w-0 flex-1">
                <p className={a.doneAt ? 'text-muted-foreground line-through' : ''}>{a.content}</p>
                <p className="text-xs text-muted-foreground">{TYPE[a.type] ?? a.type}{a.outcome ? ` · ${OUT[a.outcome] ?? a.outcome}` : ''} · {dateTimeBR(a.createdAt)}{a.dueAt ? ` · prazo ${dateTimeBR(a.dueAt)}` : ''}</p>
              </div>
              {a.leadId && <Link href={`/leads/${a.leadId}`} className="shrink-0 text-xs text-neural-blue hover:underline">{a.leadName}</Link>}
            </li>
          ))}
        </ul>
        {q.data && <Pager page={page} pageSize={25} total={q.data.total} onPage={setPage} />}
      </Card>
      <NewTask open={open} onClose={() => setOpen(false)} />
    </>
  );
}
export default function AtividadesPage() { return <Suspense><Inner /></Suspense>; }

function NewTask({ open, onClose }: { open: boolean; onClose: () => void }) {
  const toast = useToast();
  const qc = useQueryClient();
  const [v, setV] = useState({ content: '', type: 'TASK', leadId: '', dueAt: '' });
  const leads = useQuery<{ items: { id: string; company: { name: string } }[] }>({ queryKey: ['leads', 'pick-task'], queryFn: () => api('/leads?pageSize=100'), enabled: open });
  const m = useMutation({
    mutationFn: () => api('/activities', { body: { type: v.type, content: v.content, leadId: v.leadId || undefined, dueAt: v.dueAt ? new Date(v.dueAt).toISOString() : undefined } }),
    onSuccess: () => { toast.ok('Atividade criada.'); setV({ content: '', type: 'TASK', leadId: '', dueAt: '' }); qc.invalidateQueries({ queryKey: ['activities'] }); onClose(); }, onError: toast.err,
  });
  return (
    <Modal open={open} onClose={onClose} title="Nova atividade">
      <form onSubmit={(e) => { e.preventDefault(); m.mutate(); }} className="space-y-3">
        <div className="grid grid-cols-2 gap-3">
          <Field label="Tipo" htmlFor="at"><Select id="at" value={v.type} onChange={(e) => setV({ ...v, type: e.target.value })}><option value="TASK">Tarefa</option><option value="NOTE">Anotação</option></Select></Field>
          <Field label="Prazo" htmlFor="ad"><Input id="ad" type="datetime-local" value={v.dueAt} onChange={(e) => setV({ ...v, dueAt: e.target.value })} /></Field>
        </div>
        <Field label="Lead" htmlFor="al"><Select id="al" value={v.leadId} onChange={(e) => setV({ ...v, leadId: e.target.value })}><option value="">Sem vínculo</option>{leads.data?.items.map((l) => <option key={l.id} value={l.id}>{l.company.name}</option>)}</Select></Field>
        <Field label="Descrição *" htmlFor="ac"><Textarea id="ac" required value={v.content} onChange={(e) => setV({ ...v, content: e.target.value })} /></Field>
        <div className="flex justify-end gap-2"><Button type="button" variant="ghost" onClick={onClose}>Cancelar</Button><Button type="submit" loading={m.isPending}>Criar</Button></div>
      </form>
    </Modal>
  );
}
