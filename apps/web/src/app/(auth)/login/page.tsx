'use client';
import { zodResolver } from '@hookform/resolvers/zod';
import { useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { Button, Field, Input } from '@/components/ui';
import { api } from '@/lib/api';

const schema = z.object({ email: z.string().trim().min(1, 'Informe seu e-mail').email('E-mail inválido'), password: z.string().min(1, 'Informe sua senha') });

function LoginForm() {
  const router = useRouter();
  const qc = useQueryClient();
  const next = useSearchParams().get('next');
  const [error, setError] = useState<string | null>(null);
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<z.infer<typeof schema>>({ resolver: zodResolver(schema) });
  const onSubmit = handleSubmit(async (v) => {
    setError(null);
    try {
      await api('/auth/login', { body: v });
      await qc.invalidateQueries({ queryKey: ['me'] });
      router.replace(next && next.startsWith('/') && !next.startsWith('//') ? next : '/');
    } catch (e: any) { setError(e.message); }
  });
  return (
    <form onSubmit={onSubmit} method="post" action="#" className="space-y-4" noValidate>
      <div><h1 className="text-xl font-bold">Entrar</h1><p className="mt-1 text-sm text-muted-foreground">Acesse sua conta Walletz Leads AI.</p></div>
      {error && <div role="alert" className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</div>}
      <Field label="E-mail" htmlFor="email" error={errors.email?.message}><Input id="email" type="email" autoComplete="username" {...register('email')} /></Field>
      <Field label="Senha" htmlFor="password" error={errors.password?.message}><Input id="password" type="password" autoComplete="current-password" {...register('password')} /></Field>
      <Button type="submit" loading={isSubmitting} className="w-full">Entrar</Button>
      <div className="flex justify-between text-sm">
        <Link href="/esqueci-senha" className="text-neural-blue hover:underline">Esqueci minha senha</Link>
        <Link href="/cadastro" className="text-neural-blue hover:underline">Criar conta</Link>
      </div>
    </form>
  );
}
export default function LoginPage() { return <Suspense><LoginForm /></Suspense>; }
