/**
 * Day 13, from the client's survey: only administrators approve and delete, and stock is kept at two places, each with its own minimum.
 */
import { eq } from 'drizzle-orm';
import { beforeAll, describe, expect, it } from 'vitest';
import type { Email } from '../src/lib/mail.ts';
import { runDailyDigest } from '../src/modules/alerts.ts';
import * as s from '../src/db/schema.ts';
import { Browser, adminWithMfa, config, db, pinUser, storeId, useApi } from './harness.ts';

useApi();

let ama: Browser;
let nana: Browser;
let manager: Browser;
let store: Browser;
let accounts: Browser;
let paracetamol: string;
let gloves: string;
let supplierId: string;
let counterId: string;
const batch: Record<string, string> = {};

const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);
const TODAY = day(0);
const ok = <T extends { status: number; json: any }>(r: T, status = 200) => {
  expect(r.status, JSON.stringify(r.json)).toBe(status);
  return r.json;
};

let n = 0;
async function delivery(batchNo: string, qty: number, productId = paracetamol, payments: unknown[] = []) {
  const inv = ok(
    await ama.call('createInvoice', {
      body: { register: 'medication', supplierId, invoiceNo: `EC-${++n}`, invoiceDate: TODAY, receiveIntoLocationId: storeId, payments, lines: [{ productId, description: 'x', qty, unitCost: '1.00', batchNo, expiryDate: day(300) }] },
    }),
    201,
  );
  batch[batchNo] = inv.lines[0].batchId;
  return inv;
}
const move = (batchNo: string, qty: number, from = storeId, to = counterId) => store.call('createTransfer', { body: { fromLocationId: from, toLocationId: to, lines: [{ batchId: batch[batchNo], qty }] } });
const at = async (locationId: string, q = 'Paracetamol') => (await ama.call('listProducts', { query: { locationId, q } })).json.data[0];

beforeAll(async () => {
  ({ browser: ama } = await adminWithMfa('ama'));
  ({ browser: nana } = await adminWithMfa('nana'));
  ({ browser: manager } = await adminWithMfa('kwame', 'manager'));
  ({ browser: store } = await pinUser(ama, 'efua', 'storekeeper'));
  ({ browser: accounts } = await pinUser(ama, 'yaw', 'accounts'));
  const cat = ok(await ama.call('createCategory', { body: { name: 'Analgesics', kind: 'medication' } }), 201);
  const product = (name: string) => ({ name, form: 'tablet', unit: 'tablet', categoryId: cat.id, reorderLevel: 10, reorderQty: 100 });
  paracetamol = ok(await ama.call('createProduct', { body: product('Paracetamol') }), 201).id;
  gloves = ok(await ama.call('createProduct', { body: product('Gloves') }), 201).id;
  supplierId = ok(await ama.call('createSupplier', { body: { name: 'Ernest Chemists', kind: 'medical' } }), 201).id;
  counterId = ok(await ama.call('createLocation', { body: { name: 'Pharmacy counter', type: 'pharmacy' } }), 201).id;
});

describe('deleting and restoring', () => {
  const del = (id: string, reason = 'Entered twice') => ama.call('deleteInvoice', { params: { id }, body: { reason } });
  const restore = (id: string) => nana.call('restoreInvoice', { params: { id } });
  const get = async (id: string) => ok(await ama.call('getInvoice', { params: { id } }));

  it('an entry takes its payments and stock with it, and a restore brings the same ones back', async () => {
    const inv = await delivery('V1', 40, paracetamol, [{ amount: '15.00', method: 'cash', paidOn: TODAY }, { amount: '10.00', method: 'momo', paidOn: TODAY, momoRef: 'M1' }]);
    // One payment was deleted on its own before, so it stays deleted.
    ok(await ama.call('deletePayment', { params: { id: inv.payments[1].id }, body: { reason: 'Never sent' } }));
    expect(ok(await del(inv.id))).toMatchObject({ status: 'voided', voidReason: 'Entered twice', balance: '0.00', payments: [{ status: 'voided' }, { status: 'voided' }] });
    expect((await at(storeId)).onHand).toBe(0);
    const listed = async (query: object) => ok(await ama.call('listInvoices', { query: { q: inv.invoiceNo, ...query } })).total;
    expect([await listed({}), await listed({ status: 'voided' })]).toEqual([0, 1]);
    expect((await del(inv.id)).status).toBe(409);
    expect((await ama.call('restorePayment', { params: { id: inv.payments[0].id } })).json.error.message).toBe('The whole entry was deleted. Restore the entry instead');

    expect(ok(await restore(inv.id))).toMatchObject({ status: 'received', voidedAt: null, voidReason: null, amountPaid: '15.00', balance: '25.00' });
    expect((await at(storeId)).onHand).toBe(40);
    expect((await restore(inv.id)).json.error.message).toBe('This entry is not deleted');
    const log = ok(await ama.call('listAudit', { query: { entity: 'invoice' } })).data.filter((a: { entityId: string }) => a.entityId === inv.id);
    expect(log.map((a: { userName: string; action: string }) => `${a.userName} ${a.action}`).slice(0, 2)).toEqual(['Nana restore', 'Ama delete']);

    // Deleting again takes out the same stock, once.
    ok(await del(inv.id));
    expect((await at(storeId)).onHand).toBe(0);
  });

  it('is refused, and changes nothing, once some of the stock has moved', async () => {
    const inv = await delivery('V2', 6, paracetamol, [{ amount: '6.00', method: 'cash', paidOn: TODAY }]);
    ok(await move('V2', 2), 201);
    expect((await del(inv.id)).json.error.message).toMatch(/already been issued or moved/);
    expect(await get(inv.id)).toMatchObject({ status: 'received', paymentState: 'paid' });
    ok(await move('V2', 2, counterId, storeId), 201);
    ok(await del(inv.id));
  });

  it('does not restore an entry that was typed in again since', async () => {
    const inv = await delivery('V3', 3);
    ok(await del(inv.id));
    const body = { register: 'medication', supplierId, invoiceNo: inv.invoiceNo.toLowerCase(), invoiceDate: TODAY, lumpSum: true, payments: [], lines: [{ description: 'Medication', qty: 1, unitCost: '3.00' }] };
    const again = ok(await ama.call('createInvoice', { body }), 201);
    expect((await restore(inv.id)).json.error.code).toBe('CONFLICT');
    ok(await del(again.id));
    ok(await restore(inv.id));
    ok(await del(inv.id));
  });

  it('restores an entry still waiting to be received as it was', async () => {
    const draft = ok(await ama.call('createInvoice', { body: { register: 'medication', supplierId, invoiceDate: TODAY, payments: [], lines: [{ productId: paracetamol, description: 'x', qty: 2, unitCost: '1.00', batchNo: 'V4', expiryDate: day(300) }] } }), 201);
    ok(await del(draft.id));
    expect((await ama.call('receiveInvoice', { params: { id: draft.id }, body: { locationId: storeId } })).json.error.message).toBe('This entry was deleted');
    expect(ok(await restore(draft.id)).status).toBe('draft');
    ok(await del(draft.id));
  });

  it('the database keeps a deleted entry frozen, and refuses a restore that changes it', async () => {
    const inv = await delivery('V6', 1);
    ok(await del(inv.id));
    const back = { status: 'received' as const, voidedAt: null, voidedBy: null, voidReason: null };
    await expect(db.update(s.invoices).set({ notes: 'x' }).where(eq(s.invoices.id, inv.id))).rejects.toThrow();
    await expect(db.update(s.invoices).set({ ...back, total: '9.00' }).where(eq(s.invoices.id, inv.id))).rejects.toThrow();
    await expect(db.update(s.invoices).set({ ...back, status: 'draft' }).where(eq(s.invoices.id, inv.id))).rejects.toThrow();
  });

  it('is logged with the names behind the ids, and found by supplier', async () => {
    const inv = await delivery('V7', 2, paracetamol, [{ amount: '1.00', method: 'cash', paidOn: TODAY }]);
    ok(await ama.call('deletePayment', { params: { id: inv.payments[0].id }, body: { reason: 'Test' } }));
    const find = async (q: string) => ok(await ama.call('listAudit', { query: { action: 'delete', entity: 'payment', q, limit: '100' } })).data.find((a: { entityId: string }) => a.entityId === inv.payments[0].id);
    expect((await find(inv.supplierName)).names).toEqual({ [inv.id]: inv.supplierName });
    expect(await find('nobody by this name')).toBeUndefined();
    // The whole log, so every kind of record gets its name.
    ok(await ama.call('createCount', { body: { locationId: storeId } }), 201);
    const all = ok(await ama.call('listAudit', { query: { limit: '100' } }));
    expect(all.total).toBeLessThanOrEqual(100);
    const named = new Map<string, string>(all.data.filter((a: { entityId: string }) => a.entityId).map((a: { entity: string; entityId: string; names: Record<string, string> }) => [a.entity, a.names[a.entityId]]));
    for (const entity of ['invoice', 'product', 'supplier', 'location', 'category', 'user', 'device', 'count']) expect(named.get(entity), entity).toBeTruthy();
    expect(named.get('device')).toMatch(/ \(.+\)$/);
    ok(await move('V7', 1), 201);
    const moved = ok(await ama.call('listAudit', { query: { entity: 'transfer' } })).data[0];
    expect(Object.values(moved.names)).toHaveLength(3);
    expect(Object.values(moved.names).join()).toMatch(/Paracetamol.*, batch V7/);
  });

  it('is only for administrators', async () => {
    const inv = await delivery('V5', 1);
    for (const b of [manager, store, accounts]) expect((await b.call('deleteInvoice', { params: { id: inv.id }, body: { reason: 'x' } })).status).toBe(403);
    expect((await del(inv.id, ' ')).status).toBe(400);
  });
});

describe('managers ask, administrators approve', () => {
  it('a manager cannot approve an adjustment or a count', async () => {
    const adj = ok(await store.call('createAdjustment', { body: { locationId: storeId, batchId: batch.V5, type: 'damage', qtyChange: -1, reason: 'Broken' } }), 201);
    expect((await manager.call('approveAdjustment', { params: { id: adj.id }, body: {} })).status).toBe(403);
    expect(ok(await manager.call('listAdjustments', { query: {} })).total).toBe(1);
    ok(await ama.call('approveAdjustment', { params: { id: adj.id }, body: {} }));
  });
});

describe('main store and pharmacy counter', () => {
  it('shows the stock of each place, and warns when the counter runs low or out', async () => {
    await delivery('G1', 100, gloves);
    const alerts = async () => (ok(await ama.call('placeStockAlerts')) as { productName: string }[]).filter((a) => a.productName === 'Gloves');
    // Never kept at the counter: nothing to say.
    expect(await alerts()).toEqual([]);
    ok(await move('G1', 20), 201);
    expect(ok(await ama.call('getProduct', { params: { id: gloves } }))).toMatchObject({ onHand: 100, byLocation: [{ locationName: 'Main store', onHand: 80 }, { locationName: 'Pharmacy counter', onHand: 20 }] });
    expect(await at(counterId, 'Gloves')).toMatchObject({ onHand: 20, stockValue: '20.00', stockStatus: 'ok' });

    // A minimum of its own.
    const places = ok(await ama.call('updateProductPlace', { params: { id: gloves, locationId: counterId }, body: { minLevel: 25 } }));
    expect(places).toMatchObject([{ locationName: 'Main store', onHand: 80, minLevel: null }, { locationName: 'Pharmacy counter', onHand: 20, minLevel: 25, status: 'low' }]);
    expect(await alerts()).toEqual([expect.objectContaining({ locationName: 'Pharmacy counter', onHand: 20, minLevel: 25, status: 'low', elsewhere: 80, fromLocationName: 'Main store' })]);
    expect((await at(counterId, 'Gloves')).stockStatus).toBe('low');
    // The clinic as a whole has plenty, so nothing to reorder.
    expect((ok(await ama.call('lowStockAlerts')) as { productName: string }[]).some((a) => a.productName === 'Gloves')).toBe(false);
    expect((await store.call('updateProductPlace', { params: { id: gloves, locationId: counterId }, body: { minLevel: 5 } })).status).toBe(403);

    // No minimum: warn only once the counter is empty. 0 turns the warning off.
    ok(await ama.call('updateProductPlace', { params: { id: gloves, locationId: counterId }, body: { minLevel: null } }));
    expect(await alerts()).toEqual([]);
    ok(await store.call('createIssue', { body: { locationId: counterId, issuedTo: 'Patient 1', lines: [{ productId: gloves, qty: 20 }] } }), 201);
    expect(await alerts()).toEqual([expect.objectContaining({ onHand: 0, status: 'out' })]);
    ok(await ama.call('updateProductPlace', { params: { id: gloves, locationId: counterId }, body: { minLevel: 0 } }));
    expect(await alerts()).toEqual([]);
  });

  it('puts what to top up in the daily email', async () => {
    ok(await ama.call('updateProductPlace', { params: { id: gloves, locationId: counterId }, body: { minLevel: 10 } }));
    ok(await ama.call('updateSettings', { body: { lowStockEmailEnabled: true, alertEmails: ['stores@example.com'] } }));
    await new Promise((r) => setTimeout(r, 5_100)); // settings are cached for 5 s
    const sent: Email[] = [];
    expect(await runDailyDigest(db, config, async (e) => void sent.push(e), new Date(`${TODAY}T23:00:00Z`))).toBe('sent');
    expect(sent[0]!.subject).toContain('to top up');
    expect(sent[0]!.text).toContain('Pharmacy counter, Gloves: none left (keep above 10), 80 elsewhere, move some from Main store');
  }, 15_000);
});
