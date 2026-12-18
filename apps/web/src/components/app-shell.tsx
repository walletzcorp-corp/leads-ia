'use client';
import {
  BarChart3, Building2, CalendarDays, ChevronDown, Crosshair, FileBarChart2, Gauge, HelpCircle, KanbanSquare, ListChecks, LogOut, Menu,
  Megaphone, Plug, Radar, Search, Settings, ShieldCheck, Sparkles, Target, Users, UsersRound, X,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { type ReactNode, useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { cn, ROLE_LABEL } from '@/lib/format';
import { Spinner } from './ui';
import { useMe } from './providers';
import { WalletzLogo } from './walletz-logo';

type Item = { href: string; label: string; icon: any; perm?: string };
const GROUPS: { label: string; items: Item[] }[] = [
  { label: 'Principal', items: [{ href: '/', label: 'Visão geral', icon: Gauge }] },
  {
    label: 'Prospecção',
    items: [
      { href: '/empresas', label: 'Encontrar empresas', icon: Search, perm: 'search:run' },
      { href: '/pesquisa-ia', label: 'Pesquisa inteligente com IA', icon: Sparkles, perm: 'ai:use' },
      { href: '/leads', label: 'Meus leads', icon: Target },
      { href: '/listas', label: 'Listas', icon: ListChecks },
      { href: '/concorrentes', label: 'Radar de concorrentes', icon: Radar },
    ],
  },
  {
    label: 'Vendas',
    items: [
      { href: '/campanhas', label: 'Campanhas', icon: Megaphone },
      { href: '/funil', label: 'Funil comercial', icon: KanbanSquare },
      { href: '/agenda', label: 'Agenda', icon: CalendarDays },
      { href: '/atividades', label: 'Atividades', icon: Crosshair },
      { href: '/oportunidades', label: 'Oportunidades', icon: BarChart3 },
    ],
  },
  {
    label: 'Análise',
    items: [
      { href: '/relatorios', label: 'Relatórios', icon: FileBarChart2, perm: 'reports:read' },
      { href: '/integracoes', label: 'Integrações', icon: Plug },
    ],
  },
  {
    label: 'Gestão',
    items: [
      { href: '/equipes', label: 'Empresas e equipes', icon: UsersRound },
      { href: '/configuracoes', label: 'Configurações', icon: Settings },
      { href: '/administracao', label: 'Administração', icon: ShieldCheck, perm: 'admin' },
    ],
  },
];

export function AppShell({ children }: { children: ReactNode }) {
  const { data: me, isLoading, error } = useMe();
  const path = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [menu, setMenu] = useState(false);

  useEffect(() => { setOpen(false); setMenu(false); }, [path]);
  useEffect(() => {
    if (error && (error as any).status === 401) router.replace(`/login?next=${encodeURIComponent(path)}`);
  }, [error, router, path]);

  if (isLoading || !me) return <div className="flex min-h-screen items-center justify-center"><Spinner label="Carregando sua sessão…" /></div>;

  const logout = async () => { try { await api('/auth/logout', { method: 'POST' }); } finally { window.location.href = '/login'; } };
  const active = (href: string) => (href === '/' ? path === '/' : path === href || path.startsWith(href + '/'));

  const nav = (
    <nav aria-label="Navegação principal" className="flex-1 space-y-5 overflow-y-auto px-3 py-4">
      {GROUPS.map((g) => {
        const items = g.items.filter((i) => !i.perm || me.permissions.includes(i.perm));
        if (!items.length) return null;
        return (
          <div key={g.label}>
            <p className="mb-1.5 px-3 text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">{g.label}</p>
            <ul className="space-y-0.5">
              {items.map((i) => (
                <li key={i.href}>
                  <Link
                    href={i.href}
                    aria-current={active(i.href) ? 'page' : undefined}
                    className={cn(
                      'flex items-center gap-2.5 rounded-md px-3 py-2 text-sm transition-colors',
                      active(i.href) ? 'bg-primary/15 font-medium text-foreground shadow-[inset_2px_0_0_hsl(var(--primary))]' : 'text-[hsl(var(--text-secondary))] hover:bg-surface-2 hover:text-foreground',
                    )}
                  >
                    <i.icon className={cn('h-4 w-4 shrink-0', active(i.href) && 'text-neural-violet')} aria-hidden />
                    <span className="leading-tight">{i.label}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        );
      })}
    </nav>
  );

  return (
    <div className="min-h-screen lg:flex">
      <aside className="sticky top-0 hidden h-screen w-60 shrink-0 flex-col border-r border-border bg-surface-1 lg:flex">
        <div className="border-b border-border px-4 py-4"><Link href="/" aria-label="Walletz Leads AI — início"><WalletzLogo size={34} /></Link></div>
        {nav}
        <div className="space-y-0.5 border-t border-border p-3 text-sm">
          <Link href="/ajuda" className="flex items-center gap-2.5 rounded-md px-3 py-2 text-[hsl(var(--text-secondary))] hover:bg-surface-2 hover:text-foreground"><HelpCircle className="h-4 w-4" aria-hidden />Ajuda</Link>
        </div>
      </aside>

      {open && (
        <div className="fixed inset-0 z-40 lg:hidden" role="dialog" aria-modal="true" aria-label="Menu">
          <div className="absolute inset-0 bg-black/60" onClick={() => setOpen(false)} />
          <aside className="absolute left-0 top-0 flex h-full w-72 max-w-[85vw] flex-col border-r border-border bg-surface-1">
            <div className="flex items-center justify-between border-b border-border px-4 py-4">
              <WalletzLogo size={32} />
              <button onClick={() => setOpen(false)} aria-label="Fechar menu" className="rounded p-1 text-muted-foreground hover:bg-surface-2"><X className="h-5 w-5" /></button>
            </div>
            {nav}
          </aside>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex items-center justify-between gap-3 border-b border-border bg-background/90 px-4 py-3 backdrop-blur sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <button onClick={() => setOpen(true)} aria-label="Abrir menu" className="rounded p-1.5 text-muted-foreground hover:bg-surface-2 lg:hidden"><Menu className="h-5 w-5" /></button>
            <div className="flex min-w-0 items-center gap-2 text-sm">
              <Building2 className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
              <span className="truncate font-medium" data-testid="tenant-name">{me.tenant.name}</span>
            </div>
          </div>
          <div className="relative">
            <button onClick={() => setMenu((m) => !m)} aria-haspopup="menu" aria-expanded={menu} className="flex items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-surface-2" data-testid="user-menu">
              <span className="flex h-7 w-7 items-center justify-center rounded-full bg-primary/20 text-xs font-semibold text-neural-violet">{me.user.name.slice(0, 1).toUpperCase()}</span>
              <span className="hidden text-left sm:block"><span className="block leading-tight">{me.user.name}</span><span className="block text-[11px] leading-tight text-muted-foreground">{ROLE_LABEL[me.user.role] ?? me.user.role}</span></span>
              <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" aria-hidden />
            </button>
            {menu && (
              <div role="menu" className="neural-card absolute right-0 mt-2 w-56 p-1 shadow-xl">
                <div className="border-b border-border px-3 py-2 text-xs text-muted-foreground"><span className="block truncate">{me.user.email}</span></div>
                <Link role="menuitem" href="/perfil" className="flex items-center gap-2 rounded px-3 py-2 text-sm hover:bg-surface-2"><Users className="h-4 w-4" aria-hidden />Meu perfil</Link>
                <button role="menuitem" onClick={logout} className="flex w-full items-center gap-2 rounded px-3 py-2 text-sm text-destructive hover:bg-surface-2"><LogOut className="h-4 w-4" aria-hidden />Sair</button>
              </div>
            )}
          </div>
        </header>
        <main id="conteudo" className="page-container w-full flex-1 !px-4 !py-6 sm:!px-8">{children}</main>
      </div>
    </div>
  );
}
