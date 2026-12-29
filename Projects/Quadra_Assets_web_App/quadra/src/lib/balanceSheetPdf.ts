import { jsPDF } from 'jspdf';
import logoDataUrl from '../assets/email-logo.png?inline';
import { type CurrencyCode } from './currency';

export interface StatementLine { name: string; amount: number }

export interface BalanceSheetStatement {
  reference: string;
  preparedAt: Date;
  currency: CurrencyCode;
  /** How many GHS one unit of `currency` is worth. */
  ghsPerUnit: number;
  /** When the exchange rate was published (ISO), or null for an estimated rate. */
  rateDate: string | null;
  // All amounts are in GHS and converted as they are printed.
  currentAssets: StatementLine[];
  nonCurrentAssets: StatementLine[];
  liabilities: StatementLine[];
  equity: StatementLine[];
  overdraftGhs: number;
}

type Rgb = [number, number, number];
const INK: Rgb = [15, 23, 42];
const BODY: Rgb = [51, 65, 85];
const MUTED: Rgb = [100, 116, 139];
const RULE: Rgb = [226, 232, 240];
const PANEL: Rgb = [241, 245, 249];
const BRAND: Rgb = [10, 79, 192];
const WARNING: Rgb = [180, 83, 9];

const LEFT = 20;
const RIGHT = 190;
const ROW = 6.3;

const sum = (lines: StatementLine[]) => lines.reduce((total, line) => total + line.amount, 0);

const longDate = (date: Date) => date.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });

/** Draws the balance sheet as a one-page A4 statement. */
export function buildBalanceSheetPdf(statement: BalanceSheetStatement): jsPDF {
  const { currency, ghsPerUnit, preparedAt } = statement;
  const doc = new jsPDF({ unit: 'mm', format: 'a4', compress: true });
  doc.setProperties({ title: `Quadra Assets balance sheet, ${longDate(preparedAt)}`, author: 'Quadra Assets', subject: statement.reference });

  // The built-in PDF fonts have no cedi sign, so the currency is named once in
  // the column heading, as printed accounts usually do.
  const money = (ghs: number) => {
    const text = Math.abs(ghs / ghsPerUnit).toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    if (text === '0.00') return '\u2013';
    return ghs < 0 ? `(${text})` : text;
  };
  const write = (text: string, x: number, y: number, size: number, color: Rgb, bold = false, align: 'left' | 'right' = 'left') => {
    doc.setFont('helvetica', bold ? 'bold' : 'normal').setFontSize(size).setTextColor(...color);
    doc.text(text, x, y, { align });
  };
  const rule = (y: number, color: Rgb, width: number, from = LEFT) => {
    doc.setDrawColor(...color).setLineWidth(width).line(from, y, RIGHT, y);
  };

  // Letterhead
  doc.addImage(logoDataUrl, 'PNG', LEFT, 14, 16, 16);
  write('Quadra Assets', LEFT + 20, 24.5, 17, INK, true);
  write(`Reference ${statement.reference}`, RIGHT, 20.5, 9, MUTED, false, 'right');
  const time = preparedAt.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  write(`Prepared ${longDate(preparedAt)}, ${time}`, RIGHT, 25.5, 9, MUTED, false, 'right');
  rule(35, BRAND, 0.8);

  write('Statement of financial position', LEFT, 46, 16, INK, true);
  write(`As at ${longDate(preparedAt)}`, LEFT, 52, 10, MUTED);
  write(currency, RIGHT, 52, 10, INK, true, 'right');

  let y = 56;
  const section = (title: string) => {
    y += 2;
    doc.setFillColor(...PANEL).rect(LEFT, y, RIGHT - LEFT, 7, 'F');
    write(title, LEFT + 3, y + 4.9, 10.5, BRAND, true);
    y += 7;
  };
  const group = (title: string) => {
    write(title, LEFT + 3, y + 4.6, 9, MUTED, true);
    y += ROW;
  };
  const rows = (lines: StatementLine[]) => lines.forEach(line => {
    write(line.name, LEFT + 6, y + 4.4, 9.5, BODY);
    write(money(line.amount), RIGHT - 3, y + 4.4, 9.5, INK, false, 'right');
    y += ROW;
    rule(y, RULE, 0.15, LEFT + 3);
  });
  const subtotal = (title: string, amount: number) => {
    write(title, LEFT + 3, y + 4.6, 9.5, INK, true);
    write(money(amount), RIGHT - 3, y + 4.6, 9.5, INK, true, 'right');
    y += ROW;
  };
  const grandTotal = (title: string, amount: number) => {
    y += 1;
    rule(y, INK, 0.3);
    write(title, LEFT + 3, y + 5.2, 11, INK, true);
    write(money(amount), RIGHT - 3, y + 5.2, 11, INK, true, 'right');
    y += 7.6;
    rule(y, INK, 0.3);
    rule(y + 0.8, INK, 0.3);
    y += 2.5;
  };

  const totalAssets = sum(statement.currentAssets) + sum(statement.nonCurrentAssets);
  const totalLiabilities = sum(statement.liabilities);
  const totalEquity = sum(statement.equity);
  const difference = totalAssets - totalLiabilities - totalEquity;

  section('Assets');
  group('Current assets');
  rows(statement.currentAssets);
  subtotal('Total current assets', sum(statement.currentAssets));
  group('Non-current investments');
  rows(statement.nonCurrentAssets);
  subtotal('Total non-current investments', sum(statement.nonCurrentAssets));
  grandTotal('Total assets', totalAssets);

  section('Liabilities');
  rows(statement.liabilities);
  subtotal('Total liabilities', totalLiabilities);

  section('Capital and shareholder equity');
  rows(statement.equity);
  subtotal('Total equity', totalEquity);
  grandTotal('Total liabilities and equity', totalLiabilities + totalEquity);

  // The same warnings the page shows, so a printed copy never hides them.
  const warnings: string[] = [];
  if (Math.abs(difference) >= 1) {
    warnings.push(`This statement does not balance. Assets are ${currency} ${money(Math.abs(difference))} ${difference > 0 ? 'more' : 'less'} than liabilities and equity.`);
  }
  if (statement.overdraftGhs > 0) {
    warnings.push(`Investments cost ${currency} ${money(statement.overdraftGhs)} more than the cash recorded.`);
  }
  const notes: string[] = [];
  if (currency !== 'GHS') {
    const rate = `1 ${currency} = GHS ${ghsPerUnit.toFixed(4)}`;
    if (statement.rateDate) notes.push(`Converted from Ghana cedis at ${rate}, the rate published on ${longDate(new Date(statement.rateDate))}.`);
    else warnings.push(`Converted from Ghana cedis at an estimated rate of ${rate}. Live rates were not available.`);
  }
  y += 3;
  warnings.forEach(text => { write(text, LEFT, y, 8.5, WARNING, true); y += 4.2; });
  notes.forEach(text => { write(text, LEFT, y, 8.5, MUTED); y += 4.2; });

  rule(284, RULE, 0.2);
  write("Prepared from the company's records. Unaudited.", LEFT, 289, 8, MUTED);
  write('Confidential', RIGHT, 289, 8, MUTED, false, 'right');
  return doc;
}
