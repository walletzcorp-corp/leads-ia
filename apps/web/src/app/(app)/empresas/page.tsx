'use client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Download, Filter, Globe, Plus, Save, Search } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { ImportModal } from '@/components/import-modal';
import { useCan, useToast } from '@/components/providers';
import { Badge, Button, Card, Empty, ErrorState, Field, Input, Modal, PageHeader, Pager, ScoreChip, Select, Spinner, Table } from '@/components/ui';
import { api, qs } from '@/lib/api';
import { dateBR } from '@/lib/format';

type Company = {
  id: string; name: string; tradeName?: string | null; cnpj?: string | null; city?: string | null; state?: string | null; segment?: string | null;
  phone?: string | null; email?: string | null; website?: string | null; websiteStatus: string; source: string; openedAt?: string | null; suppressed: boolean;
  lead?: { id: string; score: number | null; blocked: boolean; status: string } | null;
};
type Page = { total: number; page: number; pageSize: number; items: Company[] };
type Source = { id: string; name: string; status: string; kind: string; cost: string; note: string };
type Job = { id: string; status: string; attempts: number; maxAttempts: number; lastError?: string | null; result?: any };

const EMPTY = { q: '', segment: '', state: '', city: '', size: '', websiteStatus: '', hasChannel: '', newlyOpened: '', notWorked: '', source: '' };

export default function EmpresasPage() {
  const can = useCan();
  const toast = useToast();
  const qc = useQueryClient();
  const [f, setF] = useState(EMPTY);
  const [applied, setApplied] = useState(EMPTY);
  const [page, setPage] = useState(1);
  const [sel, setSel] = useState<string[]>([]);
  const [modal, setModal] = useState<null | 'discover' | 'cnpj' | 'import' | 'save'>(null);

  const list = useQuery<Page>({
    queryKey: ['companies', applied, page],
    queryFn: () => api(`/companies${qs({ ...applied, page, pageSize: 25 })}`),
  });
  const sources = useQuery<Source[]>({ queryKey: ['sources'], queryFn: () => api('/discovery/sources') });
  const saved = useQuery<{ id: string; name: string; filters: any }[]>({ queryKey: ['saved-searches'], queryFn: () => api('/saved-searches') });

  const toLeads = useMutation({
    mutationFn: () => api<{ created: string[]; existing: string[]; suppressed: string[] }>('/leads/from-companies', { body: { companyIds: sel } }),
    onSuccess: (r) => {
      toast.ok(`${r.created.length} lead(s) criado(s)${r.existing.length ? `, ${r.existing.length} já existiam` : ''}${r.suppressed.length ? `, ${r.suppressed.length} bloqueado(s) por supressão` : ''}.`);
      setSel([]); qc.invalidateQueries({ queryKey: ['companies'] }); qc.invalidateQueries({ queryKey: ['leads'] }); qc.invalidateQueries({ queryKey: ['dashboard'] });
    },
    onError: toast.err,
  });

  const items = list.data?.items ?? [];
  const allSel = items.length > 0 && items.every((i) => sel.includes(i.id));
  const apply = (e?: React.FormEvent) => { e?.preventDefault(); setPage(1); setApplied(f); setSel([]); };

  return (
    <>
      <PageHeader
        title="Encontrar empresas"
        subtitle="Busque na base já coletada, descubra novas empresas em fontes abertas ou consulte um CNPJ. Cada registro mostra sua fonte."
        actions={can('search:run') && (
          <>
            <Button variant="ghost" onClick={() => setModal('cnpj')}><Search className="h-4 w-4" />Consultar CNPJ</Button>
            <Button variant="ghost" onClick={() => setModal('import')}><Download className="h-4 w-4" />Importar planilha</Button>
            <Button onClick={() => setModal('discover')}><Globe className="h-4 w-4" />Descobrir empresas</Button>
          </>
        )}
      />

      <Card className="mb-4">
        <form onSubmit={apply} className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4" aria-label="Filtros de empresas">
          <label className="text-xs text-muted-foreground sm:col-span-2">Busca livre<Input value={f.q} onChange={(e) => setF({ ...f, q: e.target.value })} placeholder="Nome, fantasia, CNPJ, cidade…" /></label>
          <label className="text-xs text-muted-foreground">Segmento<Input value={f.segment} onChange={(e) => setF({ ...f, segment: e.target.value })} /></label>
          <label className="text-xs text-muted-foreground">Cidade<Input value={f.city} onChange={(e) => setF({ ...f, city: e.target.value })} /></label>
          <label className="text-xs text-muted-foreground">UF<Input maxLength={2} value={f.state} onChange={(e) => setF({ ...f, state: e.target.value.toUpperCase() })} /></label>
          <label className="text-xs text-muted-foreground">Porte
            <Select value={f.size} onChange={(e) => setF({ ...f, size: e.target.value })}><option value="">Todos</option><option>MEI</option><option>ME</option><option>EPP</option><option>MEDIO</option><option>GRANDE</option></Select></label>
          <label className="text-xs text-muted-foreground">Site
            <Select value={f.websiteStatus} onChange={(e) => setF({ ...f, websiteStatus: e.target.value })}><option value="">Todos</option><option value="FOUND">Site encontrado</option><option value="NOT_IDENTIFIED">Site não identificado</option><option value="UNKNOWN">Não verificado</option></Select></label>
          <label className="text-xs text-muted-foreground">Canal comercial
            <Select value={f.hasChannel} onChange={(e) => setF({ ...f, hasChannel: e.target.value })}><option value="">Todos</option><option value="true">Com telefone/e-mail/site</option></Select></label>
          <label className="text-xs text-muted-foreground">Situação
            <Select value={f.notWorked} onChange={(e) => setF({ ...f, notWorked: e.target.value })}><option value="">Todas</option><option value="true">Ainda não trabalhadas</option></Select></label>
          <div className="flex flex-wrap items-center gap-2 sm:col-span-2 lg:col-span-4">
            <Button type="submit"><Filter className="h-4 w-4" />Buscar</Button>
            <Button type="button" variant="ghost" onClick={() => { setF(EMPTY); setApplied(EMPTY); setPage(1); }}>Limpar</Button>
            <Button type="button" variant="ghost" onClick={() => setModal('save')}><Save className="h-4 w-4" />Salvar pesquisa</Button>
            {(saved.data?.length ?? 0) > 0 && (
              <Select aria-label="Pesquisas salvas" className="w-auto" value="" onChange={(e) => { const s = saved.data?.find((x) => x.id === e.target.value); if (s) { const n = { ...EMPTY, ...Object.fromEntries(Object.entries(s.filters).map(([k, v]) => [k, String(v)])) }; setF(n); setApplied(n); setPage(1); } }}>
                <option value="">Pesquisas salvas…</option>{saved.data?.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </Select>
            )}
          </div>
        </form>
      </Card>

      <Card>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm text-muted-foreground" aria-live="polite">{list.data ? `${list.data.total.toLocaleString('pt-BR')} empresa(s) encontrada(s)` : ' '}</p>
          {sel.length > 0 && can('leads:write') && <Button loading={toLeads.isPending} onClick={() => toLeads.mutate()}><Plus className="h-4 w-4" />Transformar {sel.length} em lead(s)</Button>}
        </div>
        {list.isLoading && <Spinner />}
        {list.error && <ErrorState error={list.error} onRetry={() => list.refetch()} />}
        {list.data && items.length === 0 && (
          <Empty title="Nenhuma empresa encontrada" hint="Ajuste os filtros, descubra empresas por segmento e cidade ou importe uma planilha." action={<Button onClick={() => setModal('discover')}>Descobrir empresas</Button>} />
        )}
        {items.length > 0 && (
          <Table>
            <thead><tr>
              <th className="w-8"><input type="checkbox" aria-label="Selecionar todas" checked={allSel} onChange={() => setSel(allSel ? [] : items.map((i) => i.id))} /></th>
              <th>Empresa</th><th>Local</th><th>Segmento</th><th>Contato</th><th>Fonte</th><th>Lead</th>
            </tr></thead>
            <tbody>
              {items.map((c) => (
                <tr key={c.id}>
                  <td><input type="checkbox" aria-label={`Selecionar ${c.name}`} checked={sel.includes(c.id)} disabled={!!c.lead || c.suppressed} onChange={() => setSel((s) => (s.includes(c.id) ? s.filter((x) => x !== c.id) : [...s, c.id]))} /></td>
                  <td className="min-w-[200px]"><span className="font-medium text-foreground">{c.name}</span>{c.cnpj && <span className="block text-xs text-muted-foreground">CNPJ {c.cnpj}</span>}</td>
                  <td>{[c.city, c.state].filter(Boolean).join(' / ') || '—'}</td>
                  <td>{c.segment ?? '—'}</td>
                  <td className="text-xs">{c.phone ?? <span className="text-muted-foreground">sem telefone</span>}<br />{c.email ?? <span className="text-muted-foreground">sem e-mail</span>}</td>
                  <td><Badge tone="muted">{c.source}</Badge></td>
                  <td>
                    {c.suppressed ? <Badge tone="danger">Suprimido</Badge>
                      : c.lead ? <Link href={`/leads/${c.lead.id}`} className="inline-flex items-center gap-2 text-neural-blue hover:underline">{c.lead.score != null && <ScoreChip score={c.lead.score} />}Ver lead</Link>
                        : <span className="text-xs text-muted-foreground">Não é lead</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
        {list.data && <Pager page={page} pageSize={list.data.pageSize} total={list.data.total} onPage={setPage} />}
      </Card>

      <Card className="mt-6">
        <h2 className="mb-3 font-semibold">Fontes de dados</h2>
        <p className="mb-3 text-sm text-muted-foreground">Somente fontes ativas retornam dados reais. Fontes pagas permanecem bloqueadas até autorização de custo e credenciais da Walletz.</p>
        <ul className="grid gap-3 md:grid-cols-2">
          {sources.data?.map((s) => (
            <li key={s.id} className="rounded-md border border-border p-3">
              <div className="flex items-center justify-between gap-2"><span className="font-medium">{s.name}</span><Badge tone={s.status === 'ACTIVE' ? 'success' : 'warning'}>{s.status === 'ACTIVE' ? 'Ativa' : 'Bloqueada'}</Badge></div>
              <p className="mt-1 text-xs text-muted-foreground">{s.kind} · {s.cost}</p><p className="mt-1 text-xs text-muted-foreground">{s.note}</p>
            </li>
          ))}
        </ul>
      </Card>

      <DiscoverModal open={modal === 'discover'} onClose={() => setModal(null)} onDone={() => qc.invalidateQueries({ queryKey: ['companies'] })} />
      <CnpjModal open={modal === 'cnpj'} onClose={() => setModal(null)} />
      <ImportModal open={modal === 'import'} onClose={() => setModal(null)} />
      <SaveModal open={modal === 'save'} onClose={() => setModal(null)} filters={applied} />
    </>
  );
}

function DiscoverModal({ open, onClose, onDone }: { open: boolean; onClose: () => void; onDone: () => void }) {
  const toast = useToast();
  const [v, setV] = useState({ segment: '', city: '', state: 'PR', limit: 25 });
  const [jobId, setJobId] = useState<string | null>(null);
  const cats = useQuery<{ label: string }[]>({ queryKey: ['categories'], queryFn: () => api('/discovery/categories'), enabled: open });
  const job = useQuery<Job>({
    queryKey: ['job', jobId], enabled: !!jobId, queryFn: () => api(`/jobs/${jobId}`),
    refetchInterval: (q) => (q.state.data && ['DONE', 'FAILED', 'DEAD'].includes(q.state.data.status) ? false : 1500),
  });
  const start = useMutation({ mutationFn: () => api<{ jobId: string }>('/discovery/search', { body: v }), onSuccess: (r) => setJobId(r.jobId), onError: toast.err });
  const retry = useMutation({ mutationFn: () => api(`/jobs/${jobId}/retry`, { method: 'POST' }), onSuccess: () => job.refetch(), onError: toast.err });
  useEffect(() => { if (job.data?.status === 'DONE') onDone(); }, [job.data?.status, onDone]);
  const close = () => { setJobId(null); onClose(); };
  const st = job.data?.status;
  return (
    <Modal open={open} onClose={close} title="Descobrir empresas (OpenStreetMap)">
      {!jobId ? (
        <form onSubmit={(e) => { e.preventDefault(); start.mutate(); }} className="space-y-3">
          <p className="text-sm text-muted-foreground">Busca em dados abertos (ODbL). Telefone e site dependem do preenchimento voluntário do mapa; campos ausentes ficam como “não informado”. Não contratamos serviços pagos.</p>
          <Field label="Segmento" htmlFor="seg"><Input id="seg" list="cats" required minLength={2} value={v.segment} onChange={(e) => setV({ ...v, segment: e.target.value })} placeholder="Ex.: oficina mecânica" /><datalist id="cats">{cats.data?.map((c) => <option key={c.label} value={c.label} />)}</datalist></Field>
          <div className="grid grid-cols-3 gap-3">
            <div className="col-span-2"><Field label="Cidade" htmlFor="cid"><Input id="cid" required minLength={2} value={v.city} onChange={(e) => setV({ ...v, city: e.target.value })} /></Field></div>
            <Field label="UF" htmlFor="uf"><Input id="uf" required maxLength={2} minLength={2} value={v.state} onChange={(e) => setV({ ...v, state: e.target.value.toUpperCase() })} /></Field>
          </div>
          <Field label="Limite de resultados" htmlFor="lim"><Input id="lim" type="number" min={1} max={200} value={v.limit} onChange={(e) => setV({ ...v, limit: Number(e.target.value) })} /></Field>
          <div className="flex justify-end gap-2"><Button type="button" variant="ghost" onClick={close}>Cancelar</Button><Button type="submit" loading={start.isPending}>Iniciar busca</Button></div>
        </form>
      ) : (
        <div className="space-y-3" aria-live="polite">
          {(!st || st === 'QUEUED' || st === 'RUNNING') && <Spinner label="Consultando a fonte…" />}
          {st === 'DONE' && <div className="rounded-md border border-neural-success/40 bg-neural-success/10 p-3 text-sm">Busca concluída: {job.data?.result?.found ?? 0} encontrada(s), {job.data?.result?.created ?? 0} nova(s), {job.data?.result?.updated ?? 0} atualizada(s).</div>}
          {(st === 'FAILED' || st === 'DEAD') && (
            <div role="alert" className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm">A fonte não respondeu ({job.data?.attempts}/{job.data?.maxAttempts} tentativas): {job.data?.lastError}
              <div className="mt-2"><Button size="sm" variant="ghost" loading={retry.isPending} onClick={() => retry.mutate()}>Tentar novamente</Button></div></div>
          )}
          <div className="flex justify-end"><Button variant="ghost" onClick={close}>Fechar</Button></div>
        </div>
      )}
    </Modal>
  );
}

function CnpjModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const toast = useToast();
  const qc = useQueryClient();
  const [cnpj, setCnpj] = useState('');
  const m = useMutation({ mutationFn: () => api<any>('/discovery/cnpj', { body: { cnpj } }), onSuccess: () => { qc.invalidateQueries({ queryKey: ['companies'] }); }, onError: toast.err });
  const c = m.data?.company ?? m.data;
  return (
    <Modal open={open} onClose={() => { m.reset(); onClose(); }} title="Consultar CNPJ (Receita Federal)">
      <form onSubmit={(e) => { e.preventDefault(); m.mutate(); }} className="space-y-3">
        <Field label="CNPJ" htmlFor="cnpj" hint="Fonte: BrasilAPI (dados públicos da Receita Federal)."><Input id="cnpj" required value={cnpj} onChange={(e) => setCnpj(e.target.value)} placeholder="00.000.000/0000-00" inputMode="numeric" /></Field>
        <Button type="submit" loading={m.isPending}>Consultar</Button>
      </form>
      {c?.name && (
        <div className="mt-4 rounded-md border border-border p-3 text-sm" data-testid="cnpj-result">
          <p className="font-medium">{c.name}</p>
          <p className="text-muted-foreground">{c.tradeName}</p>
          <p className="mt-1 text-xs text-muted-foreground">{[c.city, c.state].filter(Boolean).join(' / ')} · {c.registrationStatus} · aberta em {dateBR(c.openedAt)}</p>
          <p className="mt-1 text-xs text-muted-foreground">Fonte: {c.source} · empresa salva na sua base.</p>
        </div>
      )}
    </Modal>
  );
}

function SaveModal({ open, onClose, filters }: { open: boolean; onClose: () => void; filters: Record<string, string> }) {
  const toast = useToast();
  const qc = useQueryClient();
  const [name, setName] = useState('');
  const m = useMutation({
    mutationFn: () => api('/saved-searches', { body: { name, filters: Object.fromEntries(Object.entries(filters).filter(([, v]) => v !== '')) } }),
    onSuccess: () => { toast.ok('Pesquisa salva.'); qc.invalidateQueries({ queryKey: ['saved-searches'] }); setName(''); onClose(); }, onError: toast.err,
  });
  return (
    <Modal open={open} onClose={onClose} title="Salvar pesquisa">
      <form onSubmit={(e) => { e.preventDefault(); m.mutate(); }} className="space-y-3">
        <Field label="Nome da pesquisa" htmlFor="sname"><Input id="sname" required minLength={2} value={name} onChange={(e) => setName(e.target.value)} /></Field>
        <div className="flex justify-end gap-2"><Button type="button" variant="ghost" onClick={onClose}>Cancelar</Button><Button type="submit" loading={m.isPending}>Salvar</Button></div>
      </form>
    </Modal>
  );
}
