/**
 * The dashboard and the six reports (on screen, Excel and PDF).
 *
 * Money figures are left out of the dashboard for roles that cannot see
 * payments (Storekeeper), matching what their screen shows.
 */
import { addMoney, buildRegisterBook, can, STOCK_REPORTS, subtractMoney, toPesewas, type DashboardSummary, type MonthlySpend, type Register, type RegisterBook, type Report, type ReportName } from '@vednan/shared';
import { and, asc, desc, eq, gte, inArray, lte, ne, sql, type SQL } from 'drizzle-orm';
import { schema as s, type Db } from '../db/client.ts';
import type { Handlers } from '../http/route.ts';
import { fileName, formatDay, reportToPdf, reportToXlsx } from '../lib/export.ts';
import { registerBookToPdf, registerBookToXlsx } from '../lib/register-files.ts';
import { forbidden } from '../lib/errors.ts';
import { iso, nextDay, todayOf } from '../lib/paging.ts';
import { UNKNOWN_SUPPLIER } from '../lib/prototype.ts';
import { expiring } from './alerts.ts';
import { audit } from './audit.ts';
import { productViews } from './catalogue.ts';
import { enteredBy, invoiceList, paymentBriefs } from './purchasing.ts';
import { loadSettings } from './settings-store.ts';

const rowsOf = <T>(result: unknown) => (result as { rows: T[] }).rows;
const money = (v: unknown) => addMoney('0', String(v ?? '0'));
const addMonths = (month: string, n: number) => {
  const [y, m] = month.split('-').map(Number) as [number, number];
  return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7);
};

const emptyMonth = (month: string): MonthlySpend => ({ month, medication: '0.00', general: '0.00', service: '0.00', total: '0.00' });

/** Spend per register, for every month that has entries, oldest first. */
async function spendInMonths(db: Db, where: SQL | undefined): Promise<Map<string, MonthlySpend>> {
  const result = await db.execute(sql`
    SELECT to_char(day, 'YYYY-MM') AS month, register, sum(total)::text AS total
    FROM (SELECT invoice_date AS day, register, sum(total) AS total FROM invoices WHERE ${where} GROUP BY 1, 2) d
    GROUP BY 1, 2
    ORDER BY 1`);
  const out = new Map<string, MonthlySpend>();
  for (const { month, register, total } of rowsOf<{ month: string; register: Register; total: string }>(result)) {
    const m = { ...(out.get(month) ?? emptyMonth(month)), [register]: money(total) };
    out.set(month, { ...m, total: addMoney(m.medication, m.general, m.service) });
  }
  return out;
}

/* ---------- Dashboard ---------- */

/** Every month from the first entry to now: at least 12, and at most 10 years in case a date was typed wrong. */
async function dashboardMonths(db: Db, thisMonth: string): Promise<MonthlySpend[]> {
  const [range] = await db
    .select({ first: sql<string | null>`to_char(min(${s.invoices.invoiceDate}), 'YYYY-MM')` })
    .from(s.invoices)
    .where(ne(s.invoices.status, 'voided'));
  const yearAgo = addMonths(thisMonth, -11);
  const oldest = addMonths(thisMonth, -119);
  const first = !range?.first || range.first > yearAgo ? yearAgo : range.first < oldest ? oldest : range.first;
  const got = await spendInMonths(db, and(ne(s.invoices.status, 'voided'), gte(s.invoices.invoiceDate, `${first}-01`)));
  return Array.from({ length: monthsBetween(first, thisMonth) + 1 }, (_, i) => got.get(addMonths(first, i)) ?? emptyMonth(addMonths(first, i)));
}

async function dashboard(db: Db, now: Date, seesMoney: boolean): Promise<DashboardSummary> {
  const today = todayOf(now);
  const thisMonth = today.slice(0, 7);
  const latest = (register: string, limit: number) => invoiceList(db, { register, limit, page: 1 });
  const [products, soon, batches, medication, general, service] = await Promise.all([
    productViews(db, today).then((all) => all.filter((p) => p.isActive)),
    expiring(db, today, 90, true),
    db.select({ n: sql<number>`count(DISTINCT ${s.stockLevels.batchId})::int` }).from(s.stockLevels).where(sql`${s.stockLevels.onHand} > 0`),
    latest('medication', 8),
    latest('general', 6),
    latest('service', 6),
  ]);
  let moneyKpis = {
    combinedSpend: '0.00',
    pendingCheques: { count: 0, amount: '0.00' },
    spendThisMonth: '0.00',
    spendLastMonth: '0.00',
    outstandingToSuppliers: '0.00',
  };
  let spend: MonthlySpend[] = [];
  let topSuppliers: DashboardSummary['topSuppliers'] = [];
  if (seesMoney) {
    const [cheques, paid, top, months, all] = await Promise.all([
      db
        .select({ count: sql<number>`count(*)::int`, amount: sql<string>`coalesce(sum(${s.payments.amount}), 0)::text` })
        .from(s.payments)
        .where(and(eq(s.payments.method, 'cheque'), eq(s.payments.status, 'pending'))),
      db.execute(sql`
        SELECT coalesce(sum(p.amount), 0)::text AS paid
        FROM payments p JOIN invoices i ON i.id = p.invoice_id
        WHERE p.status IN ('pending','cleared') AND i.status <> 'voided'`),
      db
        .select({ supplierId: s.suppliers.id, name: s.suppliers.name, total: sql<string>`sum(${s.invoices.total})::text` })
        .from(s.invoices)
        .innerJoin(s.suppliers, eq(s.suppliers.id, s.invoices.supplierId))
        .where(and(ne(s.invoices.status, 'voided'), gte(s.invoices.invoiceDate, new Date(now.getTime() - 365 * 86_400_000).toISOString().slice(0, 10))))
        .groupBy(s.suppliers.id)
        .orderBy(sql`sum(${s.invoices.total}) DESC`)
        .limit(5),
      dashboardMonths(db, thisMonth),
      db.select({ total: sql<string>`coalesce(sum(${s.invoices.total}), 0)::text` }).from(s.invoices).where(ne(s.invoices.status, 'voided')),
    ]);
    spend = months;
    topSuppliers = top.map((t) => ({ ...t, total: money(t.total) }));
    moneyKpis = {
      combinedSpend: money(all[0]?.total),
      pendingCheques: { count: Number(cheques[0]?.count ?? 0), amount: money(cheques[0]?.amount) },
      spendThisMonth: spend.at(-1)!.total,
      spendLastMonth: spend.at(-2)!.total,
      outstandingToSuppliers: subtractMoney(money(all[0]?.total), money(rowsOf<{ paid: string }>(paid)[0]?.paid)),
    };
  }
  return {
    generatedAt: now.toISOString(),
    kpis: {
      purchaseCount: medication.total + general.total + service.total,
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
    recent: { medication: medication.data, general: general.data, service: service.data },
  };
}

/* ---------- Reports ---------- */

const KIND: Record<string, string> = { medical: 'Medical', general: 'General', service: 'Services' };
const MOVE: Record<string, string> = { receive: 'Received', issue: 'Issued', transfer_in: 'Transfer in', transfer_out: 'Transfer out', adjust: 'Adjustment', return: 'Returned', expire: 'Expired', damage: 'Damaged' };

/** How many rows the movement history shows or exports at once. */
const MOST_MOVEMENTS = 5_000;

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
      const got = await spendInMonths(db, invoiceRange);
      const start = q.from?.slice(0, 7);
      const end = q.to?.slice(0, 7);
      // Months with nothing are listed too when a period of up to 10 years was chosen.
      const months = start && end && start <= end ? monthsBetween(start, end) + 1 : 0;
      const rows = months > 0 && months <= 120 ? Array.from({ length: months }, (_, i) => got.get(addMonths(start!, i)) ?? emptyMonth(addMonths(start!, i))) : [...got.values()].filter((m) => toPesewas(m.total) !== 0);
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
        .limit(MOST_MOVEMENTS + 1);
      const cut = rows.length > MOST_MOVEMENTS;
      if (cut) rows.pop();
      return {
        ...base,
        title: 'Movement history',
        // Never leave anything out without saying so.
        note: cut ? `Only the newest ${MOST_MOVEMENTS.toLocaleString('en-GB')} movements are here, back to ${formatDay(iso(rows.at(-1)!.movedAt).slice(0, 10))}. Choose an earlier period to see the rest.` : null,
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
