'use client';
import { zodResolver } from '@hookform/resolvers/zod';
import { useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { Button, Field, Input } from '@/components/ui';
import { api } from '@/lib/api';

const schema = z.object({
  companyName: z.string().trim().min(2, 'Informe o nome da empresa'),
  name: z.string().trim().min(2, 'Informe seu nome'),
  email: z.string().trim().min(1, 'Informe seu e-mail').email('E-mail inválido'),
  password: z.string().min(10, 'A senha deve ter pelo menos 10 caracteres').regex(/[A-Za-z]/, 'A senha deve conter letras').regex(/\d/, 'A senha deve conter números'),
  accept: z.boolean().refine((v) => v, { message: 'É necessário aceitar os termos de uso e a política de privacidade' }),
});

export default function CadastroPage() {
  const router = useRouter();
  const qc = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<z.infer<typeof schema>>({ resolver: zodResolver(schema) });
  const onSubmit = handleSubmit(async ({ accept: _a, ...v }) => {
    setError(null);
    try {
      await api('/auth/register', { body: v });
      await qc.invalidateQueries({ queryKey: ['me'] });
      router.replace('/primeiros-passos');
    } catch (e: any) { setError(e.message); }
  });
  return (
    <form onSubmit={onSubmit} method="post" action="#" className="space-y-4" noValidate>
      <div><h1 className="text-xl font-bold">Criar conta</h1><p className="mt-1 text-sm text-muted-foreground">Cadastre sua empresa para começar a prospectar.</p></div>
      {error && <div role="alert" className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</div>}
      <Field label="Nome da empresa" htmlFor="companyName" error={errors.companyName?.message}><Input id="companyName" autoComplete="organization" {...register('companyName')} /></Field>
      <Field label="Seu nome" htmlFor="name" error={errors.name?.message}><Input id="name" autoComplete="name" {...register('name')} /></Field>
      <Field label="E-mail" htmlFor="email" error={errors.email?.message}><Input id="email" type="email" autoComplete="email" {...register('email')} /></Field>
      <Field label="Senha" htmlFor="password" error={errors.password?.message} hint="Mínimo de 10 caracteres, com letras e números."><Input id="password" type="password" autoComplete="new-password" {...register('password')} /></Field>
      <label className="flex items-start gap-2 text-xs text-muted-foreground">
        <input type="checkbox" className="mt-0.5" {...register('accept')} />
        <span>Li e aceito os termos de uso e a política de privacidade (LGPD). Ao prospectar, comprometo-me a respeitar listas de supressão e pedidos de descadastro.</span>
      </label>
      {errors.accept && <p role="alert" className="text-xs text-destructive">{errors.accept.message}</p>}
      <Button type="submit" loading={isSubmitting} className="w-full">Criar conta</Button>
      <p className="text-center text-sm text-muted-foreground">Já tem conta? <Link href="/login" className="text-neural-blue hover:underline">Entrar</Link></p>
    </form>
  );
}
