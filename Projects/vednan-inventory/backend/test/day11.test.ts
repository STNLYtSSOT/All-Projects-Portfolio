/**
 * Day 11: stock counts with approval, the dashboard, and reports as JSON, Excel and PDF,
 * on the real API and database.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { unzipSync, strFromU8 } from 'fflate';
import { Browser, adminWithMfa, pinUser, storeId, useApi, voidRecord } from './harness.ts';

useApi();

let admin: Browser;
let admin2: Browser;
let store: Browser;
let accounts: Browser;
let productId: string;
let supplierId: string;
const batch: Record<string, string> = {};

const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);
const TODAY = day(0);
const onHand = async () => (await admin.call('getProduct', { params: { id: productId } })).json.onHand as number;

beforeAll(async () => {
  ({ browser: admin } = await adminWithMfa('ama'));
  ({ browser: admin2 } = await adminWithMfa('nana'));
  ({ browser: store } = await pinUser(admin, 'efua', 'storekeeper'));
  ({ browser: accounts } = await pinUser(admin, 'yaw', 'accounts'));
  const cat = await admin.call('createCategory', { body: { name: 'Antibiotics', kind: 'medication' } });
  productId = (await admin.call('createProduct', { body: { name: 'Amoxicillin', strength: '500 mg', form: 'capsule', unit: 'capsule', categoryId: cat.json.id, reorderLevel: 200, reorderQty: 500 } })).json.id;
  supplierId = (await admin.call('createSupplier', { body: { name: 'Tobinco Pharma', kind: 'medical' } })).json.id;
  const r = await admin.call('createInvoice', {
    body: {
      register: 'medication',
      supplierId,
      invoiceNo: 'TP-1',
      invoiceDate: TODAY,
      receiveIntoLocationId: storeId,
      lines: [
        { productId, description: 'Amoxicillin 500 mg', qty: 100, unitCost: '1.20', batchNo: 'A1', expiryDate: day(200) },
        { productId, description: 'Amoxicillin 500 mg', qty: 50, unitCost: '1.20', batchNo: 'A2', expiryDate: day(15) },
        { productId, description: 'Amoxicillin 500 mg', qty: 5, unitCost: '1.20', batchNo: 'OLD', expiryDate: day(-3) },
      ],
      payments: [{ method: 'cash', amount: '100.00', paidOn: TODAY }],
    },
  });
  expect(r.status, JSON.stringify(r.json)).toBe(201);
  for (const l of r.json.lines) batch[l.batchNo] = l.batchId;
});

describe('stock counts', () => {
  it('snapshots the location, needs every line counted, and posts differences on approval', async () => {
    const c = await store.call('createCount', { body: { locationId: storeId, notes: 'Month-end count' } });
    expect(c.status, JSON.stringify(c.json)).toBe(201);
    expect(c.json.status).toBe('draft');
    expect(c.json.lines.map((l: { batchNo: string; expected: number }) => `${l.batchNo}:${l.expected}`).sort()).toEqual(['A1:100', 'A2:50', 'OLD:5']);
    const line = (no: string) => c.json.lines.find((l: { batchNo: string }) => l.batchNo === no).id as string;

    await store.call('updateCountLines', { params: { id: c.json.id }, body: { lines: [{ lineId: line('A1'), counted: 97 }] } });
    const early = await store.call('submitCount', { params: { id: c.json.id } });
    expect(early.status).toBe(409);

    const saved = await store.call('updateCountLines', { params: { id: c.json.id }, body: { lines: [{ lineId: line('A2'), counted: 50 }, { lineId: line('OLD'), counted: 0 }] } });
    expect(saved.json.linesCounted).toBe(3);
    expect(saved.json.varianceValue).toBe('-9.60');
    const submitted = await store.call('submitCount', { params: { id: c.json.id } });
    expect(submitted.status, JSON.stringify(submitted.json)).toBe(200);
    expect(submitted.json.status).toBe('submitted');

    // A storekeeper cannot approve at all; another administrator can.
    expect((await store.call('approveCount', { params: { id: c.json.id }, body: {} })).status).toBe(403);
    // Stock moves after counting: the approval must not undo it.
    const issue = await admin.call('createIssue', { body: { locationId: storeId, issuedTo: 'Ward A', lines: [{ productId, qty: 10 }] } });
    expect(issue.status, JSON.stringify(issue.json)).toBe(201);

    const approved = await admin2.call('approveCount', { params: { id: c.json.id }, body: { note: 'Checked' } });
    expect(approved.status, JSON.stringify(approved.json)).toBe(200);
    expect(approved.json.status).toBe('approved');
    // 150 usable - 10 issued (A2 first, earliest expiry) - 3 short on A1 = 137.
    expect(await onHand()).toBe(137);
    const moves = await admin.call('listMovements', { query: { type: 'adjust' } });
    expect(moves.json.data.map((m: { qty: number }) => m.qty).sort((a: number, b: number) => a - b)).toEqual([-5, -3]);
  });

  it('refuses an empty location and lets an administrator send a count back', async () => {
    const loc = await admin.call('createLocation', { body: { name: 'Empty shelf', type: 'store' } });
    expect((await store.call('createCount', { body: { locationId: loc.json.id } })).status).toBe(409);

    const c = await store.call('createCount', { body: { locationId: storeId } });
    await store.call('updateCountLines', { params: { id: c.json.id }, body: { lines: c.json.lines.map((l: { id: string; expected: number }) => ({ lineId: l.id, counted: l.expected })) } });
    await store.call('submitCount', { params: { id: c.json.id } });
    const back = await admin2.call('rejectCount', { params: { id: c.json.id }, body: { note: 'Recount A1 please' } });
    expect(back.status, JSON.stringify(back.json)).toBe(200);
    expect(back.json.status).toBe('draft');
    expect(back.json.submittedBy).toBeNull();
    const list = await admin.call('listCounts', { query: { status: 'draft' } });
    expect(list.json.data.map((x: { id: string }) => x.id)).toContain(c.json.id);
  });
});

describe('dashboard', () => {
  it('shows stock, alerts and money to the admin', async () => {
    const d = await admin.call('dashboardSummary');
    expect(d.status, JSON.stringify(d.json)).toBe(200);
    expect(d.json.kpis.productCount).toBeGreaterThanOrEqual(1);
    expect(d.json.kpis.spendThisMonth).toBe('186.00');
    expect(d.json.kpis.outstandingToSuppliers).toBe('86.00');
    expect(d.json.spendByMonth).toHaveLength(12);
    expect(d.json.spendByMonth.at(-1).medication).toBe('186.00');
    expect(d.json.topSuppliers[0].name).toBe('Tobinco Pharma');
    expect(d.json.kpis.combinedSpend).toBe('186.00');
    expect(d.json.kpis.purchaseCount).toBe(1);
    expect(d.json.recent.medication.map((i: { invoiceNo: string }) => i.invoiceNo)).toEqual(['TP-1']);
    expect(d.json.recent.general).toEqual([]);
  });

  it('keeps every month since the first entry, and leaves voided entries out of every figure', async () => {
    const save = async (invoiceDate: string, amount: string) => {
      const r = await admin.call('createInvoice', { body: { register: 'service', invoiceDate, lines: [{ description: 'Allowance', qty: 1, unitCost: amount }], payments: [] } });
      expect(r.status, JSON.stringify(r.json)).toBe(201);
      return r.json.id as string;
    };
    const old = `${Number(TODAY.slice(0, 4)) - 2}-03-15`;
    const first = await save(old, '40.00');
    const wrong = await save(TODAY, '999.00');
    const asked = await admin.call('requestInvoiceVoid', { params: { id: wrong }, body: { reason: 'Typed twice' } });
    expect(asked.status, JSON.stringify(asked.json)).toBe(201);
    expect((await admin.call('dashboardSummary')).json.kpis.purchaseCount).toBe(3);
    const ok = await admin2.call('approveVoidRequest', { params: { id: asked.json.id }, body: {} });
    expect(ok.status, JSON.stringify(ok.json)).toBe(200);

    const d = (await admin.call('dashboardSummary')).json;
    expect(d.kpis.combinedSpend).toBe('226.00');
    expect(d.kpis.purchaseCount).toBe(2);
    expect(d.recent.service.map((i: { invoiceDate: string }) => i.invoiceDate)).toEqual([old]);
    expect(d.spendByMonth[0]).toMatchObject({ month: old.slice(0, 7), service: '40.00' });
    expect(d.spendByMonth.at(-1).month).toBe(TODAY.slice(0, 7));
    expect(d.kpis.spendThisMonth).toBe('186.00');

    // Leave the figures as they were for the report tests below.
    expect((await voidRecord(admin, admin2, { invoice: first }, 'Test entry')).status).toBe(200);
  });

  it('hides money from a storekeeper', async () => {
    const d = await store.call('dashboardSummary');
    expect(d.status).toBe(200);
    expect(d.json.kpis.spendThisMonth).toBe('0.00');
    expect(d.json.kpis.outstandingToSuppliers).toBe('0.00');
    expect(d.json.topSuppliers).toEqual([]);
    expect(d.json.kpis.combinedSpend).toBe('0.00');
    expect(d.json.kpis.stockValue).not.toBe('0.00');
  });
});

describe('reports', () => {
  it('builds each report with totals', async () => {
    const spend = await admin.call('getReport', { params: { name: 'monthly-spend' } });
    expect(spend.status, JSON.stringify(spend.json)).toBe(200);
    expect(spend.json.totals.total).toBe('186.00');

    const sup = await accounts.call('getReport', { params: { name: 'supplier-summary' } });
    expect(sup.json.rows.find((r: { supplier: string }) => r.supplier === 'Tobinco Pharma')).toMatchObject({ invoiced: '186.00', paid: '100.00', balance: '86.00' });

    const value = await admin.call('getReport', { params: { name: 'stock-valuation' } });
    expect(value.json.rows.length).toBeGreaterThan(0);
    const losses = await admin.call('getReport', { params: { name: 'expiry-losses' } });
    expect(losses.status).toBe(200);
    const moves = await admin.call('getReport', { params: { name: 'movement-history' }, query: { from: day(-1), to: TODAY } });
    expect(moves.json.rows.length).toBeGreaterThanOrEqual(4);
  });

  it('keeps a storekeeper to stock reports and lets it see those', async () => {
    expect((await store.call('getReport', { params: { name: 'payment-summary' } })).status).toBe(403);
    expect((await store.call('getReport', { params: { name: 'stock-valuation' } })).status).toBe(200);
  });

  it('downloads Excel and PDF files', async () => {
    const x = await admin.call('getReport', { params: { name: 'supplier-summary' }, query: { format: 'xlsx' } });
    expect(x.status).toBe(200);
    expect(x.headers['content-type']).toContain('spreadsheetml');
    expect(String(x.headers['content-disposition'])).toMatch(/attachment; filename="supplier-summary-\d{4}-\d{2}-\d{2}\.xlsx"/);
    const files = unzipSync(new Uint8Array(x.raw));
    expect(Object.keys(files)).toContain('xl/worksheets/sheet1.xml');
    expect(strFromU8(files['xl/sharedStrings.xml'] ?? files['xl/worksheets/sheet1.xml']!)).toContain('Tobinco Pharma');

    const p = await admin.call('getReport', { params: { name: 'stock-valuation' }, query: { format: 'pdf' } });
    expect(p.status).toBe(200);
    expect(p.headers['content-type']).toBe('application/pdf');
    expect(p.raw.subarray(0, 5).toString()).toBe('%PDF-');

    const log = await admin.call('listAudit', { query: { action: 'export' } });
    expect(log.json.data.length).toBeGreaterThanOrEqual(2);
  });
});
