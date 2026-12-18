'use client';
import { zodResolver } from '@hookform/resolvers/zod';
import Link from 'next/link';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { Button, Field, Input } from '@/components/ui';
import { api } from '@/lib/api';

const schema = z.object({ email: z.string().trim().min(1, 'Informe seu e-mail').email('E-mail inválido') });

export default function EsqueciPage() {
  const [done, setDone] = useState<{ message: string; devToken?: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<z.infer<typeof schema>>({ resolver: zodResolver(schema) });
  const onSubmit = handleSubmit(async (v) => {
    setError(null);
    try { setDone(await api('/auth/forgot', { body: v })); } catch (e: any) { setError(e.message); }
  });
  if (done) {
    return (
      <div className="space-y-4">
        <h1 className="text-xl font-bold">Verifique seu e-mail</h1>
        <p className="text-sm text-[hsl(var(--text-secondary))]">{done.message}</p>
        {done.devToken && (
          <div className="rounded-md border border-neural-warning/40 bg-neural-warning/10 p-3 text-sm">
            <p className="font-medium text-neural-warning">Ambiente de homologação (sem SMTP)</p>
            <p className="mt-1 text-muted-foreground">O envio de e-mail ainda não está configurado. Use o link abaixo para redefinir a senha:</p>
            <Link className="mt-2 inline-block break-all text-neural-blue underline" href={`/redefinir-senha?token=${done.devToken}`}>Redefinir senha</Link>
          </div>
        )}
        <Link href="/login" className="block text-sm text-neural-blue hover:underline">Voltar ao login</Link>
      </div>
    );
  }
  return (
    <form onSubmit={onSubmit} method="post" action="#" className="space-y-4" noValidate>
      <div><h1 className="text-xl font-bold">Recuperar senha</h1><p className="mt-1 text-sm text-muted-foreground">Informe seu e-mail para receber as instruções.</p></div>
      {error && <div role="alert" className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</div>}
      <Field label="E-mail" htmlFor="email" error={errors.email?.message}><Input id="email" type="email" autoComplete="email" {...register('email')} /></Field>
      <Button type="submit" loading={isSubmitting} className="w-full">Enviar instruções</Button>
      <Link href="/login" className="block text-center text-sm text-neural-blue hover:underline">Voltar ao login</Link>
    </form>
  );
}
