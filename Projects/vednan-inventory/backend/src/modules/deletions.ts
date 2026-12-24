/**
 * Deleting and restoring an entry or a payment. Nothing is erased: a deleted record
 * has the status `voided`, with who, when and why, so it leaves every list and total
 * but can come back. Each step is in the audit log.
 *
 * An entry takes its live payments and its stock with it. All of them get the same
 * time, which is how a restore knows what to bring back, and leaves alone a payment
 * that was deleted on its own before.
 */
import { formatGHS, subtractMoney, toPesewas } from '@vednan/shared';
import { and, eq, inArray, ne, sql } from 'drizzle-orm';
import { schema as s } from '../db/client.ts';
import type { Handlers } from '../http/route.ts';
import { conflict, invalidState, notFound } from '../lib/errors.ts';
import { audit } from './audit.ts';
import { netReceived } from './corrections.ts';
import { onePayment } from './payments.ts';
import { inTx, invoiceDetail, type TxCtx } from './purchasing.ts';

type PaymentRow = typeof s.payments.$inferSelect;
const LIVE = ['pending', 'cleared'] as const;

async function lockInvoice(ctx: TxCtx, id: string) {
  const [inv] = await ctx.db.select().from(s.invoices).where(eq(s.invoices.id, id)).for('update');
  if (!inv) throw notFound('Invoice');
  return inv;
}

/** Lock a payment and its entry, the entry first as everywhere else. */
async function lockPayment(ctx: TxCtx, id: string) {
  const [at] = await ctx.db.select({ invoiceId: s.payments.invoiceId }).from(s.payments).where(eq(s.payments.id, id));
  if (!at) throw notFound('Payment');
  const inv = await lockInvoice(ctx, at.invoiceId);
  const [p] = await ctx.db.select().from(s.payments).where(eq(s.payments.id, id)).for('update');
  return { inv, p: p! };
}

async function markDeleted(ctx: TxCtx, p: PaymentRow, reason: string) {
  const [after] = await ctx.db.update(s.payments).set({ status: 'voided', voidedAt: ctx.now.toISOString(), voidedBy: ctx.auth!.user.id, voidReason: reason }).where(eq(s.payments.id, p.id)).returning();
  await audit(ctx, 'delete', 'payment', p.id, p, after);
}

async function bringBack(ctx: TxCtx, p: PaymentRow) {
  if (p.method === 'cheque') {
    const [dup] = await ctx.db
      .select({ id: s.payments.id })
      .from(s.payments)
      .where(and(eq(s.payments.method, 'cheque'), eq(s.payments.bankId, p.bankId!), eq(s.payments.chequeNo, p.chequeNo!), ne(s.payments.status, 'voided')));
    if (dup) throw conflict(`Cheque ${p.chequeNo} has been recorded again since, so this one cannot be restored`);
  }
  const [after] = await ctx.db.update(s.payments).set({ status: p.clearedOn ? 'cleared' : 'pending', voidedAt: null, voidedBy: null, voidReason: null }).where(eq(s.payments.id, p.id)).returning();
  await audit(ctx, 'restore', 'payment', p.id, p, after);
}

async function deletePayment(ctx: TxCtx, id: string, reason: string) {
  const { p } = await lockPayment(ctx, id);
  if (p.status === 'voided') throw invalidState('This payment is already deleted');
  if (p.status === 'bounced') throw invalidState('A bounced cheque already counts for nothing, and is kept as a record');
  await markDeleted(ctx, p, reason);
}

async function restorePayment(ctx: TxCtx, id: string) {
  const { inv, p } = await lockPayment(ctx, id);
  if (p.status !== 'voided') throw invalidState('This payment is not deleted');
  if (inv.status === 'voided') throw invalidState('The whole entry was deleted. Restore the entry instead');
  const [{ paid } = { paid: '0' }] = await ctx.db
    .select({ paid: sql<string>`coalesce(sum(${s.payments.amount}), 0)::numeric(14,2)::text` })
    .from(s.payments)
    .where(and(eq(s.payments.invoiceId, inv.id), inArray(s.payments.status, [...LIVE])));
  const owed = subtractMoney(inv.total, paid);
  if (toPesewas(p.amount) > toPesewas(owed)) throw invalidState(`Only ${formatGHS(owed)} is still owed on this entry, so this payment of ${formatGHS(p.amount)} cannot be restored`);
  await bringBack(ctx, p);
}

async function deleteInvoice(ctx: TxCtx, id: string, reason: string) {
  const inv = await lockInvoice(ctx, id);
  if (inv.status === 'voided') throw invalidState('This entry is already deleted');
  const now = ctx.now.toISOString();
  const userId = ctx.auth!.user.id;
  // Take its stock back out, only if all of it is still where it was received.
  for (const m of await netReceived(ctx, id)) {
    if (m.qty <= 0) continue;
    const [level] = await ctx.db.select({ onHand: s.stockLevels.onHand }).from(s.stockLevels).where(and(eq(s.stockLevels.batchId, m.batchId), eq(s.stockLevels.locationId, m.locationId)));
    if ((level?.onHand ?? 0) < m.qty) throw invalidState('Some of this medicine has already been issued or moved, so deleting the entry would make your stock figures wrong. Use Edit to put a mistake right.');
    await ctx.db.insert(s.stockMovements).values({ batchId: m.batchId, productId: m.productId, locationId: m.locationId, qty: -m.qty, type: 'adjust', refType: 'invoice', refId: id, reason: `Entry deleted: ${reason}`, movedAt: now, createdBy: userId });
  }
  const payments = await ctx.db.select().from(s.payments).where(and(eq(s.payments.invoiceId, id), inArray(s.payments.status, [...LIVE]))).for('update');
  for (const p of payments) await markDeleted(ctx, p, reason);
  const [after] = await ctx.db.update(s.invoices).set({ status: 'voided', voidedAt: now, voidedBy: userId, voidReason: reason }).where(eq(s.invoices.id, id)).returning();
  await audit(ctx, 'delete', 'invoice', id, inv, after);
}

async function restoreInvoice(ctx: TxCtx, id: string) {
  const inv = await lockInvoice(ctx, id);
  if (inv.status !== 'voided') throw invalidState('This entry is not deleted');
  if (inv.invoiceNo) {
    const [dup] = await ctx.db
      .select({ id: s.invoices.id })
      .from(s.invoices)
      .where(and(inv.supplierId ? eq(s.invoices.supplierId, inv.supplierId) : sql`${s.invoices.supplierId} IS NULL`, sql`lower(${s.invoices.invoiceNo}) = lower(${inv.invoiceNo})`, ne(s.invoices.status, 'voided')));
    if (dup) throw conflict(`Invoice ${inv.invoiceNo} has been entered again for this supplier, so this one cannot be restored`);
  }
  // Only what was received has a received time, and nothing else about the entry changes.
  const [after] = await ctx.db
    .update(s.invoices)
    .set({ status: inv.receivedAt ? 'received' : 'draft', voidedAt: null, voidedBy: null, voidReason: null })
    .where(eq(s.invoices.id, id))
    .returning();
  const taken = await ctx.db
    .select()
    .from(s.stockMovements)
    .where(and(eq(s.stockMovements.refType, 'invoice'), eq(s.stockMovements.refId, id), eq(s.stockMovements.type, 'adjust'), eq(s.stockMovements.movedAt, inv.voidedAt!)));
  for (const m of taken)
    await ctx.db.insert(s.stockMovements).values({ batchId: m.batchId, productId: m.productId, locationId: m.locationId, qty: -m.qty, type: 'adjust', refType: 'invoice', refId: id, reason: 'Entry restored', movedAt: ctx.now.toISOString(), createdBy: ctx.auth!.user.id });
  const payments = await ctx.db
    .select()
    .from(s.payments)
    .where(and(eq(s.payments.invoiceId, id), eq(s.payments.status, 'voided'), eq(s.payments.voidedAt, inv.voidedAt!)))
    .for('update');
  for (const p of payments) await bringBack(ctx, p);
  await audit(ctx, 'restore', 'invoice', id, inv, after);
}

export const deletionHandlers: Handlers = {
  deletePayment: async ({ params, body, ctx }) => {
    await inTx(ctx, (tx) => deletePayment(tx, params.id, body.reason));
    return onePayment(ctx, params.id);
  },
  restorePayment: async ({ params, ctx }) => {
    await inTx(ctx, (tx) => restorePayment(tx, params.id));
    return onePayment(ctx, params.id);
  },
  deleteInvoice: async ({ params, body, ctx }) => {
    await inTx(ctx, (tx) => deleteInvoice(tx, params.id, body.reason));
    return invoiceDetail(ctx.db, params.id);
  },
  restoreInvoice: async ({ params, ctx }) => {
    await inTx(ctx, (tx) => restoreInvoice(tx, params.id));
    return invoiceDetail(ctx.db, params.id);
  },
};
