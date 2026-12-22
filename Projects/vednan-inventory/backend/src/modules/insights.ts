/**
 * The dashboard and the six reports (on screen, Excel and PDF).
 *
 * Money figures are left out of the dashboard for roles that cannot see
 * payments (Storekeeper), matching what their screen shows.
 */
import { addMoney, buildRegisterBook, can, STOCK_REPORTS, subtractMoney, toPesewas, type ActivityItem, type DashboardSummary, type MonthlySpend, type RegisterBook, type Report, type ReportName } from '@vednan/shared';
import { and, asc, desc, eq, gte, inArray, lte, ne, notInArray, notLike, sql, type SQL } from 'drizzle-orm';
import { schema as s, type Db } from '../db/client.ts';
import type { Handlers } from '../http/route.ts';
import { fileName, reportToPdf, reportToXlsx } from '../lib/export.ts';
import { registerBookToPdf, registerBookToXlsx } from '../lib/register-files.ts';
import { forbidden } from '../lib/errors.ts';
import { iso, nextDay, todayOf } from '../lib/paging.ts';
import { UNKNOWN_SUPPLIER } from '../lib/prototype.ts';
import { expiring, lowStock } from './alerts.ts';
import { audit } from './audit.ts';
import { productViews } from './catalogue.ts';
import { enteredBy, paymentBriefs } from './purchasing.ts';
import { loadSettings } from './settings-store.ts';

const rowsOf = <T>(result: unknown) => (result as { rows: T[] }).rows;
const money = (v: unknown) => addMoney('0', String(v ?? '0'));
const addMonths = (month: string, n: number) => {
  const [y, m] = month.split('-').map(Number) as [number, number];
  return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7);
};

/** Spend per register per month from `first` (YYYY-MM) for `count` months; months with nothing are zero. */
async function spendByMonth(db: Db, first: string, count: number, supplierId?: string): Promise<MonthlySpend[]> {
  const last = addMonths(first, count);
  const result = await db.execute(sql`
    SELECT to_char(invoice_date, 'YYYY-MM') AS month, register, sum(total)::text AS total
    FROM invoices
    WHERE status <> 'voided' AND invoice_date >= ${`${first}-01`} AND invoice_date < ${`${last}-01`}
      ${supplierId ? sql`AND supplier_id = ${supplierId}` : sql``}
    GROUP BY 1, 2`);
  const got = rowsOf<{ month: string; register: string; total: string }>(result);
  return Array.from({ length: count }, (_, i) => {
    const month = addMonths(first, i);
    const pick = (reg: string) => money(got.find((g) => g.month === month && g.register === reg)?.total);
    const medication = pick('medication');
    const general = pick('general');
    const service = pick('service');
    return { month, medication, general, service, total: addMoney(medication, general, service) };
  });
}

/* ---------- Recent activity ---------- */

const ENTITY_LABEL: Record<string, string> = { invoice: 'invoice', payment: 'payment', issue: 'stock issue', session: 'session', adjustment: 'adjustment', count: 'stock count', transfer: 'transfer', product: 'product', supplier: 'supplier', user: 'staff account', device: 'device', settings: 'settings', report: 'report', void_request: 'void request' };
const METHOD: Record<string, string> = { cheque: 'cheque', momo: 'MoMo', cash: 'cash', bank_transfer: 'bank transfer' };

async function recentActivity(db: Db, limit: number): Promise<ActivityItem[]> {
  const rows = await db
    .select({ a: s.auditLog, userName: s.users.name })
    .from(s.auditLog)
    .leftJoin(s.users, eq(s.users.id, s.auditLog.userId))
    .where(and(notLike(sql`${s.auditLog.action}::text`, 'sign_%'), notInArray(s.auditLog.action, ['lockout', 'export', 'backup'])))
    .orderBy(desc(s.auditLog.at))
    .limit(limit);
  return rows.map(({ a, userName }) => {
    const name = userName ?? 'System';
    const after = (a.after ?? {}) as Record<string, unknown>;
    let summary = `${name}: ${a.action.replace('_', ' ')} ${ENTITY_LABEL[a.entity] ?? a.entity}`;
    if (a.entity === 'issue' && a.action === 'create') summary = `${name} issued stock to ${String(after.issuedTo ?? '')}`;
    else if (a.entity === 'payment' && a.action === 'create') summary = `${name} recorded a GH₵ ${String(after.amount ?? '')} ${METHOD[String(after.method)] ?? ''} payment`;
    else if (a.entity === 'payment' && a.action === 'clear_cheque') summary = `${name} marked cheque ${String(after.chequeNo ?? '')} as cleared`;
    else if (a.entity === 'invoice' && a.action === 'receive') summary = `${name} received ${String(after.invoiceNo ?? 'an invoice')} into stock`;
    else if (a.entity === 'invoice' && a.action === 'create') summary = `${name} recorded ${after.invoiceNo ? String(after.invoiceNo) : `a ${String(after.register ?? '')} entry`}`;
    else if (a.entity === 'adjustment' && a.action === 'create') summary = `${name} asked to adjust stock`;
    else if (a.entity === 'transfer' && a.action === 'create') summary = `${name} moved stock between places`;
    else if (a.entity === 'void_request' && a.action === 'create') summary = `${name} asked to void ${after.paymentId ? 'a payment' : 'an entry'}`;
    else if (a.entity === 'void_request') summary = `${name} ${a.action === 'approve' ? 'approved' : 'rejected'} a void`;
    else if (a.entity === 'count' && a.action === 'approve') summary = `${name} approved a stock count`;
    else if (a.entity === 'count' && a.action === 'create') summary = `${name} started a stock count`;
    else if (a.entity === 'count' && a.action === 'update' && after.status === 'submitted') summary = `${name} submitted a stock count`;
    else if (a.entity === 'device' && a.action === 'create') summary = `${name} asked to sign in on a new device`;
    else if (a.entity === 'device' && a.action === 'approve') summary = `${name} approved a device`;
    else if (a.entity === 'import' && a.action === 'create') summary = `${name} imported the old register`;
    return { at: iso(a.at), userName, action: a.action, entity: a.entity, entityId: a.entityId, summary };
  });
}

/* ---------- Dashboard ---------- */

async function dashboard(db: Db, now: Date, seesMoney: boolean): Promise<DashboardSummary> {
  const today = todayOf(now);
  const thisMonth = today.slice(0, 7);
  const [products, soon, low, activity, batches] = await Promise.all([
    productViews(db, today, eq(s.products.isActive, true)),
    expiring(db, today, 90, true),
    lowStock(db, today),
    recentActivity(db, 10),
    db.select({ n: sql<number>`count(DISTINCT ${s.stockLevels.batchId})::int` }).from(s.stockLevels).where(sql`${s.stockLevels.onHand} > 0`),
  ]);
  let moneyKpis = {
    pendingCheques: { count: 0, amount: '0.00' },
    spendThisMonth: '0.00',
    spendLastMonth: '0.00',
    outstandingToSuppliers: '0.00',
  };
  let spend: MonthlySpend[] = [];
  let topSuppliers: DashboardSummary['topSuppliers'] = [];
  if (seesMoney) {
    const [cheques, outstanding, top, months] = await Promise.all([
      db
        .select({ count: sql<number>`count(*)::int`, amount: sql<string>`coalesce(sum(${s.payments.amount}), 0)::text` })
        .from(s.payments)
        .where(and(eq(s.payments.method, 'cheque'), eq(s.payments.status, 'pending'))),
      db.execute(sql`
        SELECT coalesce(sum(i.total - coalesce(p.paid, 0)), 0)::text AS owed
        FROM invoices i
        LEFT JOIN (SELECT invoice_id, sum(amount) AS paid FROM payments WHERE status IN ('pending','cleared') GROUP BY invoice_id) p ON p.invoice_id = i.id
        WHERE i.status <> 'voided'`),
      db
        .select({ supplierId: s.suppliers.id, name: s.suppliers.name, total: sql<string>`sum(${s.invoices.total})::text` })
        .from(s.invoices)
        .innerJoin(s.suppliers, eq(s.suppliers.id, s.invoices.supplierId))
        .where(and(ne(s.invoices.status, 'voided'), gte(s.invoices.invoiceDate, new Date(now.getTime() - 365 * 86_400_000).toISOString().slice(0, 10))))
        .groupBy(s.suppliers.id)
        .orderBy(sql`sum(${s.invoices.total}) DESC`)
        .limit(5),
      spendByMonth(db, addMonths(thisMonth, -11), 12),
    ]);
    spend = months;
    topSuppliers = top.map((t) => ({ ...t, total: money(t.total) }));
    moneyKpis = {
      pendingCheques: { count: Number(cheques[0]?.count ?? 0), amount: money(cheques[0]?.amount) },
      spendThisMonth: spend.at(-1)!.total,
      spendLastMonth: spend.at(-2)!.total,
      outstandingToSuppliers: money(rowsOf<{ owed: string }>(outstanding)[0]?.owed),
    };
  }
  return {
    generatedAt: now.toISOString(),
    kpis: {
      stockValue: addMoney('0', ...products.map((p) => p.stockValue)),
      productCount: products.length,
      batchCount: Number(batches[0]?.n ?? 0),
      itemsBelowReorder: products.filter((p) => p.stockStatus === 'low').length,
      itemsOutOfStock: products.filter((p) => p.stockStatus === 'out').length,
      expiringIn30Days: soon.filter((e) => e.expiryStatus === 'within_30').length,
      expiredWithStock: soon.filter((e) => e.expiryStatus === 'expired').length,
      ...moneyKpis,
    },
    spendByMonth: spend,
    topSuppliers,
    lowStock: low.slice(0, 6),
    expiring: soon.slice(0, 6),
    recentActivity: activity,
  };
}

/* ---------- Reports ---------- */

const KIND: Record<string, string> = { medical: 'Medical', general: 'General', service: 'Services' };
const MOVE: Record<string, string> = { receive: 'Received', issue: 'Issued', transfer_in: 'Transfer in', transfer_out: 'Transfer out', adjust: 'Adjustment', return: 'Returned', expire: 'Expired', damage: 'Damaged' };

interface ReportInput {
  from?: string;
  to?: string;
  supplierId?: string;
  locationId?: string;
}

export async function buildReport(db: Db, name: ReportName, q: ReportInput, now: Date): Promise<Report> {
  const r = await reportRows(db, name, q, now);
  if (!r.totals) return r;
  // Totals: every money and number column the report did not total itself.
  const totals = { ...r.totals };
  for (const c of r.columns) {
    if (c.key in totals) continue;
    if (c.type === 'money') totals[c.key] = addMoney('0', ...r.rows.map((row) => String(row[c.key] ?? '0')));
    if (c.type === 'number') totals[c.key] = r.rows.reduce((n, row) => n + Number(row[c.key] ?? 0), 0);
  }
  return { ...r, totals };
}

async function reportRows(db: Db, name: ReportName, q: ReportInput, now: Date): Promise<Report> {
  const today = todayOf(now);
  const base = { name, from: q.from ?? null, to: q.to ?? null, generatedAt: now.toISOString() };
  const invoiceRange: SQL | undefined = and(
    ne(s.invoices.status, 'voided'),
    q.from ? gte(s.invoices.invoiceDate, q.from) : undefined,
    q.to ? lte(s.invoices.invoiceDate, q.to) : undefined,
    q.supplierId ? eq(s.invoices.supplierId, q.supplierId) : undefined,
  );
  switch (name) {
    case 'monthly-spend': {
      const [first] = await db.select({ d: sql<string | null>`to_char(min(${s.invoices.invoiceDate}), 'YYYY-MM')`, l: sql<string | null>`to_char(max(${s.invoices.invoiceDate}), 'YYYY-MM')` }).from(s.invoices).where(invoiceRange);
      const start = q.from?.slice(0, 7) ?? first?.d;
      const end = q.to?.slice(0, 7) ?? (first?.l && first.l > thisMonthOf(today) ? first.l : thisMonthOf(today));
      let rows: MonthlySpend[] = [];
      if (start && start <= end) {
        const count = monthsBetween(start, end) + 1;
        rows = (await spendByMonth(db, start, Math.min(count, 120), q.supplierId)).filter((m) => toPesewas(m.total) !== 0 || (q.from && q.to));
      }
      return {
        ...base,
        title: 'Monthly expenditure',
        columns: [
          { key: 'month', label: 'Month', type: 'text' },
          { key: 'medication', label: 'Medication', type: 'money' },
          { key: 'general', label: 'General', type: 'money' },
          { key: 'service', label: 'Services', type: 'money' },
          { key: 'total', label: 'Total', type: 'money' },
        ],
        rows,
        totals: { month: 'Total' },
      };
    }
    case 'supplier-summary': {
      const rows = await db
        .select({
          supplier: s.suppliers.name,
          kind: s.suppliers.kind,
          invoices: sql<number>`count(*)::int`,
          invoiced: sql<string>`sum(${s.invoices.total})::text`,
          paid: sql<string>`coalesce(sum((SELECT sum(p.amount) FROM payments p WHERE p.invoice_id = invoices.id AND p.status IN ('pending','cleared'))), 0)::text`,
        })
        .from(s.invoices)
        .innerJoin(s.suppliers, eq(s.suppliers.id, s.invoices.supplierId))
        .where(invoiceRange)
        .groupBy(s.suppliers.id)
        .orderBy(s.suppliers.name);
      return {
        ...base,
        title: 'Supplier summary',
        columns: [
          { key: 'supplier', label: 'Supplier', type: 'text' },
          { key: 'kind', label: 'Type', type: 'text' },
          { key: 'invoices', label: 'Invoices', type: 'number' },
          { key: 'invoiced', label: 'Invoiced', type: 'money' },
          { key: 'paid', label: 'Paid', type: 'money' },
          { key: 'balance', label: 'Balance', type: 'money' },
        ],
        rows: rows.map((x) => ({ supplier: x.supplier, kind: KIND[x.kind] ?? x.kind, invoices: Number(x.invoices), invoiced: money(x.invoiced), paid: money(x.paid), balance: subtractMoney(money(x.invoiced), money(x.paid)) })),
        totals: { supplier: 'Total' },
      };
    }
    case 'payment-summary': {
      const rows = await db
        .select({
          method: s.payments.method,
          count: sql<number>`count(*)::int`,
          cleared: sql<string>`coalesce(sum(${s.payments.amount}) FILTER (WHERE ${s.payments.status} = 'cleared'), 0)::text`,
          pending: sql<string>`coalesce(sum(${s.payments.amount}) FILTER (WHERE ${s.payments.status} = 'pending'), 0)::text`,
          bounced: sql<string>`coalesce(sum(${s.payments.amount}) FILTER (WHERE ${s.payments.status} = 'bounced'), 0)::text`,
        })
        .from(s.payments)
        .innerJoin(s.invoices, eq(s.invoices.id, s.payments.invoiceId))
        .where(
          and(
            ne(s.payments.status, 'voided'),
            q.from ? gte(s.payments.paidOn, q.from) : undefined,
            q.to ? lte(s.payments.paidOn, q.to) : undefined,
            q.supplierId ? eq(s.invoices.supplierId, q.supplierId) : undefined,
          ),
        )
        .groupBy(s.payments.method)
        .orderBy(s.payments.method);
      const label: Record<string, string> = { cheque: 'Cheque', momo: 'MoMo', cash: 'Cash', bank_transfer: 'Bank transfer' };
      return {
        ...base,
        title: 'Payment summary',
        columns: [
          { key: 'method', label: 'Method', type: 'text' },
          { key: 'count', label: 'Payments', type: 'number' },
          { key: 'cleared', label: 'Cleared', type: 'money' },
          { key: 'pending', label: 'Pending', type: 'money' },
          { key: 'bounced', label: 'Bounced', type: 'money' },
        ],
        rows: rows.map((x) => ({ method: label[x.method] ?? x.method, count: Number(x.count), cleared: money(x.cleared), pending: money(x.pending), bounced: money(x.bounced) })),
        totals: { method: 'Total' },
      };
    }
    case 'stock-valuation': {
      // Usable stock only; expired stock is on the expired-stock report.
      const result = await db.execute(sql`
        SELECT p.name AS product, coalesce(p.strength, '') AS strength, c.name AS category,
               coalesce(sum(sl.on_hand) FILTER (WHERE b.expiry_date >= ${today}), 0)::int AS on_hand,
               coalesce(sum(sl.on_hand * b.unit_cost) FILTER (WHERE b.expiry_date >= ${today}), 0)::numeric(14,2)::text AS value
        FROM products p
        JOIN categories c ON c.id = p.category_id
        LEFT JOIN stock_levels sl ON sl.product_id = p.id AND sl.on_hand > 0 ${q.locationId ? sql`AND sl.location_id = ${q.locationId}` : sql``}
        LEFT JOIN batches b ON b.id = sl.batch_id
        GROUP BY p.id, c.name
        HAVING p.is_active OR coalesce(sum(sl.on_hand), 0) > 0
        ORDER BY p.name, p.strength`);
      return {
        ...base,
        title: 'Stock valuation',
        columns: [
          { key: 'product', label: 'Product', type: 'text' },
          { key: 'strength', label: 'Strength', type: 'text' },
          { key: 'category', label: 'Category', type: 'text' },
          { key: 'onHand', label: 'On hand', type: 'number' },
          { key: 'value', label: 'Value', type: 'money' },
        ],
        rows: rowsOf<{ product: string; strength: string; category: string; on_hand: number; value: string }>(result).map((x) => ({ product: x.product, strength: x.strength, category: x.category, onHand: Number(x.on_hand), value: money(x.value) })),
        totals: { product: 'Total' },
      };
    }
    case 'expiry-losses': {
      const rows = (await expiring(db, today, 0, true)).filter((e) => e.daysToExpiry < 0 && (!q.from || e.expiryDate >= q.from) && (!q.to || e.expiryDate <= q.to));
      return {
        ...base,
        title: 'Expired stock',
        columns: [
          { key: 'product', label: 'Product', type: 'text' },
          { key: 'batch', label: 'Batch', type: 'text' },
          { key: 'expired', label: 'Expired on', type: 'date' },
          { key: 'qty', label: 'Quantity', type: 'number' },
          { key: 'value', label: 'Value', type: 'money' },
        ],
        rows: rows.map((e) => ({ product: e.productName, batch: e.batchNo, expired: e.expiryDate, qty: e.onHand, value: e.value })),
        totals: { product: 'Total' },
      };
    }
    case 'movement-history': {
      const rows = await db
        .select({ movedAt: s.stockMovements.movedAt, product: s.products.name, batch: s.batches.batchNo, location: s.locations.name, type: s.stockMovements.type, qty: s.stockMovements.qty, by: s.users.name, reason: s.stockMovements.reason })
        .from(s.stockMovements)
        .innerJoin(s.products, eq(s.products.id, s.stockMovements.productId))
        .innerJoin(s.batches, eq(s.batches.id, s.stockMovements.batchId))
        .innerJoin(s.locations, eq(s.locations.id, s.stockMovements.locationId))
        .leftJoin(s.users, eq(s.users.id, s.stockMovements.createdBy))
        .where(
          and(
            q.from ? gte(s.stockMovements.movedAt, `${q.from}T00:00:00Z`) : undefined,
            q.to ? sql`${s.stockMovements.movedAt} < ${nextDay(q.to)}` : undefined,
            q.locationId ? eq(s.stockMovements.locationId, q.locationId) : undefined,
          ),
        )
        .orderBy(desc(s.stockMovements.movedAt), desc(s.stockMovements.createdAt))
        .limit(5000);
      return {
        ...base,
        title: 'Movement history',
        columns: [
          { key: 'date', label: 'Date', type: 'date' },
          { key: 'product', label: 'Product', type: 'text' },
          { key: 'batch', label: 'Batch', type: 'text' },
          { key: 'location', label: 'Location', type: 'text' },
          { key: 'type', label: 'Type', type: 'text' },
          { key: 'qty', label: 'Qty', type: 'number' },
          { key: 'by', label: 'By', type: 'text' },
          { key: 'reason', label: 'Reason', type: 'text' },
        ],
        rows: rows.map((m) => ({ date: iso(m.movedAt).slice(0, 10), product: m.product, batch: m.batch, location: m.location, type: MOVE[m.type] ?? m.type, qty: m.qty, by: m.by, reason: m.reason })),
        totals: null,
      };
    }
  }
}

const thisMonthOf = (today: string) => today.slice(0, 7);
function monthsBetween(a: string, b: string) {
  const [ay, am] = a.split('-').map(Number) as [number, number];
  const [by, bm] = b.split('-').map(Number) as [number, number];
  return (by - ay) * 12 + (bm - am);
}

/** All three registers with their payment details, for the clinic's own file. Voided entries are left out. */
export async function registerBook(db: Db, q: { from?: string; to?: string }, now: Date): Promise<RegisterBook> {
  const rows = await db
    .select({ i: s.invoices, supplierName: s.suppliers.name, userName: s.users.name })
    .from(s.invoices)
    .leftJoin(s.suppliers, eq(s.suppliers.id, s.invoices.supplierId))
    .leftJoin(s.users, eq(s.users.id, s.invoices.createdBy))
    .where(and(ne(s.invoices.status, 'voided'), q.from ? gte(s.invoices.invoiceDate, q.from) : undefined, q.to ? lte(s.invoices.invoiceDate, q.to) : undefined))
    .orderBy(asc(s.invoices.invoiceDate), asc(s.invoices.createdAt));
  const lines = new Map<string, (typeof s.invoiceLines.$inferSelect)[]>();
  const payments: Awaited<ReturnType<typeof paymentBriefs>> = new Map();
  const ids = rows.map((r) => r.i.id);
  for (let k = 0; k < ids.length; k += 1000) {
    const some = ids.slice(k, k + 1000);
    for (const l of await db.select().from(s.invoiceLines).where(inArray(s.invoiceLines.invoiceId, some)).orderBy(asc(s.invoiceLines.lineNo))) lines.set(l.invoiceId, [...(lines.get(l.invoiceId) ?? []), l]);
    for (const [id, p] of await paymentBriefs(db, some)) payments.set(id, p);
  }
  return buildRegisterBook(
    rows.map(({ i, supplierName, userName }) => ({
      ...i,
      // The import files old general purchases with no supplier under a stand-in name.
      supplierName: supplierName === UNKNOWN_SUPPLIER ? null : supplierName,
      enteredByName: enteredBy(i, userName),
      notes: i.isHistorical ? i.notes?.replace(/\s*Imported from the old register.*$/, '') || null : i.notes,
      lines: lines.get(i.id) ?? [],
      payments: payments.get(i.id) ?? [],
    })),
    { from: q.from ?? null, to: q.to ?? null, generatedAt: now.toISOString() },
  );
}

const MIME = { xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', pdf: 'application/pdf' } as const;

export const insightHandlers: Handlers = {
  dashboardSummary: async ({ ctx }) => dashboard(ctx.db, ctx.now, can(ctx.auth!.user.role, 'payments.view')),

  registerBook: async ({ query, ctx }) => {
    const book = await registerBook(ctx.db, query, ctx.now);
    if (query.format === 'json') return book;
    const { clinicName } = await loadSettings(ctx.db);
    const file = query.format === 'xlsx' ? Buffer.from(registerBookToXlsx(book, clinicName)) : await registerBookToPdf(book, clinicName);
    await audit(ctx, 'export', 'report', null, null, { name: 'purchase-register', format: query.format, from: query.from ?? null, to: query.to ?? null, entries: book.summary.entries });
    await ctx.reply
      .header('Content-Type', MIME[query.format])
      .header('Content-Disposition', `attachment; filename="purchase-register-${todayOf(ctx.now)}.${query.format}"`)
      .header('Cache-Control', 'no-store')
      .send(file);
    return undefined as never;
  },

  getReport: async ({ params, query, ctx }) => {
    const role = ctx.auth!.user.role;
    if (!can(role, 'reports.export') && !(STOCK_REPORTS as readonly string[]).includes(params.name)) throw forbidden('Your role can export stock reports only');
    const report = await buildReport(ctx.db, params.name, query, ctx.now);
    if (query.format === 'json') return report;
    const { clinicName } = await loadSettings(ctx.db);
    const file = query.format === 'xlsx' ? Buffer.from(reportToXlsx(report, clinicName)) : await reportToPdf(report, clinicName);
    await audit(ctx, 'export', 'report', null, null, { name: params.name, format: query.format, from: query.from ?? null, to: query.to ?? null, rows: report.rows.length });
    await ctx.reply
      .header('Content-Type', MIME[query.format])
      .header('Content-Disposition', `attachment; filename="${fileName(report, query.format)}"`)
      .header('Cache-Control', 'no-store')
      .send(file);
    return undefined as never;
  },
};
