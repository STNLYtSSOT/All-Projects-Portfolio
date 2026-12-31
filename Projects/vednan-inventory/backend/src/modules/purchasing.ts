/**
 * Invoices for all three registers (medication, general items, services),
 * payments made when an invoice is recorded, receiving into stock,
 * plus the stock level and movement lists.
 *
 * Every write runs in one transaction. The database has the last word: triggers
 * refuse stock going below zero, edits to received or voided invoices, and
 * payments above the invoice total (see drizzle/0001_rules.sql). The checks here
 * come first only so the person gets a clear message.
 */
import {
  addMoney,
  can,
  canRecordRegister,
  expiryStatus,
  multiplyMoney,
  subtractMoney,
  toPesewas,
  type CreateInvoiceParsed,
  type InvoiceDetail,
  type InvoiceListItem,
  type PaymentBrief,
  type Register,
  type PaymentInput,
  type PaymentListItem,
  type StockLevel,
  lineCosts,
  unitCostOf,
} from '@vednan/shared';
import { and, asc, eq, gte, inArray, lte, ne, sql, type SQL } from 'drizzle-orm';
import type { AnyPgColumn } from 'drizzle-orm/pg-core';
import { schema as s, type Db, type Tx } from '../db/client.ts';
import type { Ctx, Handlers } from '../http/route.ts';
import { AppError, conflict, forbidden, invalidState, notFound } from '../lib/errors.ts';
import { iso, isoOrNull, like, paginate, todayOf } from '../lib/paging.ts';
import { audit } from './audit.ts';
import { checkCleared, correctInvoice } from './corrections.ts';
import { movementPage } from './catalogue.ts';

type Q = Db | Tx;
type InvoiceRow = typeof s.invoices.$inferSelect;
type PaymentRow = typeof s.payments.$inferSelect;
export type TxCtx = Omit<Ctx, 'db'> & { db: Tx };

const pgCode = (err: unknown) => (err as { cause?: { code?: string } }).cause?.code ?? (err as { code?: string }).code;
const pgConstraint = (err: unknown) => (err as { cause?: { constraint?: string } }).cause?.constraint ?? (err as { constraint?: string }).constraint ?? '';

/* ---------- Views ---------- */

/** Pending cheques count as paid: the clinic has handed them over. */
const paidSql = sql<string>`(SELECT coalesce(sum(p.amount), 0) FROM payments p WHERE p.invoice_id = invoices.id AND p.status IN ('pending','cleared'))`;
const lineCountSql = sql<number>`(SELECT count(*)::int FROM invoice_lines l WHERE l.invoice_id = invoices.id)`;
const firstLineSql = sql<string | null>`(SELECT l.description FROM invoice_lines l WHERE l.invoice_id = invoices.id ORDER BY l.line_no LIMIT 1)`;

const userNameSql = sql<string | null>`(SELECT u.name FROM users u WHERE u.id = invoices.created_by)`;

/** Rows brought in from the old register name the person in their notes. */
export function enteredBy(i: Pick<InvoiceRow, 'isHistorical' | 'notes'>, userName: string | null) {
  const old = i.isHistorical ? /Imported from the old register, entered by (.+) \(row \d+\)\.$/.exec(i.notes ?? '') : null;
  return old?.[1] ?? userName;
}

/** Live payments per invoice, oldest first, for the registers. */
export async function paymentBriefs(db: Q, invoiceIds: string[]) {
  const out = new Map<string, PaymentBrief[]>();
  if (!invoiceIds.length) return out;
  const rows = await db
    .select({ invoiceId: s.payments.invoiceId, id: s.payments.id, method: s.payments.method, amount: s.payments.amount, bankName: s.banks.name, chequeNo: s.payments.chequeNo, momoRef: s.payments.momoRef, transferRef: s.payments.transferRef, status: s.payments.status, clearedOn: s.payments.clearedOn })
    .from(s.payments)
    .leftJoin(s.banks, eq(s.banks.id, s.payments.bankId))
    .where(and(inArray(s.payments.invoiceId, invoiceIds), inArray(s.payments.status, ['pending', 'cleared'])))
    .orderBy(asc(s.payments.paidOn), asc(s.payments.createdAt));
  for (const { invoiceId, ...p } of rows) out.set(invoiceId, [...(out.get(invoiceId) ?? []), p]);
  return out;
}

function invoiceOut(i: InvoiceRow, supplierName: string | null, paidRaw: string, userName: string | null) {
  const paid = addMoney('0', paidRaw);
  const balance = i.status === 'voided' ? '0.00' : subtractMoney(i.total, paid);
  const { voidedBy: _voidedBy, ...rest } = i;
  return {
    ...rest,
    supplierName,
    enteredByName: enteredBy(i, userName),
    amountPaid: paid,
    balance,
    paymentState: toPesewas(paid) === 0 ? ('unpaid' as const) : toPesewas(balance) > 0 ? ('part_paid' as const) : ('paid' as const),
    receivedAt: isoOrNull(i.receivedAt),
    voidedAt: isoOrNull(i.voidedAt),
    createdAt: iso(i.createdAt),
    updatedAt: iso(i.updatedAt),
  };
}

const paymentStateSql = {
  unpaid: sql`${paidSql} = 0`,
  part_paid: sql`${paidSql} > 0 AND ${s.invoices.status} <> 'voided' AND ${s.invoices.total} > ${paidSql}`,
  paid: sql`${paidSql} > 0 AND (${s.invoices.status} = 'voided' OR ${s.invoices.total} <= ${paidSql})`,
} as const;

const INVOICE_SORT: Record<string, SQL | AnyPgColumn> = {
  invoiceDate: s.invoices.invoiceDate,
  invoiceNo: s.invoices.invoiceNo,
  total: s.invoices.total,
  status: s.invoices.status,
  createdAt: s.invoices.createdAt,
  supplierName: s.suppliers.name,
  amountPaid: paidSql,
  balance: sql`(CASE WHEN ${s.invoices.status} = 'voided' THEN 0 ELSE ${s.invoices.total} - ${paidSql} END)`,
};

export async function invoiceList(db: Q, query: { page: number; limit: number; q?: string; sort?: string; from?: string; to?: string; register?: string; status?: string; supplierId?: string; method?: string; paymentState?: keyof typeof paymentStateSql; owing?: 'true' }) {
  const where = and(
    query.register ? eq(s.invoices.register, query.register as never) : undefined,
    query.status ? eq(s.invoices.status, query.status as never) : undefined,
    // Deleted entries show only when they are asked for.
    query.status ? undefined : ne(s.invoices.status, 'voided'),
    query.supplierId ? eq(s.invoices.supplierId, query.supplierId) : undefined,
    query.method ? sql`EXISTS (SELECT 1 FROM payments p WHERE p.invoice_id = invoices.id AND p.method = ${query.method})` : undefined,
    query.from ? gte(s.invoices.invoiceDate, query.from) : undefined,
    query.to ? lte(s.invoices.invoiceDate, query.to) : undefined,
    query.paymentState ? paymentStateSql[query.paymentState] : undefined,
    query.owing ? sql`${s.invoices.status} <> 'voided' AND ${s.invoices.total} > ${paidSql}` : undefined,
    query.q
      ? sql`(${s.invoices.invoiceNo} ILIKE ${like(query.q)} OR ${s.suppliers.name} ILIKE ${like(query.q)} OR ${s.invoices.notes} ILIKE ${like(query.q)}
          OR (NOT ${s.invoices.isHistorical} AND invoices.created_by IN (SELECT u.id FROM users u WHERE u.name ILIKE ${like(query.q)}))
          OR invoices.id IN (SELECT p.invoice_id FROM payments p LEFT JOIN banks b ON b.id = p.bank_id WHERE p.status IN ('pending','cleared')
            AND (p.cheque_no ILIKE ${like(query.q)} OR p.momo_ref ILIKE ${like(query.q)} OR p.transfer_ref ILIKE ${like(query.q)} OR b.name ILIKE ${like(query.q)} OR replace(p.method::text, '_', ' ') ILIKE ${like(query.q)}))
          OR invoices.id IN (SELECT l.invoice_id FROM invoice_lines l WHERE l.description ILIKE ${like(query.q)}))`
      : undefined,
  );
  const [{ total } = { total: 0 }] = await db
    .select({ total: sql<number>`count(*)::int` })
    .from(s.invoices)
    .leftJoin(s.suppliers, eq(s.suppliers.id, s.invoices.supplierId))
    .where(where);
  const sort = query.sort ?? '-invoiceDate';
  const desc = sort.startsWith('-');
  const key = INVOICE_SORT[desc ? sort.slice(1) : sort] ?? s.invoices.invoiceDate;
  const rows = await db
    .select({ i: s.invoices, supplierName: s.suppliers.name, paid: paidSql, lineCount: lineCountSql, first: firstLineSql, userName: userNameSql })
    .from(s.invoices)
    .leftJoin(s.suppliers, eq(s.suppliers.id, s.invoices.supplierId))
    .where(where)
    .orderBy(desc ? sql`${key} DESC NULLS LAST` : sql`${key} ASC NULLS LAST`, sql`${s.invoices.createdAt} DESC`, sql`${s.invoices.id}`)
    .limit(query.limit)
    .offset((query.page - 1) * query.limit);
  const payments = await paymentBriefs(db, rows.map((r) => r.i.id));
  const data: InvoiceListItem[] = rows.map(({ i, supplierName, paid, lineCount, first, userName }) => {
    const n = Number(lineCount);
    const head = first ?? i.notes ?? '';
    return { ...invoiceOut(i, supplierName, String(paid), userName), lineCount: n, summary: n > 1 ? `${head} + ${n - 1} more` : head, payments: payments.get(i.id) ?? [] };
  });
  return { data, page: query.page, limit: query.limit, total: Number(total) };
}

/** Payment rows with the names the payments and cheques lists show. */
export async function paymentViews(db: Q, where: SQL | undefined, page?: { limit: number; offset: number; order: SQL[] }): Promise<PaymentListItem[]> {
  const q = db
    .select({
      p: s.payments,
      bankName: s.banks.name,
      supplierId: s.invoices.supplierId,
      supplierName: s.suppliers.name,
      invoiceNo: s.invoices.invoiceNo,
      register: s.invoices.register,
      notes: s.invoices.notes,
      first: firstLineSql,
    })
    .from(s.payments)
    .innerJoin(s.invoices, eq(s.invoices.id, s.payments.invoiceId))
    .leftJoin(s.suppliers, eq(s.suppliers.id, s.invoices.supplierId))
    .leftJoin(s.banks, eq(s.banks.id, s.payments.bankId))
    .where(where)
    .orderBy(...(page?.order ?? [asc(s.payments.paidOn), asc(s.payments.createdAt)]));
  const rows = page ? await q.limit(page.limit).offset(page.offset) : await q;
  return rows.map(({ p, notes, first, ...names }) => ({ ...paymentOut(p), ...names, description: first ?? notes ?? '' }));
}

export function paymentOut(p: PaymentRow) {
  const { clearedBy: _c, voidedBy: _v, ...rest } = p;
  return { ...rest, voidedAt: isoOrNull(p.voidedAt), createdAt: iso(p.createdAt), updatedAt: iso(p.updatedAt) };
}

export async function invoiceDetail(db: Q, id: string): Promise<InvoiceDetail> {
  const [row] = await db
    .select({ i: s.invoices, supplierName: s.suppliers.name, paid: paidSql, userName: userNameSql })
    .from(s.invoices)
    .leftJoin(s.suppliers, eq(s.suppliers.id, s.invoices.supplierId))
    .where(eq(s.invoices.id, id));
  if (!row) throw notFound('Invoice');
  const lines = await db
    .select({ l: s.invoiceLines, productName: s.products.name, batchId: s.batches.id })
    .from(s.invoiceLines)
    .leftJoin(s.products, eq(s.products.id, s.invoiceLines.productId))
    .leftJoin(s.batches, and(eq(s.batches.productId, s.invoiceLines.productId), sql`lower(${s.batches.batchNo}) = lower(${s.invoiceLines.batchNo})`))
    .where(eq(s.invoiceLines.invoiceId, id))
    .orderBy(asc(s.invoiceLines.lineNo));
  const draft = row.i.status === 'draft';
  return {
    ...invoiceOut(row.i, row.supplierName, String(row.paid), row.userName),
    lines: lines.map(({ l, productName, batchId }) => ({
      id: l.id,
      invoiceId: l.invoiceId,
      productId: l.productId,
      productName: l.productId ? productName : null,
      description: l.description,
      qty: l.qty,
      unitCost: l.unitCost,
      lineTotal: l.lineTotal,
      batchNo: l.batchNo,
      expiryDate: l.expiryDate,
      batchId: draft ? null : batchId,
    })),
    payments: await paymentViews(db, eq(s.payments.invoiceId, id)),
  };
}

/* ---------- Writes ---------- */

/** Two people changed the same records in opposite order, and the database stopped one of them. */
const CLASHED = new Set(['40P01', '40001']);
const TRIES = 5;

/**
 * Run work in a transaction, turning database refusals into clear API errors. When the database
 * stops it because someone else was changing the same records, nothing was saved, so it is
 * simply done again: the person never notices.
 */
export async function inTx<T>(ctx: Ctx, work: (tx: TxCtx) => Promise<T>): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await ctx.db.transaction((tx) => work({ ...ctx, db: tx }));
    } catch (err) {
      if (!CLASHED.has(pgCode(err) ?? '')) throw explained(err);
      if (attempt === TRIES) throw conflict('Someone else was changing the same records at that moment. Nothing was saved; try again.');
      await new Promise((r) => setTimeout(r, 20 * attempt + Math.random() * 60));
    }
  }
}

function explained(err: unknown) {
  if (err instanceof AppError) return err;
  if (pgCode(err) === '23505') {
    const c = pgConstraint(err);
    if (c === 'invoices_supplier_no_uq') return conflict('This supplier already has an invoice with that number', { invoiceNo: ['Already recorded'] });
    if (c === 'batches_product_batch_uq') return conflict('That batch number is already recorded for this product');
    if (c === 'payments_cheque_uq') return conflict('That cheque number is already recorded for this bank', { chequeNo: ['Already recorded'] });
  }
  if (pgCode(err) === '23503') return invalidState('Something this refers to does not exist (check the supplier, product, bank and location)');
  return err;
}

/**
 * Is another live entry of this supplier (or, for services, any other service) using this number?
 * General items with no supplier may share one: two shops can both have an invoice 001.
 *
 * The database itself keeps numbers unique per supplier, but services have no supplier, so there
 * nothing would stop the same reference saved twice in the same second. Whoever comes first
 * holds the reference until they are done; the next one then sees it is taken.
 */
export async function numberTaken(ctx: TxCtx, register: Register, supplierId: string | null, invoiceNo: string, exceptId?: string) {
  if (!supplierId && register !== 'service') return false;
  if (!supplierId) await ctx.db.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${`reference:${invoiceNo.toLowerCase()}`}, 0))`);
  const [other] = await ctx.db
    .select({ id: s.invoices.id })
    .from(s.invoices)
    .where(
      and(
        supplierId ? eq(s.invoices.supplierId, supplierId) : eq(s.invoices.register, 'service'),
        sql`lower(${s.invoices.invoiceNo}) = lower(${invoiceNo})`,
        ne(s.invoices.status, 'voided'),
        exceptId ? ne(s.invoices.id, exceptId) : undefined,
      ),
    )
    .limit(1);
  return !!other;
}

export const numberTakenError = (register: Register) =>
  conflict(register === 'service' ? 'Another entry already has that reference' : 'This supplier already has an invoice with that number', { invoiceNo: ['Already recorded'] });

export async function lockInvoice(ctx: TxCtx, id: string) {
  const [inv] = await ctx.db.select().from(s.invoices).where(eq(s.invoices.id, id)).for('update');
  if (!inv) throw notFound('Invoice');
  return inv;
}

/** Lock a payment and its entry, the entry first as everywhere else. */
export async function lockPayment(ctx: TxCtx, id: string) {
  const [at] = await ctx.db.select({ invoiceId: s.payments.invoiceId }).from(s.payments).where(eq(s.payments.id, id));
  if (!at) throw notFound('Payment');
  const inv = await lockInvoice(ctx, at.invoiceId);
  const [p] = await ctx.db.select().from(s.payments).where(eq(s.payments.id, id)).for('update');
  return { inv, p: p! };
}

/** Only medication lines hold stock, so only they keep a product and batch. */
export const lineValues = (register: Register, l: CreateInvoiceParsed['lines'][number]) => {
  const stock = register === 'medication' && l.productId;
  return {
    productId: stock ? l.productId! : null,
    description: l.description,
    qty: l.qty,
    ...lineCosts(l),
    batchNo: stock ? (l.batchNo ?? null) : null,
    expiryDate: stock ? (l.expiryDate ?? null) : null,
  };
};

async function writeLines(tx: Tx, invoiceId: string, register: Register, lines: CreateInvoiceParsed['lines'], userId: string) {
  const rows = lines.map((l, i) => ({
    invoiceId,
    lineNo: i + 1,
    ...lineValues(register, l),
    createdBy: userId,
  }));
  if (rows.length) await tx.insert(s.invoiceLines).values(rows);
  return addMoney('0', ...rows.map((r) => r.lineTotal));
}

export async function checkProducts(tx: Tx, lines: CreateInvoiceParsed['lines']) {
  const ids = [...new Set(lines.map((l) => l.productId).filter((x): x is string => !!x))];
  if (!ids.length) return;
  const found = await tx.select({ id: s.products.id }).from(s.products).where(inArray(s.products.id, ids));
  const known = new Set(found.map((p) => p.id));
  const fields: Record<string, string[]> = {};
  lines.forEach((l, i) => {
    if (l.productId && !known.has(l.productId)) fields[`lines.${i}.productId`] = ['Unknown product'];
  });
  if (Object.keys(fields).length) throw new AppError('VALIDATION_FAILED', 400, 'Some products were not found', fields);
}

export async function addPayment(ctx: TxCtx, invoiceId: string, p: PaymentInput) {
  const inv = await lockInvoice(ctx, invoiceId);
  if (inv.status === 'voided') throw invalidState('This entry was deleted, so it cannot be paid');
  const [{ paid } = { paid: '0' }] = await ctx.db
    .select({ paid: sql<string>`coalesce(sum(${s.payments.amount}), 0)::text` })
    .from(s.payments)
    .where(and(eq(s.payments.invoiceId, invoiceId), inArray(s.payments.status, ['pending', 'cleared'])));
  if (toPesewas(addMoney('0', paid)) + toPesewas(p.amount) > toPesewas(inv.total)) throw invalidState('This payment is more than the balance owed');
  if (p.method === 'cheque') {
    const [dup] = await ctx.db
      .select({ id: s.payments.id })
      .from(s.payments)
      .where(and(eq(s.payments.method, 'cheque'), eq(s.payments.bankId, p.bankId!), eq(s.payments.chequeNo, p.chequeNo!), ne(s.payments.status, 'voided')));
    if (dup) throw conflict('That cheque number is already recorded for this bank', { chequeNo: ['Already recorded'] });
  }
  const cheque = p.method === 'cheque';
  const cleared = cheque ? (p.clearedOn ?? null) : p.paidOn;
  if (cheque && cleared) {
    if (!can(ctx.auth!.user.role, 'cheques.clear')) throw forbidden('Your role cannot mark a cheque as cleared');
    checkCleared(ctx, cleared);
  }
  const [row] = await ctx.db
    .insert(s.payments)
    .values({
      invoiceId,
      amount: p.amount,
      method: p.method,
      paidOn: p.paidOn,
      bankId: p.bankId ?? null,
      chequeNo: p.chequeNo ?? null,
      chequeDate: p.chequeDate ?? null,
      momoRef: p.momoRef ?? null,
      transferRef: p.transferRef ?? null,
      notes: p.notes ?? null,
      status: cleared ? 'cleared' : 'pending',
      clearedOn: cleared,
      clearedBy: cleared ? ctx.auth!.user.id : null,
      createdBy: ctx.auth!.user.id,
    })
    .returning();
  await audit(ctx, 'create', 'payment', row!.id, null, row);
  return row!;
}

async function receive(ctx: TxCtx, invoiceId: string, locationId: string) {
  const userId = ctx.auth!.user.id;
  const inv = await lockInvoice(ctx, invoiceId);
  const [loc] = await ctx.db.select({ id: s.locations.id, isActive: s.locations.isActive }).from(s.locations).where(eq(s.locations.id, locationId));
  if (!loc) throw notFound('Location');
  if (!loc.isActive) throw invalidState('That location is closed');
  if (inv.status !== 'draft') throw invalidState(inv.status === 'voided' ? 'This entry was deleted' : 'This invoice is already received');
  const lines = await ctx.db.select().from(s.invoiceLines).where(eq(s.invoiceLines.invoiceId, invoiceId)).orderBy(asc(s.invoiceLines.lineNo));
  for (const l of lines) {
    if (!l.productId || !l.batchNo || !l.expiryDate) continue;
    let [batch] = await ctx.db
      .select()
      .from(s.batches)
      .where(and(eq(s.batches.productId, l.productId), sql`lower(${s.batches.batchNo}) = lower(${l.batchNo})`));
    if (batch && batch.expiryDate !== l.expiryDate) throw invalidState(`Batch ${l.batchNo} is already recorded with expiry ${batch.expiryDate}`);
    if (!batch) {
      [batch] = await ctx.db
        .insert(s.batches)
        .values({ productId: l.productId, batchNo: l.batchNo, expiryDate: l.expiryDate, unitCost: unitCostOf(l.lineTotal, l.qty), supplierId: inv.supplierId, invoiceLineId: l.id, createdBy: userId })
        .returning();
    }
    await ctx.db.insert(s.stockMovements).values({
      batchId: batch!.id,
      productId: l.productId,
      locationId,
      qty: l.qty,
      type: 'receive',
      refType: 'invoice',
      refId: invoiceId,
      movedAt: ctx.now.toISOString(),
      createdBy: userId,
    });
  }
  const [after] = await ctx.db
    .update(s.invoices)
    .set({ status: 'received', receivedAt: ctx.now.toISOString(), receivedBy: userId, receivedIntoLocationId: locationId })
    .where(eq(s.invoices.id, invoiceId))
    .returning();
  await audit(ctx, 'receive', 'invoice', invoiceId, inv, after);
}

async function createInvoice(ctx: TxCtx, input: CreateInvoiceParsed) {
  const userId = ctx.auth!.user.id;
  if (input.supplierId) {
    const [sup] = await ctx.db.select({ id: s.suppliers.id }).from(s.suppliers).where(eq(s.suppliers.id, input.supplierId));
    if (!sup) throw new AppError('VALIDATION_FAILED', 400, 'That supplier was not found', { supplierId: ['Unknown supplier'] });
  }
  if (input.invoiceNo && (await numberTaken(ctx, input.register, input.supplierId ?? null, input.invoiceNo))) throw numberTakenError(input.register);
  await checkProducts(ctx.db, input.lines);
  // Lines can only be written while the invoice is a draft, so every invoice starts as one.
  const [draft] = await ctx.db
    .insert(s.invoices)
    .values({
      register: input.register,
      supplierId: input.supplierId ?? null,
      invoiceNo: input.invoiceNo ?? null,
      invoiceDate: input.invoiceDate,
      status: 'draft',
      notes: input.notes ?? null,
      createdBy: userId,
    })
    .returning();
  const id = draft!.id;
  const total = await writeLines(ctx.db, id, input.register, input.lines, userId);
  // Services, general purchases and amount-only medication hold no stock, so they are complete on entry.
  const complete = input.register !== 'medication' || input.lumpSum;
  const [row] = await ctx.db
    .update(s.invoices)
    .set({ subtotal: total, total, ...(complete ? { status: 'received' as const, receivedAt: ctx.now.toISOString(), receivedBy: userId } : {}) })
    .where(eq(s.invoices.id, id))
    .returning();
  const overridden = input.lines.filter((l) => l.lineTotal !== undefined && l.unitCost !== undefined && l.lineTotal !== multiplyMoney(l.unitCost, l.qty)).length;
  await audit(ctx, 'create', 'invoice', id, null, { ...row, ...(overridden ? { lineTotalsOverridden: overridden } : {}) });
  if (input.receiveIntoLocationId && !complete) await receive(ctx, id, input.receiveIntoLocationId);
  for (const p of input.payments) await addPayment(ctx, id, p);
  return id;
}

export function needRegister(ctx: Pick<Ctx, 'auth'>, register: Register) {
  if (!canRecordRegister(ctx.auth!.user.role, register)) throw forbidden('Your role cannot record this register');
}

/* ---------- Stock levels ---------- */

async function stockLevels(db: Q, today: string, where: SQL | undefined, includeEmpty: boolean): Promise<StockLevel[]> {
  const rows = await db
    .select({
      productId: s.products.id,
      name: s.products.name,
      strength: s.products.strength,
      unit: s.products.unit,
      batchId: s.batches.id,
      batchNo: s.batches.batchNo,
      expiryDate: s.batches.expiryDate,
      unitCost: s.batches.unitCost,
      locationId: s.locations.id,
      locationName: s.locations.name,
      onHand: s.stockLevels.onHand,
    })
    .from(s.stockLevels)
    .innerJoin(s.batches, eq(s.batches.id, s.stockLevels.batchId))
    .innerJoin(s.products, eq(s.products.id, s.stockLevels.productId))
    .innerJoin(s.locations, eq(s.locations.id, s.stockLevels.locationId))
    .where(and(includeEmpty ? undefined : sql`${s.stockLevels.onHand} > 0`, where));
  return rows
    .map(({ name, strength, ...r }) => ({
      ...r,
      productName: [name, strength].filter(Boolean).join(' '),
      expiryStatus: expiryStatus(r.expiryDate, today),
      value: multiplyMoney(r.unitCost, r.onHand),
    }))
    .sort((a, b) => a.productName.localeCompare(b.productName) || a.expiryDate.localeCompare(b.expiryDate));
}

export const purchasingHandlers: Handlers = {
  listInvoices: async ({ query, ctx }) => invoiceList(ctx.db, query),
  getInvoice: async ({ params, ctx }) => invoiceDetail(ctx.db, params.id),
  createInvoice: async ({ body, ctx }) => {
    const { role } = ctx.auth!.user;
    needRegister(ctx, body.register);
    if (body.register === 'medication' && !body.lumpSum && !can(role, 'invoices.receive')) throw forbidden('Your role records medication as an amount only; receiving it into stock is for the storekeeper');
    if (body.payments.length && !can(role, 'payments.record')) throw forbidden('Your role cannot record payments');
    const id = await inTx(ctx, (tx) => createInvoice(tx, body));
    return invoiceDetail(ctx.db, id);
  },
  updateInvoice: async ({ params, body, ctx }) => {
    await inTx(ctx, (tx) => correctInvoice(tx, params.id, body));
    return invoiceDetail(ctx.db, params.id);
  },
  receiveInvoice: async ({ params, body, ctx }) => {
    await inTx(ctx, (tx) => receive(tx, params.id, body.locationId));
    return invoiceDetail(ctx.db, params.id);
  },

  listStock: async ({ query, ctx }) => {
    const today = todayOf(ctx.now);
    const rows = (
      await stockLevels(
        ctx.db,
        today,
        and(
          query.productId ? eq(s.stockLevels.productId, query.productId) : undefined,
          query.locationId ? eq(s.stockLevels.locationId, query.locationId) : undefined,
          query.categoryId ? eq(s.products.categoryId, query.categoryId) : undefined,
        ),
        query.includeEmpty === 'true',
      )
    ).filter((r) => !query.expiryStatus || r.expiryStatus === query.expiryStatus);
    return paginate(rows, query, (r) => `${r.productName} ${r.batchNo}`);
  },
  listMovements: async ({ query, ctx }) => movementPage(ctx, query),
};
