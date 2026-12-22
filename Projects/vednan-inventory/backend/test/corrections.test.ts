/**
 * The client's four must-haves: medication recorded as an amount only, correcting
 * saved entries, one person recording purchase and payment, and payment details in
 * the registers, with the register book as PDF and Excel.
 */
import { randomUUID } from 'node:crypto';
import { strFromU8, unzipSync } from 'fflate';
import { beforeAll, describe, expect, it } from 'vitest';
import * as s from '../src/db/schema.ts';
import { Browser, adminWithMfa, db, pinUser, storeId, useApi, voidRecord } from './harness.ts';

useApi();

let admin: Browser;
let admin2: Browser;
let store: Browser;
let accounts: Browser;
let supplierId: string;
let otherSupplier: string;
let bankId: string;
let productId: string;
const DAY = '2026-12-10';
const EXPIRY = '2028-06-30';

const quick = (amount: string, extra: Record<string, unknown> = {}) => ({
  register: 'medication',
  lumpSum: true,
  supplierId,
  invoiceDate: DAY,
  lines: [{ description: 'Medication', qty: 1, unitCost: amount }],
  payments: [{ amount, method: 'cash', paidOn: DAY }],
  ...extra,
});
const line = (batchNo: string, qty: number, unitCost = '1.00', expiryDate = EXPIRY) => ({ productId, description: 'Paracetamol 500 mg', qty, unitCost, batchNo, expiryDate });
const receive = async (lines: ReturnType<typeof line>[], extra: Record<string, unknown> = {}) => {
  const r = await admin.call('createInvoice', { body: { register: 'medication', supplierId, invoiceDate: DAY, lines, receiveIntoLocationId: storeId, ...extra } });
  expect(r.status, JSON.stringify(r.json)).toBe(201);
  return r.json;
};
const edit = (who: Browser, id: string, body: Record<string, unknown>) => who.call('updateInvoice', { params: { id }, body });
const batches = async () => Object.fromEntries((await admin.call('listProductBatches', { params: { id: productId } })).json.map((b: { batchNo: string; onHand: number }) => [b.batchNo, b.onHand]));

beforeAll(async () => {
  ({ browser: admin } = await adminWithMfa('ama'));
  ({ browser: admin2 } = await adminWithMfa('nana'));
  ({ browser: store } = await pinUser(admin, 'kofi', 'storekeeper'));
  ({ browser: accounts } = await pinUser(admin, 'yaw', 'accounts'));
  const cat = await admin.call('createCategory', { body: { name: 'Analgesics', kind: 'medication' } });
  productId = (await admin.call('createProduct', { body: { name: 'Paracetamol', strength: '500 mg', form: 'tablet', unit: 'tablet', categoryId: cat.json.id, reorderLevel: 10 } })).json.id;
  supplierId = (await admin.call('createSupplier', { body: { name: 'Ernest Chemists', kind: 'medical' } })).json.id;
  otherSupplier = (await admin.call('createSupplier', { body: { name: 'Kinapharma', kind: 'medical' } })).json.id;
  bankId = (await admin.call('createBank', { body: { name: 'GCB Bank' } })).json.id;
});

describe('quick medication entry', () => {
  it('records supplier, amount and payment at once, and adds no stock', async () => {
    for (const who of [store, accounts]) {
      const r = await who.call('createInvoice', { body: quick('350.00') });
      expect(r.status, JSON.stringify(r.json)).toBe(201);
      expect(r.json).toMatchObject({ status: 'received', total: '350.00', paymentState: 'paid', receivedIntoLocationId: null });
      expect(r.json.lines[0]).toMatchObject({ productId: null, batchNo: null });
    }
    expect((await admin.call('listMovements', { query: {} })).json.total).toBe(0);
  });

  it('refuses stock details on it, and lets accounts record amounts but not receive stock', async () => {
    expect((await admin.call('createInvoice', { body: { ...quick('5.00'), lines: [line('Q1', 5)] } })).status).toBe(400);
    expect((await admin.call('createInvoice', { body: { ...quick('5.00'), receiveIntoLocationId: storeId } })).status).toBe(400);
    expect((await accounts.call('createInvoice', { body: { register: 'medication', supplierId, invoiceDate: DAY, lines: [line('Q1', 5)] } })).status).toBe(403);
  });

  it('takes the cleared date with the cheque, only from those who clear cheques', async () => {
    const cheque = (chequeNo: string, clearedOn: string) => quick('80.00', { payments: [{ amount: '80.00', method: 'cheque', paidOn: DAY, bankId, chequeNo, clearedOn }] });
    const r = await accounts.call('createInvoice', { body: cheque('5001', '2026-12-12') });
    expect(r.json.payments[0]).toMatchObject({ status: 'cleared', clearedOn: '2026-12-12' });
    expect((await store.call('createInvoice', { body: cheque('5002', '2026-12-12') })).status).toBe(403);
    expect((await accounts.call('createInvoice', { body: cheque('5003', '2026-12-01') })).status).toBe(400); // before it was written
    expect((await accounts.call('createInvoice', { body: cheque('5004', '2099-01-01') })).status).toBe(400);
  });
});

describe('correcting saved entries', () => {
  it('changes supplier, amount and payment together, and the audit log keeps both versions', async () => {
    const { json: inv } = await accounts.call('createInvoice', { body: quick('100.00') });
    const lines = [{ description: 'Medication', qty: 1, unitCost: '120.00' }];
    const pay = { id: inv.payments[0].id, amount: '120.00', method: 'cheque', paidOn: DAY, bankId, chequeNo: '6001' };

    const less = await edit(accounts, inv.id, { register: 'medication', lumpSum: true, lines: [{ ...lines[0], unitCost: '90.00' }] });
    expect(less.status).toBe(409);
    expect(less.json.error.message).toContain('more than the total');

    const r = await edit(accounts, inv.id, { register: 'medication', lumpSum: true, supplierId: otherSupplier, lines, payments: [pay] });
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    expect(r.json).toMatchObject({ supplierName: 'Kinapharma', total: '120.00', balance: '0.00' });
    expect(r.json.payments[0]).toMatchObject({ method: 'cheque', chequeNo: '6001', status: 'pending', clearedOn: null });

    const log = (await admin.call('listAudit', { query: { entity: 'invoice', entityId: inv.id } })).json.data.find((a: { action: string }) => a.action === 'update');
    expect(log.before).toMatchObject({ supplier: 'Ernest Chemists', total: '100.00' });
    expect(log.after).toMatchObject({ supplier: 'Kinapharma', total: '120.00' });
    expect(log.after.payments[0]).toContain('6001');
    expect((await admin.call('listAudit', { query: { entity: 'payment', entityId: pay.id } })).json.data.map((a: { action: string }) => a.action)).toContain('update');
  });

  it('keeps clearance and duplicate cheque rules on a corrected payment', async () => {
    const { json: inv } = await store.call('createInvoice', { body: quick('10.00') });
    const pay = { id: inv.payments[0].id, amount: '10.00', method: 'cheque', paidOn: DAY, bankId };
    expect((await edit(store, inv.id, { register: 'medication', payments: [{ ...pay, chequeNo: '6001' }] })).json.error.code).toBe('CONFLICT');
    expect((await edit(store, inv.id, { register: 'medication', payments: [{ ...pay, chequeNo: '6002', clearedOn: DAY }] })).status).toBe(403);
    expect((await edit(store, inv.id, { register: 'medication', payments: [{ ...pay, chequeNo: '6002' }] })).json.payments[0].status).toBe('pending');
    expect((await edit(accounts, inv.id, { register: 'medication', payments: [{ ...pay, chequeNo: '6002', clearedOn: '2026-12-11' }] })).json.payments[0]).toMatchObject({ status: 'cleared', clearedOn: '2026-12-11' });
    // Left out: what is recorded stays.
    expect((await edit(store, inv.id, { register: 'medication', payments: [{ ...pay, chequeNo: '6003' }] })).json.payments[0]).toMatchObject({ chequeNo: '6003', clearedOn: '2026-12-11' });
    // A payment of another entry cannot be reached through this one.
    const { json: other } = await store.call('createInvoice', { body: quick('10.00') });
    expect((await edit(store, other.id, { register: 'medication', payments: [{ ...pay, chequeNo: '6004' }] })).status).toBe(404);
  });

  it('moves stock by the difference, and never takes back what was issued', async () => {
    const inv = await receive([line('E1', 100), line('E2', 50)]);
    const up = await edit(store, inv.id, { register: 'medication', lines: [line('E1', 110), line('E2', 50)] });
    expect(up.status, JSON.stringify(up.json)).toBe(200);
    expect(await batches()).toMatchObject({ E1: 110, E2: 50 });
    const fix = (await admin.call('listMovements', { query: { type: 'adjust' } })).json;
    expect(fix.total).toBe(1);
    expect(fix.data[0]).toMatchObject({ qty: 10, reason: 'Entry corrected', refId: inv.id });

    // Dropping a line takes its stock out again.
    expect((await edit(store, inv.id, { register: 'medication', lines: [line('E1', 110)] })).json).toMatchObject({ total: '110.00' });
    expect((await batches()).E2 ?? 0).toBe(0);

    const batchId = (await admin.call('listProductBatches', { params: { id: productId } })).json.find((b: { batchNo: string }) => b.batchNo === 'E1').id;
    await db.insert(s.stockMovements).values({ batchId, productId, locationId: storeId, qty: -100, type: 'issue', refType: 'issue', refId: randomUUID() });
    const no = await edit(store, inv.id, { register: 'medication', lines: [line('E1', 90)] });
    expect(no.json.error).toMatchObject({ code: 'INSUFFICIENT_STOCK', message: 'Batch E1 has only 10 left in the store, so 20 cannot be taken back. The rest has already been issued or moved.' });
    expect((await admin.call('getInvoice', { params: { id: inv.id } })).json.total).toBe('110.00');
    expect((await edit(store, inv.id, { register: 'medication', lines: [line('E1', 100)] })).status).toBe(200);
    expect((await batches()).E1 ?? 0).toBe(0);
    // Accounts record money, not stock.
    expect((await edit(accounts, inv.id, { register: 'medication', lines: [line('E1', 101)] })).status).toBe(403);
  });

  it('puts a mistyped batch number and expiry right on the same batch', async () => {
    const inv = await receive([line('TYPO', 10)]);
    const r = await edit(store, inv.id, { register: 'medication', lines: [line('RIGHT', 10, '1.50', '2029-01-31')] });
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    const all = (await admin.call('listProductBatches', { params: { id: productId } })).json;
    expect(all.find((b: { batchNo: string }) => b.batchNo === 'RIGHT')).toMatchObject({ id: inv.lines[0].batchId, onHand: 10, expiryDate: '2029-01-31', unitCost: '1.50' });
    expect(all.some((b: { batchNo: string }) => b.batchNo === 'TYPO')).toBe(false);

    // A batch another delivery also filled keeps its expiry.
    await receive([line('RIGHT', 5, '1.50', '2029-01-31')]);
    expect((await edit(store, inv.id, { register: 'medication', lines: [line('RIGHT', 10, '1.50', '2030-01-31')] })).status).toBe(409);
    // Swapping two batch numbers between lines still balances.
    const two = await receive([line('S1', 3), line('S2', 7)]);
    expect((await edit(store, two.id, { register: 'medication', lines: [line('S2', 3), line('S1', 7)] })).status).toBe(200);
    expect(await batches()).toMatchObject({ S1: 7, S2: 3 });
  });

  it('voiding a corrected entry takes out exactly what is left of it, and a voided entry stays as it is', async () => {
    const inv = await receive([line('V1', 10)]);
    await edit(store, inv.id, { register: 'medication', lines: [line('V1', 14)] });
    expect((await voidRecord(admin, admin2, { invoice: inv.id }, 'Entered twice')).status).toBe(200);
    expect((await batches()).V1 ?? 0).toBe(0);
    expect((await edit(admin, inv.id, { register: 'medication', notes: 'x' })).status).toBe(409);
  });

  it('does not turn an amount-only entry into stock, or move it to another register', async () => {
    const { json: inv } = await store.call('createInvoice', { body: quick('10.00') });
    expect((await edit(store, inv.id, { register: 'medication', lines: [line('N1', 10)] })).status).toBe(409);
    expect((await edit(admin, inv.id, { register: 'general', notes: 'x' })).status).toBe(409);
  });
});

describe('the registers', () => {
  it('show payment details and who entered it, and find entries by them', async () => {
    const find = async (q: string) => (await store.call('listInvoices', { query: { q } })).json;
    const byCheque = await find('5001');
    expect(byCheque.total).toBe(1);
    expect(byCheque.data[0]).toMatchObject({ enteredByName: 'Yaw', payments: [{ method: 'cheque', bankName: 'GCB Bank', chequeNo: '5001', clearedOn: '2026-12-12' }] });
    expect((await find('gcb')).total).toBeGreaterThanOrEqual(3);
    expect((await find('kofi')).data.every((i: { enteredByName: string }) => i.enteredByName === 'Kofi')).toBe(true);
    expect((await find('no such thing')).total).toBe(0);
  });

  it('a general item with a product chosen is saved without one, as it holds no stock', async () => {
    const r = await admin.call('createInvoice', { body: { register: 'general', supplierId, invoiceDate: DAY, lines: [{ productId, description: 'Paper', qty: 2, unitCost: '5.00' }] } });
    expect(r.status, JSON.stringify(r.json)).toBe(201);
    expect(r.json.lines[0].productId).toBeNull();
  });

  it('exports the register book as JSON, PDF and Excel', async () => {
    const query = { from: '2026-12-01', to: '2026-12-31' };
    const { json: book } = await accounts.call('registerBook', { query });
    expect(book.sections.map((x: { key: string }) => x.key)).toEqual(['medication', 'general', 'service', 'monthly', 'methods', 'suppliers']);
    const med = book.sections[0];
    expect(med.rows.find((r: { chequeNo: string }) => r.chequeNo === '5001')).toMatchObject({ date: DAY, supplier: 'Ernest Chemists', amount: '80.00', payment: 'Cheque', bank: 'GCB Bank', clearance: '2026-12-12', enteredBy: 'Yaw' });
    expect(med.totals.amount).toBe(book.summary.medication);
    expect(book.sections[3].totals.combined).toBe(book.summary.total);

    const pdf = await accounts.call('registerBook', { query: { ...query, format: 'pdf' } });
    expect(pdf.headers['content-type']).toBe('application/pdf');
    expect(pdf.raw.subarray(0, 5).toString()).toBe('%PDF-');
    const xlsx = await accounts.call('registerBook', { query: { ...query, format: 'xlsx' } });
    const files = unzipSync(new Uint8Array(xlsx.raw));
    expect(Object.keys(files).filter((f) => f.startsWith('xl/worksheets/'))).toHaveLength(7);
    expect(strFromU8(files['xl/worksheets/sheet2.xml']!)).toContain('5001');

    expect((await admin.call('listAudit', { query: { action: 'export' } })).json.total).toBe(2);
    expect((await store.call('registerBook', { query })).status).toBe(403);
    // An empty period still makes both files.
    for (const format of ['pdf', 'xlsx']) expect((await accounts.call('registerBook', { query: { from: '2020-01-01', to: '2020-01-31', format } })).status).toBe(200);
  });
});
