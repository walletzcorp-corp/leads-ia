'use client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { api, ApiError } from '@/lib/api';
import { useToast } from './providers';
import { Button, Field, Input, Modal } from './ui';

export type Opp = {
  id: string; title: string; stage: string; valueCents: number; contractedCents?: number | null; version: number; leadId: string; ownerId?: string | null; productId?: string | null;
  lostReason?: string | null; updatedAt: string; lead: { id: string; score: number | null; company: { name: string; city?: string } } | null;
};
export type OppData = { stages: { stage: string; label: string }[]; items: Opp[] };

export const useOpps = (params = '') => useQuery<OppData>({ queryKey: ['opps', params], queryFn: () => api(`/opportunities${params}`) });

export const brlToCents = (s: string) => Math.round(Number(s.replace(/\./g, '').replace(',', '.') || 0) * 100);

/** Mover oportunidade com tratamento de conflito de versão e dados exigidos por etapa. */
export function useMove() {
  const toast = useToast();
  const qc = useQueryClient();
  const [pending, setPending] = useState<null | { opp: Opp; to: string; label: string }>(null);
  const run = useMutation({
    mutationFn: (v: { opp: Opp; to: string; lostReason?: string; contractedCents?: number }) =>
      api(`/opportunities/${v.opp.id}/move`, { body: { version: v.opp.version, toStage: v.to, lostReason: v.lostReason, contractedCents: v.contractedCents } }),
    onSuccess: () => { toast.ok('Oportunidade movida.'); setPending(null); qc.invalidateQueries({ queryKey: ['opps'] }); qc.invalidateQueries({ queryKey: ['dashboard'] }); },
    onError: (e) => {
      if (e instanceof ApiError && e.code === 'VERSION_CONFLICT') { toast.err('Outra pessoa alterou esta oportunidade. A lista foi atualizada — tente novamente.'); qc.invalidateQueries({ queryKey: ['opps'] }); }
      else toast.err(e);
    },
  });
  const request = (opp: Opp, to: string, label: string) => {
    if (to === opp.stage) return;
    if (to === 'LOST' || to === 'WON') setPending({ opp, to, label });
    else run.mutate({ opp, to });
  };
  return { request, pending, setPending, run };
}

export function CloseModal({ ctl }: { ctl: ReturnType<typeof useMove> }) {
  const { pending, setPending, run } = ctl;
  const [reason, setReason] = useState('');
  const [value, setValue] = useState('');
  if (!pending) return null;
  const won = pending.to === 'WON';
  return (
    <Modal open onClose={() => setPending(null)} title={won ? 'Registrar venda' : 'Registrar perda'}>
      <form onSubmit={(e) => { e.preventDefault(); run.mutate({ opp: pending.opp, to: pending.to, ...(won ? { contractedCents: brlToCents(value) } : { lostReason: reason }) }); }} className="space-y-3">
        <p className="text-sm text-muted-foreground">{pending.opp.title}</p>
        {won ? <Field label="Valor contratado (R$) *" htmlFor="cv" hint="Somente após proposta enviada ou negociação."><Input id="cv" required inputMode="decimal" value={value} onChange={(e) => setValue(e.target.value)} placeholder="0,00" /></Field>
          : <Field label="Motivo da perda *" htmlFor="lr"><Input id="lr" required value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Ex.: sem orçamento no momento" /></Field>}
        <div className="flex justify-end gap-2"><Button type="button" variant="ghost" onClick={() => setPending(null)}>Cancelar</Button><Button type="submit" loading={run.isPending}>Confirmar</Button></div>
      </form>
    </Modal>
  );
}
