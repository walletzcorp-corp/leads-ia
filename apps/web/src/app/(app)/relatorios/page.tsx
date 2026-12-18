'use client';
import { useQuery } from '@tanstack/react-query';
import { Download, FileSpreadsheet, FileText } from 'lucide-react';
import { useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { useCan } from '@/components/providers';
import { Button, Card, Empty, ErrorState, Input, PageHeader, Select, Spinner, Table } from '@/components/ui';
import { api, qs } from '@/lib/api';
import { dateBR, dateTimeBR, int, money, pct } from '@/lib/format';

type Col = { key: string; label: string; type: 'text' | 'int' | 'money' | 'percent' | 'date' };
type Rep = { type: string; title: string; tenantName: string; generatedAt: string; columns: Col[]; rows: Record<string, any>[]; totals?: Record<string, any>; notes?: string[] };

const cell = (v: any, t: Col['type']) => {
  if (v === null || v === undefined || v === '') return '—';
  if (t === 'money') return money(v);
  if (t === 'int') return int(v);
  if (t === 'percent') return pct(v);
  if (t === 'date') return dateBR(v);
  return String(v);
};

function Inner() {
  const can = useCan();
  const sp = useSearchParams();
  const [type, setType] = useState(sp.get('type') ?? 'executive');
  const [f, setF] = useState({ from: '', to: '' });
  const types = useQuery<{ type: string; title: string }[]>({ queryKey: ['report-types'], queryFn: () => api('/reports') });
  const q = useQuery<Rep>({ queryKey: ['report', type, f], queryFn: () => api(`/reports/${type}${qs(f)}`) });
  const r = q.data;
  const exp = (fmt: string) => `/api/v1/reports/${type}/export${qs({ ...f, format: fmt })}`;

  return (
    <>
      <PageHeader title="Relatórios" subtitle="Todos os relatórios usam as mesmas regras do painel — os totais sempre reconciliam. Exporte em PDF, XLSX ou CSV."
        actions={can('export') && <>
          <a className="btn-ghost inline-flex items-center gap-2 rounded-md px-4 py-2 text-sm" href={exp('pdf')}><FileText className="h-4 w-4" />PDF</a>
          <a className="btn-ghost inline-flex items-center gap-2 rounded-md px-4 py-2 text-sm" href={exp('xlsx')}><FileSpreadsheet className="h-4 w-4" />XLSX</a>
          <a className="btn-ghost inline-flex items-center gap-2 rounded-md px-4 py-2 text-sm" href={exp('csv')}><Download className="h-4 w-4" />CSV</a>
        </>} />
      <Card className="mb-4">
        <div className="grid gap-3 sm:grid-cols-3">
          <label className="text-xs text-muted-foreground">Relatório<Select value={type} onChange={(e) => setType(e.target.value)}>{types.data?.map((t) => <option key={t.type} value={t.type}>{t.title}</option>)}</Select></label>
          <label className="text-xs text-muted-foreground">De<Input type="date" value={f.from} onChange={(e) => setF({ ...f, from: e.target.value })} /></label>
          <label className="text-xs text-muted-foreground">Até<Input type="date" value={f.to} onChange={(e) => setF({ ...f, to: e.target.value })} /></label>
        </div>
        <div className="mt-3 flex gap-2"><Button variant="ghost" size="sm" onClick={() => setF({ from: '', to: '' })}>Limpar período</Button></div>
      </Card>
      <Card>
        {q.isLoading && <Spinner />}
        {q.error && <ErrorState error={q.error} onRetry={() => q.refetch()} />}
        {r && (
          <>
            <div className="mb-3"><h2 className="text-lg font-semibold">{r.title}</h2><p className="text-xs text-muted-foreground">{r.tenantName} · gerado em {dateTimeBR(r.generatedAt)}</p></div>
            {r.rows.length === 0 ? <Empty title="Sem dados para este relatório" hint="Não há registros no período ou filtros selecionados. Nenhum valor é estimado." /> : (
              <Table>
                <thead><tr>{r.columns.map((c) => <th key={c.key} className={c.type !== 'text' ? 'text-right' : ''}>{c.label}</th>)}</tr></thead>
                <tbody>
                  {r.rows.map((row, i) => <tr key={i}>{r.columns.map((c) => <td key={c.key} className={c.type !== 'text' ? 'text-right tabular-nums' : ''}>{cell(row[c.key], c.type)}</td>)}</tr>)}
                  {r.totals && <tr className="font-semibold">{r.columns.map((c, i) => <td key={c.key} className={`${c.type !== 'text' ? 'text-right tabular-nums' : ''} !text-foreground`}>{i === 0 ? 'TOTAL' : r.totals![c.key] !== undefined ? cell(r.totals![c.key], c.type) : ''}</td>)}</tr>}
                </tbody>
              </Table>
            )}
            {r.notes?.map((n) => <p key={n} className="mt-3 text-xs text-muted-foreground">{n}</p>)}
          </>
        )}
      </Card>
    </>
  );
}
export default function RelatoriosPage() { return <Suspense><Inner /></Suspense>; }
