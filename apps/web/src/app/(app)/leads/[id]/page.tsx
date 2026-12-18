'use client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Ban, Check, CheckCircle2, Mail, MapPin, Phone, Plus, RefreshCw, Sparkles, Trash2, X } from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { useCan, useToast } from '@/components/providers';
import { Badge, Button, Card, Empty, ErrorState, Field, Input, Modal, ScoreRing, Select, Spinner, Textarea } from '@/components/ui';
import { api, ApiError } from '@/lib/api';
import { BAND, dateBR, dateTimeBR, LEAD_STATUS, money, STAGE_LABEL } from '@/lib/format';

type Factor = { key: string; label: string; max: number; points: number; positives: string[]; missing: string[] };
type Lead = {
  id: string; status: string; score: number | null; scoreBreakdown: { score: number; band: string; bandLabel: string; factors: Factor[]; positives: string[]; missing: string[]; needs: { key: string; label: string; confirmed: boolean }[] } | null;
  scoredAt: string | null; blocked: boolean; blockedReason: string | null; suppressed: boolean; confirmedNeeds: string[]; nextAction: string | null; lastContactAt: string | null; ownerId: string | null; owner: { id: string; name: string } | null;
  company: { id: string; name: string; tradeName?: string; cnpj?: string; cnae?: string; cnaeDescription?: string; segment?: string; city?: string; state?: string; neighborhood?: string; street?: string; zip?: string; size?: string; employees?: number; openedAt?: string; registrationStatus?: string; phone?: string; email?: string; website?: string; websiteStatus: string; social: Record<string, string>; source: string; sourceUrl?: string; sourceLicense?: string; fetchedAt: string };
  contacts: { id: string; name: string; role?: string; phone?: string; email?: string; isDecisionMaker: boolean; source: string }[];
  analysis: { id: string; engine: string; createdAt: string; content: any } | null;
  approaches: { id: string; kind: string; tone: string; content: string; engine: string; status: string; createdAt: string }[];
  activities: { id: string; type: string; content: string; outcome?: string; createdAt: string }[];
  meetings: { id: string; title: string; startsAt: string; status: string }[];
  opportunities: { id: string; title: string; stage: string; valueCents: number }[];
  scoreHistory: { id: string; score: number; band: string; reason?: string; createdAt: string }[];
  lists: { id: string; name: string }[];
};
const TABS = ['Resumo', 'Contatos', 'IA e abordagens', 'Atividades'] as const;
const KIND: Record<string, string> = { FIRST_CONTACT: 'Primeiro contato', RESUME: 'Retomada', FOLLOW_UP: 'Follow-up', OBJECTION: 'Objeção', MEETING_INVITE: 'Convite para reunião', POLITE_CLOSE: 'Encerramento educado' };
const TONE: Record<string, string> = { COMMERCIAL: 'Comercial', CONSULTIVE: 'Consultivo', EXECUTIVE: 'Executivo', HUMANIZED: 'Humanizado', DIRECT: 'Direto', TECHNICAL: 'Técnico' };
const OUTCOME: Record<string, string> = { NO_ANSWER: 'Sem resposta', REPLIED: 'Respondeu', POSITIVE: 'Resposta positiva', NEGATIVE: 'Resposta negativa', TEST: 'Teste (não conta)' };
const NEED_LABEL: Record<string, string> = { no_website: 'Sem site', no_social: 'Sem redes sociais', low_digital_activity: 'Baixa atividade digital', automation_potential: 'Potencial de automação' };

export default function LeadPage() {
  const { id } = useParams<{ id: string }>();
  const can = useCan();
  const toast = useToast();
  const qc = useQueryClient();
  const [tab, setTab] = useState<(typeof TABS)[number]>('Resumo');
  const [modal, setModal] = useState<null | 'contact' | 'log' | 'opp' | 'edit' | 'block'>(null);

  const q = useQuery<Lead, ApiError>({ queryKey: ['lead', id], queryFn: () => api(`/leads/${id}`) });
  const refresh = () => { qc.invalidateQueries({ queryKey: ['lead', id] }); qc.invalidateQueries({ queryKey: ['leads'] }); qc.invalidateQueries({ queryKey: ['dashboard'] }); };
  const act = <T,>(fn: () => Promise<T>, ok: string) => useMutation({ mutationFn: fn, onSuccess: () => { toast.ok(ok); refresh(); }, onError: toast.err });

  const rescore = act(() => api(`/leads/${id}/score`, { method: 'POST' }), 'Score recalculado.');
  const analyze = act(() => api(`/leads/${id}/analysis`, { method: 'POST' }), 'Análise gerada.');
  const unblock = act(() => api(`/leads/${id}/unblock`, { method: 'POST' }), 'Lead desbloqueado.');
  const needs = useMutation({
    mutationFn: (confirmedNeeds: string[]) => api(`/leads/${id}`, { method: 'PATCH', body: { confirmedNeeds } }),
    onSuccess: refresh, onError: toast.err,
  });
  const status = useMutation({ mutationFn: (s: string) => api(`/leads/${id}`, { method: 'PATCH', body: { status: s } }), onSuccess: () => { toast.ok('Status atualizado.'); refresh(); }, onError: toast.err });

  if (q.isLoading) return <Spinner />;
  if (q.error) return q.error.status === 404 ? <Empty title="Lead não encontrado" hint="Ele pode ter sido removido ou pertencer a outra empresa." action={<Link href="/leads" className="btn-primary rounded-md px-4 py-2 text-sm">Voltar aos leads</Link>} /> : <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const l = q.data!;
  const c = l.company;
  const sb = l.scoreBreakdown;
  const addr = [c.street, c.neighborhood, c.city && `${c.city}${c.state ? '/' + c.state : ''}`, c.zip].filter(Boolean).join(' · ');

  return (
    <>
      <Link href="/leads" className="mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="h-4 w-4" />Meus leads</Link>
      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div className="flex min-w-0 items-center gap-4">
          {l.score != null ? <ScoreRing score={l.score} size={72} /> : <div className="flex h-[72px] w-[72px] items-center justify-center rounded-full border border-border text-xs text-muted-foreground">s/ score</div>}
          <div className="min-w-0">
            <h1 className="truncate text-2xl font-bold" data-testid="lead-name">{c.name}</h1>
            <div className="mt-1 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
              {sb && <Badge className={BAND[sb.band]?.cls}>{sb.bandLabel}</Badge>}
              {l.blocked ? <Badge tone="danger">Bloqueado — não contatar</Badge> : <Badge tone="muted">{LEAD_STATUS[l.status]}</Badge>}
              {l.suppressed && !l.blocked && <Badge tone="danger">Em lista de supressão</Badge>}
              <span>Responsável: {l.owner?.name ?? 'sem responsável'}</span>
            </div>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {can('leads:write') && <Button variant="ghost" onClick={() => setModal('edit')}>Editar dados</Button>}
          {can('leads:write') && <Button variant="ghost" loading={rescore.isPending} onClick={() => rescore.mutate()}><RefreshCw className="h-4 w-4" />Recalcular score</Button>}
          {can('funnel:write') && !l.blocked && <Button onClick={() => setModal('opp')}><Plus className="h-4 w-4" />Criar oportunidade</Button>}
          {can('leads:write') && !l.blocked && <Button variant="danger" onClick={() => setModal('block')}><Ban className="h-4 w-4" />Bloquear contato</Button>}
          {can('leads:assign') && l.blocked && <Button variant="ghost" loading={unblock.isPending} onClick={() => unblock.mutate()}>Desbloquear</Button>}
        </div>
      </div>
      {l.blocked && <div role="alert" className="mb-4 rounded-md border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm">Este lead está bloqueado{l.blockedReason ? `: ${l.blockedReason}` : ''}. Nenhuma abordagem, campanha ou registro de contato é permitido.</div>}

      <div role="tablist" aria-label="Seções do lead" className="mb-4 flex gap-1 overflow-x-auto border-b border-border">
        {TABS.map((t) => <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)} className={`whitespace-nowrap border-b-2 px-4 py-2 text-sm ${tab === t ? 'border-primary text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground'}`}>{t}</button>)}
      </div>

      {tab === 'Resumo' && (
        <div className="grid gap-4 lg:grid-cols-3">
          <div className="space-y-4 lg:col-span-2">
            <Card>
              <h2 className="mb-3 font-semibold">Dados da empresa</h2>
              <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
                {([['Razão social', c.name], ['Nome fantasia', c.tradeName], ['CNPJ', c.cnpj], ['Segmento', c.segment], ['CNAE', c.cnae && `${c.cnae} ${c.cnaeDescription ?? ''}`], ['Porte', c.size], ['Funcionários', c.employees], ['Abertura', c.openedAt && dateBR(c.openedAt)], ['Situação cadastral', c.registrationStatus]] as [string, any][]).map(([k, v]) => (
                  <div key={k}><dt className="text-xs text-muted-foreground">{k}</dt><dd>{v || <span className="text-muted-foreground">não informado</span>}</dd></div>
                ))}
                <div className="sm:col-span-2"><dt className="text-xs text-muted-foreground">Endereço</dt><dd className="flex gap-1"><MapPin className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />{addr || <span className="text-muted-foreground">não informado</span>}</dd></div>
                <div><dt className="text-xs text-muted-foreground">Telefone</dt><dd className="flex items-center gap-1">{c.phone ? <><Phone className="h-3.5 w-3.5" aria-hidden />{c.phone}</> : <span className="text-muted-foreground">não informado</span>}</dd></div>
                <div><dt className="text-xs text-muted-foreground">E-mail</dt><dd className="flex items-center gap-1">{c.email ? <><Mail className="h-3.5 w-3.5" aria-hidden />{c.email}</> : <span className="text-muted-foreground">não informado</span>}</dd></div>
                <div><dt className="text-xs text-muted-foreground">Site</dt><dd>{c.website ?? <span className="text-muted-foreground">{c.websiteStatus === 'NOT_IDENTIFIED' ? 'não identificado' : 'não verificado'}</span>}</dd></div>
                <div><dt className="text-xs text-muted-foreground">Redes sociais</dt><dd>{Object.keys(c.social ?? {}).length ? Object.entries(c.social).map(([k, v]) => <span key={k} className="mr-2">{k}: {v}</span>) : <span className="text-muted-foreground">não informado</span>}</dd></div>
              </dl>
              <p className="mt-4 border-t border-border pt-3 text-xs text-muted-foreground">Fonte: <strong>{c.source}</strong>{c.sourceLicense && ` · licença ${c.sourceLicense}`} · coletado em {dateBR(c.fetchedAt)}{c.sourceUrl && <> · <a className="text-neural-blue underline" href={c.sourceUrl} target="_blank" rel="noreferrer">origem</a></>}</p>
            </Card>

            <Card>
              <h2 className="mb-1 font-semibold">Necessidades evidenciadas</h2>
              <p className="mb-3 text-xs text-muted-foreground">Sinais detectados nos dados são <em>hipóteses</em> (50% do peso). Confirme com a empresa para contar 100%.</p>
              {sb?.needs.length ? (
                <ul className="space-y-2">
                  {sb.needs.map((n) => (
                    <li key={n.key} className="flex items-center justify-between gap-3 rounded-md border border-border px-3 py-2 text-sm">
                      <span>{NEED_LABEL[n.key] ?? n.label} {n.confirmed ? <Badge tone="success">Confirmada</Badge> : <Badge tone="warning">Hipótese</Badge>}</span>
                      {can('leads:write') && <Button size="sm" variant="ghost" onClick={() => needs.mutate(n.confirmed ? l.confirmedNeeds.filter((x) => x !== n.key) : [...l.confirmedNeeds, n.key])}>{n.confirmed ? 'Desmarcar' : 'Confirmar'}</Button>}
                    </li>
                  ))}
                </ul>
              ) : <p className="text-sm text-muted-foreground">Nenhuma necessidade detectada com os dados atuais.</p>}
            </Card>

            <div className="grid gap-4 md:grid-cols-2">
              <Card><h2 className="mb-2 font-semibold">Oportunidades</h2>
                {l.opportunities.length === 0 ? <p className="text-sm text-muted-foreground">Nenhuma oportunidade.</p> : <ul className="space-y-2 text-sm">{l.opportunities.map((o) => <li key={o.id} className="flex justify-between gap-2"><Link className="text-neural-blue hover:underline" href="/oportunidades">{o.title}</Link><span className="text-muted-foreground">{STAGE_LABEL[o.stage]} · {money(o.valueCents)}</span></li>)}</ul>}</Card>
              <Card><h2 className="mb-2 font-semibold">Reuniões</h2>
                {l.meetings.length === 0 ? <p className="text-sm text-muted-foreground">Nenhuma reunião.</p> : <ul className="space-y-2 text-sm">{l.meetings.map((m) => <li key={m.id} className="flex justify-between gap-2"><span>{m.title}</span><span className="text-muted-foreground">{dateTimeBR(m.startsAt)}</span></li>)}</ul>}</Card>
            </div>
          </div>

          <div className="space-y-4">
            <Card data-testid="score-card">
              <h2 className="mb-1 font-semibold">Lead Score</h2>
              <p className="mb-3 text-xs text-muted-foreground">Mede a aderência comercial ao seu público-alvo. <strong>Não é probabilidade de venda.</strong></p>
              {!sb ? <p className="text-sm text-muted-foreground">Sem score calculado.</p> : (
                <>
                  <ul className="space-y-3">
                    {sb.factors.map((f) => (
                      <li key={f.key} className="text-sm">
                        <div className="flex justify-between"><span>{f.label}</span><span className="tabular-nums text-muted-foreground">{Math.round(f.points * 10) / 10}/{f.max}</span></div>
                        <div className="mt-1 h-1.5 rounded-full bg-surface-2"><div className="h-full rounded-full bg-gradient-to-r from-neural-violet to-neural-cyan" style={{ width: `${f.max ? (f.points / f.max) * 100 : 0}%` }} /></div>
                        {f.positives.map((p) => <p key={p} className="mt-1 flex gap-1 text-xs text-neural-success"><Check className="mt-0.5 h-3 w-3 shrink-0" aria-hidden />{p}</p>)}
                        {f.missing.map((p) => <p key={p} className="mt-1 flex gap-1 text-xs text-muted-foreground"><X className="mt-0.5 h-3 w-3 shrink-0" aria-hidden />{p}</p>)}
                      </li>
                    ))}
                  </ul>
                  <div className="mt-4 border-t border-border pt-3 text-xs text-muted-foreground">
                    <p className="mb-1 font-medium text-foreground">Legenda</p>
                    {Object.entries(BAND).map(([k, v]) => <p key={k}><Badge className={`${v.cls} mr-1`}>{k === 'MAX_PRIORITY' ? '90–100' : k === 'HIGH' ? '75–89' : k === 'MEDIUM' ? '60–74' : k === 'LOW' ? '40–59' : '0–39'}</Badge>{v.label}</p>)}
                    <p className="mt-2">Dado ausente nunca gera pontos. Calculado em {dateTimeBR(l.scoredAt)}.</p>
                  </div>
                  {l.scoreHistory.length > 1 && (
                    <details className="mt-3 text-xs"><summary className="cursor-pointer text-neural-blue">Histórico do score</summary>
                      <ul className="mt-2 space-y-1">{l.scoreHistory.map((h) => <li key={h.id} className="flex justify-between gap-2 text-muted-foreground"><span>{dateTimeBR(h.createdAt)} — {h.reason ?? 'recalculado'}</span><strong className="text-foreground">{h.score}</strong></li>)}</ul></details>
                  )}
                </>
              )}
            </Card>
            <Card>
              <h2 className="mb-2 font-semibold">Status</h2>
              <Select aria-label="Alterar status" disabled={l.blocked || !can('leads:write')} value={l.status} onChange={(e) => status.mutate(e.target.value)}>
                {['NEW', 'IN_ANALYSIS', 'QUALIFIED', 'CONTACTED', 'IN_PROGRESS', 'DISQUALIFIED', ...(l.blocked ? ['BLOCKED'] : [])].map((s) => <option key={s} value={s}>{LEAD_STATUS[s]}</option>)}
              </Select>
              <p className="mt-3 text-xs text-muted-foreground">Último contato: {dateBR(l.lastContactAt)}</p>
              {l.lists.length > 0 && <p className="mt-2 text-xs text-muted-foreground">Listas: {l.lists.map((x) => x.name).join(', ')}</p>}
            </Card>
          </div>
        </div>
      )}

      {tab === 'Contatos' && <ContactsTab lead={l} can={can('leads:write')} onAdd={() => setModal('contact')} onChange={refresh} />}
      {tab === 'IA e abordagens' && <AiTab lead={l} can={can('ai:use')} analyze={analyze} onChange={refresh} />}
      {tab === 'Atividades' && (
        <Card>
          <div className="section-header"><h2 className="font-semibold">Histórico de atividades</h2>{can('activities:write') && !l.blocked && <Button size="sm" onClick={() => setModal('log')}>Registrar contato realizado</Button>}</div>
          {l.activities.length === 0 ? <Empty title="Nenhuma atividade registrada" /> : (
            <ol className="space-y-3">{l.activities.map((a) => (
              <li key={a.id} className="flex gap-3 text-sm"><span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-neural-violet" aria-hidden /><div><p>{a.content}</p><p className="text-xs text-muted-foreground">{dateTimeBR(a.createdAt)} · {a.type}{a.outcome ? ` · ${OUTCOME[a.outcome] ?? a.outcome}` : ''}</p></div></li>
            ))}</ol>
          )}
        </Card>
      )}

      <ContactModal open={modal === 'contact'} onClose={() => setModal(null)} leadId={id} onDone={refresh} />
      <LogModal open={modal === 'log'} onClose={() => setModal(null)} leadId={id} onDone={refresh} />
      <OppModal open={modal === 'opp'} onClose={() => setModal(null)} lead={l} onDone={refresh} />
      <EditModal open={modal === 'edit'} onClose={() => setModal(null)} lead={l} onDone={refresh} />
      <BlockModal open={modal === 'block'} onClose={() => setModal(null)} leadId={id} onDone={refresh} />
    </>
  );
}

function ContactsTab({ lead, can, onAdd, onChange }: { lead: Lead; can: boolean; onAdd: () => void; onChange: () => void }) {
  const toast = useToast();
  const del = useMutation({ mutationFn: (cid: string) => api(`/contacts/${cid}`, { method: 'DELETE' }), onSuccess: () => { toast.ok('Contato removido.'); onChange(); }, onError: toast.err });
  return (
    <Card>
      <div className="section-header"><h2 className="font-semibold">Contatos e decisores</h2>{can && <Button size="sm" onClick={onAdd}><Plus className="h-4 w-4" />Adicionar contato</Button>}</div>
      {lead.contacts.length === 0 ? <Empty title="Nenhum contato cadastrado" hint="Adicione decisores manualmente. Nenhum contato é inventado pela plataforma." /> : (
        <ul className="divide-y divide-border">{lead.contacts.map((c) => (
          <li key={c.id} className="flex items-start justify-between gap-3 py-3 text-sm">
            <div><p className="font-medium">{c.name} {c.isDecisionMaker && <Badge tone="primary">Decisor</Badge>}</p><p className="text-xs text-muted-foreground">{c.role ?? 'cargo não informado'} · fonte: {c.source}</p><p className="text-xs">{c.phone ?? 'sem telefone'} · {c.email ?? 'sem e-mail'}</p></div>
            {can && <button aria-label={`Remover ${c.name}`} onClick={() => del.mutate(c.id)} className="rounded p-1.5 text-muted-foreground hover:bg-surface-2 hover:text-destructive"><Trash2 className="h-4 w-4" /></button>}
          </li>
        ))}</ul>
      )}
    </Card>
  );
}

function AiTab({ lead, can, analyze, onChange }: { lead: Lead; can: boolean; analyze: any; onChange: () => void }) {
  const toast = useToast();
  const [kind, setKind] = useState('FIRST_CONTACT');
  const [tone, setTone] = useState('CONSULTIVE');
  const gen = useMutation({ mutationFn: () => api(`/leads/${lead.id}/approaches`, { body: { kind, tone } }), onSuccess: () => { toast.ok('Rascunho gerado. Revise antes de usar.'); onChange(); }, onError: toast.err });
  const review = useMutation({ mutationFn: (v: { id: string; status: 'APPROVED' | 'REJECTED' }) => api(`/approaches/${v.id}`, { method: 'PATCH', body: { status: v.status } }), onSuccess: () => { toast.ok('Revisão registrada.'); onChange(); }, onError: toast.err });
  const a = lead.analysis?.content;
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card>
        <div className="section-header"><h2 className="font-semibold">Análise comercial</h2>{can && !lead.blocked && <Button size="sm" loading={analyze.isPending} onClick={() => analyze.mutate()}><Sparkles className="h-4 w-4" />{a ? 'Gerar nova análise' : 'Gerar análise'}</Button>}</div>
        {!a ? <Empty title="Nenhuma análise gerada" hint="A análise usa apenas os dados cadastrados e indica o que ainda precisa ser confirmado." /> : (
          <div className="space-y-3 text-sm">
            <div className="flex flex-wrap gap-2 text-xs"><Badge tone="muted">Motor: {lead.analysis!.engine}{a.model ? ` (${a.model})` : ''}</Badge><Badge tone={a.confidence === 'ALTA' ? 'success' : a.confidence === 'MEDIA' ? 'warning' : 'danger'}>Confiança {a.confidence}</Badge><span className="text-muted-foreground">{dateTimeBR(lead.analysis!.createdAt)}</span></div>
            {a.status === 'INSUFFICIENT_DATA' && <div role="alert" className="rounded-md border border-neural-warning/40 bg-neural-warning/10 p-3">Dados insuficientes para uma análise confiável. {a.nextAction}</div>}
            {a.summary && <div><p className="text-xs font-medium text-muted-foreground">Resumo</p><p>{a.summary}</p></div>}
            {a.hypotheses?.length > 0 && <div><p className="text-xs font-medium text-muted-foreground">Hipóteses (a confirmar)</p><ul className="list-disc space-y-1 pl-5">{a.hypotheses.map((h: any, i: number) => <li key={i}>{h.text}{h.evidence?.length ? <span className="text-xs text-muted-foreground"> — evidência: {h.evidence.join(', ')}</span> : null}</li>)}</ul></div>}
            {a.recommendations?.length > 0 && <div><p className="text-xs font-medium text-muted-foreground">Produtos recomendados (regras do portfólio)</p><ul className="space-y-1">{a.recommendations.map((r: any) => <li key={r.productId ?? r.productName} className="rounded border border-border px-2 py-1.5"><strong>{r.productName}</strong><span className="block text-xs text-muted-foreground">Base: {Array.isArray(r.basis) ? r.basis.join('; ') : r.basis}</span></li>)}</ul></div>}
            {a.needsToConfirm?.length > 0 && <div><p className="text-xs font-medium text-muted-foreground">Confirmar com a empresa</p><ul className="list-disc pl-5">{a.needsToConfirm.map((n: string) => <li key={n}>{n}</li>)}</ul></div>}
            {a.nextAction && a.status !== 'INSUFFICIENT_DATA' && <div><p className="text-xs font-medium text-muted-foreground">Próxima ação sugerida</p><p>{a.nextAction}</p></div>}
          </div>
        )}
      </Card>
      <Card>
        <h2 className="mb-1 font-semibold">Abordagens (rascunhos)</h2>
        <p className="mb-3 text-xs text-muted-foreground">A plataforma <strong>nunca envia mensagens</strong>. Todo texto é rascunho e exige aprovação humana.</p>
        {can && !lead.blocked && (
          <div className="mb-4 grid grid-cols-2 gap-2">
            <Select aria-label="Tipo" value={kind} onChange={(e) => setKind(e.target.value)}>{Object.entries(KIND).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select>
            <Select aria-label="Tom" value={tone} onChange={(e) => setTone(e.target.value)}>{Object.entries(TONE).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select>
            <Button className="col-span-2" variant="ghost" loading={gen.isPending} onClick={() => gen.mutate()}><Sparkles className="h-4 w-4" />Gerar rascunho</Button>
          </div>
        )}
        {lead.approaches.length === 0 ? <p className="text-sm text-muted-foreground">Nenhum rascunho ainda.</p> : (
          <ul className="space-y-3">{lead.approaches.map((p) => (
            <li key={p.id} className="rounded-md border border-border p-3 text-sm">
              <div className="mb-2 flex flex-wrap items-center gap-2 text-xs"><Badge tone="muted">{KIND[p.kind]} · {TONE[p.tone]}</Badge><Badge tone={p.status === 'APPROVED' ? 'success' : p.status === 'REJECTED' ? 'danger' : 'warning'}>{p.status === 'APPROVED' ? 'Aprovado' : p.status === 'REJECTED' ? 'Rejeitado' : 'Rascunho'}</Badge></div>
              <p className="whitespace-pre-wrap">{p.content}</p>
              {p.status === 'DRAFT' && can && <div className="mt-2 flex gap-2"><Button size="sm" onClick={() => review.mutate({ id: p.id, status: 'APPROVED' })}><CheckCircle2 className="h-4 w-4" />Aprovar</Button><Button size="sm" variant="ghost" onClick={() => review.mutate({ id: p.id, status: 'REJECTED' })}>Rejeitar</Button></div>}
            </li>
          ))}</ul>
        )}
      </Card>
    </div>
  );
}

function useDone(onClose: () => void, onDone: () => void, msg: string) {
  const toast = useToast();
  return { onSuccess: () => { toast.ok(msg); onDone(); onClose(); }, onError: toast.err };
}

function ContactModal({ open, onClose, leadId, onDone }: { open: boolean; onClose: () => void; leadId: string; onDone: () => void }) {
  const [v, setV] = useState({ name: '', role: '', phone: '', email: '', isDecisionMaker: false });
  const m = useMutation({ mutationFn: () => api(`/leads/${leadId}/contacts`, { body: Object.fromEntries(Object.entries(v).filter(([, x]) => x !== '')) }), ...useDone(onClose, () => { setV({ name: '', role: '', phone: '', email: '', isDecisionMaker: false }); onDone(); }, 'Contato adicionado.') });
  return (
    <Modal open={open} onClose={onClose} title="Adicionar contato">
      <form onSubmit={(e) => { e.preventDefault(); m.mutate(); }} className="space-y-3">
        <Field label="Nome *" htmlFor="cn"><Input id="cn" required minLength={2} value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} /></Field>
        <Field label="Cargo" htmlFor="cr"><Input id="cr" value={v.role} onChange={(e) => setV({ ...v, role: e.target.value })} /></Field>
        <div className="grid grid-cols-2 gap-3"><Field label="Telefone" htmlFor="cp"><Input id="cp" value={v.phone} onChange={(e) => setV({ ...v, phone: e.target.value })} /></Field><Field label="E-mail" htmlFor="ce"><Input id="ce" type="email" value={v.email} onChange={(e) => setV({ ...v, email: e.target.value })} /></Field></div>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={v.isDecisionMaker} onChange={(e) => setV({ ...v, isDecisionMaker: e.target.checked })} />É decisor</label>
        <div className="flex justify-end gap-2"><Button type="button" variant="ghost" onClick={onClose}>Cancelar</Button><Button type="submit" loading={m.isPending}>Salvar</Button></div>
      </form>
    </Modal>
  );
}

function LogModal({ open, onClose, leadId, onDone }: { open: boolean; onClose: () => void; leadId: string; onDone: () => void }) {
  const [v, setV] = useState({ channel: 'WHATSAPP', content: '', outcome: 'NO_ANSWER' });
  const m = useMutation({ mutationFn: () => api(`/leads/${leadId}/contact-log`, { body: v }), ...useDone(onClose, () => { setV({ channel: 'WHATSAPP', content: '', outcome: 'NO_ANSWER' }); onDone(); }, 'Contato registrado.') });
  return (
    <Modal open={open} onClose={onClose} title="Registrar contato realizado">
      <form onSubmit={(e) => { e.preventDefault(); m.mutate(); }} className="space-y-3">
        <p className="text-xs text-muted-foreground">Este registro documenta um contato que <strong>você mesmo realizou</strong>. A plataforma não envia mensagens.</p>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Canal" htmlFor="ch"><Select id="ch" value={v.channel} onChange={(e) => setV({ ...v, channel: e.target.value })}><option value="WHATSAPP">WhatsApp</option><option value="CALL">Ligação</option><option value="EMAIL">E-mail</option><option value="MEETING">Reunião</option><option value="OTHER">Outro</option></Select></Field>
          <Field label="Resultado" htmlFor="oc"><Select id="oc" value={v.outcome} onChange={(e) => setV({ ...v, outcome: e.target.value })}>{Object.entries(OUTCOME).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</Select></Field>
        </div>
        <Field label="O que aconteceu *" htmlFor="ct"><Textarea id="ct" required value={v.content} onChange={(e) => setV({ ...v, content: e.target.value })} /></Field>
        <div className="flex justify-end gap-2"><Button type="button" variant="ghost" onClick={onClose}>Cancelar</Button><Button type="submit" loading={m.isPending}>Registrar</Button></div>
      </form>
    </Modal>
  );
}

function OppModal({ open, onClose, lead, onDone }: { open: boolean; onClose: () => void; lead: Lead; onDone: () => void }) {
  const products = useQuery<{ id: string; name: string }[]>({ queryKey: ['products'], queryFn: () => api('/products'), enabled: open });
  const [v, setV] = useState({ title: '', productId: '', value: '' });
  const m = useMutation({
    mutationFn: () => api('/opportunities', { body: { leadId: lead.id, title: v.title, ...(v.productId ? { productId: v.productId } : {}), valueCents: Math.round(Number(v.value.replace(/\./g, '').replace(',', '.') || 0) * 100) } }),
    ...useDone(onClose, () => { setV({ title: '', productId: '', value: '' }); onDone(); }, 'Oportunidade criada no funil.'),
  });
  return (
    <Modal open={open} onClose={onClose} title="Criar oportunidade">
      <form onSubmit={(e) => { e.preventDefault(); m.mutate(); }} className="space-y-3">
        <Field label="Título *" htmlFor="ot"><Input id="ot" required minLength={2} value={v.title} onChange={(e) => setV({ ...v, title: e.target.value })} placeholder={`Ex.: ${lead.company.name} — automação`} /></Field>
        <Field label="Produto" htmlFor="op"><Select id="op" value={v.productId} onChange={(e) => setV({ ...v, productId: e.target.value })}><option value="">Selecionar…</option>{products.data?.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select></Field>
        <Field label="Valor potencial (R$)" htmlFor="ov" hint="Informe apenas valores reais da proposta. Em branco = R$ 0,00."><Input id="ov" inputMode="decimal" value={v.value} onChange={(e) => setV({ ...v, value: e.target.value })} placeholder="0,00" /></Field>
        <div className="flex justify-end gap-2"><Button type="button" variant="ghost" onClick={onClose}>Cancelar</Button><Button type="submit" loading={m.isPending}>Criar</Button></div>
      </form>
    </Modal>
  );
}

function EditModal({ open, onClose, lead, onDone }: { open: boolean; onClose: () => void; lead: Lead; onDone: () => void }) {
  const c = lead.company;
  const [v, setV] = useState({ name: c.name, segment: c.segment ?? '', city: c.city ?? '', state: c.state ?? '', size: c.size ?? '', phone: c.phone ?? '', email: c.email ?? '', website: c.website ?? '', nextAction: lead.nextAction ?? '' });
  const m = useMutation({ mutationFn: () => api(`/leads/${lead.id}`, { method: 'PATCH', body: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, x === '' && k !== 'name' ? null : x])) }), ...useDone(onClose, onDone, 'Dados atualizados e score recalculado.') });
  const set = (k: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setV({ ...v, [k]: e.target.value });
  return (
    <Modal open={open} onClose={onClose} title="Editar dados do lead" wide>
      <form onSubmit={(e) => { e.preventDefault(); m.mutate(); }} className="grid gap-3 sm:grid-cols-2">
        <div className="sm:col-span-2"><Field label="Nome da empresa" htmlFor="en"><Input id="en" required value={v.name} onChange={set('name')} /></Field></div>
        <Field label="Segmento" htmlFor="es"><Input id="es" value={v.segment} onChange={set('segment')} /></Field>
        <Field label="Porte" htmlFor="ez"><Select id="ez" value={v.size} onChange={set('size')}><option value="">Não informado</option><option>MEI</option><option>ME</option><option>EPP</option><option>MEDIO</option><option>GRANDE</option></Select></Field>
        <Field label="Cidade" htmlFor="ec"><Input id="ec" value={v.city} onChange={set('city')} /></Field>
        <Field label="UF" htmlFor="eu"><Input id="eu" maxLength={2} value={v.state} onChange={set('state')} /></Field>
        <Field label="Telefone" htmlFor="ep"><Input id="ep" value={v.phone} onChange={set('phone')} /></Field>
        <Field label="E-mail" htmlFor="ee"><Input id="ee" value={v.email} onChange={set('email')} /></Field>
        <div className="sm:col-span-2"><Field label="Site" htmlFor="ew"><Input id="ew" value={v.website} onChange={set('website')} /></Field></div>
        <div className="sm:col-span-2"><Field label="Próxima ação" htmlFor="ea"><Input id="ea" value={v.nextAction} onChange={set('nextAction')} /></Field></div>
        <div className="flex justify-end gap-2 sm:col-span-2"><Button type="button" variant="ghost" onClick={onClose}>Cancelar</Button><Button type="submit" loading={m.isPending}>Salvar</Button></div>
      </form>
    </Modal>
  );
}

function BlockModal({ open, onClose, leadId, onDone }: { open: boolean; onClose: () => void; leadId: string; onDone: () => void }) {
  const [reason, setReason] = useState('');
  const m = useMutation({ mutationFn: () => api(`/leads/${leadId}/block`, { body: { reason: reason || undefined } }), ...useDone(onClose, onDone, 'Contato bloqueado e adicionado à lista de supressão.') });
  return (
    <Modal open={open} onClose={onClose} title="Bloquear contato">
      <form onSubmit={(e) => { e.preventDefault(); m.mutate(); }} className="space-y-3">
        <p className="text-sm text-muted-foreground">Telefone, e-mail, CNPJ e domínio deste lead entram na <strong>lista de supressão</strong>. Não será mais possível abordá-lo, incluí-lo em campanhas ou importá-lo novamente. Use para pedidos de descadastro (LGPD).</p>
        <Field label="Motivo (opcional)" htmlFor="br"><Input id="br" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Ex.: pediu para não ser contatado" /></Field>
        <div className="flex justify-end gap-2"><Button type="button" variant="ghost" onClick={onClose}>Cancelar</Button><Button type="submit" variant="danger" loading={m.isPending}>Bloquear</Button></div>
      </form>
    </Modal>
  );
}
