'use client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { useCan, useToast } from '@/components/providers';
import { Badge, Button, Card, Empty, ErrorState, Field, Input, Modal, PageHeader, Select, Spinner } from '@/components/ui';
import { api } from '@/lib/api';
import { CAMP_STATUS, money } from '@/lib/format';

type C = { id: string; name: string; objective?: string; status: string; channel: string; budgetCents: number; spentCents: number; results: { total: number; contacted: number; replied: number; positive: number; suppressed: number } };

export default function CampanhasPage() {
  const can = useCan();
  const toast = useToast();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [v, setV] = useState({ name: '', objective: '', productId: '', listId: '', channel: 'MANUAL', budget: '' });
  const q = useQuery<C[]>({ queryKey: ['campaigns'], queryFn: () => api('/campaigns') });
  const products = useQuery<{ id: string; name: string }[]>({ queryKey: ['products'], queryFn: () => api('/products'), enabled: open });
  const lists = useQuery<{ id: string; name: string }[]>({ queryKey: ['lists'], queryFn: () => api('/lists'), enabled: open });
  const create = useMutation({
    mutationFn: () => api('/campaigns', { body: { name: v.name, objective: v.objective || undefined, productId: v.productId || undefined, listId: v.listId || undefined, channel: v.channel, budgetCents: Math.round(Number(v.budget.replace(/\./g, '').replace(',', '.') || 0) * 100) } }),
    onSuccess: () => { toast.ok('Campanha criada como rascunho.'); setOpen(false); qc.invalidateQueries({ queryKey: ['campaigns'] }); }, onError: toast.err,
  });
  return (
    <>
      <PageHeader title="Campanhas" subtitle="Planeje abordagens com revisão humana obrigatória. A plataforma não envia mensagens: você realiza o contato e registra o resultado."
        actions={can('campaigns:write') && <Button onClick={() => setOpen(true)}><Plus className="h-4 w-4" />Nova campanha</Button>} />
      {q.isLoading && <Spinner />}
      {q.error && <ErrorState error={q.error} onRetry={() => q.refetch()} />}
      {q.data?.length === 0 && <Card><Empty title="Nenhuma campanha criada" hint="Crie uma campanha a partir de uma lista de leads." /></Card>}
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {q.data?.map((c) => (
          <Link key={c.id} href={`/campanhas/${c.id}`} className="neural-card block p-5 transition-colors hover:border-neural-violet/50">
            <div className="flex items-start justify-between gap-2"><h2 className="truncate font-semibold">{c.name}</h2><Badge tone={CAMP_STATUS[c.status].tone}>{CAMP_STATUS[c.status].label}</Badge></div>
            <p className="mt-1 line-clamp-2 min-h-[2.5rem] text-sm text-muted-foreground">{c.objective || 'Sem objetivo definido'}</p>
            <dl className="mt-3 grid grid-cols-4 gap-2 text-center text-xs">
              {([['Leads', c.results.total], ['Contatos', c.results.contacted], ['Respostas', c.results.replied + c.results.positive], ['Positivas', c.results.positive]] as [string, number][]).map(([k, n]) => <div key={k}><dd className="font-display text-lg font-bold">{n}</dd><dt className="text-muted-foreground">{k}</dt></div>)}
            </dl>
            <p className="mt-3 text-xs text-muted-foreground">Orçamento {money(c.budgetCents)} · gasto {money(c.spentCents)}</p>
          </Link>
        ))}
      </div>
      <Modal open={open} onClose={() => setOpen(false)} title="Nova campanha">
        <form onSubmit={(e) => { e.preventDefault(); create.mutate(); }} className="space-y-3">
          <Field label="Nome *" htmlFor="cn"><Input id="cn" required minLength={2} value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} /></Field>
          <Field label="Objetivo" htmlFor="co"><Input id="co" value={v.objective} onChange={(e) => setV({ ...v, objective: e.target.value })} /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Produto" htmlFor="cp"><Select id="cp" value={v.productId} onChange={(e) => setV({ ...v, productId: e.target.value })}><option value="">—</option>{products.data?.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select></Field>
            <Field label="Lista" htmlFor="cl"><Select id="cl" value={v.listId} onChange={(e) => setV({ ...v, listId: e.target.value })}><option value="">—</option>{lists.data?.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select></Field>
            <Field label="Canal" htmlFor="cc"><Select id="cc" value={v.channel} onChange={(e) => setV({ ...v, channel: e.target.value })}><option value="MANUAL">Manual</option><option value="WHATSAPP">WhatsApp</option><option value="EMAIL">E-mail</option><option value="PHONE">Telefone</option><option value="LINKEDIN">LinkedIn</option></Select></Field>
            <Field label="Orçamento (R$)" htmlFor="cb"><Input id="cb" inputMode="decimal" value={v.budget} onChange={(e) => setV({ ...v, budget: e.target.value })} placeholder="0,00" /></Field>
          </div>
          <div className="flex justify-end gap-2"><Button type="button" variant="ghost" onClick={() => setOpen(false)}>Cancelar</Button><Button type="submit" loading={create.isPending}>Criar rascunho</Button></div>
        </form>
      </Modal>
    </>
  );
}
