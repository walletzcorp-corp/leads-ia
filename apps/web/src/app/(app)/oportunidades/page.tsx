'use client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useState } from 'react';
import { CloseModal, brlToCents, type Opp, useMove, useOpps } from '@/components/opp';
import { useCan, useToast } from '@/components/providers';
import { Badge, Button, Card, Empty, ErrorState, Field, Input, Modal, PageHeader, Select, Spinner, Table } from '@/components/ui';
import { api } from '@/lib/api';
import { dateBR, money } from '@/lib/format';

export default function OportunidadesPage() {
  const can = useCan();
  const toast = useToast();
  const qc = useQueryClient();
  const [stage, setStage] = useState('');
  const [productId, setProductId] = useState('');
  const [term, setTerm] = useState('');
  const params = `?${new URLSearchParams(Object.entries({ stage, productId, q: term }).filter(([, v]) => v) as [string, string][]).toString()}`;
  const q = useOpps(params);
  const products = useQuery<{ id: string; name: string }[]>({ queryKey: ['products'], queryFn: () => api('/products') });
  const ctl = useMove();
  const [edit, setEdit] = useState<Opp | null>(null);
  const [val, setVal] = useState('');
  const [title, setTitle] = useState('');
  const save = useMutation({
    mutationFn: () => api(`/opportunities/${edit!.id}`, { method: 'PATCH', body: { version: edit!.version, title, valueCents: brlToCents(val) } }),
    onSuccess: () => { toast.ok('Oportunidade atualizada.'); setEdit(null); qc.invalidateQueries({ queryKey: ['opps'] }); qc.invalidateQueries({ queryKey: ['dashboard'] }); },
    onError: (e: any) => { toast.err(e.code === 'VERSION_CONFLICT' ? 'Outra pessoa alterou esta oportunidade. Dados atualizados — tente novamente.' : e); if (e.code === 'VERSION_CONFLICT') { setEdit(null); qc.invalidateQueries({ queryKey: ['opps'] }); } },
  });
  const reopen = useMutation({ mutationFn: (o: Opp) => api(`/opportunities/${o.id}/reopen`, { body: { version: o.version } }), onSuccess: () => { toast.ok('Oportunidade reaberta.'); qc.invalidateQueries({ queryKey: ['opps'] }); }, onError: toast.err });
  const items = q.data?.items ?? [];
  const label = (s: string) => q.data?.stages.find((x) => x.stage === s)?.label ?? s;
  const open = items.filter((o) => !['WON', 'LOST'].includes(o.stage));

  return (
    <>
      <PageHeader title="Oportunidades" subtitle="Lista completa de oportunidades com valor potencial e receita contratada." />
      <Card className="mb-4">
        <div className="grid gap-3 sm:grid-cols-3">
          <label className="text-xs text-muted-foreground">Busca<Input value={term} onChange={(e) => setTerm(e.target.value)} placeholder="Título da oportunidade" /></label>
          <label className="text-xs text-muted-foreground">Etapa<Select value={stage} onChange={(e) => setStage(e.target.value)}><option value="">Todas</option>{q.data?.stages.map((s) => <option key={s.stage} value={s.stage}>{s.label}</option>)}</Select></label>
          <label className="text-xs text-muted-foreground">Produto<Select value={productId} onChange={(e) => setProductId(e.target.value)}><option value="">Todos</option>{products.data?.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select></label>
        </div>
      </Card>
      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
        <div className="stat-card !p-4"><p className="text-xs text-muted-foreground">Em aberto</p><p className="font-display text-2xl font-bold">{open.length}</p></div>
        <div className="stat-card !p-4"><p className="text-xs text-muted-foreground">Valor potencial</p><p className="font-display text-2xl font-bold">{money(open.reduce((a, o) => a + o.valueCents, 0))}</p></div>
        <div className="stat-card !p-4"><p className="text-xs text-muted-foreground">Vendas</p><p className="font-display text-2xl font-bold">{items.filter((o) => o.stage === 'WON').length}</p></div>
        <div className="stat-card !p-4"><p className="text-xs text-muted-foreground">Receita contratada</p><p className="font-display text-2xl font-bold">{money(items.filter((o) => o.stage === 'WON').reduce((a, o) => a + (o.contractedCents ?? 0), 0))}</p></div>
      </div>
      <Card>
        {q.isLoading && <Spinner />}
        {q.error && <ErrorState error={q.error} onRetry={() => q.refetch()} />}
        {q.data && items.length === 0 && <Empty title="Nenhuma oportunidade" hint="Crie oportunidades a partir da página de um lead." />}
        {items.length > 0 && (
          <Table>
            <thead><tr><th>Oportunidade</th><th>Empresa</th><th>Etapa</th><th>Valor potencial</th><th>Contratado</th><th>Atualizada</th><th /></tr></thead>
            <tbody>{items.map((o) => (
              <tr key={o.id}>
                <td className="min-w-[180px] font-medium text-foreground">{o.title}</td>
                <td><Link className="text-neural-blue hover:underline" href={`/leads/${o.leadId}`}>{o.lead?.company.name}</Link></td>
                <td><Badge tone={o.stage === 'WON' ? 'success' : o.stage === 'LOST' ? 'danger' : 'primary'}>{label(o.stage)}</Badge></td>
                <td>{money(o.valueCents)}</td><td>{o.stage === 'WON' ? money(o.contractedCents) : '—'}</td><td>{dateBR(o.updatedAt)}</td>
                <td className="whitespace-nowrap text-right">
                  {can('funnel:write') && !['WON', 'LOST'].includes(o.stage) && <Button size="sm" variant="ghost" onClick={() => { setEdit(o); setVal(String(o.valueCents / 100).replace('.', ',')); setTitle(o.title); }}>Editar</Button>}
                  {can('funnel:write') && !['WON', 'LOST'].includes(o.stage) && <Button size="sm" variant="ghost" className="ml-1" onClick={() => ctl.request(o, 'LOST', 'Perdida')}>Perdida</Button>}
                  {can('leads:assign') && ['WON', 'LOST'].includes(o.stage) && <Button size="sm" variant="ghost" onClick={() => reopen.mutate(o)}>Reabrir</Button>}
                </td>
              </tr>
            ))}</tbody>
          </Table>
        )}
      </Card>
      <Modal open={!!edit} onClose={() => setEdit(null)} title="Editar oportunidade">
        <form onSubmit={(e) => { e.preventDefault(); save.mutate(); }} className="space-y-3">
          <Field label="Título" htmlFor="et"><Input id="et" required minLength={2} value={title} onChange={(e) => setTitle(e.target.value)} /></Field>
          <Field label="Valor potencial (R$)" htmlFor="ev"><Input id="ev" inputMode="decimal" value={val} onChange={(e) => setVal(e.target.value)} /></Field>
          <div className="flex justify-end gap-2"><Button type="button" variant="ghost" onClick={() => setEdit(null)}>Cancelar</Button><Button type="submit" loading={save.isPending}>Salvar</Button></div>
        </form>
      </Modal>
      <CloseModal ctl={ctl} />
    </>
  );
}
