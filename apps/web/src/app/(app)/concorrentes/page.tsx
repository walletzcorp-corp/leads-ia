'use client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ExternalLink, Plus, Sparkles, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { useCan, useToast } from '@/components/providers';
import { Badge, Button, Card, Empty, ErrorState, Field, Input, Modal, PageHeader, Spinner } from '@/components/ui';
import { api } from '@/lib/api';
import { dateTimeBR } from '@/lib/format';

type Comp = { id: string; name: string; website?: string; instagram?: string; linkedin?: string; facebook?: string; segment?: string; location?: string; analyzedAt?: string; analysis?: any };

export default function ConcorrentesPage() {
  const can = useCan();
  const toast = useToast();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [v, setV] = useState({ name: '', website: '', instagram: '', linkedin: '', segment: '', location: '' });
  const q = useQuery<Comp[]>({ queryKey: ['competitors'], queryFn: () => api('/competitors') });
  const inv = () => qc.invalidateQueries({ queryKey: ['competitors'] });
  const create = useMutation({ mutationFn: () => api('/competitors', { body: Object.fromEntries(Object.entries(v).filter(([, x]) => x)) }), onSuccess: () => { toast.ok('Concorrente cadastrado.'); setOpen(false); setV({ name: '', website: '', instagram: '', linkedin: '', segment: '', location: '' }); inv(); }, onError: toast.err });
  const analyze = useMutation({ mutationFn: (id: string) => api(`/competitors/${id}/analyze`, { method: 'POST' }), onSuccess: () => { toast.ok('Análise concluída.'); inv(); }, onError: toast.err });
  const del = useMutation({ mutationFn: (id: string) => api(`/competitors/${id}`, { method: 'DELETE' }), onSuccess: () => { toast.ok('Concorrente removido.'); inv(); }, onError: toast.err });

  return (
    <>
      <PageHeader title="Radar de concorrentes" subtitle="Cadastre concorrentes e gere uma leitura do posicionamento baseada somente em informações públicas do site oficial."
        actions={can('competitors:write') && <Button onClick={() => setOpen(true)}><Plus className="h-4 w-4" />Novo concorrente</Button>} />
      {q.isLoading && <Spinner />}
      {q.error && <ErrorState error={q.error} onRetry={() => q.refetch()} />}
      {q.data?.length === 0 && <Card><Empty title="Nenhum concorrente cadastrado" hint="Informe o site oficial para que a análise possa ser gerada com evidências públicas." /></Card>}
      <div className="grid gap-4 lg:grid-cols-2">
        {q.data?.map((c) => (
          <Card key={c.id}>
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0"><h2 className="truncate font-semibold">{c.name}</h2>
                <p className="text-xs text-muted-foreground">{[c.segment, c.location].filter(Boolean).join(' · ') || 'segmento não informado'}</p>
                {c.website && <a className="mt-1 inline-flex items-center gap-1 text-xs text-neural-blue hover:underline" href={c.website} target="_blank" rel="noreferrer noopener">{c.website}<ExternalLink className="h-3 w-3" aria-hidden /></a>}</div>
              {can('competitors:write') && <div className="flex shrink-0 gap-1">
                <Button size="sm" variant="ghost" loading={analyze.isPending && analyze.variables === c.id} onClick={() => analyze.mutate(c.id)}><Sparkles className="h-4 w-4" />Analisar</Button>
                <button aria-label={`Remover ${c.name}`} onClick={() => del.mutate(c.id)} className="rounded p-2 text-muted-foreground hover:bg-surface-2 hover:text-destructive"><Trash2 className="h-4 w-4" /></button></div>}
            </div>
            {c.analysis ? (
              <div className="mt-4 space-y-3 border-t border-border pt-3 text-sm">
                <p className="text-xs text-muted-foreground">Analisado em {dateTimeBR(c.analyzedAt)} · fonte: {c.analysis.source}</p>
                <div><p className="text-xs font-medium text-muted-foreground">Posicionamento</p><p>{c.analysis.positioning}</p></div>
                <div><p className="text-xs font-medium text-muted-foreground">Público</p><p>{c.analysis.audience}</p></div>
                {c.analysis.offerings?.length > 0 && <div className="flex flex-wrap gap-1">{c.analysis.offerings.map((o: string) => <Badge key={o} tone="blue">{o}</Badge>)}</div>}
                {c.analysis.opportunities?.length > 0 && <div><p className="text-xs font-medium text-muted-foreground">Oportunidades para a Walletz</p><ul className="list-disc pl-5">{c.analysis.opportunities.map((o: string) => <li key={o}>{o}</li>)}</ul></div>}
                {c.analysis.strategy && <div><p className="text-xs font-medium text-muted-foreground">Estratégia sugerida</p><p>{c.analysis.strategy}</p></div>}
                {c.analysis.similarCompanies?.length > 0 && <p className="text-xs text-muted-foreground">Leads parecidos na sua base: {c.analysis.similarCompanies.map((s: any) => s.name).join(', ')}</p>}
                <p className="text-[11px] text-muted-foreground">{c.analysis.socialNote}</p>
              </div>
            ) : <p className="mt-4 border-t border-border pt-3 text-sm text-muted-foreground">Ainda não analisado. {c.website ? 'Clique em Analisar.' : 'Cadastre o site oficial para habilitar a análise.'}</p>}
          </Card>
        ))}
      </div>
      <Modal open={open} onClose={() => setOpen(false)} title="Novo concorrente">
        <form onSubmit={(e) => { e.preventDefault(); create.mutate(); }} className="space-y-3">
          <Field label="Nome *" htmlFor="cn"><Input id="cn" required minLength={2} value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} /></Field>
          <Field label="Site oficial" htmlFor="cw" hint="Somente páginas públicas são lidas."><Input id="cw" value={v.website} onChange={(e) => setV({ ...v, website: e.target.value })} placeholder="https://" /></Field>
          <div className="grid grid-cols-2 gap-3"><Field label="Instagram" htmlFor="ci"><Input id="ci" value={v.instagram} onChange={(e) => setV({ ...v, instagram: e.target.value })} /></Field><Field label="LinkedIn" htmlFor="cl"><Input id="cl" value={v.linkedin} onChange={(e) => setV({ ...v, linkedin: e.target.value })} /></Field></div>
          <div className="grid grid-cols-2 gap-3"><Field label="Segmento" htmlFor="cs"><Input id="cs" value={v.segment} onChange={(e) => setV({ ...v, segment: e.target.value })} /></Field><Field label="Localização" htmlFor="cc"><Input id="cc" value={v.location} onChange={(e) => setV({ ...v, location: e.target.value })} /></Field></div>
          <div className="flex justify-end gap-2"><Button type="button" variant="ghost" onClick={() => setOpen(false)}>Cancelar</Button><Button type="submit" loading={create.isPending}>Salvar</Button></div>
        </form>
      </Modal>
    </>
  );
}
