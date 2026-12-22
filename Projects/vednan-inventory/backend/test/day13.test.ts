/**
 * Day 13, from the client's survey: only administrators approve, voiding takes two
 * people, and stock is kept at two places, each with its own minimum.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { runDailyDigest, type Email } from '../src/modules/alerts.ts';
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

describe('voiding takes two people', () => {
  it('changes nothing until another administrator approves', async () => {
    const inv = await delivery('V1', 40);
    const asked = ok(await manager.call('requestInvoiceVoid', { params: { id: inv.id }, body: { reason: 'Entered twice' } }), 201);
    expect(asked).toMatchObject({ kind: 'invoice', status: 'pending', amount: '40.00', supplierName: 'Ernest Chemists', requestedByName: 'Kwame', decidedByName: null });
    expect(ok(await ama.call('getInvoice', { params: { id: inv.id } })).status).toBe('received');
    expect((await at(storeId)).onHand).toBe(40);
    // Asking twice, or approving as a manager, gets nowhere.
    expect((await ama.call('requestInvoiceVoid', { params: { id: inv.id }, body: { reason: 'Again' } })).json.error.code).toBe('CONFLICT');
    expect((await manager.call('approveVoidRequest', { params: { id: asked.id }, body: {} })).status).toBe(403);

    expect(ok(await nana.call('approveVoidRequest', { params: { id: asked.id }, body: { note: 'Checked the paper' } }))).toMatchObject({ status: 'approved', decidedByName: 'Nana', decisionNote: 'Checked the paper' });
    expect(ok(await ama.call('getInvoice', { params: { id: inv.id } }))).toMatchObject({ status: 'voided', voidReason: 'Entered twice' });
    expect((await at(storeId)).onHand).toBe(0);
    expect((await nana.call('approveVoidRequest', { params: { id: asked.id }, body: {} })).json.error.code).toBe('INVALID_STATE');

    const log = ok(await ama.call('listAudit', { query: { entity: 'void_request' } }));
    expect(log.data.map((a: { userName: string; action: string }) => `${a.userName} ${a.action}`)).toEqual(['Nana approve', 'Kwame create']);
  });

  it('an administrator cannot decide on their own request, in the API or the database', async () => {
    const inv = await delivery('V2', 5);
    const asked = ok(await ama.call('requestInvoiceVoid', { params: { id: inv.id }, body: { reason: 'Mistake' } }), 201);
    expect((await ama.call('approveVoidRequest', { params: { id: asked.id }, body: {} })).json.error).toMatchObject({ code: 'FORBIDDEN', message: 'Someone else must approve your own request' });
    expect((await ama.call('rejectVoidRequest', { params: { id: asked.id }, body: {} })).status).toBe(403);
    const [row] = await db.select().from(s.voidRequests);
    await expect(db.insert(s.voidRequests).values({ invoiceId: inv.id, reason: 'x', status: 'approved', createdBy: row!.createdBy, decidedBy: row!.createdBy, decidedAt: new Date().toISOString() })).rejects.toThrow();

    // Rejected: the record stays, and it can be asked for again.
    expect(ok(await nana.call('rejectVoidRequest', { params: { id: asked.id }, body: { note: 'It is right' } })).status).toBe('rejected');
    expect(ok(await ama.call('getInvoice', { params: { id: inv.id } })).status).toBe('received');
    ok(await ama.call('requestInvoiceVoid', { params: { id: inv.id }, body: { reason: 'Really' } }), 201);
  });

  it('an entry and its payment can be asked for together, and are approved payment first', async () => {
    const inv = await delivery('V3', 8, paracetamol, [{ amount: '8.00', method: 'cash', paidOn: TODAY }]);
    expect((await ama.call('requestInvoiceVoid', { params: { id: inv.id }, body: { reason: 'Wrong' } })).json.error.message).toBe('Void its payments first');
    const pay = ok(await ama.call('requestPaymentVoid', { params: { id: inv.payments[0].id }, body: { reason: 'Wrong' } }), 201);
    const entry = ok(await ama.call('requestInvoiceVoid', { params: { id: inv.id }, body: { reason: 'Wrong' } }), 201);
    expect(ok(await nana.call('listVoidRequests', { query: { status: 'pending', invoiceId: inv.id } })).total).toBe(2);
    expect((await nana.call('approveVoidRequest', { params: { id: entry.id }, body: {} })).json.error.message).toBe('Void its payments first');
    expect(ok(await nana.call('approveVoidRequest', { params: { id: pay.id }, body: {} }))).toMatchObject({ kind: 'payment', method: 'cash', amount: '8.00' });
    ok(await nana.call('approveVoidRequest', { params: { id: entry.id }, body: {} }));
    expect(ok(await ama.call('getInvoice', { params: { id: inv.id } }))).toMatchObject({ status: 'voided', payments: [{ status: 'voided' }] });
  });

  it('checks the stock again when approving, and leaves the request open if it cannot be done', async () => {
    const inv = await delivery('V4', 6);
    const asked = ok(await ama.call('requestInvoiceVoid', { params: { id: inv.id }, body: { reason: 'Wrong' } }), 201);
    ok(await move('V4', 2), 201);
    const refused = await nana.call('approveVoidRequest', { params: { id: asked.id }, body: {} });
    expect(refused.json.error.message).toMatch(/issued or moved/);
    expect(ok(await nana.call('listVoidRequests', { query: { invoiceId: inv.id } })).data[0].status).toBe('pending');
    ok(await move('V4', 2, counterId, storeId), 201);
    ok(await nana.call('approveVoidRequest', { params: { id: asked.id }, body: {} }));
  });

  it('is only for administrators and managers to ask', async () => {
    const inv = await delivery('V5', 1);
    for (const b of [store, accounts]) expect((await b.call('requestInvoiceVoid', { params: { id: inv.id }, body: { reason: 'x' } })).status).toBe(403);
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
