'use client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Copy, Download, Plus, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { useCan, useToast } from '@/components/providers';
import { Button, Card, Empty, ErrorState, Field, Input, Modal, PageHeader, Spinner } from '@/components/ui';
import { api } from '@/lib/api';
import { dateBR } from '@/lib/format';

type L = { id: string; name: string; description?: string; createdAt: string; count: number };

export default function ListasPage() {
  const can = useCan();
  const toast = useToast();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [v, setV] = useState({ name: '', description: '' });
  const q = useQuery<L[]>({ queryKey: ['lists'], queryFn: () => api('/lists') });
  const inv = () => qc.invalidateQueries({ queryKey: ['lists'] });
  const create = useMutation({ mutationFn: () => api('/lists', { body: { name: v.name, description: v.description || undefined } }), onSuccess: () => { toast.ok('Lista criada.'); setOpen(false); setV({ name: '', description: '' }); inv(); }, onError: toast.err });
  const clone = useMutation({ mutationFn: (id: string) => api(`/lists/${id}/clone`, { method: 'POST' }), onSuccess: () => { toast.ok('Lista duplicada.'); inv(); }, onError: toast.err });
  const del = useMutation({ mutationFn: (id: string) => api(`/lists/${id}`, { method: 'DELETE' }), onSuccess: () => { toast.ok('Lista excluída (os leads continuam cadastrados).'); inv(); }, onError: toast.err });

  return (
    <>
      <PageHeader title="Listas" subtitle="Organize leads em listas de trabalho para campanhas e exportações. Excluir uma lista não exclui os leads."
        actions={can('lists:write') && <Button onClick={() => setOpen(true)}><Plus className="h-4 w-4" />Nova lista</Button>} />
      {q.isLoading && <Spinner />}
      {q.error && <ErrorState error={q.error} onRetry={() => q.refetch()} />}
      {q.data?.length === 0 && <Card><Empty title="Nenhuma lista criada" hint="Crie uma lista e adicione leads a partir de “Meus leads”." /></Card>}
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {q.data?.map((l) => (
          <Card key={l.id}>
            <Link href={`/listas/${l.id}`} className="block"><h2 className="truncate font-semibold hover:text-neural-violet">{l.name}</h2></Link>
            <p className="mt-1 line-clamp-2 min-h-[2.5rem] text-sm text-muted-foreground">{l.description || 'Sem descrição'}</p>
            <p className="mt-2 text-xs text-muted-foreground">{l.count} lead(s) · criada em {dateBR(l.createdAt)}</p>
            <div className="mt-3 flex flex-wrap gap-2">
              <Link href={`/listas/${l.id}`} className="btn-ghost rounded-md px-3 py-1.5 text-xs">Abrir</Link>
              {can('export') && <a className="btn-ghost inline-flex items-center gap-1 rounded-md px-3 py-1.5 text-xs" href={`/api/v1/export/leads?listId=${l.id}&format=csv`}><Download className="h-3 w-3" />CSV</a>}
              {can('lists:write') && <Button size="sm" variant="ghost" onClick={() => clone.mutate(l.id)}><Copy className="h-3 w-3" />Duplicar</Button>}
              {can('lists:write') && <Button size="sm" variant="danger" aria-label={`Excluir ${l.name}`} onClick={() => { if (confirm(`Excluir a lista “${l.name}”? Os leads não serão excluídos.`)) del.mutate(l.id); }}><Trash2 className="h-3 w-3" /></Button>}
            </div>
          </Card>
        ))}
      </div>
      <Modal open={open} onClose={() => setOpen(false)} title="Nova lista">
        <form onSubmit={(e) => { e.preventDefault(); create.mutate(); }} className="space-y-3">
          <Field label="Nome *" htmlFor="ln"><Input id="ln" required minLength={2} value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} /></Field>
          <Field label="Descrição" htmlFor="ld"><Input id="ld" value={v.description} onChange={(e) => setV({ ...v, description: e.target.value })} /></Field>
          <div className="flex justify-end gap-2"><Button type="button" variant="ghost" onClick={() => setOpen(false)}>Cancelar</Button><Button type="submit" loading={create.isPending}>Criar</Button></div>
        </form>
      </Modal>
    </>
  );
}
