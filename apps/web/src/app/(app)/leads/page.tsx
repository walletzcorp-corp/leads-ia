'use client';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Download, Plus, Upload } from 'lucide-react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { ImportModal } from '@/components/import-modal';
import { useCan, useToast } from '@/components/providers';
import { Badge, Button, Card, Empty, ErrorState, Field, Input, Modal, PageHeader, Pager, ScoreChip, Select, Spinner, Table } from '@/components/ui';
import { api, qs } from '@/lib/api';
import { BAND, bandOf, dateBR, LEAD_STATUS } from '@/lib/format';

type Lead = { id: string; status: string; score: number | null; blocked: boolean; ownerId: string | null; createdAt: string; lastContactAt?: string | null; company: { name: string; city?: string | null; state?: string | null; segment?: string | null; phone?: string | null; email?: string | null } };
type Page = { total: number; page: number; pageSize: number; items: Lead[] };
type Team = { id: string; name: string }[];

function LeadsInner() {
  const can = useCan();
  const toast = useToast();
  const qc = useQueryClient();
  const sp = useSearchParams();
  const init = { q: sp.get('q') ?? '', status: sp.get('status') ?? '', ownerId: sp.get('ownerId') ?? '', minScore: sp.get('minScore') ?? '', listId: sp.get('listId') ?? '', blocked: sp.get('blocked') ?? '', sort: 'createdAt', order: 'desc' };
  const [f, setF] = useState(init);
  const [applied, setApplied] = useState(init);
  const [page, setPage] = useState(1);
  const [sel, setSel] = useState<string[]>([]);
  const [modal, setModal] = useState<null | 'new' | 'import' | 'assign'>(null);

  const list = useQuery<Page>({ queryKey: ['leads', applied, page], queryFn: () => api(`/leads${qs({ ...applied, page, pageSize: 25 })}`) });
  const team = useQuery<Team>({ queryKey: ['team'], queryFn: () => api('/team') });
  const items = list.data?.items ?? [];
  const allSel = items.length > 0 && items.every((i) => sel.includes(i.id));
  const owner = (id: string | null) => team.data?.find((t) => t.id === id)?.name ?? '—';

  const assign = useMutation({
    mutationFn: (ownerId: string) => api('/leads/assign', { body: { leadIds: sel, ...(ownerId === 'round-robin' ? { ownerIds: (team.data ?? []).map((t) => t.id) } : { ownerId }) } }),
    onSuccess: () => { toast.ok('Leads atribuídos.'); setSel([]); setModal(null); qc.invalidateQueries({ queryKey: ['leads'] }); }, onError: toast.err,
  });

  return (
    <>
      <PageHeader
        title="Meus leads"
        subtitle="Empresas qualificadas para prospecção, com score de aderência comercial (não é probabilidade de venda)."
        actions={<>
          {can('export') && <a className="btn-ghost inline-flex items-center gap-2 rounded-md px-4 py-2 text-sm" href={`/api/v1/export/leads${qs({ ...applied, format: 'csv' })}`}><Download className="h-4 w-4" />Exportar CSV</a>}
          {can('import:run') && <Button variant="ghost" onClick={() => setModal('import')}><Upload className="h-4 w-4" />Importar</Button>}
          {can('leads:write') && <Button onClick={() => setModal('new')}><Plus className="h-4 w-4" />Novo lead</Button>}
        </>}
      />
      <Card className="mb-4">
        <form onSubmit={(e) => { e.preventDefault(); setPage(1); setApplied(f); setSel([]); }} className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5" aria-label="Filtros de leads">
          <label className="text-xs text-muted-foreground lg:col-span-2">Busca<Input value={f.q} onChange={(e) => setF({ ...f, q: e.target.value })} placeholder="Empresa, cidade, segmento…" /></label>
          <label className="text-xs text-muted-foreground">Status
            <Select value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })}><option value="">Todos</option>{Object.entries(LEAD_STATUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></label>
          <label className="text-xs text-muted-foreground">Responsável
            <Select value={f.ownerId} onChange={(e) => setF({ ...f, ownerId: e.target.value })}><option value="">Todos</option><option value="none">Sem responsável</option>{team.data?.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</Select></label>
          <label className="text-xs text-muted-foreground">Score mínimo<Input type="number" min={0} max={100} value={f.minScore} onChange={(e) => setF({ ...f, minScore: e.target.value })} /></label>
          <div className="flex gap-2 sm:col-span-2 lg:col-span-5"><Button type="submit">Filtrar</Button><Button type="button" variant="ghost" onClick={() => { const z = { ...init, q: '', status: '', ownerId: '', minScore: '', listId: '', blocked: '' }; setF(z); setApplied(z); setPage(1); }}>Limpar</Button></div>
        </form>
      </Card>
      <Card>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm text-muted-foreground" aria-live="polite">{list.data ? `${list.data.total.toLocaleString('pt-BR')} lead(s)` : ' '}</p>
          {sel.length > 0 && can('leads:assign') && <Button variant="ghost" onClick={() => setModal('assign')}>Atribuir {sel.length} selecionado(s)</Button>}
        </div>
        {list.isLoading && <Spinner />}
        {list.error && <ErrorState error={list.error} onRetry={() => list.refetch()} />}
        {list.data && items.length === 0 && <Empty title="Nenhum lead encontrado" hint="Transforme empresas encontradas em leads, importe uma planilha ou cadastre manualmente." action={<Link href="/empresas" className="btn-primary rounded-md px-4 py-2 text-sm">Encontrar empresas</Link>} />}
        {items.length > 0 && (
          <Table>
            <thead><tr><th className="w-8"><input type="checkbox" aria-label="Selecionar todos" checked={allSel} onChange={() => setSel(allSel ? [] : items.map((i) => i.id))} /></th><th>Score</th><th>Empresa</th><th>Local</th><th>Status</th><th>Responsável</th><th>Último contato</th></tr></thead>
            <tbody>
              {items.map((l) => (
                <tr key={l.id}>
                  <td><input type="checkbox" aria-label={`Selecionar ${l.company.name}`} checked={sel.includes(l.id)} onChange={() => setSel((s) => (s.includes(l.id) ? s.filter((x) => x !== l.id) : [...s, l.id]))} /></td>
                  <td>{l.score != null ? <span title={BAND[bandOf(l.score)].label}><ScoreChip score={l.score} /></span> : <span className="text-xs text-muted-foreground">sem score</span>}</td>
                  <td className="min-w-[200px]"><Link href={`/leads/${l.id}`} className="font-medium text-foreground hover:text-neural-violet hover:underline">{l.company.name}</Link><span className="block text-xs text-muted-foreground">{l.company.segment ?? 'segmento não informado'}</span></td>
                  <td>{[l.company.city, l.company.state].filter(Boolean).join(' / ') || '—'}</td>
                  <td>{l.blocked ? <Badge tone="danger">Bloqueado</Badge> : <Badge tone={l.status === 'QUALIFIED' ? 'success' : 'muted'}>{LEAD_STATUS[l.status] ?? l.status}</Badge>}</td>
                  <td>{owner(l.ownerId)}</td>
                  <td>{dateBR(l.lastContactAt)}</td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
        {list.data && <Pager page={page} pageSize={list.data.pageSize} total={list.data.total} onPage={setPage} />}
      </Card>
      <NewLeadModal open={modal === 'new'} onClose={() => setModal(null)} />
      <ImportModal open={modal === 'import'} onClose={() => setModal(null)} />
      <Modal open={modal === 'assign'} onClose={() => setModal(null)} title={`Atribuir ${sel.length} lead(s)`}>
        <div className="space-y-2">
          <Button className="w-full" variant="ghost" loading={assign.isPending} onClick={() => assign.mutate('round-robin')}>Distribuir igualmente (rodízio)</Button>
          {team.data?.map((t) => <Button key={t.id} className="w-full" variant="ghost" onClick={() => assign.mutate(t.id)}>{t.name}</Button>)}
        </div>
      </Modal>
    </>
  );
}
export default function LeadsPage() { return <Suspense><LeadsInner /></Suspense>; }

const newSchema = z.object({
  name: z.string().trim().min(2, 'Informe o nome da empresa'), cnpj: z.string().optional(), segment: z.string().optional(), city: z.string().optional(),
  state: z.string().max(2, 'Use a sigla da UF').optional(), phone: z.string().optional(), email: z.string().optional(), website: z.string().optional(),
  contactName: z.string().optional(), contactRole: z.string().optional(),
});
function NewLeadModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const toast = useToast();
  const qc = useQueryClient();
  const { register, handleSubmit, reset, formState: { errors } } = useForm<z.infer<typeof newSchema>>({ resolver: zodResolver(newSchema) });
  const m = useMutation({
    mutationFn: (v: z.infer<typeof newSchema>) => api('/leads', { body: Object.fromEntries(Object.entries(v).filter(([, x]) => x !== undefined && x !== '')) }),
    onSuccess: () => { toast.ok('Lead cadastrado.'); qc.invalidateQueries({ queryKey: ['leads'] }); qc.invalidateQueries({ queryKey: ['dashboard'] }); reset(); onClose(); },
    onError: (e: any) => toast.err(e.details?.length ? `${e.message}: ${e.details.map((d: any) => d.message).join('; ')}` : e),
  });
  return (
    <Modal open={open} onClose={onClose} title="Novo lead" wide>
      <form onSubmit={handleSubmit((v) => m.mutate(v))} className="grid gap-3 sm:grid-cols-2" noValidate>
        <div className="sm:col-span-2"><Field label="Nome da empresa *" htmlFor="n" error={errors.name?.message}><Input id="n" {...register('name')} /></Field></div>
        <Field label="CNPJ" htmlFor="c"><Input id="c" {...register('cnpj')} /></Field>
        <Field label="Segmento" htmlFor="s"><Input id="s" {...register('segment')} /></Field>
        <Field label="Cidade" htmlFor="ci"><Input id="ci" {...register('city')} /></Field>
        <Field label="UF" htmlFor="uf" error={errors.state?.message}><Input id="uf" maxLength={2} {...register('state')} /></Field>
        <Field label="Telefone" htmlFor="p"><Input id="p" {...register('phone')} /></Field>
        <Field label="E-mail" htmlFor="e"><Input id="e" {...register('email')} /></Field>
        <div className="sm:col-span-2"><Field label="Site" htmlFor="w"><Input id="w" {...register('website')} /></Field></div>
        <Field label="Contato (nome)" htmlFor="cn"><Input id="cn" {...register('contactName')} /></Field>
        <Field label="Contato (cargo)" htmlFor="cr"><Input id="cr" {...register('contactRole')} /></Field>
        <div className="flex justify-end gap-2 sm:col-span-2"><Button type="button" variant="ghost" onClick={onClose}>Cancelar</Button><Button type="submit" loading={m.isPending}>Salvar lead</Button></div>
      </form>
    </Modal>
  );
}
