'use client';
import { zodResolver } from '@hookform/resolvers/zod';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { Button, Field, Input } from '@/components/ui';
import { api } from '@/lib/api';

const schema = z.object({
  password: z.string().min(10, 'A senha deve ter pelo menos 10 caracteres').regex(/[A-Za-z]/, 'A senha deve conter letras').regex(/\d/, 'A senha deve conter números'),
  confirm: z.string(),
}).refine((v) => v.password === v.confirm, { path: ['confirm'], message: 'As senhas não conferem' });

function ResetForm() {
  const router = useRouter();
  const token = useSearchParams().get('token') ?? '';
  const [error, setError] = useState<string | null>(null);
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<z.infer<typeof schema>>({ resolver: zodResolver(schema) });
  const onSubmit = handleSubmit(async (v) => {
    setError(null);
    try { await api('/auth/reset', { body: { token, password: v.password } }); router.replace('/login?reset=1'); } catch (e: any) { setError(e.message); }
  });
  if (token.length < 20) return <div className="space-y-3"><h1 className="text-xl font-bold">Link inválido</h1><p className="text-sm text-muted-foreground">O link de recuperação é inválido ou expirou.</p><Link href="/esqueci-senha" className="text-sm text-neural-blue hover:underline">Solicitar novo link</Link></div>;
  return (
    <form onSubmit={onSubmit} method="post" action="#" className="space-y-4" noValidate>
      <div><h1 className="text-xl font-bold">Definir nova senha</h1></div>
      {error && <div role="alert" className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</div>}
      <Field label="Nova senha" htmlFor="password" error={errors.password?.message}><Input id="password" type="password" autoComplete="new-password" {...register('password')} /></Field>
      <Field label="Confirmar senha" htmlFor="confirm" error={errors.confirm?.message}><Input id="confirm" type="password" autoComplete="new-password" {...register('confirm')} /></Field>
      <Button type="submit" loading={isSubmitting} className="w-full">Salvar nova senha</Button>
    </form>
  );
}
export default function RedefinirPage() { return <Suspense><ResetForm /></Suspense>; }
