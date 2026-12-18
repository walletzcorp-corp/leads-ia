'use client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Circle } from 'lucide-react';
import Link from 'next/link';
import { useToast } from '@/components/providers';
import { Button, Card, PageHeader } from '@/components/ui';
import { api } from '@/lib/api';

export default function PrimeirosPassos() {
  const toast = useToast();
  const qc = useQueryClient();
  const t = useQuery<any>({ queryKey: ['tenant'], queryFn: () => api('/tenant') });
  const products = useQuery<any[]>({ queryKey: ['products'], queryFn: () => api('/products') });
  const leads = useQuery<{ total: number }>({ queryKey: ['leads', 'count'], queryFn: () => api('/leads?pageSize=1') });
  const done = useMutation({ mutationFn: () => api('/tenant', { method: 'PATCH', body: { onboarded: true } }), onSuccess: () => { qc.invalidateQueries({ queryKey: ['me'] }); toast.ok('Configuração inicial concluída.'); }, onError: toast.err });
  const icpOk = !!t.data && ((t.data.icp?.segments?.length ?? 0) > 0 || (t.data.icp?.cnaePrefixes?.length ?? 0) > 0);
  const steps = [
    { ok: icpOk, title: 'Defina seu público-alvo (ICP)', hint: 'Sem ICP o score não pontua segmento, região e porte.', href: '/configuracoes', cta: 'Configurar ICP' },
    { ok: (products.data?.length ?? 0) > 0, title: 'Cadastre seu portfólio de produtos', hint: 'Permite recomendações rastreáveis de produto por lead.', href: '/configuracoes', cta: 'Cadastrar produtos' },
    { ok: (leads.data?.total ?? 0) > 0, title: 'Traga seus primeiros leads', hint: 'Descubra empresas em fontes abertas ou importe uma planilha.', href: '/empresas', cta: 'Encontrar empresas' },
  ];
  return (
    <>
      <PageHeader title="Primeiros passos" subtitle="Três etapas para começar a prospectar com dados reais." />
      <div className="max-w-2xl space-y-3">
        {steps.map((s) => (
          <Card key={s.title} className="flex items-start gap-3">
            {s.ok ? <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-neural-success" aria-label="Concluído" /> : <Circle className="mt-0.5 h-5 w-5 shrink-0 text-muted-foreground" aria-label="Pendente" />}
            <div className="flex-1"><h2 className="font-medium">{s.title}</h2><p className="text-sm text-muted-foreground">{s.hint}</p></div>
            <Link href={s.href} className="btn-ghost shrink-0 rounded-md px-3 py-1.5 text-sm">{s.cta}</Link>
          </Card>
        ))}
        <div className="flex gap-2 pt-2"><Button loading={done.isPending} onClick={() => done.mutate()}>Concluir configuração</Button><Link href="/" className="btn-ghost rounded-md px-4 py-2 text-sm">Ir para o painel</Link></div>
      </div>
    </>
  );
}
