'use client';
import { useQuery } from '@tanstack/react-query';
import { Badge, Card, ErrorState, PageHeader, Spinner } from '@/components/ui';
import { api } from '@/lib/api';

type Src = { id: string; name: string; status: string; kind: string; cost: string; note: string };
type Int = {
  ai: { provider: string; model: string; available: boolean };
  providers: { id: string; name: string; configured: boolean; note: string }[];
  calendar: { id: string; name: string; status: string; note: string }[];
  email: { id: string; name: string; status: string; note: string };
};

export default function IntegracoesPage() {
  const q = useQuery<Int>({ queryKey: ['integrations'], queryFn: () => api('/integrations') });
  const sources = useQuery<Src[]>({ queryKey: ['sources'], queryFn: () => api('/discovery/sources') });
  const st = (s: string) => (s === 'ACTIVE' ? <Badge tone="success">Ativa</Badge> : <Badge tone="warning">Bloqueada — pendência</Badge>);
  return (
    <>
      <PageHeader title="Integrações" subtitle="Estado real de cada integração. Nada é exibido como “conectado” sem validação: o que depende de credencial ou contratação fica explicitamente bloqueado." />
      {q.isLoading && <Spinner />}
      {q.error && <ErrorState error={q.error} onRetry={() => q.refetch()} />}
      {q.data && (
        <div className="space-y-6">
          <section aria-labelledby="h-ia"><h2 id="h-ia" className="mb-3 text-lg font-semibold">Inteligência artificial</h2>
            <Card className="mb-3 flex flex-wrap items-center gap-3"><span className="text-sm">Provedor ativo: <strong>{q.data.ai.provider}</strong> · modelo <strong>{q.data.ai.model || '—'}</strong></span>{q.data.ai.available ? <Badge tone="success">Disponível</Badge> : <Badge tone="danger">Indisponível</Badge>}</Card>
            <div className="grid gap-3 md:grid-cols-2">{q.data.providers.map((p) => <Card key={p.id}><div className="flex items-center justify-between gap-2"><h3 className="font-medium">{p.name}</h3>{p.configured ? <Badge tone="success">Configurado</Badge> : <Badge tone="muted">Sem credencial</Badge>}</div><p className="mt-1 text-xs text-muted-foreground">{p.note}</p></Card>)}</div></section>
          <section aria-labelledby="h-src"><h2 id="h-src" className="mb-3 text-lg font-semibold">Fontes de dados</h2>
            <div className="grid gap-3 md:grid-cols-2">{sources.data?.map((s) => <Card key={s.id}><div className="flex items-center justify-between gap-2"><h3 className="font-medium">{s.name}</h3>{st(s.status)}</div><p className="mt-1 text-xs text-muted-foreground">{s.kind} · {s.cost}</p><p className="mt-1 text-xs text-muted-foreground">{s.note}</p></Card>)}</div></section>
          <section aria-labelledby="h-cal"><h2 id="h-cal" className="mb-3 text-lg font-semibold">Agenda e e-mail</h2>
            <div className="grid gap-3 md:grid-cols-2">{[...q.data.calendar, q.data.email].map((c) => <Card key={c.id}><div className="flex items-center justify-between gap-2"><h3 className="font-medium">{c.name}</h3>{st(c.status)}</div><p className="mt-1 text-xs text-muted-foreground">{c.note}</p></Card>)}</div></section>
        </div>
      )}
    </>
  );
}
