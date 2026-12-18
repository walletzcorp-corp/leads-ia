'use client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useCan, useToast } from '@/components/providers';
import { Badge, Button, Card, Empty, ErrorState, Field, Input, Modal, PageHeader, Select, Spinner } from '@/components/ui';
import { api } from '@/lib/api';
import { cn } from '@/lib/format';

const TZ = 'America/Sao_Paulo';
type M = { id: string; title: string; startsAt: string; endsAt: string; status: string; leadId?: string; leadName?: string | null; resource: string; ownerId: string; notes?: string };
const ST: Record<string, { label: string; tone: 'blue' | 'success' | 'danger' | 'warning' | 'muted' }> = {
  SCHEDULED: { label: 'Agendada', tone: 'blue' }, CONFIRMED: { label: 'Confirmada', tone: 'primary' as any }, DONE: { label: 'Realizada', tone: 'success' }, NO_SHOW: { label: 'Ausência', tone: 'warning' }, CANCELED: { label: 'Cancelada', tone: 'muted' },
};
const dayKey = (d: Date | string) => new Date(d).toLocaleDateString('en-CA', { timeZone: TZ });
const hm = (d: string) => new Date(d).toLocaleTimeString('pt-BR', { timeZone: TZ, hour: '2-digit', minute: '2-digit' });
const startOfDay = (d: Date) => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; };
const addDays = (d: Date, n: number) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };

export default function AgendaPage() {
  const can = useCan();
  const toast = useToast();
  const qc = useQueryClient();
  const [view, setView] = useState<'day' | 'week' | 'month'>('week');
  const [cursor, setCursor] = useState(() => startOfDay(new Date()));
  const [modal, setModal] = useState(false);
  const [sel, setSel] = useState<M | null>(null);

  const { from, to, days } = useMemo(() => {
    if (view === 'day') return { from: cursor, to: addDays(cursor, 1), days: [cursor] };
    if (view === 'week') { const s = addDays(cursor, -cursor.getDay()); return { from: s, to: addDays(s, 7), days: Array.from({ length: 7 }, (_, i) => addDays(s, i)) }; }
    const first = new Date(cursor.getFullYear(), cursor.getMonth(), 1); const s = addDays(first, -first.getDay());
    return { from: s, to: addDays(s, 42), days: Array.from({ length: 42 }, (_, i) => addDays(s, i)) };
  }, [view, cursor]);

  const q = useQuery<M[]>({ queryKey: ['meetings', from.toISOString(), to.toISOString()], queryFn: () => api(`/meetings?from=${encodeURIComponent(from.toISOString())}&to=${encodeURIComponent(to.toISOString())}`) });
  const byDay = useMemo(() => { const m = new Map<string, M[]>(); for (const x of q.data ?? []) m.set(dayKey(x.startsAt), [...(m.get(dayKey(x.startsAt)) ?? []), x]); return m; }, [q.data]);
  const inv = () => { qc.invalidateQueries({ queryKey: ['meetings'] }); qc.invalidateQueries({ queryKey: ['dashboard'] }); };
  const setStatus = useMutation({ mutationFn: (v: { id: string; status: string }) => api(`/meetings/${v.id}/status`, { body: { status: v.status } }), onSuccess: () => { toast.ok('Status atualizado.'); setSel(null); inv(); }, onError: toast.err });

  const step = (n: number) => setCursor(view === 'month' ? new Date(cursor.getFullYear(), cursor.getMonth() + n, 1) : addDays(cursor, n * (view === 'week' ? 7 : 1)));
  const title = view === 'month' ? cursor.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' }) : view === 'week' ? `${days[0].toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' })} – ${days[6].toLocaleDateString('pt-BR', { day: '2-digit', month: 'short', year: 'numeric' })}` : cursor.toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: 'long', year: 'numeric' });
  const today = dayKey(new Date());

  const chip = (m: M) => (
    <button key={m.id} onClick={() => setSel(m)} data-testid={`meeting-${m.id}`} className={cn('block w-full truncate rounded px-1.5 py-1 text-left text-xs', m.status === 'CANCELED' ? 'bg-surface-2 text-muted-foreground line-through' : m.status === 'DONE' ? 'bg-neural-success/20 text-neural-success' : 'bg-primary/20 text-foreground')}>
      <span className="font-medium">{hm(m.startsAt)}</span> {m.title}
    </button>
  );

  return (
    <>
      <PageHeader title="Agenda" subtitle="Reuniões comerciais. O sistema impede dois compromissos sobrepostos para o mesmo responsável ou recurso."
        actions={can('agenda:write') && <Button onClick={() => setModal(true)}><Plus className="h-4 w-4" />Nova reunião</Button>} />
      <Card className="mb-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1"><Button variant="ghost" size="sm" aria-label="Anterior" onClick={() => step(-1)}><ChevronLeft className="h-4 w-4" /></Button><Button variant="ghost" size="sm" onClick={() => setCursor(startOfDay(new Date()))}>Hoje</Button><Button variant="ghost" size="sm" aria-label="Próximo" onClick={() => step(1)}><ChevronRight className="h-4 w-4" /></Button></div>
          <h2 className="font-semibold capitalize" aria-live="polite">{title}</h2>
          <div role="group" aria-label="Visualização" className="flex gap-1">{(['day', 'week', 'month'] as const).map((v) => <Button key={v} size="sm" variant={view === v ? 'primary' : 'ghost'} aria-pressed={view === v} onClick={() => setView(v)}>{v === 'day' ? 'Dia' : v === 'week' ? 'Semana' : 'Mês'}</Button>)}</div>
        </div>
      </Card>
      {q.isLoading && <Spinner />}
      {q.error && <ErrorState error={q.error} onRetry={() => q.refetch()} />}
      {q.data && view === 'day' && (
        <Card>{(byDay.get(dayKey(cursor)) ?? []).length === 0 ? <Empty title="Nenhuma reunião neste dia" /> : <ul className="space-y-2">{(byDay.get(dayKey(cursor)) ?? []).map((m) => (
          <li key={m.id}><button onClick={() => setSel(m)} className="neural-card flex w-full items-center justify-between gap-3 p-3 text-left text-sm"><span><strong>{hm(m.startsAt)}–{hm(m.endsAt)}</strong> · {m.title}{m.leadName && <span className="text-muted-foreground"> · {m.leadName}</span>}</span><Badge tone={ST[m.status].tone}>{ST[m.status].label}</Badge></button></li>
        ))}</ul>}</Card>
      )}
      {q.data && view !== 'day' && (
        <div className="overflow-x-auto">
          <div className={cn('grid min-w-[44rem] gap-px overflow-hidden rounded-lg border border-border bg-border', 'grid-cols-7')}>
            {['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'].map((d) => <div key={d} className="bg-surface-1 px-2 py-1.5 text-center text-xs font-semibold uppercase tracking-wide text-muted-foreground">{d}</div>)}
            {days.map((d) => {
              const k = dayKey(d); const list = byDay.get(k) ?? [];
              return (
                <div key={k} className={cn('bg-card p-1.5', view === 'week' ? 'min-h-[10rem]' : 'min-h-[5.5rem]', view === 'month' && d.getMonth() !== cursor.getMonth() && 'opacity-40')}>
                  <p className={cn('mb-1 text-xs', k === today ? 'inline-flex h-5 w-5 items-center justify-center rounded-full bg-primary font-bold text-white' : 'text-muted-foreground')}>{d.getDate()}</p>
                  <div className="space-y-1">{list.slice(0, view === 'month' ? 3 : 20).map(chip)}{view === 'month' && list.length > 3 && <p className="text-[11px] text-muted-foreground">+{list.length - 3} mais</p>}</div>
                </div>
              );
            })}
          </div>
        </div>
      )}
      <NewMeeting open={modal} onClose={() => setModal(false)} onDone={inv} />
      <Modal open={!!sel} onClose={() => setSel(null)} title={sel?.title ?? ''}>
        {sel && (
          <div className="space-y-3 text-sm">
            <p>{new Date(sel.startsAt).toLocaleString('pt-BR', { timeZone: TZ, dateStyle: 'full', timeStyle: 'short' })} – {hm(sel.endsAt)}</p>
            <p className="text-muted-foreground">{sel.leadName ? `Lead: ${sel.leadName}` : 'Sem lead vinculado'}{sel.resource ? ` · Recurso: ${sel.resource}` : ''}</p>
            <Badge tone={ST[sel.status].tone}>{ST[sel.status].label}</Badge>
            {sel.notes && <p className="whitespace-pre-wrap">{sel.notes}</p>}
            {can('agenda:write') && ['SCHEDULED', 'CONFIRMED'].includes(sel.status) && (
              <div className="flex flex-wrap gap-2 border-t border-border pt-3">
                {sel.status === 'SCHEDULED' && <Button size="sm" variant="ghost" onClick={() => setStatus.mutate({ id: sel.id, status: 'CONFIRMED' })}>Confirmar</Button>}
                <Button size="sm" onClick={() => setStatus.mutate({ id: sel.id, status: 'DONE' })}>Registrar realizada</Button>
                <Button size="sm" variant="ghost" onClick={() => setStatus.mutate({ id: sel.id, status: 'NO_SHOW' })}>Ausência</Button>
                <Button size="sm" variant="danger" onClick={() => setStatus.mutate({ id: sel.id, status: 'CANCELED' })}>Cancelar</Button>
              </div>
            )}
          </div>
        )}
      </Modal>
    </>
  );
}

function NewMeeting({ open, onClose, onDone }: { open: boolean; onClose: () => void; onDone: () => void }) {
  const toast = useToast();
  const [v, setV] = useState({ title: '', leadId: '', localStart: '', localEnd: '', resource: '', notes: '' });
  const leads = useQuery<{ items: { id: string; company: { name: string } }[] }>({ queryKey: ['leads', 'pick-meeting'], queryFn: () => api('/leads?pageSize=100&blocked=false'), enabled: open });
  const m = useMutation({
    mutationFn: () => api('/meetings', { body: { title: v.title, leadId: v.leadId || undefined, localStart: v.localStart, localEnd: v.localEnd, timezone: TZ, resource: v.resource, notes: v.notes || undefined } }),
    onSuccess: () => { toast.ok('Reunião agendada.'); setV({ title: '', leadId: '', localStart: '', localEnd: '', resource: '', notes: '' }); onDone(); onClose(); },
    onError: (e: any) => toast.err(e.code === 'SLOT_CONFLICT' ? 'Conflito de horário: já existe uma reunião neste intervalo para o responsável ou recurso.' : e),
  });
  return (
    <Modal open={open} onClose={onClose} title="Nova reunião">
      <form onSubmit={(e) => { e.preventDefault(); m.mutate(); }} className="space-y-3">
        <Field label="Título *" htmlFor="mt"><Input id="mt" required minLength={2} value={v.title} onChange={(e) => setV({ ...v, title: e.target.value })} /></Field>
        <Field label="Lead" htmlFor="ml"><Select id="ml" value={v.leadId} onChange={(e) => setV({ ...v, leadId: e.target.value })}><option value="">Sem vínculo</option>{leads.data?.items.map((l) => <option key={l.id} value={l.id}>{l.company.name}</option>)}</Select></Field>
        <div className="grid grid-cols-2 gap-3"><Field label="Início *" htmlFor="ms"><Input id="ms" type="datetime-local" required value={v.localStart} onChange={(e) => setV({ ...v, localStart: e.target.value })} /></Field><Field label="Fim *" htmlFor="me"><Input id="me" type="datetime-local" required value={v.localEnd} onChange={(e) => setV({ ...v, localEnd: e.target.value })} /></Field></div>
        <p className="text-xs text-muted-foreground">Horário de Brasília (America/Sao_Paulo).</p>
        <Field label="Recurso (sala/link)" htmlFor="mr"><Input id="mr" value={v.resource} onChange={(e) => setV({ ...v, resource: e.target.value })} /></Field>
        <Field label="Observações" htmlFor="mn"><Input id="mn" value={v.notes} onChange={(e) => setV({ ...v, notes: e.target.value })} /></Field>
        <div className="flex justify-end gap-2"><Button type="button" variant="ghost" onClick={onClose}>Cancelar</Button><Button type="submit" loading={m.isPending}>Agendar</Button></div>
      </form>
    </Modal>
  );
}
