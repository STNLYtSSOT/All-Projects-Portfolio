/**
 * Correcting a saved entry in the demo, by the same rules as the API
 * (backend/src/modules/corrections.ts). The mock has no transactions, so every
 * check runs before anything is changed.
 */
import { addMoney, can, describeEntry, entryChanged, formatGHS, toPesewas, type PaymentCorrection, type Role, type UpdateInvoiceRequest } from '@vednan/shared';
import { audit, find, invalidState, lineTotal, MockApiError, newId, onHand, postMovement, stockFields, type Ctx } from './ops.ts';
import type { BatchRow, InvoiceLineRow, InvoiceRow, PaymentRow } from './store.ts';
import { invoiceDetail } from './views.ts';

const forbidden = (msg: string) => new MockApiError('FORBIDDEN', 403, msg);

/** Net stock this entry has put in, per batch (receipts plus corrections). */
export function netReceived(ctx: Ctx, invoiceId: string) {
  const net = new Map<string, number>();
  for (const m of ctx.db.movements) if (m.refType === 'invoice' && m.refId === invoiceId) net.set(m.batchId, (net.get(m.batchId) ?? 0) + m.qty);
  return net;
}

export function correctInvoice(ctx: Ctx, role: Role, id: string, body: UpdateInvoiceRequest) {
  const { db } = ctx;
  const inv = find(db.invoices, id, 'Invoice');
  if (inv.status === 'voided') throw invalidState('This entry was deleted, so it cannot be changed');
  if (body.register !== inv.register) throw invalidState('An entry cannot move to another register; delete it and enter it again');
  const old = db.invoiceLines.filter((l) => l.invoiceId === id).sort((a, b) => a.lineNo - b.lineNo);
  const holdsStock = inv.register === 'medication' && old.some((l) => l.productId);
  if (holdsStock && !can(role, 'invoices.receive')) throw forbidden('This entry added stock, so only someone who receives stock can change it');
  if (body.lines && inv.register === 'medication') {
    if (holdsStock && body.lines.some((l) => !l.productId)) throw invalidState('This entry holds stock, so every line needs its product and batch');
    if (!holdsStock && body.lines.some((l) => l.productId)) throw invalidState('This entry was recorded as an amount only. To add stock, delete it and record it again under Purchases');
  }
  const supplierId = 'supplierId' in body ? (body.supplierId ?? null) : inv.supplierId;
  if (supplierId) find(db.suppliers, supplierId, 'Supplier');
  const invoiceNo = 'invoiceNo' in body ? (body.invoiceNo ?? null) : inv.invoiceNo;
  if (invoiceNo && db.invoices.some((i) => i.id !== id && i.supplierId === supplierId && i.invoiceNo?.toLowerCase() === invoiceNo.toLowerCase() && i.status !== 'voided'))
    throw new MockApiError('CONFLICT', 409, 'This supplier already has an invoice with that number', { invoiceNo: ['Already recorded'] });

  const lines: InvoiceLineRow[] = body.lines
    ? body.lines.map((l, i) => ({
        id: old[i]?.id ?? (ctx.id ? ctx.id() : newId()),
        invoiceId: id,
        lineNo: i + 1,
        description: l.description,
        qty: l.qty,
        unitCost: l.unitCost,
        lineTotal: lineTotal(l),
        ...stockFields(inv.register, l),
      }))
    : old;
  const total = body.lines ? addMoney('0', ...lines.map((l) => l.lineTotal)) : inv.total;
  const next: InvoiceRow = {
    ...inv,
    supplierId,
    invoiceNo,
    invoiceDate: body.invoiceDate ?? inv.invoiceDate,
    notes: 'notes' in body ? (body.notes ?? null) : inv.notes,
    subtotal: total,
    total,
    updatedAt: ctx.now,
  };

  const payments = (body.payments ?? []).flatMap((p) => planPayment(ctx, role, id, p));
  const changed = new Map(payments.map((p) => [p.id, p]));
  const paid = addMoney('0', ...db.payments.filter((p) => p.invoiceId === id && (p.status === 'pending' || p.status === 'cleared')).map((p) => (changed.get(p.id) ?? p).amount));
  if (toPesewas(paid) > toPesewas(total)) throw invalidState(`The payments add up to ${formatGHS(paid)}, which is more than the total of ${formatGHS(total)}. Correct the payment amount too.`);
  const stock = holdsStock && inv.status === 'received' ? planStock(ctx, next, lines) : null;

  // Everything checked: apply it.
  const before = describeEntry(invoiceDetail(db, id));
  Object.assign(inv, next);
  db.invoiceLines = [...db.invoiceLines.filter((l) => l.invoiceId !== id), ...lines];
  for (const b of db.batches) if (old.some((l) => l.id === b.invoiceLineId) && !lines.some((l) => l.id === b.invoiceLineId)) b.invoiceLineId = null;
  for (const b of stock?.batches ?? []) {
    const row = db.batches.find((x) => x.id === b.id);
    if (row) Object.assign(row, b);
    else db.batches.push(b);
  }
  for (const d of stock?.deltas ?? []) postMovement(ctx, { batchId: d.batchId, locationId: next.receivedIntoLocationId!, qty: d.qty, type: 'adjust', refType: 'invoice', refId: id, reason: 'Entry corrected' });
  for (const p of payments) {
    const row = find(db.payments, p.id, 'Payment');
    const was = { ...row };
    Object.assign(row, p);
    audit(ctx, 'update', 'payment', p.id, was, { ...row });
  }
  const after = describeEntry(invoiceDetail(db, id));
  if (entryChanged(before, after)) audit(ctx, 'update', 'invoice', id, before, after);
}

function planStock(ctx: Ctx, inv: InvoiceRow, lines: InvoiceLineRow[]) {
  const { db } = ctx;
  const locationId = inv.receivedIntoLocationId;
  if (!locationId) throw invalidState('This entry does not say which store received it');
  const had = netReceived(ctx, inv.id);
  // Batches only this entry ever filled: their number, expiry and cost can be put right.
  const own = new Set([...had.keys()].filter((b) => !db.movements.some((m) => m.batchId === b && m.refType === 'invoice' && m.refId !== inv.id)));
  const key = (productId: string, no: string) => `${productId}|${no.toLowerCase()}`;
  const wanted = new Set(lines.map((l) => key(l.productId!, l.batchNo!)));
  const batches = new Map<string, BatchRow>();
  const target = new Map<string, number>();
  for (const l of lines) {
    const same = (b: BatchRow) => key(b.productId, b.batchNo) === key(l.productId!, l.batchNo!);
    const batch =
      [...batches.values()].find(same) ??
      db.batches.find((b) => !batches.has(b.id) && same(b)) ??
      db.batches.find((b) => own.has(b.id) && b.invoiceLineId === l.id && b.productId === l.productId && !wanted.has(key(b.productId, b.batchNo)) && !target.has(b.id));
    const values = { batchNo: l.batchNo!, expiryDate: l.expiryDate!, unitCost: l.unitCost, supplierId: inv.supplierId, invoiceLineId: l.id };
    if (batch && target.has(batch.id)) {
      if (batch.expiryDate !== l.expiryDate) throw invalidState(`Batch ${l.batchNo} is listed twice with different expiry dates`);
    } else if (batch && !own.has(batch.id)) {
      if (batch.expiryDate !== l.expiryDate) throw invalidState(`Batch ${l.batchNo} is already recorded with expiry ${batch.expiryDate}`);
      batches.set(batch.id, batch);
    } else {
      const row: BatchRow = batch ? { ...batch, ...values, updatedAt: ctx.now } : { id: ctx.id ? ctx.id() : newId(), productId: l.productId!, ...values, createdAt: ctx.now, updatedAt: ctx.now, createdBy: ctx.userId };
      batches.set(row.id, row);
      target.set(row.id, l.qty);
      continue;
    }
    target.set(batch.id, (target.get(batch.id) ?? 0) + l.qty);
  }
  const deltas = [...new Set([...had.keys(), ...target.keys()])].map((batchId) => ({ batchId, qty: (target.get(batchId) ?? 0) - (had.get(batchId) ?? 0) })).filter((d) => d.qty !== 0);
  for (const d of deltas) {
    const left = d.qty < 0 ? onHand(db, d.batchId, locationId) : 0;
    if (d.qty < 0 && left < -d.qty)
      throw new MockApiError('INSUFFICIENT_STOCK', 409, `Batch ${find(db.batches, d.batchId, 'Batch').batchNo} has only ${left} left in the store, so ${-d.qty} cannot be taken back. The rest has already been issued or moved.`);
  }
  return { batches: [...batches.values()], deltas };
}

/** The corrected payment row, or nothing when it did not change. */
function planPayment(ctx: Ctx, role: Role, invoiceId: string, p: PaymentCorrection): PaymentRow[] {
  const was = find(ctx.db.payments, p.id, 'Payment');
  if (was.invoiceId !== invoiceId) throw new MockApiError('NOT_FOUND', 404, 'Payment not found');
  const cheque = p.method === 'cheque';
  const clearedOn = !cheque ? p.paidOn : p.clearedOn !== undefined ? p.clearedOn : was.method === 'cheque' ? was.clearedOn : null;
  const next: PaymentRow = {
    ...was,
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
  if (Object.entries(next).every(([k, v]) => was[k as keyof PaymentRow] === v)) return [];
  if (!can(role, 'payments.record')) throw forbidden('Your role cannot change payments');
  if (was.status !== 'pending' && was.status !== 'cleared') throw invalidState(`A ${was.status} payment cannot be changed`);
  if ((cheque ? clearedOn : null) !== (was.method === 'cheque' ? was.clearedOn : null) && !can(role, 'cheques.clear')) throw forbidden('Your role cannot change whether a cheque has cleared');
  if (cheque && clearedOn && clearedOn > ctx.now.slice(0, 10)) throw new MockApiError('VALIDATION_FAILED', 400, 'The cleared date is in the future', { clearedOn: ['Cannot be in the future'] });
  if (cheque && ctx.db.payments.some((x) => x.id !== p.id && x.method === 'cheque' && x.bankId === next.bankId && x.chequeNo === next.chequeNo && x.status !== 'voided'))
    throw new MockApiError('CONFLICT', 409, 'That cheque number is already recorded for this bank');
  return [{ ...next, status: clearedOn ? 'cleared' : 'pending', updatedAt: ctx.now }];
}
