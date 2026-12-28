/**
 * Correcting an entry after it was saved, with its payments, in one step.
 *
 * Money: the total follows the lines, and payments may not add up to more.
 * Stock: the ledger is never edited. If a received quantity, batch or product
 * changes, the difference is posted as a new movement, and it is refused when it
 * would take back stock that has already left the store.
 * The audit log keeps the entry as it was and as it is now.
 */
import { addMoney, can, describeEntry, entryChanged, formatGHS, toPesewas, unitCostOf, type PaymentCorrection, type UpdateInvoiceRequest } from '@vednan/shared';
import { and, asc, eq, inArray, ne, sql } from 'drizzle-orm';
import { schema as s } from '../db/client.ts';
import { AppError, conflict, forbidden, invalidState, notFound } from '../lib/errors.ts';
import { iso, todayOf } from '../lib/paging.ts';
import { audit } from './audit.ts';
import { checkProducts, invoiceDetail, lineValues, lockInvoice, needRegister, numberTaken, numberTakenError, type TxCtx } from './purchasing.ts';

type InvoiceRow = typeof s.invoices.$inferSelect;
type LineRow = typeof s.invoiceLines.$inferSelect;

/** Net stock this invoice has put in, per batch and location (receipts plus corrections). */
export async function netReceived(ctx: TxCtx, invoiceId: string) {
  return ctx.db
    .select({
      batchId: s.stockMovements.batchId,
      productId: s.stockMovements.productId,
      locationId: s.stockMovements.locationId,
      qty: sql<number>`sum(${s.stockMovements.qty})::int`,
    })
    .from(s.stockMovements)
    .where(and(eq(s.stockMovements.refType, 'invoice'), eq(s.stockMovements.refId, invoiceId)))
    .groupBy(s.stockMovements.batchId, s.stockMovements.productId, s.stockMovements.locationId);
}

/** Two people can have the same entry open. The second to save must not wipe out what the first one changed. */
function notChangedSince(updatedAt: string, openedAs: string | undefined) {
  if (openedAs && iso(openedAs) !== iso(updatedAt)) throw conflict('Someone else changed this entry while you had it open, so nothing was saved. Open it again to see their change, then make yours.');
}

export async function correctInvoice(ctx: TxCtx, id: string, body: UpdateInvoiceRequest) {
  const role = ctx.auth!.user.role;
  const inv = await lockInvoice(ctx, id);
  needRegister(ctx, inv.register);
  if (inv.status === 'voided') throw invalidState('This entry was deleted, so it cannot be changed');
  notChangedSince(inv.updatedAt, body.openedAs);
  if (body.register !== inv.register) throw invalidState('An entry cannot move to another register; delete it and enter it again');

  const old = await ctx.db.select().from(s.invoiceLines).where(eq(s.invoiceLines.invoiceId, id)).orderBy(asc(s.invoiceLines.lineNo));
  const holdsStock = inv.register === 'medication' && old.some((l) => l.productId);
  if (holdsStock && !can(role, 'invoices.receive')) throw forbidden('This entry added stock, so only someone who receives stock can change it');
  const before = describeEntry(await invoiceDetail(ctx.db, id));

  const { lines } = body;
  if (lines && inv.register === 'medication') {
    if (holdsStock && lines.some((l) => !l.productId)) throw invalidState('This entry holds stock, so every line needs its product and batch');
    if (!holdsStock && lines.some((l) => l.productId)) throw invalidState('This entry was recorded as an amount only. To add stock, delete it and record it again under Purchases');
  }
  const supplierId = 'supplierId' in body ? (body.supplierId ?? null) : inv.supplierId;
  const invoiceNo = 'invoiceNo' in body ? (body.invoiceNo ?? null) : inv.invoiceNo;
  if (supplierId && supplierId !== inv.supplierId) {
    const [sup] = await ctx.db.select({ id: s.suppliers.id }).from(s.suppliers).where(eq(s.suppliers.id, supplierId));
    if (!sup) throw new AppError('VALIDATION_FAILED', 400, 'That supplier was not found', { supplierId: ['Unknown supplier'] });
  }

  if (invoiceNo && (invoiceNo !== inv.invoiceNo || supplierId !== inv.supplierId) && (await numberTaken(ctx, inv.register, supplierId, invoiceNo, id))) throw numberTakenError(inv.register);

  let total = inv.total;
  let now = old;
  if (lines) {
    await checkProducts(ctx.db, lines);
    now = await rewriteLines(ctx, inv, old, lines);
    total = addMoney('0', ...now.map((l) => l.lineTotal));
  }
  await ctx.db
    .update(s.invoices)
    .set({ supplierId, invoiceNo, invoiceDate: body.invoiceDate ?? inv.invoiceDate, notes: 'notes' in body ? (body.notes ?? null) : inv.notes, subtotal: total, total })
    .where(eq(s.invoices.id, id));
  if (holdsStock && inv.status === 'received') await correctStock(ctx, { ...inv, supplierId }, now);

  for (const p of body.payments ?? []) await correctPayment(ctx, id, p);
  const [{ paid } = { paid: '0' }] = await ctx.db
    .select({ paid: sql<string>`coalesce(sum(${s.payments.amount}), 0)::text` })
    .from(s.payments)
    .where(and(eq(s.payments.invoiceId, id), inArray(s.payments.status, ['pending', 'cleared'])));
  if (toPesewas(addMoney('0', paid)) > toPesewas(total)) throw invalidState(`The payments add up to ${formatGHS(addMoney('0', paid))}, which is more than the total of ${formatGHS(total)}. Correct the payment amount too.`);

  const after = describeEntry(await invoiceDetail(ctx.db, id));
  if (entryChanged(before, after)) await audit(ctx, 'update', 'invoice', id, before, after);
}

/** Update lines in place, so batches keep pointing at the line that brought them in. */
async function rewriteLines(ctx: TxCtx, inv: InvoiceRow, old: LineRow[], lines: NonNullable<UpdateInvoiceRequest['lines']>) {
  const out: LineRow[] = [];
  for (const [i, l] of lines.entries()) {
    const values = lineValues(inv.register, l);
    const was = old[i];
    const [row] = was
      ? await ctx.db.update(s.invoiceLines).set(values).where(eq(s.invoiceLines.id, was.id)).returning()
      : await ctx.db.insert(s.invoiceLines).values({ ...values, invoiceId: inv.id, lineNo: (old.at(-1)?.lineNo ?? 0) + i - old.length + 1, createdBy: ctx.auth!.user.id }).returning();
    out.push(row!);
  }
  const gone = old.slice(lines.length).map((l) => l.id);
  if (gone.length) {
    await ctx.db.update(s.batches).set({ invoiceLineId: null }).where(inArray(s.batches.invoiceLineId, gone));
    await ctx.db.delete(s.invoiceLines).where(inArray(s.invoiceLines.id, gone));
  }
  return out;
}

async function correctStock(ctx: TxCtx, inv: InvoiceRow, lines: LineRow[]) {
  const userId = ctx.auth!.user.id;
  const locationId = inv.receivedIntoLocationId;
  if (!locationId) throw invalidState('This entry does not say which store received it');
  const net = await netReceived(ctx, inv.id);
  const had = new Map(net.map((n) => [n.batchId, n]));
  // Batches only this invoice ever filled: their number, expiry and cost can be put right.
  const mine = net.length
    ? await ctx.db
        .select()
        .from(s.batches)
        .where(and(inArray(s.batches.id, [...had.keys()]), sql`NOT EXISTS (SELECT 1 FROM stock_movements m WHERE m.batch_id = batches.id AND m.ref_type = 'invoice' AND m.ref_id <> ${inv.id})`))
    : [];
  const ownIds = new Set(mine.map((b) => b.id));
  const key = (productId: string, no: string) => `${productId}|${no.toLowerCase()}`;
  const wanted = new Set(lines.map((l) => key(l.productId!, l.batchNo!)));

  const target = new Map<string, number>();
  for (const l of lines) {
    let [batch] = await ctx.db
      .select()
      .from(s.batches)
      .where(and(eq(s.batches.productId, l.productId!), sql`lower(${s.batches.batchNo}) = lower(${l.batchNo!})`));
    // A batch number typed wrongly: rename the batch this line brought in.
    batch ??= mine.find((b) => b.invoiceLineId === l.id && b.productId === l.productId && !wanted.has(key(b.productId, b.batchNo)) && !target.has(b.id));
    if (!batch) {
      [batch] = await ctx.db
        .insert(s.batches)
        .values({ productId: l.productId!, batchNo: l.batchNo!, expiryDate: l.expiryDate!, unitCost: unitCostOf(l.lineTotal, l.qty), supplierId: inv.supplierId, invoiceLineId: l.id, createdBy: userId })
        .returning();
    } else if (ownIds.has(batch.id)) {
      // Two lines may share a batch: the first sets its cost, but they must agree on expiry.
      if (target.has(batch.id)) {
        if (batch.expiryDate !== l.expiryDate) throw invalidState(`Batch ${l.batchNo} is listed twice with different expiry dates`);
      } else await ctx.db.update(s.batches).set({ batchNo: l.batchNo!, expiryDate: l.expiryDate!, unitCost: unitCostOf(l.lineTotal, l.qty), supplierId: inv.supplierId, invoiceLineId: l.id }).where(eq(s.batches.id, batch.id));
    } else if (batch.expiryDate !== l.expiryDate) {
      throw invalidState(`Batch ${l.batchNo} is already recorded with expiry ${batch.expiryDate}`);
    }
    target.set(batch!.id, (target.get(batch!.id) ?? 0) + l.qty);
  }

  for (const batchId of new Set([...had.keys(), ...target.keys()])) {
    const delta = (target.get(batchId) ?? 0) - (had.get(batchId)?.qty ?? 0);
    if (delta === 0) continue;
    const [batch] = await ctx.db.select({ no: s.batches.batchNo, productId: s.batches.productId }).from(s.batches).where(eq(s.batches.id, batchId));
    if (delta < 0) {
      const [level] = await ctx.db.select({ onHand: s.stockLevels.onHand }).from(s.stockLevels).where(and(eq(s.stockLevels.batchId, batchId), eq(s.stockLevels.locationId, locationId)));
      const left = level?.onHand ?? 0;
      if (left < -delta) throw new AppError('INSUFFICIENT_STOCK', 409, `Batch ${batch!.no} has only ${left} left in the store, so ${-delta} cannot be taken back. The rest has already been issued or moved.`);
    }
    await ctx.db.insert(s.stockMovements).values({
      batchId,
      productId: batch!.productId,
      locationId,
      qty: delta,
      type: 'adjust',
      refType: 'invoice',
      refId: inv.id,
      reason: 'Entry corrected',
      movedAt: ctx.now.toISOString(),
      createdBy: userId,
    });
  }
}

async function correctPayment(ctx: TxCtx, invoiceId: string, p: PaymentCorrection) {
  const role = ctx.auth!.user.role;
  const [was] = await ctx.db.select().from(s.payments).where(and(eq(s.payments.id, p.id), eq(s.payments.invoiceId, invoiceId))).for('update');
  if (!was) throw notFound('Payment');
  notChangedSince(was.updatedAt, p.openedAs);
  const cheque = p.method === 'cheque';
  // Leaving clearedOn out keeps what is recorded; null means the cheque is still pending.
  const clearedOn = !cheque ? p.paidOn : p.clearedOn !== undefined ? p.clearedOn : was.method === 'cheque' ? was.clearedOn : null;
  const next = {
    amount: addMoney('0', p.amount),
    method: p.method,
    paidOn: p.paidOn,
    bankId: cheque || p.method === 'bank_transfer' ? (p.bankId ?? null) : null,
    chequeNo: cheque ? (p.chequeNo ?? null) : null,
    chequeDate: cheque ? (p.chequeDate ?? null) : null,
    momoRef: p.method === 'momo' ? (p.momoRef ?? null) : null,
    transferRef: p.method === 'bank_transfer' ? (p.transferRef ?? null) : null,
    clearedOn,
    ...('notes' in p ? { notes: p.notes ?? null } : {}),
  };
  if (Object.entries(next).every(([k, v]) => was[k as keyof typeof was] === v)) return;
  if (!can(role, 'payments.record')) throw forbidden('Your role cannot change payments');
  if (was.status !== 'pending' && was.status !== 'cleared') throw invalidState(`A ${was.status === 'voided' ? 'deleted' : was.status} payment cannot be changed`);
  const chequeCleared = cheque ? clearedOn : null;
  const wasCleared = was.method === 'cheque' ? was.clearedOn : null;
  if (chequeCleared !== wasCleared && !can(role, 'cheques.clear')) throw forbidden('Your role cannot change whether a cheque has cleared');
  if (cheque) checkCleared(ctx, clearedOn);
  if (cheque) {
    const [dup] = await ctx.db
      .select({ id: s.payments.id })
      .from(s.payments)
      .where(and(eq(s.payments.method, 'cheque'), eq(s.payments.bankId, next.bankId!), eq(s.payments.chequeNo, next.chequeNo!), ne(s.payments.status, 'voided'), ne(s.payments.id, p.id)));
    if (dup) throw conflict('That cheque number is already recorded for this bank');
  }
  const [after] = await ctx.db
    .update(s.payments)
    .set({ ...next, status: clearedOn ? 'cleared' : 'pending', clearedBy: clearedOn ? (clearedOn === was.clearedOn ? was.clearedBy : ctx.auth!.user.id) : null })
    .where(eq(s.payments.id, p.id))
    .returning();
  await audit(ctx, 'update', 'payment', p.id, was, after);
}

/** A cheque cannot have cleared on a day that has not come yet. */
export function checkCleared(ctx: TxCtx, clearedOn: string | null | undefined) {
  if (clearedOn && clearedOn > todayOf(ctx.now)) throw new AppError('VALIDATION_FAILED', 400, 'The cleared date is in the future', { clearedOn: ['Cannot be in the future'] });
}
