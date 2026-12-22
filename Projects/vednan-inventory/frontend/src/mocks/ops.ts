/**
 * Business operations on the mock database. They follow the same rules as the
 * Postgres triggers and the planned API: no negative stock, FEFO issuing,
 * frozen voided invoices, no overpayment, append-only ledger and audit log.
 */
import {
  addMoney,
  allocateFefo,
  multiplyMoney,
  toPesewas,
  type AuditAction,
  type CreateInvoiceParsed,
  type ErrorCode,
  type IssueLineInput,
  type MovementRefType,
  type MovementType,
  type PaymentInput,
  type Register,
} from '@vednan/shared';
import type { InvoiceLineRow, InvoiceRow, MockDb, MovementRow, PaymentRow } from './store.ts';

export class MockApiError extends Error {
  constructor(
    public code: ErrorCode,
    public status: number,
    message: string,
    public fields?: Record<string, string[]>,
  ) {
    super(message);
  }
}

export const notFound = (what: string) => new MockApiError('NOT_FOUND', 404, `${what} not found`);
export const invalidState = (msg: string) => new MockApiError('INVALID_STATE', 409, msg);

let counter = 0;
/** While a saved change is replayed, it gets back the ids it was first given. */
export const idTape: { replay: string[]; record: string[] | null } = { replay: [], record: null };

/** Ids for rows created while the demo runs (seed data uses the seeded generator). */
export function newId(): string {
  let id = idTape.replay.shift();
  if (!id) {
    if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) id = crypto.randomUUID();
    else {
      counter += 1;
      id = `00000000-0000-4000-8000-${String(counter).padStart(12, '0')}`;
    }
  }
  idTape.record?.push(id);
  return id;
}

export interface Ctx {
  db: MockDb;
  userId: string | null;
  now: string;
  id?: () => string;
}

const mkId = (ctx: Ctx) => (ctx.id ? ctx.id() : newId());

export function find<T extends { id: string }>(rows: T[], id: string, what: string): T {
  const row = rows.find((r) => r.id === id);
  if (!row) throw notFound(what);
  return row;
}

export function audit(
  ctx: Ctx,
  action: AuditAction,
  entity: string,
  entityId: string | null,
  before: Record<string, unknown> | null,
  after: Record<string, unknown> | null,
) {
  ctx.db.audit.push({
    id: mkId(ctx),
    at: ctx.now,
    userId: ctx.userId,
    action,
    entity,
    entityId,
    before: before ? structuredClone(before) : null,
    after: after ? structuredClone(after) : null,
    ip: '127.0.0.1',
    device: 'Demo browser',
  });
}

/* ---------- Stock ---------- */

/**
 * On hand per "batchId|locationId". The ledger is append-only, so the totals are
 * cached and only new movements are added on each call. Treat the result as read-only.
 */
const levelCache = new WeakMap<MovementRow[], { seen: number; map: Map<string, number> }>();

export function onHandMap(db: MockDb): ReadonlyMap<string, number> {
  let cache = levelCache.get(db.movements);
  if (!cache) {
    cache = { seen: 0, map: new Map() };
    levelCache.set(db.movements, cache);
  }
  for (; cache.seen < db.movements.length; cache.seen++) {
    const m = db.movements[cache.seen] as MovementRow;
    const key = `${m.batchId}|${m.locationId}`;
    cache.map.set(key, (cache.map.get(key) ?? 0) + m.qty);
  }
  return cache.map;
}

export function onHand(db: MockDb, batchId: string, locationId?: string): number {
  const levels = onHandMap(db);
  if (locationId) return levels.get(`${batchId}|${locationId}`) ?? 0;
  return db.locations.reduce((s, l) => s + (levels.get(`${batchId}|${l.id}`) ?? 0), 0);
}

export function postMovement(
  ctx: Ctx,
  m: { batchId: string; locationId: string; qty: number; type: MovementType; refType: MovementRefType; refId: string; reason?: string | null },
): MovementRow {
  const batch = find(ctx.db.batches, m.batchId, 'Batch');
  const current = onHand(ctx.db, m.batchId, m.locationId);
  if (current + m.qty < 0)
    throw new MockApiError(
      'INSUFFICIENT_STOCK',
      409,
      `Batch ${batch.batchNo} has ${current} here; this needs ${-m.qty}`,
    );
  const row: MovementRow = {
    id: mkId(ctx),
    batchId: m.batchId,
    productId: batch.productId,
    locationId: m.locationId,
    qty: m.qty,
    type: m.type,
    reason: m.reason ?? null,
    refType: m.refType,
    refId: m.refId,
    movedAt: ctx.now,
    createdBy: ctx.userId,
  };
  ctx.db.movements.push(row);
  return row;
}

/** Batches of a product at a location with stock, for FEFO. */
export function batchesWithStock(db: MockDb, productId: string, locationId: string) {
  const levels = onHandMap(db);
  return db.batches
    .filter((b) => b.productId === productId)
    .map((b) => ({ ...b, batchId: b.id, onHand: levels.get(`${b.id}|${locationId}`) ?? 0 }))
    .filter((b) => b.onHand > 0);
}

export function planIssue(db: MockDb, locationId: string, lines: IssueLineInput[]) {
  return lines.map((line) => {
    const product = find(db.products, line.productId, 'Product');
    let candidates = batchesWithStock(db, line.productId, locationId);
    if (line.batchId) candidates = candidates.filter((b) => b.id === line.batchId);
    const r = allocateFefo(candidates, line.qty, db.today);
    return { line, product, ...r };
  });
}

export function issueStock(
  ctx: Ctx,
  input: { locationId: string; issuedTo: string; purpose?: string | null; issuedAt?: string; lines: IssueLineInput[] },
) {
  find(ctx.db.locations, input.locationId, 'Location');
  const plan = planIssue(ctx.db, input.locationId, input.lines);
  const short = plan.filter((p) => p.shortBy > 0);
  if (short.length)
    throw new MockApiError(
      'INSUFFICIENT_STOCK',
      409,
      short.map((p) => `${p.product.name}: ${p.available} available, ${p.line.qty} requested`).join('; '),
    );
  const issueId = mkId(ctx);
  const lines: { id: string; batchId: string; qty: number }[] = [];
  for (const p of plan)
    for (const a of p.allocations) {
      postMovement(ctx, { batchId: a.batch.id, locationId: input.locationId, qty: -a.qty, type: 'issue', refType: 'issue', refId: issueId });
      lines.push({ id: mkId(ctx), batchId: a.batch.id, qty: a.qty });
    }
  const row = {
    id: issueId,
    locationId: input.locationId,
    issuedTo: input.issuedTo,
    purpose: input.purpose ?? null,
    issuedAt: input.issuedAt ?? ctx.now,
    lines,
    createdAt: ctx.now,
    updatedAt: ctx.now,
    createdBy: ctx.userId,
  };
  ctx.db.issues.push(row);
  audit(ctx, 'create', 'issue', issueId, null, { issuedTo: row.issuedTo, lines });
  return row;
}

/* ---------- Invoices and payments ---------- */

export function lineTotal(l: { qty: number; unitCost: string; lineTotal?: string | undefined }): string {
  return l.lineTotal ?? multiplyMoney(l.unitCost, l.qty);
}

export function paidAmount(db: MockDb, invoiceId: string): string {
  return addMoney(
    '0',
    ...db.payments.filter((p) => p.invoiceId === invoiceId && (p.status === 'pending' || p.status === 'cleared')).map((p) => p.amount),
  );
}

export function addPayment(ctx: Ctx, invoiceId: string, p: PaymentInput): PaymentRow {
  const inv = find(ctx.db.invoices, invoiceId, 'Invoice');
  if (inv.status === 'voided') throw invalidState('Cannot pay a voided invoice');
  if (toPesewas(paidAmount(ctx.db, invoiceId)) + toPesewas(p.amount) > toPesewas(inv.total))
    throw invalidState('This payment is more than the balance owed');
  if (p.method === 'cheque' && ctx.db.payments.some((x) => x.method === 'cheque' && x.bankId === p.bankId && x.chequeNo === p.chequeNo && x.status !== 'voided'))
    throw new MockApiError('CONFLICT', 409, 'That cheque number is already recorded for this bank');
  const clearedOn = p.method === 'cheque' ? (p.clearedOn ?? null) : p.paidOn;
  if (clearedOn && p.method === 'cheque' && clearedOn > ctx.now.slice(0, 10))
    throw new MockApiError('VALIDATION_FAILED', 400, 'The cleared date is in the future', { clearedOn: ['Cannot be in the future'] });
  const row: PaymentRow = {
    id: mkId(ctx),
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
    status: clearedOn ? 'cleared' : 'pending',
    clearedOn,
    voidedAt: null,
    voidReason: null,
    createdAt: ctx.now,
    updatedAt: ctx.now,
    createdBy: ctx.userId,
  };
  ctx.db.payments.push(row);
  audit(ctx, 'create', 'payment', row.id, null, { ...row });
  return row;
}

/** Only medication lines hold stock, so only they keep a product and batch. */
export function stockFields(register: Register, l: CreateInvoiceParsed['lines'][number]) {
  const stock = register === 'medication' && l.productId;
  return { productId: stock ? l.productId! : null, batchNo: stock ? (l.batchNo ?? null) : null, expiryDate: stock ? (l.expiryDate ?? null) : null };
}

function writeLines(ctx: Ctx, invoiceId: string, register: Register, lines: CreateInvoiceParsed['lines']): string {
  const rows: InvoiceLineRow[] = lines.map((l, i) => ({
    id: mkId(ctx),
    invoiceId,
    lineNo: i + 1,
    description: l.description,
    qty: l.qty,
    unitCost: l.unitCost,
    lineTotal: lineTotal(l),
    ...stockFields(register, l),
  }));
  ctx.db.invoiceLines.push(...rows);
  return addMoney('0', ...rows.map((r) => r.lineTotal));
}

export function createInvoice(ctx: Ctx, input: Omit<CreateInvoiceParsed, 'lumpSum'> & { lumpSum?: boolean }): InvoiceRow {
  if (input.supplierId) find(ctx.db.suppliers, input.supplierId, 'Supplier');
  if (
    input.invoiceNo &&
    ctx.db.invoices.some(
      (i) => i.supplierId === (input.supplierId ?? null) && i.invoiceNo?.toLowerCase() === input.invoiceNo?.toLowerCase() && i.status !== 'voided',
    )
  )
    throw new MockApiError('CONFLICT', 409, 'This supplier already has an invoice with that number', {
      invoiceNo: ['Already recorded'],
    });
  // Services, general purchases and amount-only medication hold no stock, so they are complete on entry.
  const complete = input.register !== 'medication' || input.lumpSum;
  const id = mkId(ctx);
  const total = writeLines(ctx, id, input.register, input.lines);
  const row: InvoiceRow = {
    id,
    register: input.register,
    supplierId: input.supplierId ?? null,
    invoiceNo: input.invoiceNo ?? null,
    invoiceDate: input.invoiceDate,
    status: complete ? 'received' : 'draft',
    subtotal: total,
    total,
    notes: input.notes ?? null,
    receivedAt: complete ? ctx.now : null,
    receivedBy: complete ? ctx.userId : null,
    receivedIntoLocationId: null,
    voidedAt: null,
    voidReason: null,
    isHistorical: false,
    createdAt: ctx.now,
    updatedAt: ctx.now,
    createdBy: ctx.userId,
  };
  ctx.db.invoices.push(row);
  audit(ctx, 'create', 'invoice', id, null, { ...row });
  if (input.receiveIntoLocationId && row.status === 'draft') receiveInvoice(ctx, id, input.receiveIntoLocationId);
  for (const p of input.payments) addPayment(ctx, id, p);
  return row;
}

export function receiveInvoice(ctx: Ctx, invoiceId: string, locationId: string): InvoiceRow {
  const inv = find(ctx.db.invoices, invoiceId, 'Invoice');
  find(ctx.db.locations, locationId, 'Location');
  if (inv.status !== 'draft') throw invalidState(`This invoice is already ${inv.status}`);
  const lines = ctx.db.invoiceLines.filter((l) => l.invoiceId === invoiceId);
  for (const l of lines) {
    if (!l.productId || !l.batchNo || !l.expiryDate) continue;
    let batch = ctx.db.batches.find(
      (b) => b.productId === l.productId && b.batchNo.toLowerCase() === l.batchNo?.toLowerCase(),
    );
    if (batch && batch.expiryDate !== l.expiryDate)
      throw invalidState(`Batch ${l.batchNo} is already recorded with expiry ${batch.expiryDate}`);
    if (!batch) {
      batch = {
        id: mkId(ctx),
        productId: l.productId,
        batchNo: l.batchNo,
        expiryDate: l.expiryDate,
        unitCost: l.unitCost,
        supplierId: inv.supplierId,
        invoiceLineId: l.id,
        createdAt: ctx.now,
        updatedAt: ctx.now,
        createdBy: ctx.userId,
      };
      ctx.db.batches.push(batch);
    }
    postMovement(ctx, { batchId: batch.id, locationId, qty: l.qty, type: 'receive', refType: 'invoice', refId: invoiceId });
  }
  const before = { ...inv };
  Object.assign(inv, { status: 'received', receivedAt: ctx.now, receivedBy: ctx.userId, receivedIntoLocationId: locationId, updatedAt: ctx.now });
  audit(ctx, 'receive', 'invoice', invoiceId, before, { ...inv });
  return inv;
}

/**
 * Check an entry can be voided, returning the stock to take back out. While it is
 * only being asked for, payments already waiting to be voided are fine.
 */
export function checkVoidable(ctx: Ctx, invoiceId: string, asking: boolean) {
  const inv = find(ctx.db.invoices, invoiceId, 'Invoice');
  if (inv.status === 'voided') throw invalidState('Already voided');
  const waiting = (paymentId: string) => asking && ctx.db.voidRequests.some((v) => v.paymentId === paymentId && v.status === 'pending');
  if (ctx.db.payments.some((p) => p.invoiceId === invoiceId && (p.status === 'pending' || p.status === 'cleared') && !waiting(p.id)))
    throw invalidState('Void its payments first');
  // Reverse received stock, only if all of it is still on the shelf.
  const net = new Map<string, { batchId: string; locationId: string; qty: number }>();
  for (const m of ctx.db.movements) {
    if (m.refType !== 'invoice' || m.refId !== invoiceId) continue;
    const key = `${m.batchId}|${m.locationId}`;
    net.set(key, { batchId: m.batchId, locationId: m.locationId, qty: (net.get(key)?.qty ?? 0) + m.qty });
  }
  const received = [...net.values()].filter((m) => m.qty > 0);
  for (const m of received)
    if (onHand(ctx.db, m.batchId, m.locationId) < m.qty)
      throw invalidState('Some of this stock has already been issued or moved; bring it back first, or record a return instead');
  return { inv, received };
}

export function voidInvoice(ctx: Ctx, invoiceId: string, reason: string): InvoiceRow {
  const { inv, received } = checkVoidable(ctx, invoiceId, false);
  for (const m of received)
    postMovement(ctx, { batchId: m.batchId, locationId: m.locationId, qty: -m.qty, type: 'adjust', refType: 'invoice', refId: invoiceId, reason: `Invoice voided: ${reason}` });
  const before = { ...inv };
  Object.assign(inv, { status: 'voided', voidedAt: ctx.now, voidReason: reason, updatedAt: ctx.now });
  audit(ctx, 'void', 'invoice', invoiceId, before, { ...inv });
  return inv;
}

/** Move batches between places. */
export function transferStock(ctx: Ctx, input: { fromLocationId: string; toLocationId: string; notes?: string | null; lines: { batchId: string; qty: number }[] }) {
  find(ctx.db.locations, input.fromLocationId, 'Location');
  find(ctx.db.locations, input.toLocationId, 'Location');
  const need = new Map<string, number>();
  for (const l of input.lines) need.set(l.batchId, (need.get(l.batchId) ?? 0) + l.qty);
  for (const [batchId, qty] of need) {
    const have = onHand(ctx.db, batchId, input.fromLocationId);
    if (have < qty) throw new MockApiError('INSUFFICIENT_STOCK', 409, `Batch ${find(ctx.db.batches, batchId, 'Batch').batchNo} has only ${have} there`);
  }
  const id = mkId(ctx);
  const reason = input.notes ?? null;
  for (const l of input.lines) {
    postMovement(ctx, { batchId: l.batchId, locationId: input.fromLocationId, qty: -l.qty, type: 'transfer_out', refType: 'transfer', refId: id, reason });
    postMovement(ctx, { batchId: l.batchId, locationId: input.toLocationId, qty: l.qty, type: 'transfer_in', refType: 'transfer', refId: id, reason });
  }
  const row = { id, fromLocationId: input.fromLocationId, toLocationId: input.toLocationId, notes: reason, lines: input.lines, createdAt: ctx.now, updatedAt: ctx.now, createdBy: ctx.userId };
  ctx.db.transfers.push(row);
  audit(ctx, 'create', 'transfer', id, null, { ...row });
  return row;
}

/** Ask for an entry, or one payment on it, to be voided. Nothing changes until someone else approves. */
export function requestVoid(ctx: Ctx, target: { invoiceId: string } | { paymentId: string }, reason: string) {
  const payment = 'paymentId' in target ? find(ctx.db.payments, target.paymentId, 'Payment') : null;
  if (payment?.status === 'voided') throw invalidState('Already voided');
  const invoiceId = payment ? payment.invoiceId : (target as { invoiceId: string }).invoiceId;
  if (!payment) checkVoidable(ctx, invoiceId, true);
  const paymentId = payment?.id ?? null;
  if (ctx.db.voidRequests.some((v) => v.status === 'pending' && v.invoiceId === invoiceId && v.paymentId === paymentId))
    throw new MockApiError('CONFLICT', 409, 'Someone has already asked to void this. It is waiting for approval');
  const row = { id: mkId(ctx), invoiceId, paymentId, reason, status: 'pending' as const, decidedBy: null, decidedAt: null, decisionNote: null, createdAt: ctx.now, updatedAt: ctx.now, createdBy: ctx.userId };
  ctx.db.voidRequests.push(row);
  audit(ctx, 'create', 'void_request', row.id, null, { ...row });
  return row;
}

export function decideVoid(ctx: Ctx, id: string, approve: boolean, note: string | null) {
  const v = find(ctx.db.voidRequests, id, 'Void request');
  if (v.status !== 'pending') throw invalidState(`Already ${v.status}`);
  if (v.createdBy === ctx.userId) throw new MockApiError('FORBIDDEN', 403, approve ? 'Someone else must approve your own request' : 'Someone else must decide on your own request');
  if (approve && v.paymentId) {
    const p = find(ctx.db.payments, v.paymentId, 'Payment');
    if (p.status === 'voided') throw invalidState('Already voided');
    const before = { ...p };
    Object.assign(p, { status: 'voided', voidedAt: ctx.now, voidReason: v.reason, updatedAt: ctx.now });
    audit(ctx, 'void', 'payment', p.id, before, { ...p });
  } else if (approve) voidInvoice(ctx, v.invoiceId, v.reason);
  const before = { ...v };
  Object.assign(v, { status: approve ? 'approved' : 'rejected', decidedBy: ctx.userId, decidedAt: ctx.now, decisionNote: note, updatedAt: ctx.now });
  audit(ctx, approve ? 'approve' : 'reject', 'void_request', v.id, before, { ...v });
  return v;
}
