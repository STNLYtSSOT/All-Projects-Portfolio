/**
 * Day 10: issuing earliest-expiry-first, transfers, adjustments with approval,
 * payments and cheques, alerts and the daily email, on the real API and database.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import type { Email } from '../src/lib/mail.ts';
import { runDailyDigest } from '../src/modules/alerts.ts';
import { Browser, adminWithMfa, config, db, pinUser, storeId, useApi, deleteRecord } from './harness.ts';

useApi();

let admin: Browser;
let store: Browser;
let productId: string;
let supplierId: string;
let bankId: string;
let pharmacyId: string;
const batch: Record<string, string> = {};

const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);
const TODAY = day(0);
const onHand = async () => (await admin.call('getProduct', { params: { id: productId } })).json.onHand as number;
const levelAt = async (batchId: string, locationId: string) =>
  ((await admin.call('listStock', { query: { productId, locationId } })).json.data.find((r: { batchId: string }) => r.batchId === batchId)?.onHand ?? 0) as number;

let invoiceNo = 0;
async function invoice(total: string) {
  const r = await admin.call('createInvoice', {
    body: { register: 'general', supplierId, invoiceNo: `G-${++invoiceNo}`, invoiceDate: TODAY, lines: [{ description: 'Gloves (box)', qty: 1, unitCost: total }] },
  });
  expect(r.status, JSON.stringify(r.json)).toBe(201);
  return r.json.id as string;
}

beforeAll(async () => {
  ({ browser: admin } = await adminWithMfa('ama'));
  ({ browser: store } = await pinUser(admin, 'efua', 'storekeeper'));
  const cat = await admin.call('createCategory', { body: { name: 'Analgesics', kind: 'medication' } });
  productId = (await admin.call('createProduct', { body: { name: 'Paracetamol', strength: '500 mg', form: 'tablet', unit: 'tablet', categoryId: cat.json.id, reorderLevel: 100, reorderQty: 500 } })).json.id;
  supplierId = (await admin.call('createSupplier', { body: { name: 'Ernest Chemists', kind: 'medical' } })).json.id;
  bankId = (await admin.call('createBank', { body: { name: 'GCB Bank' } })).json.id;
  pharmacyId = (await admin.call('createLocation', { body: { name: 'OPD pharmacy', type: 'pharmacy' } })).json.id;
  const r = await admin.call('createInvoice', {
    body: {
      register: 'medication',
      supplierId,
      invoiceNo: 'EC-1',
      invoiceDate: TODAY,
      receiveIntoLocationId: storeId,
      lines: [
        { productId, description: 'Paracetamol 500 mg', qty: 100, unitCost: '0.50', batchNo: 'LATE', expiryDate: day(300) },
        { productId, description: 'Paracetamol 500 mg', qty: 30, unitCost: '0.50', batchNo: 'SOON', expiryDate: day(20) },
        { productId, description: 'Paracetamol 500 mg', qty: 10, unitCost: '0.50', batchNo: 'GONE', expiryDate: day(-5) },
      ],
    },
  });
  expect(r.status, JSON.stringify(r.json)).toBe(201);
  for (const l of r.json.lines) batch[l.batchNo] = l.batchId;
});

describe('issuing stock', () => {
  it('takes the batch that expires first, never an expired one, and refuses more than there is', async () => {
    expect(await onHand()).toBe(130); // the expired 10 do not count
    const preview = await store.call('previewIssue', { body: { locationId: storeId, lines: [{ productId, qty: 50 }] } });
    expect(preview.json.lines[0]).toMatchObject({ requested: 50, available: 130, ok: true, warning: '10 expired units were skipped' });
    expect(preview.json.lines[0].allocations.map((a: { batchNo: string; qty: number }) => [a.batchNo, a.qty])).toEqual([
      ['SOON', 30],
      ['LATE', 20],
    ]);

    const issue = await store.call('createIssue', { body: { locationId: storeId, issuedTo: 'Ward A', purpose: 'Night shift', lines: [{ productId, qty: 50 }] } });
    expect(issue.status, JSON.stringify(issue.json)).toBe(201);
    expect(issue.json).toMatchObject({ issuedTo: 'Ward A', locationName: 'Main store' });
    expect(issue.json.lines.map((l: { batchNo: string; qty: number }) => [l.batchNo, l.qty])).toEqual([
      ['SOON', 30],
      ['LATE', 20],
    ]);
    expect(await onHand()).toBe(80);

    const tooMuch = await store.call('createIssue', { body: { locationId: storeId, issuedTo: 'Ward B', lines: [{ productId, qty: 81 }] } });
    expect(tooMuch.status).toBe(409);
    expect(tooMuch.json.error).toMatchObject({ code: 'INSUFFICIENT_STOCK', message: 'Paracetamol: 80 available, 81 requested' });
    const expiredBatch = await store.call('createIssue', { body: { locationId: storeId, issuedTo: 'Ward B', lines: [{ productId, qty: 1, batchId: batch.GONE }] } });
    expect(expiredBatch.json.error.code).toBe('INSUFFICIENT_STOCK');
    // Two lines for the same product cannot both take the same units.
    const doubled = await store.call('createIssue', { body: { locationId: storeId, issuedTo: 'Ward B', lines: [{ productId, qty: 50 }, { productId, qty: 50 }] } });
    expect(doubled.json.error.code).toBe('INSUFFICIENT_STOCK');
    expect(await onHand()).toBe(80);

    const list = await admin.call('listIssues', { query: { q: 'ward a' } });
    expect(list.json.total).toBe(1);
    const moves = await admin.call('listMovements', { query: { type: 'issue' } });
    expect(moves.json.data.map((m: { qty: number }) => m.qty).sort()).toEqual([-20, -30]);
    const viewer = (await pinUser(admin, 'akosua', 'viewer')).browser;
    expect((await viewer.call('createIssue', { body: { locationId: storeId, issuedTo: 'X', lines: [{ productId, qty: 1 }] } })).status).toBe(403);
  });

  it('moves stock between locations', async () => {
    const t = await store.call('createTransfer', { body: { fromLocationId: storeId, toLocationId: pharmacyId, notes: 'Weekly top-up', lines: [{ batchId: batch.LATE, qty: 20 }] } });
    expect(t.status, JSON.stringify(t.json)).toBe(201);
    expect(t.json.lines[0]).toMatchObject({ batchNo: 'LATE', productName: 'Paracetamol', qty: 20 });
    expect(await levelAt(batch.LATE!, pharmacyId)).toBe(20);
    expect(await levelAt(batch.LATE!, storeId)).toBe(60);
    expect(await onHand()).toBe(80);
    expect(t.json).toMatchObject({ fromLocationName: 'Main store', toLocationName: 'OPD pharmacy', createdByName: 'Efua' });
    expect((await admin.call('listTransfers', { query: { locationId: pharmacyId } })).json).toMatchObject({ total: 1, data: [{ id: t.json.id, notes: 'Weekly top-up' }] });
    const tooMuch = await store.call('createTransfer', { body: { fromLocationId: storeId, toLocationId: pharmacyId, lines: [{ batchId: batch.LATE, qty: 61 }] } });
    expect(tooMuch.json.error).toMatchObject({ code: 'INSUFFICIENT_STOCK', message: 'Batch LATE has only 60 there' });
    const same = await store.call('createTransfer', { body: { fromLocationId: storeId, toLocationId: storeId, lines: [{ batchId: batch.LATE, qty: 1 }] } });
    expect(same.status).toBe(400);
  });
});

describe('adjustments', () => {
  it('change stock only when someone else approves them', async () => {
    const req = await store.call('createAdjustment', { body: { locationId: storeId, batchId: batch.LATE, type: 'damage', qtyChange: -3, reason: 'Wet in the rain' } });
    expect(req.status, JSON.stringify(req.json)).toBe(201);
    expect(req.json).toMatchObject({ status: 'pending', requestedByName: 'Efua', productName: 'Paracetamol' });
    expect(await levelAt(batch.LATE!, storeId)).toBe(60);
    expect((await store.call('approveAdjustment', { params: { id: req.json.id }, body: {} })).status).toBe(403);
    const ok = await admin.call('approveAdjustment', { params: { id: req.json.id }, body: { note: 'Seen it' } });
    expect(ok.json).toMatchObject({ status: 'approved', decisionNote: 'Seen it' });
    expect(await levelAt(batch.LATE!, storeId)).toBe(57);
    expect((await admin.call('approveAdjustment', { params: { id: req.json.id }, body: {} })).json.error.code).toBe('INVALID_STATE');

    const own = await admin.call('createAdjustment', { body: { locationId: storeId, batchId: batch.LATE, type: 'adjust', qtyChange: 2, reason: 'Found behind shelf' } });
    expect((await admin.call('approveAdjustment', { params: { id: own.json.id }, body: {} })).json.error).toMatchObject({ message: 'Someone else must approve your own request' });
    expect((await admin.call('rejectAdjustment', { params: { id: own.json.id }, body: {} })).status).toBe(403);
    const another = await store.call('createAdjustment', { body: { locationId: storeId, batchId: batch.LATE, type: 'adjust', qtyChange: 5, reason: 'Found a box' } });
    const rejected = await admin.call('rejectAdjustment', { params: { id: another.json.id }, body: { note: 'Count again' } });
    expect(rejected.json).toMatchObject({ status: 'rejected', decisionNote: 'Count again' });
    expect(await levelAt(batch.LATE!, storeId)).toBe(57);

    expect((await store.call('createAdjustment', { body: { locationId: storeId, batchId: batch.LATE, type: 'damage', qtyChange: -100, reason: 'x' } })).json.error.code).toBe('INSUFFICIENT_STOCK');
    expect((await store.call('createAdjustment', { body: { locationId: storeId, batchId: batch.LATE, type: 'damage', qtyChange: 4, reason: 'x' } })).status).toBe(400);
    const pending = await admin.call('listAdjustments', { query: { status: 'approved' } });
    expect(pending.json.total).toBe(1);
  });
});

describe('payments and cheques', () => {
  it('records, clears, bounces, deletes and restores, and the balance follows', async () => {
    const id = await invoice('300.00');
    const cheque = await admin.call('createPayment', { body: { invoiceId: id, amount: '200.00', method: 'cheque', paidOn: TODAY, bankId, chequeNo: '7001' } });
    expect(cheque.status, JSON.stringify(cheque.json)).toBe(201);
    expect(cheque.json).toMatchObject({ status: 'pending', bankName: 'GCB Bank', supplierName: 'Ernest Chemists', register: 'general' });
    expect((await admin.call('createPayment', { body: { invoiceId: id, amount: '150.00', method: 'cash', paidOn: TODAY } })).json.error.message).toBe('This payment is more than the balance owed');
    expect((await admin.call('createPayment', { body: { invoiceId: id, amount: '10.00', method: 'cheque', paidOn: TODAY, bankId, chequeNo: '7001' } })).json.error.code).toBe('CONFLICT');

    const pending = await admin.call('listCheques', { query: {} });
    expect(pending.json.data.map((p: { chequeNo: string }) => p.chequeNo)).toEqual(['7001']);
    expect((await admin.call('clearCheque', { params: { id: cheque.json.id }, body: { clearedOn: day(3) } })).status).toBe(400);
    const cleared = await admin.call('clearCheque', { params: { id: cheque.json.id }, body: { clearedOn: TODAY } });
    expect(cleared.json).toMatchObject({ status: 'cleared', clearedOn: TODAY });
    expect((await admin.call('clearCheque', { params: { id: cheque.json.id }, body: { clearedOn: TODAY } })).json.error.code).toBe('INVALID_STATE');

    const second = await admin.call('createPayment', { body: { invoiceId: id, amount: '100.00', method: 'cheque', paidOn: TODAY, bankId, chequeNo: '7002' } });
    expect((await admin.call('getInvoice', { params: { id } })).json).toMatchObject({ paymentState: 'paid', balance: '0.00' });
    const bounced = await admin.call('bounceCheque', { params: { id: second.json.id }, body: { reason: 'Insufficient funds' } });
    expect(bounced.json).toMatchObject({ status: 'bounced', voidReason: 'Insufficient funds' });
    expect((await admin.call('getInvoice', { params: { id } })).json).toMatchObject({ paymentState: 'part_paid', balance: '100.00' });

    expect(await deleteRecord(admin, { payment: cheque.json.id }, 'Wrong invoice')).toMatchObject({ status: 'voided', amount: '200.00', voidReason: 'Wrong invoice' });
    expect((await admin.call('getInvoice', { params: { id } })).json).toMatchObject({ paymentState: 'unpaid', balance: '300.00' });
    expect((await admin.call('listPayments', { query: { status: 'voided' } })).json.total).toBe(1);
    expect((await admin.call('listPayments', { query: { q: '7001' } })).json.total).toBe(0);
    expect((await admin.call('listCheques', { query: { status: 'all', q: '700' } })).json.total).toBe(1);
    expect((await admin.call('listCheques', { query: { status: 'voided', q: '700' } })).json.total).toBe(1);

    // It comes back as it was, cleared date and all.
    const restored = await admin.call('restorePayment', { params: { id: cheque.json.id } });
    expect(restored.json).toMatchObject({ status: 'cleared', clearedOn: TODAY, voidReason: null, voidedAt: null });
    expect((await admin.call('getInvoice', { params: { id } })).json).toMatchObject({ paymentState: 'part_paid', balance: '100.00' });
    expect((await admin.call('restorePayment', { params: { id: cheque.json.id } })).json.error.message).toBe('This payment is not deleted');
    expect((await admin.call('deletePayment', { params: { id: second.json.id }, body: { reason: 'x' } })).status).toBe(409); // bounced

    // Not if the money has been paid another way since, or the cheque entered again.
    await deleteRecord(admin, { payment: cheque.json.id }, 'Wrong amount');
    const again = await admin.call('createPayment', { body: { invoiceId: id, amount: '150.00', method: 'cheque', paidOn: TODAY, bankId, chequeNo: '7001' } });
    expect((await admin.call('restorePayment', { params: { id: cheque.json.id } })).json.error.message).toMatch(/^Only GH₵ 150.00 is still owed/);
    const other = await invoice('500.00');
    await deleteRecord(admin, { payment: again.json.id }, 'Wrong entry');
    await admin.call('createPayment', { body: { invoiceId: other, amount: '150.00', method: 'cheque', paidOn: TODAY, bankId, chequeNo: '7001' } });
    expect((await admin.call('restorePayment', { params: { id: again.json.id } })).json.error.code).toBe('CONFLICT');
  });

  it('takes a MoMo payment with or without its reference', async () => {
    const id = await invoice('50.00');
    const without = await admin.call('createPayment', { body: { invoiceId: id, amount: '10.00', method: 'momo', paidOn: TODAY, momoRef: '' } });
    expect(without.status).toBe(201);
    expect(without.json).toMatchObject({ method: 'momo', momoRef: null, status: 'cleared' });
    const withRef = await admin.call('createPayment', { body: { invoiceId: id, amount: '10.00', method: 'momo', paidOn: TODAY, momoRef: 'MM9' } });
    expect(withRef.json.momoRef).toBe('MM9');
  });

  it('keeps payments to the right roles', async () => {
    const id = await invoice('50.00');
    expect((await store.call('createPayment', { body: { invoiceId: id, amount: '10.00', method: 'cash', paidOn: TODAY } })).status).toBe(201);
    expect((await store.call('createPayment', { body: { invoiceId: id, amount: '10.00', method: 'cheque', paidOn: TODAY, clearedOn: TODAY, bankId, chequeNo: '7100' } })).status).toBe(403);
    const { browser: viewer } = await pinUser(admin, 'esi', 'viewer');
    expect((await viewer.call('createPayment', { body: { invoiceId: id, amount: '1.00', method: 'cash', paidOn: TODAY } })).status).toBe(403);
    const { browser: accounts } = await pinUser(admin, 'yaw', 'accounts');
    const p = await accounts.call('createPayment', { body: { invoiceId: id, amount: '10.00', method: 'momo', paidOn: TODAY, momoRef: 'MM123' } });
    expect(p.status).toBe(201);
    expect((await accounts.call('deletePayment', { params: { id: p.json.id }, body: { reason: 'x' } })).status).toBe(403);
  });
});

describe('alerts and the daily email', () => {
  it('lists low stock and expiring batches', async () => {
    const low = await admin.call('lowStockAlerts');
    expect(low.json).toEqual([
      expect.objectContaining({ productName: 'Paracetamol 500 mg', onHand: 77, reorderLevel: 100, suggestedOrderQty: 500, lastSupplierName: 'Ernest Chemists' }),
    ]);
    const exp = await admin.call('expiringAlerts', { query: { days: '30' } });
    expect(exp.json.map((e: { batchNo: string; expiryStatus: string }) => [e.batchNo, e.expiryStatus])).toEqual([['GONE', 'expired']]);
    const withoutExpired = await admin.call('expiringAlerts', { query: { days: '365', includeExpired: 'false' } });
    expect(withoutExpired.json.map((e: { batchNo: string }) => e.batchNo)).toEqual(['LATE']);
  });

  it('sends once a day after the set hour, only when turned on', async () => {
    const sent: Email[] = [];
    const mailer = async (e: Email) => void sent.push(e);
    const at = (hour: number) => new Date(`${TODAY}T${String(hour).padStart(2, '0')}:00:00Z`);
    expect(await runDailyDigest(db, config, mailer, at(9))).toBe('nothing'); // off by default
    await admin.call('updateSettings', { body: { lowStockEmailEnabled: true, alertEmails: ['stores@example.com'] } });
    await new Promise((r) => setTimeout(r, 5_100)); // settings are cached for 5 s
    expect(await runDailyDigest(db, config, mailer, at(6))).toBe('not_due');
    expect(await runDailyDigest(db, config, mailer, at(9))).toBe('sent');
    expect(await runDailyDigest(db, config, mailer, at(15))).toBe('not_due');
    expect(sent).toHaveLength(1);
    expect(sent[0]!.to).toEqual(['stores@example.com']);
    expect(sent[0]!.subject).toBe('Vednan Medical Centre: 1 running low, 1 expired');
    expect(sent[0]!.text).toContain('Paracetamol 500 mg: 77 left (reorder at 100), order 500 from Ernest Chemists');
    expect(sent[0]!.html).not.toContain('<script');
  }, 15_000);
});
