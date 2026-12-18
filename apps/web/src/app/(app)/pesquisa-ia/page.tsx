'use client';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Globe, Plus, Sparkles } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { useToast } from '@/components/providers';
import { Badge, Button, Card, Empty, PageHeader, ScoreChip, Spinner, Table, Textarea } from '@/components/ui';
import { api, qs } from '@/lib/api';

type Result = {
  query: string; interpretedFilters: Record<string, any>; total: number;
  items: { id: string; name: string; city?: string; state?: string; segment?: string; phone?: string; websiteStatus: string; previewScore: number; bandLabel: string; explanation?: string; recommendation?: any }[];
  discovery: { available: boolean; segment?: string; city?: string; state?: string; limit?: number; reason?: string };
};
const LABEL: Record<string, string> = { segment: 'Segmento', city: 'Cidade', state: 'UF', size: 'Porte', websiteStatus: 'Site', hasChannel: 'Com canal', newlyOpened: 'Recém-abertas', automationPotential: 'Potencial de automação', lowDigital: 'Baixa presença digital', limit: 'Limite' };
const EXAMPLES = ['Oficinas mecânicas em Curitiba sem site identificado', 'Clínicas odontológicas em Londrina com telefone', 'Empresas recém-abertas em Maringá com potencial de automação'];

export default function PesquisaIaPage() {
  const toast = useToast();
  const qc = useQueryClient();
  const [query, setQuery] = useState('');
  const [sel, setSel] = useState<string[]>([]);
  const search = useMutation({ mutationFn: () => api<Result>('/ai/search', { body: { query } }), onSuccess: () => setSel([]), onError: toast.err });
  const toLeads = useMutation({
    mutationFn: () => api<{ created: string[] }>('/leads/from-companies', { body: { companyIds: sel } }),
    onSuccess: (r) => { toast.ok(`${r.created.length} lead(s) criado(s).`); setSel([]); qc.invalidateQueries({ queryKey: ['leads'] }); }, onError: toast.err,
  });
  const discover = useMutation({
    mutationFn: () => api('/discovery/search', { body: { segment: search.data!.discovery.segment, city: search.data!.discovery.city, state: search.data!.discovery.state, limit: search.data!.discovery.limit } }),
    onSuccess: () => toast.ok('Busca externa iniciada. Acompanhe em “Encontrar empresas”.'), onError: toast.err,
  });
  const r = search.data;

  return (
    <>
      <PageHeader title="Pesquisa inteligente com IA" subtitle="Descreva em linguagem natural quem você quer encontrar. A IA converte o pedido em filtros estruturados — ela nunca inventa empresas." />
      <Card className="mb-4">
        <form onSubmit={(e) => { e.preventDefault(); search.mutate(); }} className="space-y-3">
          <label htmlFor="nlq" className="text-sm font-medium">O que você procura?</label>
          <Textarea id="nlq" required minLength={5} maxLength={500} value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Ex.: oficinas mecânicas em Curitiba sem site identificado" />
          <div className="flex flex-wrap items-center gap-2">
            <Button type="submit" loading={search.isPending}><Sparkles className="h-4 w-4" />Pesquisar</Button>
            {EXAMPLES.map((e) => <button key={e} type="button" onClick={() => setQuery(e)} className="rounded-full border border-border px-3 py-1 text-xs text-muted-foreground hover:bg-surface-2 hover:text-foreground">{e}</button>)}
          </div>
        </form>
      </Card>

      {search.isPending && <Spinner label="Interpretando o pedido…" />}
      {r && (
        <>
          <Card className="mb-4">
            <h2 className="mb-2 font-semibold">Como entendi seu pedido</h2>
            <div className="flex flex-wrap gap-2">
              {Object.entries(r.interpretedFilters).map(([k, v]) => <Badge key={k} tone="primary">{LABEL[k] ?? k}: {typeof v === 'boolean' ? 'sim' : String(v)}</Badge>)}
            </div>
            <p className="mt-2 text-xs text-muted-foreground">Os filtros foram validados por esquema estrito e aplicados somente à <strong>sua base</strong>. A pontuação abaixo é uma prévia usando o seu ICP.</p>
          </Card>
          <Card>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-semibold">{r.total} empresa(s) na sua base</h2>
              <div className="flex gap-2">
                {sel.length > 0 && <Button loading={toLeads.isPending} onClick={() => toLeads.mutate()}><Plus className="h-4 w-4" />Criar {sel.length} lead(s)</Button>}
                {r.discovery.available && <Button variant="ghost" loading={discover.isPending} onClick={() => discover.mutate()}><Globe className="h-4 w-4" />Buscar mais em fontes abertas</Button>}
              </div>
            </div>
            {!r.discovery.available && <p className="mb-3 text-xs text-muted-foreground">Busca externa indisponível: {r.discovery.reason}.</p>}
            {r.items.length === 0 ? <Empty title="Nenhuma empresa na base corresponde ao pedido" hint="Use a busca em fontes abertas para trazer novas empresas, ou refine o pedido." action={<Link className="btn-ghost rounded-md px-4 py-2 text-sm" href={`/empresas${qs(r.interpretedFilters)}`}>Abrir filtros manuais</Link>} /> : (
              <Table>
                <thead><tr><th className="w-8" /><th>Prévia</th><th>Empresa</th><th>Local</th><th>Por quê</th></tr></thead>
                <tbody>{r.items.map((c) => (
                  <tr key={c.id}>
                    <td><input type="checkbox" aria-label={`Selecionar ${c.name}`} checked={sel.includes(c.id)} onChange={() => setSel((s) => (s.includes(c.id) ? s.filter((x) => x !== c.id) : [...s, c.id]))} /></td>
                    <td><ScoreChip score={c.previewScore} /></td>
                    <td className="min-w-[180px] font-medium text-foreground">{c.name}<span className="block text-xs font-normal text-muted-foreground">{c.segment ?? '—'}</span></td>
                    <td>{[c.city, c.state].filter(Boolean).join(' / ') || '—'}</td>
                    <td className="max-w-xs text-xs">{c.explanation || <span className="text-muted-foreground">sem evidências suficientes</span>}{c.recommendation && <span className="mt-1 block text-neural-cyan">Sugestão: {c.recommendation.productName}</span>}</td>
                  </tr>
                ))}</tbody>
              </Table>
            )}
          </Card>
        </>
      )}
    </>
  );
}
