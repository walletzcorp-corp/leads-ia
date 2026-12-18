'use client';
export default function GlobalError({ reset }: { error: Error; reset: () => void }) {
  return (
    <main id="conteudo" role="alert" className="flex min-h-screen flex-col items-center justify-center gap-4 px-4 text-center">
      <h1 className="text-2xl font-bold">Algo deu errado</h1>
      <p className="max-w-md text-sm text-muted-foreground">Ocorreu um erro inesperado. Seus dados não foram perdidos. Tente novamente.</p>
      <button onClick={reset} className="btn-primary rounded-md px-4 py-2 text-sm">Tentar novamente</button>
    </main>
  );
}
