/**
 * Proves the mocks honour the contract: every endpoint has a mock, every list and
 * detail response parses with the contract schema, and the main flows behave like
 * the real system will (FEFO, no negative stock, roles, cheques).
 */
import { setupServer } from 'msw/node';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  API_PREFIX,
  REPORT_NAMES,
  buildPath,
  contract,
  type EndpointName,
  type ResponseOf,
  addMoney,
} from '@vednan/shared';
import { handlers, handlerList } from '../src/mocks/handlers.ts';
import { getDb, resetDb } from '../src/mocks/route.ts';
import { DEMO_PASSWORD, DEMO_PIN } from '../src/mocks/seed.ts';

const server = setupServer(...handlerList);
const BASE = 'http://localhost';

beforeAll(() => server.listen({ onUnhandledFrame: 'error' }));
afterAll(() => server.close());
/** The demo has only administrators; the other roles still have rules to prove. */
const ROLE_STAFF = [
  ['kwame', 'manager'],
  ['efua', 'storekeeper'],
  ['yaw', 'accounts'],
] as const;
beforeEach(() => {
  const { users } = resetDb('2026-12-12');
  for (const [username, role] of ROLE_STAFF) {
    const secret = role === 'manager' ? { password: DEMO_PASSWORD } : { password: null, pin: DEMO_PIN, mfaEnabled: false, email: null };
    users.push({ ...users[0]!, id: crypto.randomUUID(), name: username, username, role, ...secret });
  }
});

type CallOpts = { params?: Record<string, string>; query?: Record<string, string>; body?: unknown };

async function call(
  name: EndpointName,
  opts: CallOpts = {},
): Promise<{ status: number; json: any }> {
  const e = contract[name];
  const qs = opts.query ? `?${new URLSearchParams(opts.query)}` : '';
  const res = await fetch(`${BASE}${API_PREFIX}${buildPath(e.path, opts.params ?? {})}${qs}`, {
    method: e.method,
    headers: opts.body ? { 'Content-Type': 'application/json' } : {},
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
  const text = await res.text();
  let json: any = text;
  try {
    json = JSON.parse(text);
  } catch {
    /* csv */
  }
  return { status: res.status, json };
}

async function signIn(username: string) {
  const db = getDb();
  const u = db.users.find((x) => x.username === username)!;
  const body = u.password
    ? { method: 'password', username, password: DEMO_PASSWORD, totp: '123456' }
    : { method: 'pin', username, pin: DEMO_PIN };
  const r = await call('login', { body });
  expect(r.status, JSON.stringify(r.json)).toBe(200);
  return r.json as ResponseOf<'login'>;
}

describe('coverage', () => {
  it('has a mock for every contract endpoint', () => {
    expect(Object.keys(handlers).sort()).toEqual(Object.keys(contract).sort());
  });

  it('seeds a believable year of data', () => {
    const db = getDb();
    expect(db.products.length).toBeGreaterThan(30);
    expect(db.invoices.length).toBeGreaterThan(100);
    expect(db.movements.length).toBeGreaterThan(500);
    expect(db.payments.some((p) => p.method === 'cheque' && p.status === 'pending')).toBe(true);
  });

  it('seeds the same data every time', () => {
    const a = resetDb('2026-12-12');
    const ids = a.invoices.slice(0, 5).map((i) => i.id);
    const b = resetDb('2026-12-12');
    expect(b.invoices.slice(0, 5).map((i) => i.id)).toEqual(ids);
  });

  it('opens on any date', { timeout: 60_000 }, () => {
    // The sample figures depend on today's date. On 1, 18 and 24 December 2026 a batch or invoice
    // number was once drawn twice, and nobody could sign in to the demo.
    for (const d of ['2026-12-01', '2026-12-18', '2026-12-24', '2026-12-25', '2027-02-28', '2027-07-01', '2028-02-29']) expect(resetDb(d).today).toBe(d);
  });
});

describe('auth and roles', () => {
  it('refuses anonymous calls and wrong roles', async () => {
    expect((await call('dashboardSummary')).status).toBe(401);
    await signIn('efua'); // storekeeper
    expect((await call('listUsers')).status).toBe(403);
    expect((await call('listPayments')).status).toBe(403);
  });

  it('asks admins for their 2FA code', async () => {
    const r = await call('login', { body: { method: 'password', username: 'nana', password: DEMO_PASSWORD } });
    expect(r.status).toBe(401);
    expect(r.json.error.code).toBe('MFA_REQUIRED');
  });

  it('locks an account after 5 wrong PINs', async () => {
    for (let i = 0; i < 5; i++) await call('login', { body: { method: 'pin', username: 'yaw', pin: '000000' } });
    const r = await call('login', { body: { method: 'pin', username: 'yaw', pin: DEMO_PIN } });
    expect(r.json.error.code).toBe('ACCOUNT_LOCKED');
  });

  it('returns field errors for bad input', async () => {
    await signIn('yaw');
    const r = await call('createPayment', { body: { invoiceId: getDb().invoices[0]!.id, amount: '10', method: 'cheque', paidOn: '2026-12-12' } });
    expect(r.status).toBe(400);
    expect(Object.keys(r.json.error.fields)).toEqual(expect.arrayContaining(['bankId', 'chequeNo']));
  });
});

describe('every read endpoint returns contract-valid data (as admin)', () => {
  it('lists, details and reports', async () => {
    await signIn('nana');
    const db = getDb();
    const product = db.products[0]!.id;
    const supplier = db.suppliers[0]!.id;
    const invoice = db.invoices.find((i) => i.register === 'medication')!.id;
    const reads: [EndpointName, CallOpts][] = [
      ['me', {}],
      ['listUsers', {}],
      ['listDevices', {}],
      ['listProducts', { query: { q: 'para', sort: '-onHand' } }],
      ['getProduct', { params: { id: product } }],
      ['listProductBatches', { params: { id: product } }],
      ['listProductMovements', { params: { id: product } }],
      ['listSuppliers', { query: { withBalance: 'true' } }],
      ['getSupplier', { params: { id: supplier } }],
      ['supplierStatement', { params: { id: supplier }, query: { from: '2026-06-01' } }],
      ['listInvoices', { query: { register: 'medication', paymentState: 'part_paid' } }],
      ['listInvoices', { query: { owing: 'true' } }],
      ['getInvoice', { params: { id: invoice } }],
      ['listPayments', { query: { method: 'momo' } }],
      ['listCheques', { query: { status: 'pending' } }],
      ['listStock', { query: { limit: '100' } }],
      ['listMovements', {}],
      ['listIssues', {}],
      ['listAdjustments', { query: { status: 'pending' } }],
      ['listCounts', {}],
      ['lowStockAlerts', {}],
      ['expiringAlerts', { query: { days: '60' } }],
      ['dashboardSummary', {}],
      ['listAudit', {}],
      ['getSettings', {}],
      ['listBanks', {}],
      ['listCategories', {}],
      ['listLocations', {}],
      ...REPORT_NAMES.map((name) => ['getReport', { params: { name } }] as [EndpointName, CallOpts]),
    ];
    for (const [name, opts] of reads) {
      const r = await call(name, opts);
      expect(r.status, `${name}: ${JSON.stringify(r.json).slice(0, 300)}`).toBe(200);
      expect(contract[name].response.safeParse(r.json).success, name).toBe(true);
    }
  });

  it('dashboard shows the money and cheques waiting', async () => {
    await signIn('kwame');
    const d = (await call('dashboardSummary')).json as ResponseOf<'dashboardSummary'>;
    expect(d.spendByMonth.length).toBeGreaterThanOrEqual(12);
    expect(d.kpis.pendingCheques.count).toBeGreaterThan(0);
  });
});

describe('flows', () => {
  it('receive → issue FEFO → pay by cheque → clear', async () => {
    await signIn('efua');
    const db = getDb();
    const store = db.settings.defaultLocationId;
    const sup = db.suppliers.find((s) => s.kind === 'medical')!;
    const product = db.products.find((p) => p.name === 'Zinc')!;

    const created = await call('createInvoice', {
      body: {
        register: 'medication',
        supplierId: sup.id,
        invoiceNo: 'TEST-1',
        invoiceDate: '2026-12-12',
        receiveIntoLocationId: store,
        lines: [
          { productId: product.id, description: 'Zinc 20 mg', qty: 100, unitCost: '0.12', batchNo: 'ZN-EARLY', expiryDate: '2027-01-05' },
          { productId: product.id, description: 'Zinc 20 mg', qty: 100, unitCost: '0.12', batchNo: 'ZN-LATE', expiryDate: '2028-01-05' },
        ],
      },
    });
    expect(created.status, JSON.stringify(created.json)).toBe(201);
    expect(created.json.status).toBe('received');
    expect(created.json.total).toBe('24.00');

    // A received entry can still be corrected; stock moves by the difference.
    const edit = await call('updateInvoice', { params: { id: created.json.id }, body: { register: 'medication', lines: [
      { productId: product.id, description: 'Zinc 20 mg', qty: 90, unitCost: '0.12', batchNo: 'ZN-EARLY', expiryDate: '2027-01-05' },
      { productId: product.id, description: 'Zinc 20 mg', qty: 110, unitCost: '0.12', batchNo: 'ZN-LATE', expiryDate: '2028-01-05' },
    ] } });
    expect(edit.status, JSON.stringify(edit.json)).toBe(200);
    expect(edit.json.total).toBe('24.00');
    const levels = (await call('listProductBatches', { params: { id: product.id } })).json as ResponseOf<'listProductBatches'>;
    expect(levels.filter((b) => b.batchNo.startsWith('ZN-')).map((b) => [b.batchNo, b.onHand]).sort()).toEqual(expect.arrayContaining([['ZN-EARLY', 90], ['ZN-LATE', 110]]));

    // FEFO: the earliest unexpired batch is proposed first.
    const preview = await call('previewIssue', { body: { locationId: store, lines: [{ productId: product.id, qty: 5 }] } });
    expect(preview.json.lines[0].ok).toBe(true);
    const firstBatch = preview.json.lines[0].allocations[0];
    const allBatches = (await call('listProductBatches', { params: { id: product.id } })).json as ResponseOf<'listProductBatches'>;
    const earliestValid = allBatches.filter((b) => b.daysToExpiry >= 0)[0]!;
    expect(firstBatch.batchId).toBe(earliestValid.id);

    // No negative stock.
    const tooMuch = await call('createIssue', { body: { locationId: store, issuedTo: 'Ward A', lines: [{ productId: product.id, qty: 1_000_000 }] } });
    expect(tooMuch.status).toBe(409);
    expect(tooMuch.json.error.code).toBe('INSUFFICIENT_STOCK');

    const issued = await call('createIssue', { body: { locationId: store, issuedTo: 'Ward A', lines: [{ productId: product.id, qty: 5 }] } });
    expect(issued.status).toBe(201);

    // Accounts pays by cheque; it starts pending and clears later.
    await signIn('yaw');
    const bank = db.banks[0]!.id;
    const pay = await call('createPayment', { body: { invoiceId: created.json.id, amount: '24.00', method: 'cheque', paidOn: '2026-12-12', bankId: bank, chequeNo: '999001' } });
    expect(pay.status, JSON.stringify(pay.json)).toBe(201);
    expect(pay.json.status).toBe('pending');
    const over = await call('createPayment', { body: { invoiceId: created.json.id, amount: '1.00', method: 'cash', paidOn: '2026-12-12' } });
    expect(over.status).toBe(409);
    const cleared = await call('clearCheque', { params: { id: pay.json.id }, body: { clearedOn: '2026-12-15' } });
    expect(cleared.json.status).toBe('cleared');
    const inv = await call('getInvoice', { params: { id: created.json.id } });
    expect(inv.json.paymentState).toBe('paid');
  });

  it('quick purchase → correct it with its payment → register book', async () => {
    await signIn('yaw');
    const db = getDb();
    const sup = db.suppliers.find((s) => s.kind === 'medical')!;
    const lines = (unitCost: string) => [{ description: 'Medication', qty: 1, unitCost }];
    const made = await call('createInvoice', { body: { register: 'medication', lumpSum: true, supplierId: sup.id, invoiceDate: '2026-12-12', lines: lines('500.00'), payments: [{ amount: '500.00', method: 'cash', paidOn: '2026-12-12' }] } });
    expect(made.status, JSON.stringify(made.json)).toBe(201);
    expect(made.json).toMatchObject({ status: 'received', paymentState: 'paid', receivedIntoLocationId: null });

    const id = made.json.id as string;
    const pay = { id: made.json.payments[0].id, method: 'cheque', paidOn: '2026-12-12', bankId: db.banks[0]!.id, chequeNo: '888001' };
    const low = await call('updateInvoice', { params: { id }, body: { register: 'medication', lumpSum: true, lines: lines('400.00') } });
    expect(low.status).toBe(409);
    expect((await call('getInvoice', { params: { id } })).json.total).toBe('500.00');
    const fixed = await call('updateInvoice', { params: { id }, body: { register: 'medication', lumpSum: true, lines: lines('400.00'), payments: [{ ...pay, amount: '400.00' }] } });
    expect(fixed.json, JSON.stringify(fixed.json)).toMatchObject({ total: '400.00', balance: '0.00', payments: [{ chequeNo: '888001', status: 'pending' }] });
    expect((await call('listInvoices', { query: { q: '888001' } })).json.data.map((i: { id: string }) => i.id)).toEqual([id]);

    const book = (await call('registerBook', { query: { from: '2026-12-12', to: '2026-12-12' } })).json as ResponseOf<'registerBook'>;
    expect(book.sections[0]!.rows).toContainEqual(expect.objectContaining({ amount: '400.00', chequeNo: '888001', clearance: 'Pending' }));
  });

  it('adjustments need someone else to approve', async () => {
    await signIn('efua');
    const db = getDb();
    const store = db.settings.defaultLocationId;
    const level = (await call('listStock', { query: { limit: '1' } })).json.data[0];
    const req = await call('createAdjustment', { body: { locationId: store, batchId: level.batchId, type: 'damage', qtyChange: -1, reason: 'Dropped' } });
    expect(req.status, JSON.stringify(req.json)).toBe(201);
    expect((await call('approveAdjustment', { params: { id: req.json.id }, body: {} })).status).toBe(403);
    // A manager may ask, not approve.
    await signIn('kwame');
    expect((await call('approveAdjustment', { params: { id: req.json.id }, body: {} })).status).toBe(403);
    await signIn('nana');
    const ok = await call('approveAdjustment', { params: { id: req.json.id }, body: { note: 'Seen' } });
    expect(ok.json.status).toBe('approved');
  });

  it('stock count: start, count, submit, approve posts the difference', async () => {
    await signIn('efua');
    const store = getDb().settings.defaultLocationId;
    const count = (await call('createCount', { body: { locationId: store } })).json as ResponseOf<'createCount'>;
    expect(count.lines.length).toBeGreaterThan(0);
    const lines = count.lines.map((l, i) => ({ lineId: l.id, counted: i === 0 ? Math.max(0, l.expected - 2) : l.expected }));
    const updated = await call('updateCountLines', { params: { id: count.id }, body: { lines } });
    expect(updated.json.linesCounted).toBe(count.lines.length);
    expect((await call('submitCount', { params: { id: count.id } })).json.status).toBe('submitted');
    await signIn('nana');
    const approved = await call('approveCount', { params: { id: count.id }, body: {} });
    expect(approved.json.status).toBe('approved');
  });

  it('deletes an entry with its payment and stock, and restores both', async () => {
    await signIn('nana');
    const product = getDb().products[0]!;
    const onHand = async () => (await call('getProduct', { params: { id: product.id } })).json.onHand as number;
    const before = await onHand();
    const made = await call('createInvoice', {
      body: { register: 'medication', supplierId: getDb().suppliers.find((s) => s.kind === 'medical')!.id, invoiceNo: 'D-1', invoiceDate: '2026-12-12', receiveIntoLocationId: getDb().settings.defaultLocationId, lines: [{ productId: product.id, description: 'x', qty: 7, unitCost: '2', batchNo: 'DEL-1', expiryDate: '2028-12-31' }], payments: [{ amount: '4', method: 'cash', paidOn: '2026-12-12' }] },
    });
    expect(made.status, JSON.stringify(made.json)).toBe(201);
    const id = made.json.id as string;
    const pay = made.json.payments[0].id as string;
    const deleted = await call('deletePayment', { params: { id: pay }, body: { reason: 'Twice' } });
    expect(deleted.json, JSON.stringify(deleted.json)).toMatchObject({ status: 'voided', voidReason: 'Twice' });
    expect((await call('listPayments', { query: { status: 'voided' } })).json.total).toBe(1);
    expect((await call('restorePayment', { params: { id: pay } })).json).toMatchObject({ status: 'cleared', voidReason: null });

    expect((await call('deleteInvoice', { params: { id }, body: { reason: 'Twice' } })).json).toMatchObject({ status: 'voided', payments: [{ status: 'voided' }] });
    expect(await onHand()).toBe(before);
    expect((await call('restorePayment', { params: { id: pay } })).status).toBe(409);
    expect((await call('listInvoices', { query: { q: 'D-1' } })).json.total).toBe(0);
    expect((await call('restoreInvoice', { params: { id } })).json).toMatchObject({ status: 'received', amountPaid: '4.00' });
    expect(await onHand()).toBe(before + 7);
  });

  it('keeps stock at two places, each with its own minimum', async () => {
    await signIn('nana');
    const [store, counter] = getDb().locations as unknown as [{ id: string }, { id: string }];
    const alerts = (await call('placeStockAlerts')).json as ResponseOf<'placeStockAlerts'>;
    expect(alerts.map((a) => `${a.productName}: ${a.status}`)).toEqual(expect.arrayContaining([expect.stringMatching(/^Paracetamol 500 mg: low/)]));
    const item = alerts.find((a) => a.fromLocationId === store.id && a.elsewhere > 50)!;
    const plan = (await call('previewIssue', { body: { locationId: store.id, lines: [{ productId: item.productId, qty: 50 }] } })).json.lines[0];
    const before = (await call('getProduct', { params: { id: item.productId } })).json.onHand;
    const moved = await call('createTransfer', { body: { fromLocationId: store.id, toLocationId: counter.id, lines: plan.allocations.map((a: { batchId: string; qty: number }) => ({ batchId: a.batchId, qty: a.qty })) } });
    expect(moved.status, JSON.stringify(moved.json)).toBe(201);
    expect((await call('getProduct', { params: { id: item.productId } })).json.onHand).toBe(before);
    const here = (await call('listProducts', { query: { locationId: counter.id, limit: '100' } })).json.data as { id: string; onHand: number }[];
    expect(here.length).toBeLessThan(10); // only what is kept there
    expect(here.find((p) => p.id === item.productId)!.onHand).toBe(item.onHand + 50);
    const places = await call('updateProductPlace', { params: { id: item.productId, locationId: counter.id }, body: { minLevel: 0 } });
    expect(places.json[1]).toMatchObject({ locationName: 'Pharmacy counter', minLevel: 0 });
    expect(((await call('placeStockAlerts')).json as { productId: string }[]).some((a) => a.productId === item.productId)).toBe(false);
  });

  it('services need no supplier and can be paid by MoMo at once', async () => {
    await signIn('yaw');
    const r = await call('createInvoice', {
      body: {
        register: 'service',
        invoiceDate: '2026-12-12',
        lines: [{ description: 'Security allowance', qty: 1, unitCost: '400' }],
        payments: [{ amount: '400', method: 'momo', paidOn: '2026-12-12', momoRef: 'MP123456' }],
      },
    });
    expect(r.status, JSON.stringify(r.json)).toBe(201);
    expect(r.json.paymentState).toBe('paid');
  });

  it('gives the dashboard full totals and the latest entries of each register', async () => {
    await signIn('nana');
    const r = await call('dashboardSummary');
    expect(r.status).toBe(200);
    const d = r.json as ResponseOf<'dashboardSummary'>;
    expect(d.spendByMonth.length).toBeGreaterThanOrEqual(12);
    const live = getDb().invoices.filter((i) => i.status !== 'voided');
    expect(d.kpis.purchaseCount).toBe(live.length);
    expect(d.kpis.combinedSpend).toBe(addMoney('0', ...live.map((i) => i.total)));
    // Every month is there, so the graph and the card agree.
    expect(addMoney('0', ...d.spendByMonth.map((m) => m.total))).toBe(d.kpis.combinedSpend);
    for (const register of ['medication', 'general', 'service'] as const) {
      const rows = d.recent[register];
      expect(rows.length).toBeGreaterThan(0);
      expect(rows.every((r) => r.register === register && r.status !== 'voided')).toBe(true);
      expect(rows.map((r) => r.invoiceDate)).toEqual(rows.map((r) => r.invoiceDate).sort().reverse());
    }
  });

  it('filters, searches and sorts the stock list like the API', async () => {
    await signIn('efua');
    const low = (await call('listProducts', { query: { stockStatus: 'low' } })).json as ResponseOf<'listProducts'>;
    expect(low.total).toBeGreaterThan(0);
    expect(low.data.every((p) => p.stockStatus === 'low')).toBe(true);
    const byValue = (await call('listProducts', { query: { sort: '-stockValue', limit: '100' } })).json as ResponseOf<'listProducts'>;
    const values = byValue.data.map((p) => Number(p.stockValue));
    expect(values).toEqual([...values].sort((a, b) => b - a));
    const found = (await call('listProducts', { query: { q: 'amox' } })).json as ResponseOf<'listProducts'>;
    expect(found.data.every((p) => /amox/i.test(p.name))).toBe(true);
  });

  it('builds a supplier statement whose balance matches the supplier total', async () => {
    await signIn('yaw');
    const list = (await call('listSuppliers', { query: { withBalance: 'true' } })).json as ResponseOf<'listSuppliers'>;
    const s = list.data[0]!;
    const st = (await call('supplierStatement', { params: { id: s.id } })).json as ResponseOf<'supplierStatement'>;
    expect(st.closingBalance).toBe(s.balance);
    expect(st.entries.some((e) => /_/.test(e.description))).toBe(false);
  });

  it('plans issues earliest-expiry-first and skips expired stock', async () => {
    await signIn('efua');
    const db = getDb();
    const hyd = db.products.find((p) => p.name === 'Hydrocortisone')!;
    const loc = db.locations[0]!.id;
    const r = await call('previewIssue', { body: { locationId: loc, lines: [{ productId: hyd.id, qty: 5 }] } });
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    const line = (r.json as ResponseOf<'previewIssue'>).lines[0]!;
    expect(line.ok).toBe(true);
    expect(line.allocations.every((a) => a.expiryStatus !== 'expired')).toBe(true);
    const dates = line.allocations.map((a) => a.expiryDate);
    expect(dates).toEqual([...dates].sort());
    expect(line.warning).toMatch(/expired/);
    const tooMany = await call('previewIssue', { body: { locationId: loc, lines: [{ productId: hyd.id, qty: 100000 }] } });
    expect((tooMany.json as ResponseOf<'previewIssue'>).lines[0]!.ok).toBe(false);
  });

  it('clears a pending cheque and it leaves the pending list', async () => {
    await signIn('yaw');
    const pending = (await call('listCheques', { query: { status: 'pending' } })).json as ResponseOf<'listCheques'>;
    const cheque = pending.data[0]!;
    const r = await call('clearCheque', { params: { id: cheque.id }, body: { clearedOn: getDb().today } });
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    const after = (await call('listCheques', { query: { status: 'pending' } })).json as ResponseOf<'listCheques'>;
    expect(after.total).toBe(pending.total - 1);
  });

  it('logs a downloaded report, not one that is only opened, and sends the names to read it by', async () => {
    await signIn('nana');
    const exports = async () => (await call('listAudit', { query: { action: 'export' } })).json as ResponseOf<'listAudit'>;
    const before = (await exports()).total;
    await call('getReport', { params: { name: 'monthly-spend' }, query: { format: 'json' } });
    expect((await exports()).total).toBe(before);
    await call('getReport', { params: { name: 'monthly-spend' }, query: { format: 'pdf', from: '2026-01-01' } });
    expect((await exports()).total).toBe(before + 1);
    expect((await exports()).data[0]!.after).toMatchObject({ name: 'monthly-spend', format: 'pdf', from: '2026-01-01' });

    const pay = getDb().payments.find((p) => p.method === 'cash' && p.status === 'cleared' && getDb().invoices.find((i) => i.id === p.invoiceId)?.supplierId)!;
    const supplier = getDb().suppliers.find((s) => s.id === getDb().invoices.find((i) => i.id === pay.invoiceId)!.supplierId)!;
    await call('deletePayment', { params: { id: pay.id }, body: { reason: 'Test' } });
    const log = (await call('listAudit', { query: { action: 'delete', q: supplier.name } })).json as ResponseOf<'listAudit'>;
    expect(log.data.find((a) => a.entityId === pay.id)?.names[pay.invoiceId]).toBe(supplier.name);
  });

  it('creates staff with a one-time PIN that works, and audits it', async () => {
    await signIn('nana');
    const r = await call('createUser', { body: { name: 'Abena Owusu', username: 'abena', email: null, role: 'storekeeper' } });
    expect(r.status, JSON.stringify(r.json)).toBe(201);
    const created = r.json as ResponseOf<'createUser'>;
    expect(created.temporaryPin).toMatch(/^\d{6}$/);
    const log = (await call('listAudit', { query: { action: 'create', q: 'abena' } })).json as ResponseOf<'listAudit'>;
    expect(log.total).toBeGreaterThan(0);
    expect(JSON.stringify(log.data)).not.toMatch(/pinHash|passwordHash|"pin"|"password"/);
    await call('logout', { body: {} });
    const login = await call('login', { body: { method: 'pin', username: 'abena', pin: created.temporaryPin } });
    expect(login.status, JSON.stringify(login.json)).toBe(200);
  });

  it('adds an admin, resets their password, and removes and gives back access', async () => {
    await signIn('nana');
    const body = { name: 'Esi Addo', username: 'esi', email: 'esi@vednan.example', role: 'admin' };
    expect((await call('createUser', { body })).status).toBe(400);
    const { user } = (await call('createUser', { body: { ...body, password: 'first words to use' } })).json as ResponseOf<'createUser'>;
    const params = { id: user.id };
    expect((await call('resetUserSecret', { params, body: { password: 'second words to use' } })).status).toBe(200);
    expect((await call('disableUser', { params, body: {} })).status).toBe(400);
    expect((await call('disableUser', { params, body: { reason: 'Left the clinic' } })).status).toBe(200);
    const login = () => call('login', { body: { method: 'password', username: 'esi', password: 'second words to use' } });
    expect((await login()).status).toBe(403);
    const log = (await call('listAudit', { query: { limit: '20' } })).json as ResponseOf<'listAudit'>;
    expect(log.data.find((e) => e.action === 'disable')?.after).toEqual({ isActive: false, reason: 'Left the clinic' });
    expect(JSON.stringify(log.data)).not.toContain('words to use');
    expect((await call('enableUser', { params, body: {} })).status).toBe(200);
    expect(((await login()).json as ResponseOf<'login'>).setupNeeded).toEqual(['change_secret', 'mfa']);
  });

  it('keeps managers out of staff accounts but lets them see counts', async () => {
    await signIn('kwame');
    // They may read the staff list (for the audit log's Person filter) but not change it.
    expect((await call('listUsers')).status).toBe(200);
    expect((await call('createUser', { body: { name: 'Kofi', username: 'kofi', role: 'viewer' } })).status).toBe(403);
    expect((await call('listCounts')).status).toBe(200);
  });
});
