'use client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { useState } from 'react';
import { useCan, useMe, useToast } from '@/components/providers';
import { Badge, Button, Card, Empty, ErrorState, Field, Input, Modal, PageHeader, Select, Spinner, Table } from '@/components/ui';
import { api } from '@/lib/api';
import { dateBR, ROLE_LABEL } from '@/lib/format';

type U = { id: string; name: string; email: string; role: string; active: boolean; lastLoginAt?: string };
type Client = { id: string; name: string; slug: string; active: boolean; createdAt: string; _count: { users: number } };
const ROLES = ['COMPANY_ADMIN', 'SALES_MANAGER', 'SDR', 'CLOSER', 'ANALYST', 'AGENCY_CLIENT'];

export default function EquipesPage() {
  const can = useCan();
  const me = useMe().data;
  const toast = useToast();
  const qc = useQueryClient();
  const [modal, setModal] = useState<null | 'user' | 'client'>(null);
  const users = useQuery<U[]>({ queryKey: ['users'], queryFn: () => api('/users'), enabled: can('users:write') });
  const clients = useQuery<Client[]>({ queryKey: ['clients'], queryFn: () => api('/agency/clients'), enabled: can('settings:write') && me?.tenant.kind === 'OWN' });
  const patch = useMutation({ mutationFn: (v: { id: string; body: object }) => api(`/users/${v.id}`, { method: 'PATCH', body: v.body }), onSuccess: () => { toast.ok('Usuário atualizado.'); qc.invalidateQueries({ queryKey: ['users'] }); }, onError: toast.err });

  return (
    <>
      <PageHeader title="Empresas e equipes" subtitle="Usuários, papéis e, para a operadora da agência, as empresas contratantes — cada uma com dados totalmente isolados."
        actions={can('users:write') && <Button onClick={() => setModal('user')}><Plus className="h-4 w-4" />Novo usuário</Button>} />
      <Card className="mb-6">
        <h2 className="mb-3 font-semibold">Equipe</h2>
        {!can('users:write') && <p className="text-sm text-muted-foreground">Seu perfil não tem permissão para gerenciar usuários.</p>}
        {users.isLoading && <Spinner />}
        {users.error && <ErrorState error={users.error} onRetry={() => users.refetch()} />}
        {users.data?.length === 0 && <Empty title="Nenhum usuário" />}
        {users.data && users.data.length > 0 && (
          <Table>
            <thead><tr><th>Nome</th><th>E-mail</th><th>Papel</th><th>Status</th><th>Último acesso</th></tr></thead>
            <tbody>{users.data.map((u) => (
              <tr key={u.id}>
                <td className="font-medium text-foreground">{u.name}{u.id === me?.user.id && <span className="ml-1 text-xs text-muted-foreground">(você)</span>}</td>
                <td>{u.email}</td>
                <td><Select aria-label={`Papel de ${u.name}`} className="!w-44 !py-1" disabled={u.id === me?.user.id} value={u.role} onChange={(e) => patch.mutate({ id: u.id, body: { role: e.target.value } })}>{ROLES.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}</Select></td>
                <td><button disabled={u.id === me?.user.id} onClick={() => patch.mutate({ id: u.id, body: { active: !u.active } })} className="disabled:opacity-50"><Badge tone={u.active ? 'success' : 'muted'}>{u.active ? 'Ativo' : 'Desativado'}</Badge></button></td>
                <td>{dateBR(u.lastLoginAt)}</td>
              </tr>
            ))}</tbody>
          </Table>
        )}
      </Card>

      {me?.tenant.kind === 'OWN' && can('settings:write') && (
        <Card>
          <div className="section-header"><h2 className="font-semibold">Empresas contratantes (agência)</h2><Button size="sm" onClick={() => setModal('client')}><Plus className="h-4 w-4" />Nova empresa contratante</Button></div>
          {clients.isLoading && <Spinner />}
          {clients.data?.length === 0 && <Empty title="Nenhuma empresa contratante" hint="Cada empresa contratante opera em um ambiente isolado, sem acesso aos dados das demais." />}
          {clients.data && clients.data.length > 0 && <Table><thead><tr><th>Empresa</th><th>Usuários</th><th>Status</th><th>Criada em</th></tr></thead><tbody>{clients.data.map((c) => <tr key={c.id}><td className="font-medium text-foreground">{c.name}</td><td>{c._count.users}</td><td><Badge tone={c.active ? 'success' : 'muted'}>{c.active ? 'Ativa' : 'Inativa'}</Badge></td><td>{dateBR(c.createdAt)}</td></tr>)}</tbody></Table>}
        </Card>
      )}
      <UserModal open={modal === 'user'} onClose={() => setModal(null)} />
      <ClientModal open={modal === 'client'} onClose={() => setModal(null)} />
    </>
  );
}

function UserModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const toast = useToast();
  const qc = useQueryClient();
  const [v, setV] = useState({ name: '', email: '', role: 'SDR', password: '' });
  const m = useMutation({ mutationFn: () => api('/users', { body: v }), onSuccess: () => { toast.ok('Usuário criado.'); setV({ name: '', email: '', role: 'SDR', password: '' }); qc.invalidateQueries({ queryKey: ['users'] }); onClose(); }, onError: (e: any) => toast.err(e.details?.length ? e.details.map((d: any) => d.message).join('; ') : e) });
  return (
    <Modal open={open} onClose={onClose} title="Novo usuário">
      <form onSubmit={(e) => { e.preventDefault(); m.mutate(); }} className="space-y-3">
        <Field label="Nome *" htmlFor="un"><Input id="un" required minLength={2} value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} /></Field>
        <Field label="E-mail *" htmlFor="ue"><Input id="ue" type="email" required value={v.email} onChange={(e) => setV({ ...v, email: e.target.value })} /></Field>
        <Field label="Papel" htmlFor="ur"><Select id="ur" value={v.role} onChange={(e) => setV({ ...v, role: e.target.value })}>{ROLES.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}</Select></Field>
        <Field label="Senha provisória *" htmlFor="up" hint="Mínimo de 10 caracteres, com letras e números. Compartilhe por canal seguro."><Input id="up" type="password" required minLength={10} autoComplete="new-password" value={v.password} onChange={(e) => setV({ ...v, password: e.target.value })} /></Field>
        <div className="flex justify-end gap-2"><Button type="button" variant="ghost" onClick={onClose}>Cancelar</Button><Button type="submit" loading={m.isPending}>Criar usuário</Button></div>
      </form>
    </Modal>
  );
}

function ClientModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const toast = useToast();
  const qc = useQueryClient();
  const [v, setV] = useState({ name: '', adminName: '', adminEmail: '', adminPassword: '' });
  const m = useMutation({ mutationFn: () => api('/agency/clients', { body: v }), onSuccess: () => { toast.ok('Empresa contratante criada.'); setV({ name: '', adminName: '', adminEmail: '', adminPassword: '' }); qc.invalidateQueries({ queryKey: ['clients'] }); onClose(); }, onError: (e: any) => toast.err(e.details?.length ? e.details.map((d: any) => d.message).join('; ') : e) });
  return (
    <Modal open={open} onClose={onClose} title="Nova empresa contratante">
      <form onSubmit={(e) => { e.preventDefault(); m.mutate(); }} className="space-y-3">
        <Field label="Nome da empresa *" htmlFor="cn"><Input id="cn" required minLength={2} value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} /></Field>
        <Field label="Nome do administrador *" htmlFor="can"><Input id="can" required minLength={2} value={v.adminName} onChange={(e) => setV({ ...v, adminName: e.target.value })} /></Field>
        <Field label="E-mail do administrador *" htmlFor="cae"><Input id="cae" type="email" required value={v.adminEmail} onChange={(e) => setV({ ...v, adminEmail: e.target.value })} /></Field>
        <Field label="Senha provisória *" htmlFor="cap"><Input id="cap" type="password" required minLength={10} autoComplete="new-password" value={v.adminPassword} onChange={(e) => setV({ ...v, adminPassword: e.target.value })} /></Field>
        <div className="flex justify-end gap-2"><Button type="button" variant="ghost" onClick={onClose}>Cancelar</Button><Button type="submit" loading={m.isPending}>Criar empresa</Button></div>
      </form>
    </Modal>
  );
}
