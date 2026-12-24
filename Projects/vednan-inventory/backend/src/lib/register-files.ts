/**
 * The register book as files. The PDF is A4 landscape: a summary strip, then each
 * register with its payment details, the monthly summary, and totals by supplier
 * and payment method. The workbook has the same tables, one tab each, with a few
 * more columns (items, unit cost, references, notes).
 */
import { formatGHS, toPesewas, type RegisterBook } from '@vednan/shared';
import { displayText, formatDay, LOGO, periodLabel, sheetsToXlsx, type Sheet as Tab } from './export.ts';
import { remember, writePdf, type Sheet } from './pdf.ts';

type Section = RegisterBook['sections'][number];
type Column = Section['columns'][number];

const TAB: Record<Section['key'], string> = { medication: 'Medication', general: 'General items', service: 'Services & allowances', monthly: 'Monthly', suppliers: 'By supplier', methods: 'By payment method' };

export function registerBookToXlsx(b: RegisterBook, clinicName: string): Uint8Array {
  const x = b.summary;
  const summary: Tab = {
    name: 'Summary',
    title: b.title,
    columns: [
      { key: 'what', label: 'Summary', type: 'text' },
      { key: 'amount', label: 'Amount', type: 'money' },
      { key: 'count', label: 'Count', type: 'number' },
    ],
    rows: [
      { what: 'Medication', amount: x.medication },
      { what: 'General items', amount: x.general },
      { what: 'Services and allowances', amount: x.service },
      { what: 'Total spent', amount: x.total, count: x.entries },
      { what: 'Cheques not yet cleared', amount: x.pendingCheques.amount, count: x.pendingCheques.count },
      { what: 'Still to pay', amount: x.outstanding },
    ],
    totals: null,
  };
  return sheetsToXlsx([summary, ...b.sections.map((s) => ({ ...s, name: TAB[s.key] }))], { ...b, clinicName });
}

/* ---------- PDF ---------- */

const INK = '#2A2622';
const MUTED = '#6B625A';
const RULE = '#D9CFC2';
const HEAD = '#5B4636';
const ZEBRA = '#FAF7F3';
const TILE = '#F3EEE7';
const AMBER = '#9A5B00';
const AMBER_BG = '#FBEBD0';
const SERIES = { medication: '#5B4636', general: '#B98B5E', service: '#8FA58A' } as const;
const SIZE = 9;

const numeric = (c: Column) => c.type === 'money' || c.type === 'number';

function cellText(c: Column, v: string | number | null | undefined): string {
  if (v === null || v === undefined || v === '') return '—';
  if (c.type === 'money') return formatGHS(String(v));
  if (c.type === 'number') return Number(v).toLocaleString('en-GB');
  if (c.type === 'date')
    return String(v)
      .split('\n')
      .map((x) => (/^\d{4}-\d{2}-\d{2}$/.test(x) ? formatDay(x) : x))
      .join('\n');
  return displayText(v);
}

export function registerBookToPdf(b: RegisterBook, clinicName: string): Promise<Buffer> {
  const page = { size: 'A4', layout: 'landscape' as const, margin: 36 };
  // Worked out in the counting round and used again when drawing.
  const heights = new Map<Section, (row: number) => number>();
  return writePdf({ ...page, info: { Title: b.title, Author: clinicName, CreationDate: new Date(b.generatedAt) } }, (sheet) => composeRegister(b, clinicName, sheet, heights), (doc, n, pages) => {
    const left = 36;
    const width = doc.page.width - 72;
    const fy = doc.page.height - 36 - 6;
    doc.moveTo(left, fy - 6).lineTo(left + width, fy - 6).lineWidth(0.5).strokeColor(RULE).stroke();
    doc.font('body').fontSize(8.5).fillColor(MUTED);
    doc.text(`${clinicName} · ${b.title} · ${periodLabel(b)}`, left, fy, { width: width / 2, lineBreak: false });
    doc.text(`Page ${n} of ${pages}`, left + width / 2, fy, { width: width / 2, align: 'right', lineBreak: false });
  });
}

async function composeRegister(b: RegisterBook, clinicName: string, { pen, doc, newPage: nextPage, breathe }: Sheet, heights: Map<Section, (row: number) => number>) {
  const left = 36;
  const top = 36;
  const width = doc.page.width - 72;
  const bottom = doc.page.height - 36 - 22;
  let y = top;
  const newPage = () => {
    nextPage();
    y = top;
  };

  // Heading
  const logoH = 56;
  const logoW = logoH * (762 / 893);
  pen.image(LOGO, left, top - 4, { height: logoH });
  const tx = left + logoW + 14;
  pen.font('body').fontSize(10).fillColor(MUTED).text(clinicName, tx, top, { lineBreak: false });
  pen.font('bold').fontSize(21).fillColor(INK).text(b.title, tx, top + 11, { lineBreak: false });
  pen.font('body').fontSize(10).fillColor(MUTED).text(`${periodLabel(b)} · ${b.summary.entries.toLocaleString('en-GB')} entries · generated ${formatDay(b.generatedAt.slice(0, 10))}`, tx, top + 37, { lineBreak: false });
  y = top + logoH + 10;

  // Summary strip
  const x = b.summary;
  const owing = toPesewas(x.outstanding) > 0;
  const tiles = [
    { label: 'TOTAL SPENT', value: formatGHS(x.total), dark: true },
    { label: 'MEDICATION', value: formatGHS(x.medication) },
    { label: 'GENERAL ITEMS', value: formatGHS(x.general) },
    { label: 'SERVICES', value: formatGHS(x.service) },
    { label: `CHEQUES PENDING (${x.pendingCheques.count})`, value: formatGHS(x.pendingCheques.amount), warn: x.pendingCheques.count > 0 },
    ...(owing ? [{ label: 'STILL TO PAY', value: formatGHS(x.outstanding), warn: true }] : []),
  ] as { label: string; value: string; dark?: boolean; warn?: boolean }[];
  const gap = 8;
  const tw = (width - gap * (tiles.length - 1)) / tiles.length;
  tiles.forEach((t, i) => {
    const px = left + i * (tw + gap);
    pen.roundedRect(px, y, tw, 42, 5).fill(t.dark ? HEAD : t.warn ? AMBER_BG : TILE);
    pen.font('bold').fontSize(7.5).fillColor(t.dark ? '#E9DDCF' : t.warn ? AMBER : MUTED).text(t.label, px + 10, y + 8, { width: tw - 16, lineBreak: false });
    pen.font('bold').fontSize(13).fillColor(t.dark ? '#FFFFFF' : t.warn ? AMBER : INK).text(t.value, px + 10, y + 20, { width: tw - 16, lineBreak: false });
  });
  y += 42 + 18;

  const table = async (s: Section, tableWidth = width) => {
    const cols = s.columns.filter((c) => !c.excelOnly);
    const pad = 6;
    // Amounts are right-aligned, so a text column after one needs some air.
    const lead = cols.map((c, i) => (i && numeric(cols[i - 1]!) && !numeric(c) ? 18 : pad));
    // Each column gets what its longest value needs; spare width goes to the text columns.
    const want: number[] = [];
    for (const [i, c] of cols.entries()) {
      await breathe(true);
      doc.font('bold').fontSize(SIZE);
      const cells = [c.label, ...s.rows.map((r) => cellText(c, r[c.key])), s.totals ? cellText(c, s.totals[c.key]) : ''];
      const widest = Math.max(...cells.flatMap((t) => t.split('\n')).map((t) => doc.widthOfString(t)));
      want.push(Math.min(numeric(c) || c.type === 'date' ? 200 : 190, widest) + pad + lead[i]! + 1);
    }
    const spare = tableWidth - want.reduce((p, n) => p + n, 0);
    const flexible = cols.map((c, i) => (spare < 0 ? c.type === 'text' && want[i]! > 80 : true));
    const share = flexible.reduce((p, f, i) => p + (f ? want[i]! : 0), 0) || 1;
    const widths = want.map((w, i) => w + (flexible[i] ? (spare * w) / share : 0));
    const at = widths.map((_, i) => left + widths.slice(0, i).reduce((p, n) => p + n, 0));
    const rowCells = (r: Section['rows'][number]) => cols.map((c) => cellText(c, r[c.key]));
    const height = (cells: string[], font: 'body' | 'bold') => {
      doc.font(font).fontSize(SIZE);
      return Math.max(...cells.map((t, i) => doc.heightOfString(t, { width: widths[i]! - pad - lead[i]! }))) + 8;
    };
    if (!heights.has(s)) heights.set(s, remember((j) => height(rowCells(s.rows[j]!), 'body')));
    const rowHeight = heights.get(s)!;
    const draw = (cells: string[], font: 'body' | 'bold', color: string, fill?: string, h = height(cells, font)) => {
      if (fill) pen.rect(left, y, tableWidth, h).fill(fill);
      cells.forEach((t, i) => {
        const pending = font === 'body' && ((cols[i]!.key === 'clearance' && t.includes('Pending')) || (cols[i]!.key === 'payment' && t === 'Not paid'));
        if (pending) pen.roundedRect(at[i]! + lead[i]! - 4, y + 2, widths[i]! - lead[i]! + 2, h - 4, 3).fill(AMBER_BG);
        pen
          .font(pending ? 'bold' : font)
          .fontSize(SIZE)
          .fillColor(pending ? AMBER : t === '—' ? '#A89D92' : color)
          .text(t, at[i]! + lead[i]!, y + 4, { width: widths[i]! - pad - lead[i]!, align: numeric(cols[i]!) ? 'right' : 'left' });
      });
      y += h;
    };
    const title = (more = false) => {
      pen.font('bold').fontSize(13).fillColor(INK).text(more ? `${s.title} (continued)` : s.title, left, y, { lineBreak: false });
      y += 19;
      draw(cols.map((c) => c.label), 'bold', '#FFFFFF', HEAD);
    };

    // Short tables stay whole; longer ones never leave a heading alone at the foot of a page.
    if (y + 19 + 20 * (s.rows.length <= 8 ? s.rows.length + 2 : 4) > bottom) newPage();
    title();
    if (!s.rows.length) {
      pen.font('body').fontSize(SIZE).fillColor(MUTED).text('No records in this period.', left + pad, y + 6, { lineBreak: false });
      y += 24;
    }
    const totals = s.totals && cols.map((c) => (s.totals![c.key] === undefined ? '' : cellText(c, s.totals![c.key])));
    for (const [j, r] of s.rows.entries()) {
      await breathe();
      // The last row keeps the total with it.
      const need = rowHeight(j) + (totals && j === s.rows.length - 1 ? height(totals, 'bold') + 2 : 0);
      if (y + need > bottom) {
        newPage();
        title(true);
      }
      draw(rowCells(r), 'body', INK, j % 2 ? ZEBRA : undefined, rowHeight(j));
    }
    if (totals) {
      pen.moveTo(left, y).lineTo(left + tableWidth, y).lineWidth(1).strokeColor(HEAD).stroke();
      y += 1;
      draw(totals, 'bold', INK, TILE);
    }
    y += 20;
  };

  for (const s of b.sections) {
    if (s.key === 'monthly' && s.rows.length > 1) monthChart(s);
    await table(s, s.key === 'methods' || s.key === 'suppliers' || s.key === 'monthly' ? width * 0.72 : width);
  }

  /** Spend per month as stacked bars, so the shape of the year shows at a glance. */
  function monthChart(s: Section) {
    const rows = s.rows.slice(-12);
    const barH = 13;
    const h = 40 + rows.length * (barH + 5);
    if (y + h > bottom) newPage();
    pen.font('bold').fontSize(13).fillColor(INK).text('Spend by month', left, y, { lineBreak: false });
    let lx = left + 110;
    for (const [k, label] of [['medication', 'Medication'], ['general', 'General items'], ['service', 'Services']] as const) {
      pen.rect(lx, y + 4, 8, 8).fill(SERIES[k]);
      pen.font('body').fontSize(SIZE).fillColor(MUTED).text(label, lx + 12, y + 3, { lineBreak: false });
      lx += 24 + doc.font('body').fontSize(SIZE).widthOfString(label);
    }
    y += 22;
    const max = Math.max(1, ...rows.map((r) => toPesewas(String(r.combined))));
    const x0 = left + 92;
    const room = width - 92 - 100;
    for (const r of rows) {
      pen.font('body').fontSize(SIZE).fillColor(INK).text(displayText(r.month), left, y + 1, { width: 90, lineBreak: false });
      let bx = x0;
      for (const k of ['medication', 'general', 'service'] as const) {
        const w = (toPesewas(String(r[k])) / max) * room;
        if (w > 0) pen.rect(bx, y, Math.max(w, 0.8), barH).fill(SERIES[k]);
        bx += w;
      }
      pen.font('bold').fontSize(SIZE).fillColor(INK).text(formatGHS(String(r.combined)), bx + 6, y + 1, { lineBreak: false });
      y += barH + 5;
    }
    y += 16;
  }
}
