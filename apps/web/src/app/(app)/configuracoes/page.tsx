'use client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { useCan, useToast } from '@/components/providers';
import { Badge, Button, Card, ErrorState, Field, Input, PageHeader, Spinner, Table } from '@/components/ui';
import { api } from '@/lib/api';
import { dateTimeBR } from '@/lib/format';

type Tenant = { id: string; name: string; segment?: string; city?: string; state?: string; website?: string; icp: { segments: string[]; cnaePrefixes: string[]; states: string[]; cities: string[]; sizes: string[] }; scoreWeights: Record<string, number>; defaultWeights: Record<string, number> };
const W_LABEL: Record<string, string> = { segment: 'Segmento', region: 'Região', size: 'Porte', need: 'Necessidade evidenciada', channel: 'Canal comercial', signals: 'Sinais recentes' };
const csv = (s: string) => s.split(',').map((x) => x.trim()).filter(Boolean);
type Usage = { items: { kind: string; label: string; used: number; limit: number | null; allowOverage: boolean; percent: number | null; alert: string | null }[] };

export default function ConfiguracoesPage() {
  const can = useCan();
  const toast = useToast();
  const qc = useQueryClient();
  const w = can('settings:write');
  const t = useQuery<Tenant>({ queryKey: ['tenant'], queryFn: () => api('/tenant') });
  const usage = useQuery<Usage>({ queryKey: ['usage'], queryFn: () => api('/usage'), enabled: can('usage:read') });
  const audit = useQuery<{ id: string; action: string; createdAt: string; entity?: string; ip?: string }[]>({ queryKey: ['audit'], queryFn: () => api('/audit'), enabled: w });
  const [co, setCo] = useState({ name: '', segment: '', city: '', state: '', website: '' });
  const [icp, setIcp] = useState({ segments: '', cnaePrefixes: '', states: '', cities: '', sizes: '' });
  const [wt, setWt] = useState<Record<string, number>>({});
  const [limits, setLimits] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!t.data) return;
    setCo({ name: t.data.name, segment: t.data.segment ?? '', city: t.data.city ?? '', state: t.data.state ?? '', website: t.data.website ?? '' });
    setIcp({ segments: t.data.icp.segments.join(', '), cnaePrefixes: t.data.icp.cnaePrefixes.join(', '), states: t.data.icp.states.join(', '), cities: t.data.icp.cities.join(', '), sizes: t.data.icp.sizes.join(', ') });
    setWt(t.data.scoreWeights);
  }, [t.data]);

  const save = useMutation({ mutationFn: (body: object) => api('/tenant', { method: 'PATCH', body }), onSuccess: () => { toast.ok('Configurações salvas. Os scores serão recalculados em segundo plano.'); qc.invalidateQueries({ queryKey: ['tenant'] }); qc.invalidateQueries({ queryKey: ['me'] }); }, onError: (e: any) => toast.err(e.details?.length ? e.details.map((d: any) => d.message).join('; ') : e) });
  const setLimit = useMutation({ mutationFn: (v: { kind: string; monthlyLimit: number }) => api('/usage/limits', { method: 'PUT', body: { ...v, allowOverage: false } }), onSuccess: () => { toast.ok('Limite atualizado.'); qc.invalidateQueries({ queryKey: ['usage'] }); }, onError: toast.err });
  const seed = useMutation({ mutationFn: () => api('/products/seed-walletz', { method: 'POST' }), onSuccess: () => { toast.ok('Portfólio Walletz carregado.'); qc.invalidateQueries({ queryKey: ['products'] }); }, onError: toast.err });
  const products = useQuery<{ id: string; name: string; description?: string; active: boolean }[]>({ queryKey: ['products'], queryFn: () => api('/products') });

  const sum = Object.values(wt).reduce((a, b) => a + (Number(b) || 0), 0);
  if (t.isLoading) return <Spinner />;
  if (t.error) return <ErrorState error={t.error} onRetry={() => t.refetch()} />;

  return (
    <>
      <PageHeader title="Configurações" subtitle="Dados da empresa, público-alvo (ICP), pesos do Lead Score, portfólio e limites de uso." />
      {!w && <div role="note" className="mb-4 rounded-md border border-border bg-surface-1 px-4 py-3 text-sm text-muted-foreground">Seu perfil tem acesso somente leitura a estas configurações.</div>}
      <div className="grid gap-4 xl:grid-cols-2">
        <Card>
          <h2 className="mb-3 font-semibold">Dados da empresa</h2>
          <form onSubmit={(e) => { e.preventDefault(); save.mutate({ name: co.name, segment: co.segment || null, city: co.city || null, state: co.state || null, website: co.website || null }); }} className="grid gap-3 sm:grid-cols-2">
            <div className="sm:col-span-2"><Field label="Nome" htmlFor="tn"><Input id="tn" disabled={!w} required value={co.name} onChange={(e) => setCo({ ...co, name: e.target.value })} /></Field></div>
            <Field label="Segmento" htmlFor="ts"><Input id="ts" disabled={!w} value={co.segment} onChange={(e) => setCo({ ...co, segment: e.target.value })} /></Field>
            <Field label="Site" htmlFor="tw"><Input id="tw" disabled={!w} value={co.website} onChange={(e) => setCo({ ...co, website: e.target.value })} /></Field>
            <Field label="Cidade" htmlFor="tc"><Input id="tc" disabled={!w} value={co.city} onChange={(e) => setCo({ ...co, city: e.target.value })} /></Field>
            <Field label="UF" htmlFor="tu"><Input id="tu" disabled={!w} maxLength={2} value={co.state} onChange={(e) => setCo({ ...co, state: e.target.value.toUpperCase() })} /></Field>
            {w && <div className="sm:col-span-2"><Button type="submit" loading={save.isPending}>Salvar dados</Button></div>}
          </form>
        </Card>

        <Card>
          <h2 className="mb-1 font-semibold">Público-alvo (ICP)</h2>
          <p className="mb-3 text-xs text-muted-foreground">Define o que é aderente para o Lead Score. Sem ICP, segmento, região e porte não pontuam. Separe por vírgula.</p>
          <form onSubmit={(e) => { e.preventDefault(); save.mutate({ icp: { segments: csv(icp.segments), cnaePrefixes: csv(icp.cnaePrefixes), states: csv(icp.states), cities: csv(icp.cities), sizes: csv(icp.sizes) } }); }} className="space-y-3">
            <Field label="Segmentos" htmlFor="i1"><Input id="i1" disabled={!w} value={icp.segments} onChange={(e) => setIcp({ ...icp, segments: e.target.value })} placeholder="oficina, clínica, pizzaria" /></Field>
            <Field label="Prefixos de CNAE" htmlFor="i2"><Input id="i2" disabled={!w} value={icp.cnaePrefixes} onChange={(e) => setIcp({ ...icp, cnaePrefixes: e.target.value })} placeholder="4520, 8630" /></Field>
            <div className="grid grid-cols-2 gap-3"><Field label="Estados (UF)" htmlFor="i3"><Input id="i3" disabled={!w} value={icp.states} onChange={(e) => setIcp({ ...icp, states: e.target.value })} placeholder="PR, SC" /></Field><Field label="Portes" htmlFor="i5"><Input id="i5" disabled={!w} value={icp.sizes} onChange={(e) => setIcp({ ...icp, sizes: e.target.value })} placeholder="ME, EPP" /></Field></div>
            <Field label="Cidades" htmlFor="i4"><Input id="i4" disabled={!w} value={icp.cities} onChange={(e) => setIcp({ ...icp, cities: e.target.value })} placeholder="Curitiba, Londrina" /></Field>
            {w && <Button type="submit" loading={save.isPending}>Salvar ICP</Button>}
          </form>
        </Card>

        <Card>
          <h2 className="mb-1 font-semibold">Pesos do Lead Score</h2>
          <p className="mb-3 text-xs text-muted-foreground">Os pesos devem somar exatamente 100. Alterar os pesos recalcula todos os leads.</p>
          <form onSubmit={(e) => { e.preventDefault(); save.mutate({ scoreWeights: wt }); }} className="space-y-3">
            {Object.keys(W_LABEL).map((k) => (
              <div key={k} className="grid grid-cols-[1fr_5rem] items-center gap-3"><label htmlFor={`w-${k}`} className="text-sm">{W_LABEL[k]}<span className="ml-1 text-xs text-muted-foreground">(padrão {t.data?.defaultWeights[k]})</span></label>
                <Input id={`w-${k}`} type="number" min={0} max={100} disabled={!w} value={wt[k] ?? 0} onChange={(e) => setWt({ ...wt, [k]: Number(e.target.value) })} /></div>
            ))}
            <p className={`text-sm font-medium ${sum === 100 ? 'text-neural-success' : 'text-destructive'}`} role="status">Total: {sum} / 100</p>
            {w && <div className="flex gap-2"><Button type="submit" disabled={sum !== 100} loading={save.isPending}>Salvar pesos</Button><Button type="button" variant="ghost" onClick={() => setWt(t.data!.defaultWeights)}>Restaurar padrão</Button></div>}
          </form>
        </Card>

        <Card>
          <div className="section-header"><h2 className="font-semibold">Portfólio de produtos</h2>{w && <Button size="sm" variant="ghost" loading={seed.isPending} onClick={() => seed.mutate()}>Carregar portfólio Walletz</Button>}</div>
          <p className="mb-3 text-xs text-muted-foreground">As recomendações de produto usam regras rastreáveis deste portfólio.</p>
          <ul className="space-y-1.5 text-sm">{products.data?.map((p) => <li key={p.id} className="flex items-center justify-between gap-2 rounded border border-border px-3 py-1.5"><span>{p.name}</span><Badge tone={p.active ? 'success' : 'muted'}>{p.active ? 'Ativo' : 'Inativo'}</Badge></li>)}{products.data?.length === 0 && <li className="text-muted-foreground">Nenhum produto cadastrado.</li>}</ul>
        </Card>
      </div>

      {can('usage:read') && (
        <Card className="mt-4">
          <h2 className="mb-1 font-semibold">Consumo e limites mensais</h2>
          <p className="mb-3 text-xs text-muted-foreground">Alerta aos 80% e bloqueio aos 100% do limite. Fontes gratuitas e IA local têm custo zero; limite 0 desativa o item.</p>
          <Table>
            <thead><tr><th>Item</th><th>Uso no mês</th><th>Limite mensal</th><th>Situação</th></tr></thead>
            <tbody>{usage.data?.items.map((i) => (
              <tr key={i.kind}>
                <td>{i.label}</td><td>{i.used}</td>
                <td>{w ? <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); const v = limits[i.kind]; if (v !== undefined && v !== '') setLimit.mutate({ kind: i.kind, monthlyLimit: Number(v) }); }}><Input aria-label={`Limite de ${i.label}`} className="!w-28 !py-1" type="number" min={0} placeholder={i.limit == null ? 'sem limite' : String(i.limit)} value={limits[i.kind] ?? ''} onChange={(e) => setLimits({ ...limits, [i.kind]: e.target.value })} /><Button size="sm" variant="ghost" type="submit">Salvar</Button></form> : (i.limit ?? 'sem limite')}</td>
                <td>{i.alert === 'BLOCKED' ? <Badge tone="danger">Bloqueado (100%)</Badge> : i.alert === 'WARNING' ? <Badge tone="warning">Alerta ({i.percent}%)</Badge> : <Badge tone="success">Normal</Badge>}</td>
              </tr>
            ))}</tbody>
          </Table>
        </Card>
      )}

      {w && (
        <Card className="mt-4">
          <h2 className="mb-3 font-semibold">Auditoria (últimos 100 eventos)</h2>
          <div className="max-h-72 overflow-y-auto"><Table><thead><tr><th>Quando</th><th>Ação</th><th>Entidade</th></tr></thead><tbody>{audit.data?.map((a) => <tr key={a.id}><td>{dateTimeBR(a.createdAt)}</td><td>{a.action}</td><td>{a.entity ?? '—'}</td></tr>)}</tbody></Table></div>
        </Card>
      )}
    </>
  );
}
