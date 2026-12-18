'use client';
import Link from 'next/link';
import { useState } from 'react';
import { CloseModal, type Opp, useMove, useOpps } from '@/components/opp';
import { useCan } from '@/components/providers';
import { Empty, ErrorState, PageHeader, ScoreChip, Select, Spinner } from '@/components/ui';
import { money } from '@/lib/format';

export default function FunilPage() {
  const can = useCan();
  const q = useOpps();
  const ctl = useMove();
  const [drag, setDrag] = useState<Opp | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const w = can('funnel:write');

  return (
    <>
      <PageHeader title="Funil comercial" subtitle="Arraste os cartões entre as etapas ou use o seletor “Mover para”. Regras evitam falsos avanços: proposta não é venda e reunião solicitada não é reunião realizada." />
      {q.isLoading && <Spinner />}
      {q.error && <ErrorState error={q.error} onRetry={() => q.refetch()} />}
      {q.data && q.data.items.length === 0 && <Empty title="Nenhuma oportunidade no funil" hint="Abra um lead e clique em “Criar oportunidade”." action={<Link href="/leads" className="btn-primary rounded-md px-4 py-2 text-sm">Ir para Meus leads</Link>} />}
      {q.data && q.data.items.length > 0 && (
        <div className="-mx-4 overflow-x-auto px-4 pb-4 sm:-mx-8 sm:px-8" data-testid="kanban">
          <div className="flex min-w-max gap-3">
            {q.data.stages.map((s) => {
              const items = q.data!.items.filter((o) => o.stage === s.stage);
              const total = items.reduce((a, o) => a + o.valueCents, 0);
              return (
                <section
                  key={s.stage} aria-label={s.label} data-stage={s.stage}
                  onDragOver={(e) => { if (w && drag) { e.preventDefault(); setOver(s.stage); } }}
                  onDragLeave={() => setOver((o) => (o === s.stage ? null : o))}
                  onDrop={(e) => { e.preventDefault(); setOver(null); if (drag && w) ctl.request(drag, s.stage, s.label); setDrag(null); }}
                  className={`w-64 shrink-0 rounded-lg border bg-surface-1 p-2 transition-colors ${over === s.stage ? 'border-neural-violet bg-primary/10' : 'border-border'}`}
                >
                  <header className="mb-2 flex items-center justify-between px-1.5 pt-1">
                    <h2 className="text-sm font-semibold">{s.label}</h2><span className="rounded-full bg-surface-3 px-2 py-0.5 text-xs text-muted-foreground">{items.length}</span>
                  </header>
                  <p className="mb-2 px-1.5 text-[11px] text-muted-foreground">{money(total)}</p>
                  <ul className="min-h-[3rem] space-y-2">
                    {items.map((o) => (
                      <li
                        key={o.id} draggable={w} data-testid={`opp-${o.id}`}
                        onDragStart={() => setDrag(o)} onDragEnd={() => { setDrag(null); setOver(null); }}
                        className={`neural-card p-3 text-sm ${w ? 'cursor-grab active:cursor-grabbing' : ''} ${drag?.id === o.id ? 'opacity-50' : ''}`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <Link href={`/leads/${o.leadId}`} className="font-medium leading-snug hover:text-neural-violet hover:underline">{o.title}</Link>
                          {o.lead?.score != null && <ScoreChip score={o.lead.score} />}
                        </div>
                        <p className="mt-1 truncate text-xs text-muted-foreground">{o.lead?.company.name}</p>
                        <p className="mt-1 text-xs font-medium">{o.stage === 'WON' ? `Contratado ${money(o.contractedCents)}` : money(o.valueCents)}</p>
                        {o.lostReason && <p className="mt-1 text-xs text-muted-foreground">Motivo: {o.lostReason}</p>}
                        {w && !['WON', 'LOST'].includes(o.stage) && (
                          <Select aria-label={`Mover ${o.title}`} className="mt-2 !py-1 text-xs" value="" onChange={(e) => { const t = q.data!.stages.find((x) => x.stage === e.target.value); if (t) ctl.request(o, t.stage, t.label); }}>
                            <option value="">Mover para…</option>{q.data!.stages.filter((x) => x.stage !== o.stage).map((x) => <option key={x.stage} value={x.stage}>{x.label}</option>)}
                          </Select>
                        )}
                      </li>
                    ))}
                  </ul>
                </section>
              );
            })}
          </div>
        </div>
      )}
      <CloseModal ctl={ctl} />
    </>
  );
}
