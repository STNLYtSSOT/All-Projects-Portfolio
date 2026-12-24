/**
 * Report files: Excel (.xlsx) and PDF, from the same table shape every report uses.
 *
 * The .xlsx is written by hand (a zip of a few XML files, zipped with fflate) so
 * the server carries no spreadsheet library and its long dependency tree. Money
 * and dates are real numbers and dates in Excel, so people can sum and sort them.
 *
 * PDFs use Carlito (SIL Open Font License, bundled in assets/fonts), which has
 * the cedi sign; the built-in PDF fonts do not.
 */
import { fileURLToPath } from 'node:url';
import { formatGHS, type Report } from '@vednan/shared';
import { strToU8, zipSync } from 'fflate';
import { writePdf, type Sheet as Sheets } from './pdf.ts';

type Cell = string | number | null | undefined;
type Column = Report['columns'][number];

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const SHORT = MONTHS.map((m) => m.slice(0, 3));

export const formatDay = (d: string) => {
  const [y, m, day] = d.split('-').map(Number) as [number, number, number];
  return `${day} ${SHORT[m - 1]} ${y}`;
};

/** Text as people read it: "2026-11" becomes "November 2026". */
export function displayText(v: Cell): string {
  if (v === null || v === undefined) return '';
  const s = String(v);
  const month = /^(\d{4})-(\d{2})$/.exec(s);
  if (month) return `${MONTHS[Number(month[2]) - 1]} ${month[1]}`;
  return s;
}

export function periodLabel(r: Pick<Report, 'from' | 'to'>) {
  if (!r.from && !r.to) return 'All time';
  return `${r.from ? formatDay(r.from) : 'Start'} to ${r.to ? formatDay(r.to) : 'today'}`;
}

export const fileName = (r: Report, ext: string) => `${r.name}-${r.generatedAt.slice(0, 10)}.${ext}`;

/* ---------- Excel ---------- */

const xml = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, '');
const colName = (i: number): string => (i >= 26 ? colName(Math.floor(i / 26) - 1) : '') + String.fromCharCode(65 + (i % 26));
const excelDate = (d: string) => (Date.parse(`${d}T00:00:00Z`) - Date.UTC(1899, 11, 30)) / 86_400_000;

// Style ids in styles.xml below.
const S = { text: 0, header: 1, money: 2, date: 3, int: 4, title: 5, sub: 6, totalText: 7, totalMoney: 8, totalInt: 9, wrap: 10 } as const;

function xCell(ref: string, v: Cell, col: Column | null, style: number): string {
  if (v === null || v === undefined || v === '') return style ? `<c r="${ref}" s="${style}"/>` : '';
  if (col && (col.type === 'money' || col.type === 'number') && Number.isFinite(Number(v))) return `<c r="${ref}" s="${style}"><v>${Number(v)}</v></c>`;
  if (col?.type === 'date' && /^\d{4}-\d{2}-\d{2}(T|$)/.test(String(v))) return `<c r="${ref}" s="${style}"><v>${excelDate(String(v).slice(0, 10))}</v></c>`;
  return `<c r="${ref}" s="${style}" t="inlineStr"><is><t xml:space="preserve">${xml(displayText(v))}</t></is></c>`;
}

const bodyStyle = (c: Column) => (c.type === 'money' ? S.money : c.type === 'date' ? S.date : c.type === 'number' ? S.int : S.text);
const totalStyle = (c: Column) => (c.type === 'money' ? S.totalMoney : c.type === 'number' ? S.totalInt : S.totalText);

const STYLES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<numFmts count="3"><numFmt numFmtId="164" formatCode="&quot;GH₵&quot; #,##0.00"/><numFmt numFmtId="165" formatCode="d mmm yyyy"/><numFmt numFmtId="166" formatCode="#,##0"/></numFmts>
<fonts count="4"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="15"/><name val="Calibri"/></font><font><sz val="10"/><color rgb="FF6B625A"/><name val="Calibri"/></font></fonts>
<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFEFE8DF"/><bgColor indexed="64"/></patternFill></fill></fills>
<borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border><left/><right/><top style="thin"><color rgb="FF9C7A5B"/></top><bottom/><diagonal/></border></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="11">
<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/>
<xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
<xf numFmtId="165" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
<xf numFmtId="166" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
<xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/>
<xf numFmtId="0" fontId="3" fillId="0" borderId="0" xfId="0" applyFont="1"/>
<xf numFmtId="0" fontId="1" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1"/>
<xf numFmtId="164" fontId="1" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyBorder="1"/>
<xf numFmtId="166" fontId="1" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyBorder="1"/>
<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>
</cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`;

export interface Sheet {
  /** The tab's name; the title inside is separate. */
  name: string;
  title: string;
  columns: Column[];
  rows: Record<string, Cell>[];
  totals: Record<string, Cell> | null;
}

export function reportToXlsx(r: Report, clinicName: string): Uint8Array {
  return sheetsToXlsx([{ name: r.title, title: r.title, columns: r.columns, rows: r.rows, totals: r.totals }], { ...r, clinicName });
}

/** One workbook, one tab per sheet, each with a title, filters and frozen headings. */
export function sheetsToXlsx(sheets: Sheet[], meta: { title: string; note?: string | null; from: string | null; to: string | null; generatedAt: string; clinicName: string }): Uint8Array {
  const sub = `${meta.clinicName} · ${periodLabel(meta)} · generated ${formatDay(meta.generatedAt.slice(0, 10))}${meta.note ? ` · ${meta.note}` : ''}`;
  const names = sheets.map((s) => xml(s.name.slice(0, 31).replace(/[\\/?*[\]:]/g, ' ')));
  const lastRow = (s: Sheet) => 4 + s.rows.length;
  const files: Record<string, Uint8Array> = {
    '[Content_Types].xml': strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>`),
    '_rels/.rels': strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>`),
    'docProps/core.xml': strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>${xml(meta.title)}</dc:title><dc:creator>${xml(meta.clinicName)}</dc:creator><dcterms:created xsi:type="dcterms:W3CDTF">${meta.generatedAt.slice(0, 19)}Z</dcterms:created></cp:coreProperties>`),
    'xl/workbook.xml': strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${names.map((n, i) => `<sheet name="${n}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets>${
      sheets.some((s) => s.rows.length)
        ? `<definedNames>${sheets.map((s, i) => (s.rows.length ? `<definedName name="_xlnm._FilterDatabase" localSheetId="${i}" hidden="1">'${names[i]!.replace(/'/g, "''")}'!$A$4:$${colName(s.columns.length - 1)}$${lastRow(s)}</definedName>` : '')).join('')}</definedNames>`
        : ''
    }</workbook>`),
    'xl/_rels/workbook.xml.rels': strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`),
    'xl/styles.xml': strToU8(STYLES),
  };
  sheets.forEach((s, i) => (files[`xl/worksheets/sheet${i + 1}.xml`] = strToU8(sheetXml(s, sub))));
  return zipSync(files, { level: 6 });
}

function sheetXml(r: Sheet, sub: string): string {
  const rows: string[] = [];
  const row = (n: number, cells: string[]) => rows.push(`<row r="${n}">${cells.join('')}</row>`);
  row(1, [xCell('A1', r.title, null, S.title)]);
  row(2, [xCell('A2', sub, null, S.sub)]);
  row(4, r.columns.map((c, i) => xCell(`${colName(i)}4`, c.label, null, S.header)));
  const style = (c: Column, v: Cell) => (String(v ?? '').includes('\n') ? S.wrap : bodyStyle(c));
  r.rows.forEach((data, j) => row(5 + j, r.columns.map((c, i) => xCell(`${colName(i)}${5 + j}`, data[c.key], c, style(c, data[c.key])))));
  const last = 4 + r.rows.length;
  if (r.totals) row(last + 1, r.columns.map((c, i) => xCell(`${colName(i)}${last + 1}`, r.totals![c.key], c, totalStyle(c))));
  const widths = r.columns.map((c) => {
    const longest = Math.max(c.label.length, ...r.rows.slice(0, 500).map((x) => displayText(x[c.key]).length));
    return Math.min(60, Math.max(10, c.type === 'money' ? 16 : c.type === 'date' ? 13 : longest + 2));
  });
  const end = `${colName(r.columns.length - 1)}${Math.max(4, last + (r.totals ? 1 : 0))}`;
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>
<dimension ref="A1:${end}"/>
<sheetViews><sheetView workbookViewId="0"><pane ySplit="4" topLeftCell="A5" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>
<cols>${widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols>
<sheetData>${rows.join('')}</sheetData>
${r.rows.length ? `<autoFilter ref="A4:${colName(r.columns.length - 1)}${last}"/>` : ''}
<pageSetup orientation="${r.columns.length > 5 ? 'landscape' : 'portrait'}" fitToWidth="1" fitToHeight="0"/>
</worksheet>`;
}

/* ---------- PDF ---------- */

export const FONT = fileURLToPath(new URL('../../assets/fonts/Carlito-Regular.ttf', import.meta.url));
export const FONT_BOLD = fileURLToPath(new URL('../../assets/fonts/Carlito-Bold.ttf', import.meta.url));
/** The clinic's logo (white background, so it suits the white page). */
export const LOGO = fileURLToPath(new URL('../../assets/logo.png', import.meta.url));
const LOGO_HEIGHT = 58;
const INK = '#2A2622';
const MUTED = '#6B625A';
const RULE = '#D9CFC2';
const BAND = '#F3EEE7';

function pdfText(c: Column, v: Cell): string {
  if (v === null || v === undefined || v === '') return '';
  if (c.type === 'money') return formatGHS(String(v));
  if (c.type === 'number') return Number(v).toLocaleString('en-GB');
  if (c.type === 'date') return formatDay(String(v).slice(0, 10));
  return displayText(v);
}

export function reportToPdf(r: Report, clinicName: string): Promise<Buffer> {
  const layout = r.columns.length > 5 ? ('landscape' as const) : ('portrait' as const);
  const rowHeights = new Map<number, number>();
  return writePdf({ size: 'A4', layout, margin: 40, info: { Title: r.title, Author: clinicName, CreationDate: new Date(r.generatedAt) } }, (sheet) => composeReport(r, clinicName, sheet, rowHeights), (doc, n, pages) => {
    const left = doc.page.margins.left;
    const width = doc.page.width - left - doc.page.margins.right;
    const fy = doc.page.height - 40 - 10;
    doc.font('body').fontSize(8.5).fillColor(MUTED);
    doc.text(`${clinicName} · ${r.title}`, left, fy, { width: width / 2, lineBreak: false });
    doc.text(`Page ${n} of ${pages}`, left + width / 2, fy, { width: width / 2, align: 'right', lineBreak: false });
  });
}

async function composeReport(r: Report, clinicName: string, { pen, doc, newPage, breathe }: Sheets, rowHeights: Map<number, number>) {
  const left = doc.page.margins.left;
  const width = doc.page.width - left - doc.page.margins.right;
  const bottom = () => doc.page.height - doc.page.margins.bottom - 24;

  // Column widths: share the page by how much each column usually holds.
  doc.font('body').fontSize(9.5);
  const want = r.columns.map((c) => {
    const samples = [c.label, ...r.rows.slice(0, 200).map((x) => pdfText(c, x[c.key])), r.totals ? pdfText(c, r.totals[c.key]) : ''];
    return Math.min(220, Math.max(48, ...samples.map((t) => doc.widthOfString(t) + 12)));
  });
  const scale = width / want.reduce((a, b) => a + b, 0);
  const widths = want.map((w) => w * scale);
  const xs = widths.map((_, i) => left + widths.slice(0, i).reduce((a, b) => a + b, 0));
  const numeric = (c: Column) => c.type === 'money' || c.type === 'number';

  const heightOf = (cells: string[], font: 'body' | 'bold') => {
    doc.font(font).fontSize(9.5);
    return Math.max(18, ...cells.map((t, i) => doc.heightOfString(t, { width: widths[i]! - 10 }) + 8));
  };
  const drawRow = (cells: string[], y: number, font: 'body' | 'bold', fill?: string, h = heightOf(cells, font)) => {
    pen.font(font).fontSize(9.5);
    if (fill) pen.rect(left, y, width, h).fill(fill);
    pen.fillColor(INK);
    cells.forEach((t, i) => pen.text(t, xs[i]! + 5, y + 4, { width: widths[i]! - 10, align: numeric(r.columns[i]!) ? 'right' : 'left', lineBreak: true }));
    return h;
  };
  const header = (y: number) => {
    const h = drawRow(r.columns.map((c) => c.label), y, 'bold', BAND);
    return y + h;
  };

  const top = doc.page.margins.top;
  pen.image(LOGO, doc.page.width - doc.page.margins.right - LOGO_HEIGHT * (762 / 893), top - 6, { height: LOGO_HEIGHT });
  // The heading lines follow each other, so where they end is worked out rather than asked of the page.
  const headingEnd = top + (r.note ? 3 : 2) * doc.font('body').fontSize(10).currentLineHeight(true) + doc.font('bold').fontSize(18).currentLineHeight(true);
  pen.font('body').fontSize(10).fillColor(MUTED).text(clinicName, left, top);
  pen.font('bold').fontSize(18).fillColor(INK).text(r.title);
  pen.font('body').fontSize(10).fillColor(MUTED).text(`${periodLabel(r)} · generated ${formatDay(r.generatedAt.slice(0, 10))} at ${r.generatedAt.slice(11, 16)} UTC`);
  if (r.note) pen.font('bold').fontSize(10).fillColor(INK).text(r.note, { lineBreak: false });
  let y = header(Math.max(headingEnd + 14, top + LOGO_HEIGHT));

  if (!r.rows.length) {
    pen.font('body').fontSize(10).fillColor(MUTED).text('Nothing to show for this period.', left, y + 10);
  }
  for (const [j, data] of r.rows.entries()) {
    await breathe();
    const cells = r.columns.map((c) => pdfText(c, data[c.key]));
    const h = rowHeights.get(j) ?? heightOf(cells, 'body');
    rowHeights.set(j, h);
    if (y + h > bottom()) {
      newPage();
      y = header(doc.page.margins.top);
    }
    y += drawRow(cells, y, 'body', j % 2 ? '#FAF8F5' : undefined, h);
  }
  if (r.totals && r.rows.length) {
    if (y + 20 > bottom()) {
      newPage();
      y = header(doc.page.margins.top);
    }
    pen.moveTo(left, y).lineTo(left + width, y).lineWidth(0.8).strokeColor(RULE).stroke();
    y += drawRow(r.columns.map((c) => pdfText(c, r.totals![c.key])), y + 2, 'bold');
  }
}
