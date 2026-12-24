/**
 * The register book: the clinic's three registers with payment details, the way
 * their old Purchase Register printed them, plus totals and summaries. Built here
 * once so the API's Excel and PDF files and the demo always agree.
 */
import { PAYMENT_METHOD_LABELS, PAYMENT_METHODS, SERVICE_DESCRIPTION_LABEL, type Register } from './enums.ts';
import { addMoney, formatGHS, multiplyMoney, subtractMoney, toPesewas } from './money.ts';
import type { InvoiceDetail, PaymentBrief } from './schemas/purchasing.ts';
import type { RegisterBook } from './schemas/insights.ts';

export interface BookEntry {
  register: Register;
  invoiceDate: string;
  invoiceNo: string | null;
  supplierName: string | null;
  total: string;
  notes: string | null;
  enteredByName: string | null;
  lines: { description: string; qty: number; unitCost: string; lineTotal: string }[];
  /** Live payments only (pending and cleared). */
  payments: PaymentBrief[];
}

type Section = RegisterBook['sections'][number];
type Row = Section['rows'][number];

const sum = (xs: string[]) => addMoney('0', ...xs);
const paidOf = (e: BookEntry) => sum(e.payments.map((p) => p.amount));
const owed = (e: BookEntry) => subtractMoney(e.total, paidOf(e));
/** One value per payment, one under the other when an entry was paid in parts. */
const each = (e: BookEntry, pick: (p: PaymentBrief) => string | null) => {
  const all = e.payments.map((p) => pick(p) ?? '—');
  return all.some((x) => x !== '—') ? all.join('\n') : null;
};

function paymentCells(e: BookEntry): Row {
  return {
    payment: e.payments.length ? e.payments.map((p) => PAYMENT_METHOD_LABELS[p.method]).join('\n') : 'Not paid',
    bank: each(e, (p) => p.bankName),
    chequeNo: each(e, (p) => p.chequeNo),
    clearance: each(e, (p) => (p.method !== 'cheque' ? null : (p.clearedOn ?? 'Pending'))),
    reference: each(e, (p) => p.momoRef ?? p.transferRef),
    enteredBy: e.enteredByName,
  };
}

const PAYMENT_COLUMNS: Section['columns'] = [
  { key: 'payment', label: 'Payment', type: 'text' },
  { key: 'bank', label: 'Bank', type: 'text' },
  { key: 'chequeNo', label: 'Cheque no.', type: 'text' },
  { key: 'clearance', label: 'Clearance', type: 'date' },
  { key: 'reference', label: 'MoMo / transfer ref.', type: 'text', excelOnly: true },
  { key: 'enteredBy', label: 'Entered by', type: 'text' },
];

export function buildRegisterBook(input: BookEntry[], meta: { from: string | null; to: string | null; generatedAt: string }): RegisterBook {
  const entries = [...input].sort((a, b) => a.invoiceDate.localeCompare(b.invoiceDate));
  const of = (r: Register) => entries.filter((e) => e.register === r);
  const totalOf = (r: Register) => sum(of(r).map((e) => e.total));
  const outstanding = sum(entries.map(owed));

  /** "Still to pay" prints only when something in the register is owed. */
  const section = (key: Register, title: string, columns: Section['columns'], rows: Row[]): Section => {
    const owing = sum(of(key).map(owed));
    return {
      key,
      title,
      columns: [
        ...columns,
        ...PAYMENT_COLUMNS,
        { key: 'balance', label: 'Still to pay', type: 'money', ...(toPesewas(owing) ? {} : { excelOnly: true }) },
        { key: 'invoiceNo', label: 'Invoice no.', type: 'text', excelOnly: true },
        { key: 'notes', label: 'Notes', type: 'text', excelOnly: true },
      ],
      rows,
      totals: rows.length ? { date: 'Total', amount: totalOf(key), balance: owing } : null,
    };
  };
  const common = (e: BookEntry): Row => ({ date: e.invoiceDate, supplier: e.supplierName, ...paymentCells(e), balance: owed(e), invoiceNo: e.invoiceNo, notes: e.notes });

  const medication = section(
    'medication',
    'Medication purchases',
    [
      { key: 'date', label: 'Date', type: 'date' },
      { key: 'supplier', label: 'Supplier', type: 'text' },
      { key: 'items', label: 'Items', type: 'text', excelOnly: true },
      { key: 'amount', label: 'Amount', type: 'money' },
    ],
    of('medication').map((e) => ({ ...common(e), items: e.lines.map((l) => l.description).join('; ') || null, amount: e.total })),
  );
  const general = section(
    'general',
    'General item purchases',
    [
      { key: 'date', label: 'Date', type: 'date' },
      { key: 'item', label: 'Item', type: 'text' },
      { key: 'qty', label: 'Qty', type: 'number' },
      { key: 'unitCost', label: 'Unit cost', type: 'money', excelOnly: true },
      { key: 'amount', label: 'Total cost', type: 'money' },
      { key: 'supplier', label: 'Supplier', type: 'text' },
    ],
    // One row per item. What is owed belongs to the whole entry, so it shows once.
    of('general').flatMap((e) =>
      (e.lines.length ? e.lines : [{ description: 'General items', qty: 1, unitCost: e.total, lineTotal: e.total }]).map((l, i) => ({
        ...common(e),
        item: l.description,
        qty: l.qty,
        unitCost: multiplyMoney(l.unitCost, 1),
        amount: l.lineTotal,
        ...(i ? { balance: null } : {}),
      })),
    ),
  );
  const service = section(
    'service',
    'Services and allowances',
    [
      { key: 'date', label: 'Date', type: 'date' },
      { key: 'description', label: SERVICE_DESCRIPTION_LABEL, type: 'text' },
      { key: 'amount', label: 'Amount', type: 'money' },
    ],
    of('service').map((e) => ({ ...common(e), description: e.lines.map((l) => l.description).join('; ') || null, amount: e.total })),
  );

  const months = [...new Set(entries.map((e) => e.invoiceDate.slice(0, 7)))].map((month) => {
    const pick = (r: Register) => sum(of(r).filter((e) => e.invoiceDate.startsWith(month)).map((e) => e.total));
    const [m, g, s] = [pick('medication'), pick('general'), pick('service')];
    return { month, medication: m, general: g, service: s, combined: addMoney(m, g, s) };
  });
  const grand = { medication: totalOf('medication'), general: totalOf('general'), service: totalOf('service') };
  const combined = addMoney(grand.medication, grand.general, grand.service);
  const monthly: Section = {
    key: 'monthly',
    title: 'Monthly expenditure summary',
    columns: [
      { key: 'month', label: 'Month', type: 'text' },
      { key: 'medication', label: 'Medication', type: 'money' },
      { key: 'general', label: 'General items', type: 'money' },
      { key: 'service', label: 'Services', type: 'money' },
      { key: 'combined', label: 'Combined', type: 'money' },
    ],
    rows: months,
    totals: months.length ? { month: 'Total', ...grand, combined } : null,
  };

  const bySupplier = new Map<string, BookEntry[]>();
  for (const e of entries) if (e.supplierName) bySupplier.set(e.supplierName, [...(bySupplier.get(e.supplierName) ?? []), e]);
  const supplierRows = [...bySupplier]
    .map(([supplier, es]) => ({ supplier, entries: es.length, amount: sum(es.map((e) => e.total)), paid: sum(es.map(paidOf)), balance: sum(es.map(owed)) }))
    .sort((a, b) => toPesewas(b.amount) - toPesewas(a.amount) || a.supplier.localeCompare(b.supplier));
  const suppliers: Section = {
    key: 'suppliers',
    title: 'Totals by supplier',
    columns: [
      { key: 'supplier', label: 'Supplier', type: 'text' },
      { key: 'entries', label: 'Purchases', type: 'number' },
      { key: 'amount', label: 'Total', type: 'money' },
      { key: 'paid', label: 'Paid', type: 'money' },
      { key: 'balance', label: 'Still to pay', type: 'money' },
    ],
    rows: supplierRows,
    totals: supplierRows.length
      ? { supplier: 'Total', entries: supplierRows.reduce((n, r) => n + r.entries, 0), amount: sum(supplierRows.map((r) => r.amount)), paid: sum(supplierRows.map((r) => r.paid)), balance: sum(supplierRows.map((r) => r.balance)) }
      : null,
  };

  const payments = entries.flatMap((e) => e.payments);
  const methodRows = PAYMENT_METHODS.map((m) => {
    const mine = payments.filter((p) => p.method === m);
    return {
      method: PAYMENT_METHOD_LABELS[m],
      count: mine.length,
      cleared: sum(mine.filter((p) => p.status === 'cleared').map((p) => p.amount)),
      pending: sum(mine.filter((p) => p.status === 'pending').map((p) => p.amount)),
      amount: sum(mine.map((p) => p.amount)),
    };
  }).filter((r) => r.count > 0);
  const methods: Section = {
    key: 'methods',
    title: 'Payments by method',
    columns: [
      { key: 'method', label: 'Method', type: 'text' },
      { key: 'count', label: 'Payments', type: 'number' },
      { key: 'cleared', label: 'Cleared', type: 'money' },
      { key: 'pending', label: 'Pending', type: 'money' },
      { key: 'amount', label: 'Total', type: 'money' },
    ],
    rows: methodRows,
    totals: methodRows.length
      ? { method: 'Total', count: payments.length, cleared: sum(methodRows.map((r) => r.cleared)), pending: sum(methodRows.map((r) => r.pending)), amount: sum(methodRows.map((r) => r.amount)) }
      : null,
  };

  const pending = payments.filter((p) => p.method === 'cheque' && p.status === 'pending');
  return {
    title: 'Purchase register',
    ...meta,
    summary: { total: combined, ...grand, entries: entries.length, outstanding, pendingCheques: { count: pending.length, amount: sum(pending.map((p) => p.amount)) } },
    sections: [medication, general, service, monthly, methods, suppliers],
  };
}

/** Whether an edit changed the entry itself. Its payments are logged one by one, so they do not count here. */
export function entryChanged(before: ReturnType<typeof describeEntry>, after: ReturnType<typeof describeEntry>) {
  return JSON.stringify({ ...before, payments: null }) !== JSON.stringify({ ...after, payments: null });
}

/** An entry as the audit log keeps it before and after a correction: plain sentences for lines and payments, not ids. */
export function describeEntry(d: InvoiceDetail) {
  return {
    supplier: d.supplierName,
    invoiceNo: d.invoiceNo,
    invoiceDate: d.invoiceDate,
    register: d.register,
    total: d.total,
    notes: d.notes,
    lines: d.lines.map((l) => `${l.qty} × ${l.description}${d.register === 'general' ? ` at ${formatGHS(multiplyMoney(l.unitCost, 1))}` : ''} = ${formatGHS(l.lineTotal)}${l.batchNo ? `, batch ${l.batchNo}, expires ${l.expiryDate}` : ''}`),
    payments: d.payments
      .filter((p) => p.status === 'pending' || p.status === 'cleared')
      .map((p) => [`${formatGHS(p.amount)} ${PAYMENT_METHOD_LABELS[p.method]}`, p.bankName, p.chequeNo ?? p.momoRef ?? p.transferRef, `paid ${p.paidOn}`, p.status === 'pending' ? 'pending' : `cleared ${p.clearedOn}`].filter(Boolean).join(', ')),
  };
}
