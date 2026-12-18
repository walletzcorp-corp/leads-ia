import type { ReactNode } from 'react';
import { WalletzLogo } from '@/components/walletz-logo';

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden px-4 py-10">
      <div aria-hidden className="pointer-events-none absolute -top-40 left-1/2 h-[480px] w-[480px] -translate-x-1/2 rounded-full bg-primary/15 blur-[120px]" />
      <main id="conteudo" className="relative w-full max-w-md">
        <div className="mb-8 flex justify-center"><WalletzLogo variant="full" size={56} /></div>
        <div className="neural-card neural-glow-sm p-6 sm:p-8">{children}</div>
        <p className="mt-6 text-center text-xs text-muted-foreground">© Walletz Corp · Walletz Leads AI</p>
      </main>
    </div>
  );
}
