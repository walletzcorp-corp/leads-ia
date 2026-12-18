'use client';
import { QueryClient, QueryClientProvider, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, XCircle } from 'lucide-react';
import { createContext, type ReactNode, useCallback, useContext, useMemo, useState } from 'react';
import { api, ApiError } from '@/lib/api';

export type Me = {
  user: { id: string; name: string; email: string; role: string };
  tenant: { id: string; name: string; slug: string; kind: string; onboardedAt: string | null };
  permissions: string[];
};

type Toast = { id: number; kind: 'ok' | 'err'; text: string };
const ToastCtx = createContext<{ ok: (t: string) => void; err: (t: unknown) => void }>({ ok: () => {}, err: () => {} });
export const useToast = () => useContext(ToastCtx);

export function Providers({ children }: { children: ReactNode }) {
  const [qc] = useState(() => new QueryClient({
    defaultOptions: { queries: { staleTime: 15_000, retry: (n, e) => !(e instanceof ApiError && e.status < 500) && n < 2, refetchOnWindowFocus: false } },
  }));
  const [toasts, setToasts] = useState<Toast[]>([]);
  const push = useCallback((kind: Toast['kind'], text: string) => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t.slice(-3), { id, kind, text }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 5000);
  }, []);
  const ctx = useMemo(() => ({
    ok: (t: string) => push('ok', t),
    err: (e: unknown) => push('err', e instanceof Error ? e.message : String(e)),
  }), [push]);
  return (
    <QueryClientProvider client={qc}>
      <ToastCtx.Provider value={ctx}>
        {children}
        <div aria-live="polite" className="pointer-events-none fixed bottom-4 right-4 z-[60] flex w-[min(92vw,380px)] flex-col gap-2">
          {toasts.map((t) => (
            <div key={t.id} role={t.kind === 'err' ? 'alert' : 'status'} className="neural-card pointer-events-auto flex items-start gap-2 p-3 text-sm shadow-lg">
              {t.kind === 'ok' ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-neural-success" /> : <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />}
              <span>{t.text}</span>
            </div>
          ))}
        </div>
      </ToastCtx.Provider>
    </QueryClientProvider>
  );
}

export function useMe() {
  return useQuery<Me, ApiError>({ queryKey: ['me'], queryFn: () => api<Me>('/auth/me'), retry: false, staleTime: 60_000 });
}
export const useCan = () => {
  const { data } = useMe();
  return (perm: string) => !!data?.permissions.includes(perm);
};
export const useInvalidate = () => {
  const qc = useQueryClient();
  return (...keys: string[]) => keys.forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
};
