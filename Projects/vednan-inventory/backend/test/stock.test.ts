/**
 * Day 9: products, suppliers, invoices for the three registers, receiving into
 * stock, deleting, and the stock and movement lists, on the real API and database.
 */
import { randomUUID } from 'node:crypto';
import { beforeAll, describe, expect, it } from 'vitest';
import * as s from '../src/db/schema.ts';
import { Browser, adminWithMfa, db, pinUser, storeId, useApi, deleteRecord } from './harness.ts';

useApi();

let admin: Browser;
let productId: string;
let supplierId: string;
let bankId: string;
let invoiceSeq = 0;

const EXPIRY = '2028-06-30';
const nextNo = () => `INV-${++invoiceSeq}`;

function medInvoice(lines: { batchNo: string; qty: number; unitCost: string; expiryDate?: string }[], extra: Record<string, unknown> = {}) {
  return {
    register: 'medication',
    supplierId,
    invoiceNo: nextNo(),
    invoiceDate: '2026-12-10',
    lines: lines.map((l) => ({ productId, description: 'Paracetamol 500 mg', expiryDate: EXPIRY, ...l })),
    ...extra,
  };
}

const onHand = async () => (await admin.call('getProduct', { params: { id: productId } })).json.onHand as number;

beforeAll(async () => {
  ({ browser: admin } = await adminWithMfa('ama'));
  const cat = await admin.call('createCategory', { body: { name: 'Analgesics', kind: 'medication' } });
  const product = await admin.call('createProduct', {
    body: { name: 'Paracetamol', strength: '500 mg', form: 'tablet', unit: 'tablet', categoryId: cat.json.id, reorderLevel: 100 },
  });
  expect(product.status, JSON.stringify(product.json)).toBe(201);
  productId = product.json.id;
  const supplier = await admin.call('createSupplier', { body: { name: 'Ernest Chemists', kind: 'medical', phone: '0244000000' } });
  expect(supplier.status, JSON.stringify(supplier.json)).toBe(201);
  supplierId = supplier.json.id;
  bankId = (await admin.call('createBank', { body: { name: 'GCB Bank' } })).json.id;
});

describe('receiving an invoice', () => {
  it('adds stock: a draft holds none, receiving creates batches and movements, and the supplier owes what is unpaid', async () => {
    const created = await admin.call('createInvoice', {
      body: medInvoice(
        [
          { batchNo: 'PCM-A1', qty: 100, unitCost: '0.50' },
          { batchNo: 'PCM-B2', qty: 50, unitCost: '0.55' },
        ],
        { payments: [{ amount: '40.00', method: 'cheque', paidOn: '2026-12-10', bankId, chequeNo: '000123' }] },
      ),
    });
    expect(created.status, JSON.stringify(created.json)).toBe(201);
    const inv = created.json;
    expect(inv).toMatchObject({ status: 'draft', total: '77.50', amountPaid: '40.00', balance: '37.50', paymentState: 'part_paid', supplierName: 'Ernest Chemists' });
    expect(inv.lines.map((l: { batchId: string | null }) => l.batchId)).toEqual([null, null]);
    expect(inv.payments[0]).toMatchObject({ status: 'pending', bankName: 'GCB Bank', supplierName: 'Ernest Chemists', description: 'Paracetamol 500 mg' });
    expect(await onHand()).toBe(0);

    const received = await admin.call('receiveInvoice', { params: { id: inv.id }, body: { locationId: storeId } });
    expect(received.status, JSON.stringify(received.json)).toBe(200);
    expect(received.json).toMatchObject({ status: 'received', receivedIntoLocationId: storeId });
    expect(received.json.lines.every((l: { batchId: string | null }) => l.batchId)).toBe(true);

    const product = (await admin.call('getProduct', { params: { id: productId } })).json;
    expect(product).toMatchObject({ onHand: 150, stockValue: '77.50', stockStatus: 'ok', nearestExpiry: EXPIRY });

    const batches = (await admin.call('listProductBatches', { params: { id: productId } })).json;
    expect(batches.map((b: { batchNo: string; onHand: number }) => [b.batchNo, b.onHand])).toEqual([
      ['PCM-A1', 100],
      ['PCM-B2', 50],
    ]);
    expect(batches[0].byLocation[0]).toMatchObject({ locationName: 'Main store', onHand: 100 });

    const stock = (await admin.call('listStock', { query: { productId } })).json;
    expect(stock.total).toBe(2);
    expect(stock.data[0]).toMatchObject({ productName: 'Paracetamol 500 mg', locationName: 'Main store', onHand: 100, value: '50.00', expiryStatus: 'ok' });

    const moves = (await admin.call('listMovements', { query: { type: 'receive' } })).json;
    expect(moves.total).toBe(2);
    expect(moves.data[0]).toMatchObject({ refType: 'invoice', refId: inv.id, createdByName: 'Ama' });

    const supplier = (await admin.call('getSupplier', { params: { id: supplierId } })).json;
    expect(supplier).toMatchObject({ invoiceCount: 1, totalInvoiced: '77.50', totalPaid: '40.00', balance: '37.50' });
    const statement = (await admin.call('supplierStatement', { params: { id: supplierId } })).json;
    expect(statement.entries.map((e: { kind: string; balance: string }) => [e.kind, e.balance])).toEqual([
      ['invoice', '77.50'],
      ['payment', '37.50'],
    ]);

    expect((await admin.call('receiveInvoice', { params: { id: inv.id }, body: { locationId: storeId } })).json.error).toMatchObject({ code: 'INVALID_STATE' });
    expect((await admin.call('updateInvoice', { params: { id: inv.id }, body: { register: 'medication', notes: 'late edit' } })).json).toMatchObject({ status: 'received', notes: 'late edit', total: '77.50' });

    const audit = (await admin.call('listAudit', { query: { entity: 'invoice', entityId: inv.id } })).json.data.map((a: { action: string }) => a.action);
    expect(audit).toEqual(expect.arrayContaining(['create', 'receive']));
  });

  it('can receive straight away, and refuses a duplicate invoice number or a batch number with a different expiry', async () => {
    const before = await onHand();
    const quick = await admin.call('createInvoice', { body: medInvoice([{ batchNo: 'pcm-a1', qty: 20, unitCost: '0.50' }], { receiveIntoLocationId: storeId }) });
    expect(quick.json.status).toBe('received');
    expect(await onHand()).toBe(before + 20);
    // Same batch (case does not matter) adds to it rather than making a new one.
    expect((await admin.call('listProductBatches', { params: { id: productId } })).json).toHaveLength(2);

    const dup = await admin.call('createInvoice', { body: { ...medInvoice([{ batchNo: 'X1', qty: 1, unitCost: '1.00' }]), invoiceNo: quick.json.invoiceNo.toLowerCase() } });
    expect(dup.status).toBe(409);
    expect(dup.json.error).toMatchObject({ code: 'CONFLICT', fields: { invoiceNo: ['Already recorded'] } });

    const clash = await admin.call('createInvoice', { body: medInvoice([{ batchNo: 'PCM-B2', qty: 5, unitCost: '0.55', expiryDate: '2029-01-31' }]) });
    const r = await admin.call('receiveInvoice', { params: { id: clash.json.id }, body: { locationId: storeId } });
    expect(r.status).toBe(409);
    expect(r.json.error.message).toBe(`Batch PCM-B2 is already recorded with expiry ${EXPIRY}`);
    // Nothing half-done: still a draft and no stock moved.
    expect((await admin.call('getInvoice', { params: { id: clash.json.id } })).json.status).toBe('draft');
    expect(await onHand()).toBe(before + 20);

    // A draft can be corrected and then received.
    const fixed = await admin.call('updateInvoice', {
      params: { id: clash.json.id },
      body: { register: 'medication', lines: [{ productId, description: 'Paracetamol 500 mg', qty: 5, unitCost: '0.60', batchNo: 'PCM-C3', expiryDate: '2029-01-31' }] },
    });
    expect(fixed.json).toMatchObject({ total: '3.00', status: 'draft' });
    expect((await admin.call('receiveInvoice', { params: { id: clash.json.id }, body: { locationId: storeId } })).json.status).toBe('received');
    expect(await onHand()).toBe(before + 25);
  });

  it('deleting takes the stock back out, but not once some has been issued', async () => {
    const start = await onHand();
    const inv = await admin.call('createInvoice', { body: medInvoice([{ batchNo: 'PCM-V2', qty: 30, unitCost: '1.00' }], { receiveIntoLocationId: storeId }) });
    expect(await onHand()).toBe(start + 30);
    await deleteRecord(admin, { invoice: inv.json.id }, 'Entered twice');
    const voided = await admin.call('getInvoice', { params: { id: inv.json.id } });
    expect(voided.json).toMatchObject({ status: 'voided', voidReason: 'Entered twice', balance: '0.00' });
    expect(await onHand()).toBe(start);
    const reversal = (await admin.call('listMovements', { query: { type: 'adjust' } })).json.data[0];
    expect(reversal).toMatchObject({ qty: -30, refId: inv.json.id, reason: 'Entry deleted: Entered twice' });
    // A deleted entry's number can be used again.
    expect((await admin.call('createInvoice', { body: { ...medInvoice([{ batchNo: 'PCM-V2', qty: 1, unitCost: '1.00' }]), invoiceNo: inv.json.invoiceNo } })).status).toBe(201);

    // Stock already issued (issuing arrives on day 10, so write the ledger row directly).
    const third = await admin.call('createInvoice', { body: medInvoice([{ batchNo: 'PCM-V3', qty: 5, unitCost: '1.00' }], { receiveIntoLocationId: storeId }) });
    const batch = (await admin.call('listProductBatches', { params: { id: productId } })).json.find((b: { batchNo: string }) => b.batchNo === 'PCM-V3');
    await db.insert(s.stockMovements).values({ batchId: batch.id, productId, locationId: storeId, qty: -2, type: 'issue', refType: 'issue', refId: randomUUID() });
    const blocked = await admin.call('deleteInvoice', { params: { id: third.json.id }, body: { reason: 'Mistake' } });
    expect(blocked.json.error.message).toMatch(/already been issued or moved/);
  });

  it('the database itself refuses stock going below zero, with a clear message', async () => {
    const batch = (await admin.call('listProductBatches', { params: { id: productId } })).json[0];
    await expect(
      db.insert(s.stockMovements).values({ batchId: batch.id, productId, locationId: storeId, qty: -100_000, type: 'issue', refType: 'issue', refId: randomUUID() }),
    ).rejects.toThrow();
  });
});

describe('the other registers and roles', () => {
  it('takes a medicine by its total alone, and values the stock at exactly what was paid', async () => {
    const line = { productId, description: 'Paracetamol 500 mg', qty: 3000, batchNo: 'PCM-TOTAL', expiryDate: '2029-01-31' };
    const body = { register: 'medication', supplierId, invoiceNo: nextNo(), invoiceDate: '2026-12-11', receiveIntoLocationId: storeId };
    expect((await admin.call('createInvoice', { body: { ...body, lines: [line] } })).status).toBe(400);
    const inv = await admin.call('createInvoice', { body: { ...body, lines: [{ ...line, lineTotal: '100.00' }] } });
    expect(inv.status, JSON.stringify(inv.json)).toBe(201);
    expect(inv.json.total).toBe('100.00');
    const batch = async () => (await admin.call('listProductBatches', { params: { id: productId } })).json.find((b: { batchNo: string }) => b.batchNo === 'PCM-TOTAL');
    expect(await batch()).toMatchObject({ onHand: 3000, value: '100.00' });
    const fixed = await admin.call('updateInvoice', { params: { id: inv.json.id }, body: { register: 'medication', lines: [{ ...line, lineTotal: '70.00' }] } });
    expect(fixed.json.total).toBe('70.00');
    expect(await batch()).toMatchObject({ value: '70.00' });
  });

  it('general items and services are complete on entry and hold no stock', async () => {
    const general = await admin.call('createInvoice', {
      body: { register: 'general', supplierId, invoiceNo: nextNo(), invoiceDate: '2026-12-11', lines: [{ description: 'A4 paper (box)', qty: 2, unitCost: '85.00' }] },
    });
    expect(general.json).toMatchObject({ status: 'received', total: '170.00', paymentState: 'unpaid' });
    const service = await admin.call('createInvoice', {
      body: { register: 'service', invoiceDate: '2026-12-11', lines: [{ description: 'Generator servicing', qty: 1, unitCost: '300.00', lineTotal: '250.00' }] },
    });
    expect(service.json).toMatchObject({ status: 'received', total: '250.00', supplierId: null });
    const list = (await admin.call('listInvoices', { query: { register: 'service' } })).json;
    expect(list.data.map((i: { summary: string }) => i.summary)).toEqual(['Generator servicing']);
    const partPaid = (await admin.call('listInvoices', { query: { paymentState: 'part_paid' } })).json;
    expect(partPaid.data.every((i: { paymentState: string }) => i.paymentState === 'part_paid')).toBe(true);
    expect(partPaid.total).toBeGreaterThan(0);
    // Still to pay: the unpaid and the part-paid together, and nothing else.
    const count = async (query: Record<string, string>) => (await admin.call('listInvoices', { query })).json.total as number;
    const owing = (await admin.call('listInvoices', { query: { owing: 'true', limit: '100' } })).json;
    expect(owing.data.every((i: { balance: string }) => Number(i.balance) > 0)).toBe(true);
    expect(owing.data.map((i: { id: string }) => i.id)).toContain(general.json.id);
    expect(owing.total).toBe((await count({ paymentState: 'unpaid' })) + partPaid.total);
    const search = (await admin.call('listInvoices', { query: { q: 'paper' } })).json;
    expect(search.data[0].summary).toBe('A4 paper (box)');
  });

  it('general items can go without a supplier, medication cannot', async () => {
    const body = { register: 'general', invoiceNo: 'ECG-1', invoiceDate: '2026-12-11', lines: [{ description: 'Electricity', qty: 1, unitCost: '2500.00' }] };
    const saved = await admin.call('createInvoice', { body });
    expect(saved.status).toBe(201);
    expect(saved.json).toMatchObject({ supplierId: null, supplierName: null, total: '2500.00' });
    // Two unnamed shops can use the same number, and a service can too.
    const second = await admin.call('createInvoice', { body });
    expect(second.status).toBe(201);
    expect((await admin.call('createInvoice', { body: { ...body, register: 'service' } })).status).toBe(201);
    // A supplier can be added later, and taken off again.
    const edit = (id: string, to: string | null) => admin.call('updateInvoice', { params: { id }, body: { register: 'general', supplierId: to } });
    expect((await edit(saved.json.id, supplierId)).json.supplierId).toBe(supplierId);
    expect((await edit(second.json.id, supplierId)).status).toBe(409);
    expect((await edit(saved.json.id, null)).json.supplierId).toBe(null);
    const med = await admin.call('createInvoice', { body: medInvoice([{ batchNo: 'NS1', qty: 1, unitCost: '1.00' }], { supplierId: null }) });
    expect(med.json.error.fields).toMatchObject({ supplierId: ['Choose the supplier'] });
  });

  it('services have no supplier, and two cannot share a reference', async () => {
    const body = { register: 'service', invoiceNo: 'V-1', invoiceDate: '2026-12-11', lines: [{ description: 'Cleaning', qty: 1, unitCost: '50.00' }] };
    expect((await admin.call('createInvoice', { body: { ...body, supplierId } })).status).toBe(400);
    expect((await admin.call('createInvoice', { body })).status).toBe(201);
    expect((await admin.call('createInvoice', { body })).json.error.message).toBe('Another entry already has that reference');
    expect((await admin.call('createSupplier', { body: { name: 'Guards', kind: 'service' } })).status).toBe(400);
  });

  it('keeps each role to its registers', async () => {
    const { browser: accounts } = await pinUser(admin, 'yaw', 'accounts');
    const { browser: viewer } = await pinUser(admin, 'akosua', 'viewer');
    const { browser: store } = await pinUser(admin, 'efua', 'storekeeper');
    expect((await accounts.call('createInvoice', { body: { register: 'service', invoiceDate: '2026-12-11', lines: [{ description: 'Cleaning', qty: 1, unitCost: '50.00' }] } })).status).toBe(201);
    expect((await accounts.call('createInvoice', { body: medInvoice([{ batchNo: 'R1', qty: 1, unitCost: '1.00' }]) })).status).toBe(403);
    expect((await store.call('createInvoice', { body: medInvoice([{ batchNo: 'R2', qty: 1, unitCost: '1.00' }]) })).status).toBe(201);
    expect((await viewer.call('createInvoice', { body: medInvoice([{ batchNo: 'R3', qty: 1, unitCost: '1.00' }]) })).status).toBe(403);
    expect((await viewer.call('listStock')).status).toBe(200);
    expect((await viewer.call('listInvoices')).status).toBe(200);
  });

  it('checks the details: unknown products, a missing batch number, and payments above the total', async () => {
    const unknown = await admin.call('createInvoice', { body: { ...medInvoice([{ batchNo: 'U1', qty: 1, unitCost: '1.00' }]), lines: [{ productId: randomUUID(), description: 'Ghost', qty: 1, unitCost: '1.00', batchNo: 'U1', expiryDate: EXPIRY }] } });
    expect(unknown.json.error).toMatchObject({ code: 'VALIDATION_FAILED', fields: { 'lines.0.productId': ['Unknown product'] } });
    const noBatch = await admin.call('createInvoice', { body: medInvoice([{ batchNo: '', qty: 1, unitCost: '1.00' }]) });
    expect(noBatch.status).toBe(400);
    const over = await admin.call('createInvoice', { body: medInvoice([{ batchNo: 'O1', qty: 1, unitCost: '1.00' }], { payments: [{ amount: '5.00', method: 'cash', paidOn: '2026-12-10' }] }) });
    expect(over.status).toBe(400);
  });
});
