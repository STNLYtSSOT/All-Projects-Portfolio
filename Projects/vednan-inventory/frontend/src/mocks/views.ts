/**
 * Turns mock rows into the exact response shapes in the shared contract,
 * deriving stock, balances and statuses the way the real API will.
 */
import {
  addMoney,
  daysUntil,
  expiryStatus,
  multiplyMoney,
  placeStatus,
  stockStatus,
  subtractMoney,
  suggestedOrderQty,
  toPesewas,
  type ActivityItem,
  type Adjustment,
  type AuditEntry,
  type BatchWithStock,
  type Device,
  type ExpiryAlert,
  type Invoice,
  type InvoiceDetail,
  type InvoiceListItem,
  type Issue,
  type LowStockAlert,
  type PlaceStockAlert,
  type ProductPlace,
  type Transfer,
  type VoidRequest,
  type PaymentBrief,
  type PaymentListItem,
  type ProductListItem,
  type StockCountDetail,
  type StockLevel,
  type StockMovement,
  type SupplierListItem,
  type User,
} from '@vednan/shared';
import { find, onHandMap, paidAmount } from './ops.ts';
import type { AdjustmentRow, AuditRow, CountRow, DeviceRow, InvoiceRow, IssueRow, MockDb, MovementRow, PaymentRow, TransferRow, UserRow, VoidRequestRow } from './store.ts';

export const userName = (db: MockDb, id: string | null) => (id ? (db.users.find((u) => u.id === id)?.name ?? null) : null);

export function userView(u: UserRow): User {
  return {
    id: u.id,
    name: u.name,
    username: u.username,
    email: u.email,
    role: u.role,
    isActive: u.isActive,
    mfaEnabled: u.mfaEnabled,
    mustChangeSecret: u.mustChangeSecret,
    lastLoginAt: u.lastLoginAt,
    lockedUntil: u.lockedUntil,
    createdAt: u.createdAt,
    updatedAt: u.updatedAt,
    createdBy: u.createdBy,
  };
}

export function deviceView(db: MockDb, d: DeviceRow): Device {
  return {
    id: d.id,
    userId: d.userId,
    userName: userName(db, d.userId) ?? 'Unknown',
    name: d.name,
    approved: !!d.approvedAt && !d.revokedAt,
    approvedBy: d.approvedBy,
    lastSeenAt: d.lastSeenAt,
    revokedAt: d.revokedAt,
    note: d.note,
    createdAt: d.createdAt,
  };
}

/* ---------- Stock ---------- */

/** With a place, the figures are for that place alone and its own minimum decides the status. */
export function productView(db: MockDb, productId: string, levels = onHandMap(db), locationId?: string): ProductListItem {
  const p = find(db.products, productId, 'Product');
  const batches = db.batches
    .filter((b) => b.productId === p.id)
    .map((b) => ({
      b,
      qty: db.locations.filter((l) => !locationId || l.id === locationId).reduce((s, l) => s + (levels.get(`${b.id}|${l.id}`) ?? 0), 0),
    }))
    .filter((x) => x.qty > 0);
  const usable = batches.filter((x) => daysUntil(x.b.expiryDate, db.today) >= 0);
  const onHand = usable.reduce((s, x) => s + x.qty, 0);
  const nearest = batches.map((x) => x.b.expiryDate).sort()[0] ?? null;
  return {
    ...p,
    categoryName: db.categories.find((c) => c.id === p.categoryId)?.name ?? '',
    onHand,
    byLocation: placeLevels(db, p.id, levels).filter((l) => l.onHand > 0),
    stockValue: addMoney('0', ...usable.map((x) => multiplyMoney(x.b.unitCost, x.qty))),
    stockStatus: stockStatus(onHand, locationId ? (minimumAt(db, p.id, locationId) ?? 0) : p.reorderLevel),
    nearestExpiry: nearest,
    nearestExpiryStatus: nearest ? expiryStatus(nearest, db.today) : null,
  };
}

const minimumAt = (db: MockDb, productId: string, locationId: string) => db.minimums.find((m) => m.productId === productId && m.locationId === locationId)?.minLevel ?? null;

/** Usable stock of a product at each place it has been kept. A place that ran out stays, with 0. */
export function placeLevels(db: MockDb, productId: string, levels = onHandMap(db)) {
  const batches = db.batches.filter((b) => b.productId === productId);
  return db.locations
    .filter((l) => batches.some((b) => levels.has(`${b.id}|${l.id}`)))
    .map((l) => ({ locationId: l.id, locationName: l.name, onHand: batches.filter((b) => b.expiryDate >= db.today).reduce((s, b) => s + (levels.get(`${b.id}|${l.id}`) ?? 0), 0) }));
}

export const keptAt = (db: MockDb, productId: string, locationId: string, levels = onHandMap(db)) =>
  minimumAt(db, productId, locationId) !== null || placeLevels(db, productId, levels).some((l) => l.locationId === locationId);

export function productPlaces(db: MockDb, productId: string): ProductPlace[] {
  const here = placeLevels(db, productId);
  return db.locations
    .filter((l) => l.isActive)
    .map((l) => {
      const onHand = here.find((x) => x.locationId === l.id)?.onHand ?? 0;
      const minLevel = minimumAt(db, productId, l.id);
      return { locationId: l.id, locationName: l.name, locationType: l.type, onHand, minLevel, status: stockStatus(onHand, minLevel ?? 0) };
    });
}

/** Places that need topping up, emptiest first. */
export function placeAlerts(db: MockDb): PlaceStockAlert[] {
  const levels = onHandMap(db);
  const places = db.locations.filter((l) => l.isActive);
  const out: PlaceStockAlert[] = [];
  for (const p of db.products.filter((x) => x.isActive)) {
    const here = placeLevels(db, p.id, levels);
    for (const place of places) {
      const level = here.find((l) => l.locationId === place.id);
      const minLevel = minimumAt(db, p.id, place.id);
      if (!level && minLevel === null) continue;
      const others = here.filter((l) => l.locationId !== place.id && l.onHand > 0 && places.some((x) => x.id === l.locationId)).sort((a, b) => b.onHand - a.onHand);
      const onHand = level?.onHand ?? 0;
      const elsewhere = others.reduce((n, l) => n + l.onHand, 0);
      const status = placeStatus({ onHand, minLevel, elsewhere, isPharmacy: place.type === 'pharmacy' });
      if (status === 'ok') continue;
      out.push({
        productId: p.id,
        productName: [p.name, p.strength].filter(Boolean).join(' '),
        unit: p.unit,
        locationId: place.id,
        locationName: place.name,
        onHand,
        minLevel,
        status,
        elsewhere,
        fromLocationId: others[0]?.locationId ?? null,
        fromLocationName: others[0]?.locationName ?? null,
      });
    }
  }
  return out.sort((a, b) => a.onHand / Math.max(1, a.minLevel ?? 1) - b.onHand / Math.max(1, b.minLevel ?? 1) || a.productName.localeCompare(b.productName));
}

export function transferView(db: MockDb, t: TransferRow): Transfer {
  return {
    ...t,
    fromLocationName: find(db.locations, t.fromLocationId, 'Location').name,
    toLocationName: find(db.locations, t.toLocationId, 'Location').name,
    createdByName: userName(db, t.createdBy),
    lines: t.lines.map((l) => {
      const b = find(db.batches, l.batchId, 'Batch');
      return { ...l, batchNo: b.batchNo, productId: b.productId, productName: find(db.products, b.productId, 'Product').name };
    }),
  };
}

export function voidRequestView(db: MockDb, v: VoidRequestRow): VoidRequest {
  const inv = find(db.invoices, v.invoiceId, 'Invoice');
  const pay = v.paymentId ? find(db.payments, v.paymentId, 'Payment') : null;
  return {
    ...v,
    kind: pay ? 'payment' : 'invoice',
    register: inv.register,
    invoiceNo: inv.invoiceNo,
    invoiceDate: inv.invoiceDate,
    supplierName: db.suppliers.find((s) => s.id === inv.supplierId)?.name ?? null,
    amount: pay?.amount ?? inv.total,
    method: pay?.method ?? null,
    requestedByName: userName(db, v.createdBy),
    decidedByName: userName(db, v.decidedBy),
  };
}

export function batchView(db: MockDb, batchId: string, levels = onHandMap(db)): BatchWithStock {
  const b = find(db.batches, batchId, 'Batch');
  const byLocation = db.locations
    .map((l) => ({ locationId: l.id, locationName: l.name, onHand: levels.get(`${b.id}|${l.id}`) ?? 0 }))
    .filter((x) => x.onHand !== 0);
  const onHand = byLocation.reduce((s, x) => s + x.onHand, 0);
  return {
    ...b,
    supplierName: db.suppliers.find((s) => s.id === b.supplierId)?.name ?? null,
    onHand,
    value: multiplyMoney(b.unitCost, onHand),
    daysToExpiry: daysUntil(b.expiryDate, db.today),
    expiryStatus: expiryStatus(b.expiryDate, db.today),
    byLocation,
  };
}

export function stockLevels(db: MockDb): StockLevel[] {
  const levels = onHandMap(db);
  const rows: StockLevel[] = [];
  for (const [key, qty] of levels) {
    if (qty <= 0) continue;
    const [batchId, locationId] = key.split('|') as [string, string];
    const b = find(db.batches, batchId, 'Batch');
    const p = find(db.products, b.productId, 'Product');
    const l = find(db.locations, locationId, 'Location');
    rows.push({
      productId: p.id,
      productName: [p.name, p.strength].filter(Boolean).join(' '),
      unit: p.unit,
      batchId,
      batchNo: b.batchNo,
      expiryDate: b.expiryDate,
      expiryStatus: expiryStatus(b.expiryDate, db.today),
      locationId,
      locationName: l.name,
      onHand: qty,
      unitCost: b.unitCost,
      value: multiplyMoney(b.unitCost, qty),
    });
  }
  return rows.sort((a, b) => a.productName.localeCompare(b.productName) || a.expiryDate.localeCompare(b.expiryDate));
}

export function movementView(db: MockDb, m: MovementRow): StockMovement {
  const b = find(db.batches, m.batchId, 'Batch');
  const p = find(db.products, m.productId, 'Product');
  return {
    ...m,
    productName: p.name,
    batchNo: b.batchNo,
    locationName: find(db.locations, m.locationId, 'Location').name,
    createdByName: userName(db, m.createdBy),
  };
}

export function issueView(db: MockDb, i: IssueRow): Issue {
  return {
    ...i,
    locationName: find(db.locations, i.locationId, 'Location').name,
    lines: i.lines.map((l) => {
      const b = find(db.batches, l.batchId, 'Batch');
      return { id: l.id, productId: b.productId, productName: find(db.products, b.productId, 'Product').name, batchId: b.id, batchNo: b.batchNo, expiryDate: b.expiryDate, qty: l.qty };
    }),
  };
}

export function adjustmentView(db: MockDb, a: AdjustmentRow): Adjustment {
  const b = find(db.batches, a.batchId, 'Batch');
  return {
    ...a,
    locationName: find(db.locations, a.locationId, 'Location').name,
    batchNo: b.batchNo,
    productId: b.productId,
    productName: find(db.products, b.productId, 'Product').name,
    requestedByName: userName(db, a.createdBy),
  };
}

export function countView(db: MockDb, c: CountRow): StockCountDetail {
  const lines = c.lines.map((l) => {
    const b = find(db.batches, l.batchId, 'Batch');
    return {
      id: l.id,
      batchId: b.id,
      batchNo: b.batchNo,
      productId: b.productId,
      productName: find(db.products, b.productId, 'Product').name,
      expiryDate: b.expiryDate,
      expected: l.expected,
      counted: l.counted,
      difference: l.counted === null ? null : l.counted - l.expected,
    };
  });
  const variance = addMoney(
    '0',
    ...lines.filter((l) => l.difference).map((l) => multiplyMoney(find(db.batches, l.batchId, 'Batch').unitCost, l.difference ?? 0)),
  );
  return {
    id: c.id,
    locationId: c.locationId,
    locationName: find(db.locations, c.locationId, 'Location').name,
    status: c.status,
    notes: c.notes,
    countedAt: c.countedAt,
    submittedBy: c.submittedBy,
    approvedBy: c.approvedBy,
    approvedAt: c.approvedAt,
    lineCount: lines.length,
    linesCounted: lines.filter((l) => l.counted !== null).length,
    varianceValue: variance,
    createdAt: c.createdAt,
    updatedAt: c.updatedAt,
    createdBy: c.createdBy,
    lines,
  };
}

export function lowStock(db: MockDb): LowStockAlert[] {
  const levels = onHandMap(db);
  return db.products
    .filter((p) => p.isActive)
    .map((p) => productView(db, p.id, levels))
    .filter((p) => p.stockStatus !== 'ok')
    .map((p) => {
      const lastInvoiceLine = [...db.invoiceLines].reverse().find((l) => l.productId === p.id);
      const inv = lastInvoiceLine ? db.invoices.find((i) => i.id === lastInvoiceLine.invoiceId) : undefined;
      const sup = inv?.supplierId ? db.suppliers.find((s) => s.id === inv.supplierId) : undefined;
      return {
        productId: p.id,
        productName: [p.name, p.strength].filter(Boolean).join(' '),
        categoryName: p.categoryName,
        unit: p.unit,
        onHand: p.onHand,
        reorderLevel: p.reorderLevel,
        reorderQty: p.reorderQty,
        suggestedOrderQty: suggestedOrderQty(p.onHand, p.reorderLevel, p.reorderQty),
        lastSupplierId: sup?.id ?? null,
        lastSupplierName: sup?.name ?? null,
      };
    })
    .sort((a, b) => a.onHand / Math.max(1, a.reorderLevel) - b.onHand / Math.max(1, b.reorderLevel));
}

export function expiring(db: MockDb, days: number, includeExpired: boolean): ExpiryAlert[] {
  const levels = onHandMap(db);
  return db.batches
    .map((b) => batchView(db, b.id, levels))
    .filter((b) => b.onHand > 0 && b.daysToExpiry <= days && (includeExpired || b.daysToExpiry >= 0))
    .sort((a, b) => a.daysToExpiry - b.daysToExpiry)
    .map((b) => ({
      batchId: b.id,
      batchNo: b.batchNo,
      productId: b.productId,
      productName: find(db.products, b.productId, 'Product').name,
      expiryDate: b.expiryDate,
      daysToExpiry: b.daysToExpiry,
      expiryStatus: b.expiryStatus,
      onHand: b.onHand,
      value: b.value,
    }));
}

/* ---------- Money ---------- */

export function paymentView(db: MockDb, p: PaymentRow): PaymentListItem {
  const inv = find(db.invoices, p.invoiceId, 'Invoice');
  const firstLine = db.invoiceLines.find((l) => l.invoiceId === inv.id);
  return {
    ...p,
    bankName: db.banks.find((b) => b.id === p.bankId)?.name ?? null,
    supplierId: inv.supplierId,
    supplierName: db.suppliers.find((s) => s.id === inv.supplierId)?.name ?? null,
    invoiceNo: inv.invoiceNo,
    register: inv.register,
    description: firstLine?.description ?? inv.notes ?? '',
  };
}

export function invoiceView(db: MockDb, inv: InvoiceRow): Invoice {
  const paid = paidAmount(db, inv.id);
  const balance = inv.status === 'voided' ? '0.00' : subtractMoney(inv.total, paid);
  return {
    ...inv,
    supplierName: db.suppliers.find((s) => s.id === inv.supplierId)?.name ?? null,
    enteredByName: userName(db, inv.createdBy),
    amountPaid: paid,
    balance,
    paymentState: toPesewas(paid) === 0 ? 'unpaid' : toPesewas(balance) > 0 ? 'part_paid' : 'paid',
  };
}

/** Live payments of an entry, oldest first, as the registers show them. */
export function paymentBriefs(db: MockDb, invoiceId: string): PaymentBrief[] {
  return db.payments
    .filter((p) => p.invoiceId === invoiceId && (p.status === 'pending' || p.status === 'cleared'))
    .sort((a, b) => a.paidOn.localeCompare(b.paidOn))
    .map((p) => ({ id: p.id, method: p.method, amount: p.amount, bankName: db.banks.find((b) => b.id === p.bankId)?.name ?? null, chequeNo: p.chequeNo, momoRef: p.momoRef, transferRef: p.transferRef, status: p.status, clearedOn: p.clearedOn }));
}

export function invoiceListView(db: MockDb, inv: InvoiceRow): InvoiceListItem {
  const lines = db.invoiceLines.filter((l) => l.invoiceId === inv.id);
  const first = lines[0]?.description ?? '';
  return {
    ...invoiceView(db, inv),
    lineCount: lines.length,
    summary: lines.length > 1 ? `${first} + ${lines.length - 1} more` : first,
    payments: paymentBriefs(db, inv.id),
  };
}

export function invoiceDetail(db: MockDb, invoiceId: string): InvoiceDetail {
  const inv = find(db.invoices, invoiceId, 'Invoice');
  const lines = db.invoiceLines
    .filter((l) => l.invoiceId === inv.id)
    .sort((a, b) => a.lineNo - b.lineNo)
    .map((l) => ({
      id: l.id,
      invoiceId: l.invoiceId,
      productId: l.productId,
      productName: l.productId ? (db.products.find((p) => p.id === l.productId)?.name ?? null) : null,
      description: l.description,
      qty: l.qty,
      unitCost: l.unitCost,
      lineTotal: l.lineTotal,
      batchNo: l.batchNo,
      expiryDate: l.expiryDate,
      batchId: l.productId ? (db.batches.find((b) => b.productId === l.productId && b.batchNo === l.batchNo)?.id ?? null) : null,
    }));
  return {
    ...invoiceView(db, inv),
    lines: inv.status === 'draft' ? lines.map((l) => ({ ...l, batchId: null })) : lines,
    payments: db.payments.filter((p) => p.invoiceId === inv.id).map((p) => paymentView(db, p)),
  };
}

export function supplierView(db: MockDb, supplierId: string): SupplierListItem {
  const s = find(db.suppliers, supplierId, 'Supplier');
  const invs = db.invoices.filter((i) => i.supplierId === s.id && i.status !== 'voided');
  const totalInvoiced = addMoney('0', ...invs.map((i) => i.total));
  const totalPaid = addMoney('0', ...invs.map((i) => paidAmount(db, i.id)));
  return {
    ...s,
    invoiceCount: invs.length,
    totalInvoiced,
    totalPaid,
    balance: subtractMoney(totalInvoiced, totalPaid),
    lastInvoiceDate: invs.map((i) => i.invoiceDate).sort().at(-1) ?? null,
  };
}

/* ---------- Audit ---------- */

export function auditView(db: MockDb, a: AuditRow): AuditEntry {
  return { ...a, userName: userName(db, a.userId) };
}

const ENTITY_LABEL: Record<string, string> = {
  invoice: 'invoice',
  payment: 'payment',
  issue: 'stock issue',
  session: 'session',
  adjustment: 'adjustment',
  count: 'stock count',
  transfer: 'transfer',
  void_request: 'void request',
};

export function activityView(db: MockDb, a: AuditRow): ActivityItem {
  const name = userName(db, a.userId) ?? 'System';
  const label = ENTITY_LABEL[a.entity] ?? a.entity;
  const after = a.after ?? {};
  let summary = `${name}: ${a.action.replace('_', ' ')} ${label}`;
  if (a.action === 'sign_in') summary = `${name} signed in`;
  else if (a.entity === 'issue' && a.action === 'create') summary = `${name} issued stock to ${String(after.issuedTo ?? '')}`;
  else if (a.entity === 'payment' && a.action === 'create') summary = `${name} recorded a GH₵ ${String(after.amount ?? '')} ${methodLabel(String(after.method ?? ''))} payment`;
  else if (a.entity === 'transfer' && a.action === 'create') summary = `${name} moved stock between places`;
  else if (a.entity === 'void_request' && a.action === 'create') summary = `${name} asked to void ${after.paymentId ? 'a payment' : 'an entry'}`;
  else if (a.entity === 'void_request') summary = `${name} ${a.action === 'approve' ? 'approved' : 'rejected'} a void`;
  else if (a.entity === 'invoice' && a.action === 'receive') summary = `${name} received ${String(after.invoiceNo ?? 'an invoice')} into stock`;
  else if (a.entity === 'invoice' && a.action === 'create') summary = `${name} recorded ${String(after.invoiceNo ?? `a ${String(after.register)} entry`)}`;
  return { at: a.at, userName: userName(db, a.userId), action: a.action, entity: a.entity, entityId: a.entityId, summary };
}

/** Payment method as people say it. */
export function methodLabel(m: string) {
  return ({ cheque: 'cheque', momo: 'MoMo', cash: 'cash', bank_transfer: 'bank transfer' } as Record<string, string>)[m] ?? m;
}
