import Link from 'next/link';
import { WalletzLogo } from '@/components/walletz-logo';

export default function NotFound() {
  return (
    <main id="conteudo" className="flex min-h-screen flex-col items-center justify-center gap-4 px-4 text-center">
      <WalletzLogo variant="full" size={48} />
      <h1 className="text-2xl font-bold">Página não encontrada</h1>
      <p className="max-w-md text-sm text-muted-foreground">O endereço acessado não existe ou foi movido.</p>
      <Link href="/" className="btn-primary rounded-md px-4 py-2 text-sm">Voltar ao início</Link>
    </main>
  );
}
