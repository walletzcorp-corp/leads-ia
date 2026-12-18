import ExcelJS from 'exceljs';
import Papa from 'papaparse';
import PDFDocument from 'pdfkit';
import { Column, ReportData } from './report-builder';

const VIOLET = '#6D4AFF';
const CYAN = '#22D3EE';
const DARK = '#070B14';

const fmtMoney = (cents: number) => (cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const fmtDateTime = (iso: string) => new Date(iso).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' });
const fmtDate = (s: string) => (s ? new Date(`${s.slice(0, 10)}T12:00:00Z`).toLocaleDateString('pt-BR', { timeZone: 'UTC' }) : '');

export function cellText(col: Column, v: any): string {
  if (v === null || v === undefined || v === '') return '—';
  switch (col.type) {
    case 'money': return fmtMoney(Number(v));
    case 'percent': return `${String(v).replace('.', ',')}%`;
    case 'int': return Number(v).toLocaleString('pt-BR');
    case 'datetime': return fmtDateTime(String(v));
    case 'date': return fmtDate(String(v));
    default: return String(v);
  }
}

function filterLine(r: ReportData) {
  const parts = Object.entries(r.filters).map(([k, v]) => `${k}: ${v}`);
  return parts.length ? parts.join(' · ') : 'Sem filtros (todos os registros)';
}

export function toCsv(r: ReportData): Buffer {
  const header = r.columns.map((c) => c.label);
  const data = r.rows.map((row) =>
    r.columns.map((c) => {
      const v = row[c.key];
      if (v === null || v === undefined) return '';
      if (c.type === 'money') return (Number(v) / 100).toFixed(2).replace('.', ',');
      if (c.type === 'percent') return String(v).replace('.', ',');
      if (c.type === 'datetime') return fmtDateTime(String(v));
      if (c.type === 'date') return fmtDate(String(v));
      return String(v);
    }),
  );
  if (r.totals) data.push(r.columns.map((c, i) => (i === 0 ? 'TOTAL' : r.totals![c.key] === undefined ? '' : c.type === 'money' ? (Number(r.totals![c.key]) / 100).toFixed(2).replace('.', ',') : String(r.totals![c.key]))));
  const csv = Papa.unparse({ fields: header, data }, { delimiter: ';', newline: '\r\n' });
  return Buffer.from('﻿' + csv, 'utf8');
}

export async function toXlsx(r: ReportData): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Walletz Leads AI';
  wb.created = new Date(r.generatedAt);
  const ws = wb.addWorksheet(r.title.slice(0, 28));
  ws.addRow(['Walletz Leads AI']).font = { bold: true, size: 14, color: { argb: 'FF6D4AFF' } };
  ws.addRow([`${r.title} — ${r.tenantName}`]).font = { bold: true, size: 12 };
  ws.addRow([`Gerado em ${fmtDateTime(r.generatedAt)} · ${filterLine(r)}`]).font = { italic: true, size: 9, color: { argb: 'FF64748B' } };
  ws.addRow([]);
  const head = ws.addRow(r.columns.map((c) => c.label));
  head.eachCell((c) => {
    c.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF6D4AFF' } };
    c.alignment = { vertical: 'middle', wrapText: true };
  });
  const fmtFor = (c: Column) => (c.type === 'money' ? '"R$" #,##0.00' : c.type === 'int' ? '#,##0' : c.type === 'percent' ? '0.0"%"' : undefined);
  const put = (row: Record<string, any>, isTotal = false) => {
    const xr = ws.addRow(r.columns.map((c, i) => {
      const v = row[c.key];
      if (isTotal && i === 0) return 'TOTAL';
      if (v === null || v === undefined || v === '') return null;
      if (c.type === 'money') return Number(v) / 100;
      if (c.type === 'int' || c.type === 'percent') return Number(v);
      if (c.type === 'datetime') return new Date(String(v));
      if (c.type === 'date') return new Date(`${String(v).slice(0, 10)}T12:00:00Z`);
      return String(v);
    }));
    xr.eachCell((cell, n) => {
      const c = r.columns[n - 1];
      const f = fmtFor(c);
      if (f) cell.numFmt = f;
      if (c.type === 'datetime') cell.numFmt = 'dd/mm/yyyy hh:mm';
      if (c.type === 'date') cell.numFmt = 'dd/mm/yyyy';
      if (isTotal) cell.font = { bold: true };
    });
  };
  r.rows.forEach((row) => put(row));
  if (r.totals) put(r.totals, true);
  r.columns.forEach((c, i) => {
    const maxLen = Math.max(c.label.length, ...r.rows.slice(0, 200).map((row) => cellText(c, row[c.key]).length));
    ws.getColumn(i + 1).width = Math.min(48, Math.max(12, maxLen + 2));
  });
  ws.views = [{ state: 'frozen', ySplit: 5 }];
  (r.notes ?? []).forEach((n) => ws.addRow([n]).font = { italic: true, size: 9 });
  return Buffer.from(await wb.xlsx.writeBuffer());
}

function drawMark(doc: PDFKit.PDFDocument, x: number, y: number, s: number) {
  // Marca "W neural" simplificada: fita violeta→ciano com nós esféricos
  const k = s / 100;
  const pts: [number, number][] = [[14, 16], [33, 68], [50, 28], [67, 68], [86, 16]];
  const colors = [VIOLET, '#4F6AFF', '#4F6AFF', CYAN];
  doc.lineCap('round').lineJoin('round').lineWidth(10 * k);
  for (let i = 0; i < 4; i++) {
    doc.strokeColor(colors[i]).moveTo(x + pts[i][0] * k, y + pts[i][1] * k).lineTo(x + pts[i + 1][0] * k, y + pts[i + 1][1] * k).stroke();
  }
  const nodes: [number, number, number, string][] = [[14, 16, 11, '#6A4BE0'], [33, 68, 6.5, '#5A48E0'], [50, 28, 8, '#5A48E0'], [67, 68, 6.5, '#5A48E0'], [86, 16, 11, '#1CC0E0']];
  for (const [nx, ny, nr, col] of nodes) doc.fillColor(col).circle(x + nx * k, y + ny * k, nr * k).fill();
}

export function toPdf(r: ReportData): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const landscape = r.columns.length > 5;
    const doc = new PDFDocument({ size: 'A4', layout: landscape ? 'landscape' : 'portrait', margin: 36, bufferPages: true, info: { Title: `${r.title} — ${r.tenantName}`, Author: 'Walletz Leads AI', Creator: 'Walletz Leads AI' } });
    const chunks: Buffer[] = [];
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const W = doc.page.width; const H = doc.page.height; const M = 36; const usable = W - M * 2;

    const header = () => {
      doc.rect(0, 0, W, 58).fill(DARK);
      drawMark(doc, M, 10, 38);
      doc.fillColor('#F8FAFC').font('Helvetica-Bold').fontSize(15).text('Walletz', M + 48, 14, { lineBreak: false });
      doc.fillColor(CYAN).font('Helvetica-Bold').fontSize(8).text('LEADS AI', M + 48, 33, { lineBreak: false, characterSpacing: 1.5 });
      doc.fillColor('#94A3B8').font('Helvetica').fontSize(8).text(`Gerado em ${fmtDateTime(r.generatedAt)}`, M, 24, { width: usable, align: 'right', lineBreak: false });
      doc.y = 74;
    };
    header();
    doc.fillColor('#0F172A').font('Helvetica-Bold').fontSize(16).text(r.title, M, doc.y, { width: usable });
    doc.fillColor(VIOLET).font('Helvetica-Bold').fontSize(10).text(r.tenantName, M, doc.y + 2, { width: usable });
    doc.fillColor('#64748B').font('Helvetica').fontSize(8).text(filterLine(r), M, doc.y + 2, { width: usable });
    doc.moveDown(0.8);

    // largura das colunas proporcional ao conteúdo
    const weights = r.columns.map((c) => Math.min(30, Math.max(8, Math.max(c.label.length, ...r.rows.slice(0, 100).map((row) => cellText(c, row[c.key]).length)))));
    const total = weights.reduce((a, b) => a + b, 0);
    const widths = weights.map((w) => (w / total) * usable);
    const pad = 4;

    const drawRow = (cells: string[], opts: { head?: boolean; total?: boolean; zebra?: boolean }) => {
      doc.font(opts.head || opts.total ? 'Helvetica-Bold' : 'Helvetica').fontSize(opts.head ? 8 : 8.5);
      const h = Math.max(...cells.map((t, i) => doc.heightOfString(t, { width: widths[i] - pad * 2 }))) + pad * 2;
      if (doc.y + h > H - 50) { doc.addPage(); header(); drawRow(r.columns.map((c) => c.label), { head: true }); }
      const y = doc.y;
      if (opts.head) doc.rect(M, y, usable, h).fill(VIOLET);
      else if (opts.total) doc.rect(M, y, usable, h).fill('#EDE9FE');
      else if (opts.zebra) doc.rect(M, y, usable, h).fill('#F8FAFC');
      let x = M;
      cells.forEach((t, i) => {
        doc.fillColor(opts.head ? '#FFFFFF' : '#0F172A').font(opts.head || opts.total ? 'Helvetica-Bold' : 'Helvetica').fontSize(opts.head ? 8 : 8.5);
        const right = !opts.head && ['int', 'money', 'percent'].includes(r.columns[i].type);
        doc.text(t, x + pad, y + pad, { width: widths[i] - pad * 2, align: right ? 'right' : 'left' });
        x += widths[i];
      });
      doc.y = y + h;
      doc.moveTo(M, doc.y).lineTo(M + usable, doc.y).lineWidth(0.4).strokeColor('#E2E8F0').stroke();
    };

    drawRow(r.columns.map((c) => c.label), { head: true });
    if (!r.rows.length) {
      doc.fillColor('#64748B').font('Helvetica-Oblique').fontSize(10).text('Nenhum registro encontrado para os filtros aplicados.', M, doc.y + 12);
    }
    r.rows.forEach((row, i) => drawRow(r.columns.map((c) => cellText(c, row[c.key])), { zebra: i % 2 === 1 }));
    if (r.totals) drawRow(r.columns.map((c, i) => (i === 0 ? 'TOTAL' : r.totals![c.key] === undefined ? '' : cellText(c, r.totals![c.key]))), { total: true });
    if (r.notes?.length) { doc.moveDown(0.8); doc.fillColor('#64748B').font('Helvetica-Oblique').fontSize(8).text(r.notes.join(' '), M, doc.y, { width: usable }); }

    const range = doc.bufferedPageRange();
    for (let i = 0; i < range.count; i++) {
      doc.switchToPage(range.start + i);
      doc.page.margins.bottom = 0; // evita página extra ao escrever o rodapé
      doc.fillColor('#94A3B8').font('Helvetica').fontSize(8).text(`Walletz Leads AI · ${r.tenantName} · Página ${i + 1} de ${range.count}`, M, H - 28, { width: usable, align: 'center', lineBreak: false });
    }
    doc.end();
  });
}
