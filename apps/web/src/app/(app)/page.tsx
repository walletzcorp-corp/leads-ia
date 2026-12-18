'use client';
import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, ArrowUpRight, Info } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { Button, Card, Empty, ErrorState, Input, PageHeader, Select, Spinner } from '@/components/ui';
import { api, qs } from '@/lib/api';
import { int, money, pct, STAGE_LABEL } from '@/lib/format';

type Dash = {
  cards: { key: string; label: string; value: number | null; format: 'int' | 'money' | 'percent'; href: string; hint?: string }[];
  funnel: { stage: string; count: number; valueCents: number }[];
  testActivities: number; totalCostCents: number;
  options: { owners: { id: string; name: string }[]; products: { id: string; name: string }[]; campaigns: { id: string; name: string }[] };
};
type Usage = { items: { kind: string; label: string; used: number; limit: number | null; percent: number | null; alert: 'WARNING' | 'BLOCKED' | null }[] };

const fmt = (v: number | null, f: string) => (v == null ? 'Sem dados' : f === 'money' ? money(v) : f === 'percent' ? pct(v) : int(v));

export default function DashboardPage() {
  const [f, setF] = useState({ from: '', to: '', ownerId: '', productId: '', campaignId: '', segment: '', city: '' });
  const [applied, setApplied] = useState(f);
  const q = useQuery<Dash>({ queryKey: ['dashboard', applied], queryFn: () => api(`/dashboard${qs(applied)}`) });
  const usage = useQuery<Usage>({ queryKey: ['usage'], queryFn: () => api('/usage') });
  const alerts = (usage.data?.items ?? []).filter((i) => i.alert);
  const maxCount = Math.max(1, ...(q.data?.funnel ?? []).map((x) => x.count));
  const empty = q.data && (q.data.cards.find((c) => c.key === 'leads')?.value ?? 0) === 0 && (q.data.cards.find((c) => c.key === 'companiesFound')?.value ?? 0) === 0;

  return (
    <>
      <PageHeader title="Visão geral" subtitle="Indicadores calculados em tempo real com os dados do seu funil. Clique em um card para ver os registros." />

      {alerts.length > 0 && (
        <div role="alert" className="mb-4 flex items-start gap-2 rounded-md border border-neural-warning/40 bg-neural-warning/10 px-4 py-3 text-sm">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-neural-warning" aria-hidden />
          <div>{alerts.map((a) => <p key={a.kind}>{a.alert === 'BLOCKED' ? `Limite mensal atingido: ${a.label} (${a.used}/${a.limit}). Novas ações estão bloqueadas.` : `Atenção: ${a.label} em ${a.percent}% do limite mensal.`}</p>)}
            <Link href="/configuracoes" className="text-neural-blue underline">Ajustar limites</Link></div>
        </div>
      )}

      <Card className="mb-6">
        <form onSubmit={(e) => { e.preventDefault(); setApplied(f); }} className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7" aria-label="Filtros do painel">
          <label className="text-xs text-muted-foreground">De<Input type="date" value={f.from} onChange={(e) => setF({ ...f, from: e.target.value })} /></label>
          <label className="text-xs text-muted-foreground">Até<Input type="date" value={f.to} onChange={(e) => setF({ ...f, to: e.target.value })} /></label>
          <label className="text-xs text-muted-foreground">Responsável
            <Select value={f.ownerId} onChange={(e) => setF({ ...f, ownerId: e.target.value })}><option value="">Todos</option>{q.data?.options.owners.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</Select></label>
          <label className="text-xs text-muted-foreground">Produto
            <Select value={f.productId} onChange={(e) => setF({ ...f, productId: e.target.value })}><option value="">Todos</option>{q.data?.options.products.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</Select></label>
          <label className="text-xs text-muted-foreground">Campanha
            <Select value={f.campaignId} onChange={(e) => setF({ ...f, campaignId: e.target.value })}><option value="">Todas</option>{q.data?.options.campaigns.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</Select></label>
          <label className="text-xs text-muted-foreground">Segmento<Input value={f.segment} onChange={(e) => setF({ ...f, segment: e.target.value })} placeholder="Ex.: oficina" /></label>
          <label className="text-xs text-muted-foreground">Cidade<Input value={f.city} onChange={(e) => setF({ ...f, city: e.target.value })} placeholder="Ex.: Curitiba" /></label>
          <div className="flex gap-2 sm:col-span-2 lg:col-span-4 xl:col-span-7">
            <Button type="submit">Aplicar filtros</Button>
            <Button type="button" variant="ghost" onClick={() => { const z = { from: '', to: '', ownerId: '', productId: '', campaignId: '', segment: '', city: '' }; setF(z); setApplied(z); }}>Limpar</Button>
          </div>
        </form>
      </Card>

      {q.isLoading && <Spinner />}
      {q.error && <ErrorState error={q.error} onRetry={() => q.refetch()} />}
      {q.data && (
        <>
          {empty && (
            <Card className="mb-6"><Empty title="Seu painel ainda não tem dados" hint="Comece encontrando empresas ou importando uma planilha. Os indicadores abaixo refletem apenas dados reais cadastrados." action={<div className="flex gap-2"><Link href="/empresas" className="btn-primary rounded-md px-4 py-2 text-sm">Encontrar empresas</Link><Link href="/leads" className="btn-ghost rounded-md px-4 py-2 text-sm">Importar planilha</Link></div>} /></Card>
          )}
          <section aria-label="Indicadores" className="grid grid-cols-1 gap-3 min-[420px]:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {q.data.cards.map((c) => (
              <Link key={c.key} href={c.href} data-testid={`card-${c.key}`} className="stat-card group block focus:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                <div className="flex items-start justify-between gap-2">
                  <p className="text-xs font-medium text-muted-foreground">{c.label}</p>
                  <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100" aria-hidden />
                </div>
                <p className={`mt-1.5 font-display text-2xl font-bold ${c.value == null ? 'text-base text-muted-foreground' : ''}`} data-testid={`value-${c.key}`}>{fmt(c.value, c.format)}</p>
                {c.hint && <p className="mt-1 text-[11px] leading-snug text-muted-foreground">{c.hint}</p>}
              </Link>
            ))}
          </section>

          <div className="mt-6 grid gap-4 lg:grid-cols-3">
            <Card className="lg:col-span-2">
              <div className="section-header"><h2 className="font-semibold">Funil comercial</h2><Link href="/funil" className="text-sm text-neural-blue hover:underline">Abrir funil</Link></div>
              {q.data.funnel.length === 0 ? <Empty title="Nenhuma oportunidade no funil" hint="Crie uma oportunidade a partir de um lead para acompanhar a evolução aqui." /> : (
                <ul className="space-y-2.5">
                  {q.data.funnel.map((s) => (
                    <li key={s.stage} className="grid grid-cols-[minmax(0,9rem)_1fr_auto] items-center gap-3 text-sm">
                      <span className="truncate text-[hsl(var(--text-secondary))]">{STAGE_LABEL[s.stage] ?? s.stage}</span>
                      <div className="h-2.5 overflow-hidden rounded-full bg-surface-2" role="img" aria-label={`${s.count} oportunidades`}><div className="h-full rounded-full bg-gradient-to-r from-neural-violet to-neural-cyan" style={{ width: `${(s.count / maxCount) * 100}%` }} /></div>
                      <span className="tabular-nums text-muted-foreground">{s.count} · {money(s.valueCents)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
            <Card>
              <h2 className="mb-3 font-semibold">Custos e uso</h2>
              <p className="text-sm text-muted-foreground">Custo total registrado no período</p>
              <p className="font-display text-2xl font-bold">{q.data.totalCostCents > 0 ? money(q.data.totalCostCents) : 'R$ 0,00'}</p>
              <p className="mt-1 text-xs text-muted-foreground">Fontes gratuitas e IA local têm custo zero. Somente custos efetivamente registrados são somados.</p>
              <ul className="mt-4 space-y-2">
                {(usage.data?.items ?? []).filter((i) => i.limit != null).slice(0, 4).map((i) => (
                  <li key={i.kind} className="text-xs"><div className="mb-1 flex justify-between text-muted-foreground"><span>{i.label}</span><span>{i.used}/{i.limit}</span></div>
                    <div className="h-1.5 rounded-full bg-surface-2"><div className={`h-full rounded-full ${i.alert === 'BLOCKED' ? 'bg-destructive' : i.alert === 'WARNING' ? 'bg-neural-warning' : 'bg-neural-success'}`} style={{ width: `${Math.min(100, (i.used / (i.limit ?? 1)) * 100)}%` }} /></div></li>
                ))}
              </ul>
              {q.data.testActivities > 0 && <p className="mt-4 flex gap-1.5 text-xs text-muted-foreground"><Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />{q.data.testActivities} registro(s) marcados como teste não contam como contato real.</p>}
            </Card>
          </div>
        </>
      )}
    </>
  );
}
