'use client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FileSpreadsheet } from 'lucide-react';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { useToast } from './providers';
import { Badge, Button, Modal, Select, Spinner, Table } from './ui';

type Preview = {
  batchId: string; format: string; columns: string[]; totalRows: number; sample: Record<string, string>[];
  suggestedMapping: Record<string, string>; fields: string[]; alreadyImportedAt: string | null; missingRequired: string[];
};
type Batch = { id: string; status: string; totalRows: number; created: number; duplicates: number; invalid: number; blocked: number; errors: { row: number; message: string }[] };

const FIELD_LABEL: Record<string, string> = {
  name: 'Nome da empresa *', tradeName: 'Nome fantasia', cnpj: 'CNPJ', cnae: 'CNAE', segment: 'Segmento', state: 'UF', city: 'Cidade', neighborhood: 'Bairro',
  zip: 'CEP', street: 'Endereço', phone: 'Telefone', email: 'E-mail', website: 'Site', size: 'Porte', instagram: 'Instagram', linkedin: 'LinkedIn',
  facebook: 'Facebook', openedAt: 'Data de abertura', contactName: 'Nome do contato', contactRole: 'Cargo do contato',
};

export function ImportModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const toast = useToast();
  const qc = useQueryClient();
  const [prev, setPrev] = useState<Preview | null>(null);
  const [mapping, setMapping] = useState<Record<string, string>>({});
  const [batchId, setBatchId] = useState<string | null>(null);

  const upload = useMutation({
    mutationFn: (file: File) => { const fd = new FormData(); fd.append('file', file); return api<Preview>('/imports/preview', { form: fd }); },
    onSuccess: (p) => { setPrev(p); setMapping(p.suggestedMapping); },
    onError: toast.err,
  });
  const confirm = useMutation({
    mutationFn: () => api<{ batchId: string }>(`/imports/${prev!.batchId}/confirm`, { body: { mapping: Object.fromEntries(Object.entries(mapping).filter(([, v]) => v)) } }),
    onSuccess: (r) => setBatchId(r.batchId), onError: toast.err,
  });
  const batch = useQuery<Batch>({
    queryKey: ['import', batchId], enabled: !!batchId, queryFn: () => api(`/imports/${batchId}`),
    refetchInterval: (q) => (q.state.data?.status === 'DONE' || q.state.data?.status === 'FAILED' ? false : 1500),
  });
  const done = batch.data?.status === 'DONE';
  useEffect(() => { if (done) for (const k of ['companies', 'leads', 'dashboard']) qc.invalidateQueries({ queryKey: [k] }); }, [done, qc]);
  const reset = () => { setPrev(null); setBatchId(null); setMapping({}); upload.reset(); confirm.reset(); onClose(); };

  return (
    <Modal open={open} onClose={reset} title="Importar planilha (CSV ou XLSX)" wide>
      {!prev && (
        <div className="space-y-3">
          <p className="text-sm text-muted-foreground">Envie um arquivo CSV ou XLSX com até 20.000 linhas. Você verá uma pré-visualização, poderá ajustar o mapeamento das colunas e só então confirmar. Linhas duplicadas, inválidas ou em lista de supressão não são importadas.</p>
          <label className="flex cursor-pointer flex-col items-center gap-2 rounded-md border border-dashed border-border p-8 text-center hover:bg-surface-2">
            <FileSpreadsheet className="h-8 w-8 text-muted-foreground" aria-hidden />
            <span className="text-sm">Clique para escolher um arquivo</span>
            <input data-testid="import-file" type="file" accept=".csv,.xlsx,.txt" className="sr-only" onChange={(e) => e.target.files?.[0] && upload.mutate(e.target.files[0])} />
          </label>
          {upload.isPending && <Spinner label="Lendo arquivo…" />}
        </div>
      )}
      {prev && !batchId && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2 text-sm"><Badge tone="blue">{prev.format.toUpperCase()}</Badge><span>{prev.totalRows.toLocaleString('pt-BR')} linha(s)</span>
            {prev.alreadyImportedAt && <Badge tone="warning">Este arquivo já foi importado antes — duplicatas serão ignoradas</Badge>}</div>
          <div className="grid gap-2 sm:grid-cols-2">
            {prev.fields.map((f) => (
              <label key={f} className="text-xs text-muted-foreground">{FIELD_LABEL[f] ?? f}
                <Select value={mapping[f] ?? ''} onChange={(e) => setMapping({ ...mapping, [f]: e.target.value })}><option value="">— não importar —</option>{prev.columns.map((c) => <option key={c} value={c}>{c}</option>)}</Select></label>
            ))}
          </div>
          <div><p className="mb-1 text-xs font-medium text-muted-foreground">Pré-visualização (10 primeiras linhas)</p>
            <Table><thead><tr>{prev.columns.map((c) => <th key={c}>{c}</th>)}</tr></thead><tbody>{prev.sample.map((r, i) => <tr key={i}>{prev.columns.map((c) => <td key={c}>{r[c]}</td>)}</tr>)}</tbody></Table></div>
          {!mapping.name && <p role="alert" className="text-sm text-destructive">Mapeie a coluna do nome da empresa para continuar.</p>}
          <div className="flex justify-end gap-2"><Button variant="ghost" onClick={reset}>Cancelar</Button><Button disabled={!mapping.name} loading={confirm.isPending} onClick={() => confirm.mutate()}>Confirmar importação</Button></div>
        </div>
      )}
      {batchId && (
        <div className="space-y-3" aria-live="polite">
          {!done && batch.data?.status !== 'FAILED' && <Spinner label="Importando…" />}
          {done && batch.data && (
            <div className="space-y-2 rounded-md border border-neural-success/40 bg-neural-success/10 p-3 text-sm" data-testid="import-result">
              <p className="font-medium">Importação concluída</p>
              <p>{batch.data.created} criada(s) · {batch.data.duplicates} duplicada(s) · {batch.data.invalid} inválida(s) · {batch.data.blocked} bloqueada(s) por supressão</p>
              {(batch.data.invalid > 0 || batch.data.blocked > 0) && <a className="text-neural-blue underline" href={`/api/v1/imports/${batchId}/errors.csv`}>Baixar relatório de linhas com problema</a>}
            </div>
          )}
          <div className="flex justify-end"><Button onClick={reset}>Fechar</Button></div>
        </div>
      )}
    </Modal>
  );
}
