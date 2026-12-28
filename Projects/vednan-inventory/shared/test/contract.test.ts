import { describe, expect, it } from 'vitest';
import {
  PERMISSIONS,
  ROLE_PERMISSIONS,
  can,
  canRecordRegister,
  contract,
  pathParamNames,
  buildPath,
  CreateInvoiceRequest,
  CreatePaymentRequest,
  addMoney,
  lineCosts,
  multiplyMoney,
  unitCostOf,
  formatGHS,
  allocateFefo,
  expiryStatus,
} from '../src/index.ts';
import type { Endpoint } from '../src/contract.ts';

const entries = Object.entries(contract) as [string, Endpoint][];

describe('API contract', () => {
  it('has a unique method + path for every endpoint', () => {
    const keys = entries.map(([, e]) => `${e.method} ${e.path}`);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('declares a params schema exactly when the path has :placeholders', () => {
    for (const [name, e] of entries) {
      const names = pathParamNames(e.path);
      if (names.length === 0) expect(e.params, name).toBeUndefined();
      else {
        expect(e.params, name).toBeDefined();
        const shape = (e.params as unknown as { shape: Record<string, unknown> }).shape;
        expect(Object.keys(shape).sort(), name).toEqual(names.sort());
      }
    }
  });

  it('never accepts a body on GET', () => {
    for (const [name, e] of entries) if (e.method === 'GET') expect(e.body, name).toBeUndefined();
  });

  it('only references known permissions', () => {
    for (const [, e] of entries)
      if (Array.isArray(e.access)) for (const p of e.access) expect(PERMISSIONS).toContain(p);
  });

  it('builds paths', () => {
    expect(buildPath('/products/:id/batches', { id: 'abc' })).toBe('/products/abc/batches');
    expect(() => buildPath('/products/:id', {})).toThrow();
  });
});

describe('roles match the plan', () => {
  it('only admin manages users and settings', () => {
    for (const role of Object.keys(ROLE_PERMISSIONS) as (keyof typeof ROLE_PERMISSIONS)[]) {
      expect(can(role, 'users.manage')).toBe(role === 'admin');
      expect(can(role, 'settings.manage')).toBe(role === 'admin');
    }
  });
  it('only admin approves adjustments and counts, and deletes records; a manager may ask for adjustments', () => {
    for (const role of Object.keys(ROLE_PERMISSIONS) as (keyof typeof ROLE_PERMISSIONS)[]) {
      expect(can(role, 'adjustments.approve')).toBe(role === 'admin');
      expect(can(role, 'records.delete')).toBe(role === 'admin');
    }
    expect(can('manager', 'adjustments.request')).toBe(true);
  });
  it('storekeepers move stock and pay for what they buy, but cannot approve, clear cheques or delete', () => {
    expect(can('storekeeper', 'stock.move')).toBe(true);
    expect(can('storekeeper', 'adjustments.approve')).toBe(false);
    expect(can('storekeeper', 'payments.record')).toBe(true);
    expect(can('storekeeper', 'cheques.clear')).toBe(false);
    expect(can('storekeeper', 'records.delete')).toBe(false);
  });
  it('accounts record purchases, pay and clear cheques but cannot receive stock', () => {
    expect(can('accounts', 'payments.record')).toBe(true);
    expect(can('accounts', 'cheques.clear')).toBe(true);
    expect(can('accounts', 'invoices.receive')).toBe(false);
    expect(canRecordRegister('accounts', 'medication')).toBe(true);
    expect(canRecordRegister('storekeeper', 'service')).toBe(false);
    expect(canRecordRegister('viewer', 'medication')).toBe(false);
  });
  it('viewers cannot write anything', () => {
    const writes = ROLE_PERMISSIONS.viewer.filter((p) => !p.endsWith('.view') && p !== 'reports.export');
    expect(writes).toEqual([]);
  });
});

describe('business rules in schemas', () => {
  const ids = {
    sup: '6f1c2b1e-8d4a-4c3b-9f2e-1a2b3c4d5e6f',
    prod: '7a1c2b1e-8d4a-4c3b-9f2e-1a2b3c4d5e6f',
    bank: '8b1c2b1e-8d4a-4c3b-9f2e-1a2b3c4d5e6f',
    inv: '9c1c2b1e-8d4a-4c3b-9f2e-1a2b3c4d5e6f',
  };
  it('cheques need a bank and number; a MoMo reference is optional', () => {
    const base = { invoiceId: ids.inv, amount: '100.00', paidOn: '2026-12-12' };
    expect(CreatePaymentRequest.safeParse({ ...base, method: 'cheque' }).success).toBe(false);
    expect(
      CreatePaymentRequest.safeParse({ ...base, method: 'cheque', bankId: ids.bank, chequeNo: '001234' }).success,
    ).toBe(true);
    expect(CreatePaymentRequest.safeParse({ ...base, method: 'momo' }).success).toBe(true);
    expect(CreatePaymentRequest.safeParse({ ...base, method: 'cash' }).success).toBe(true);
  });
  it('medication lines need product, batch and expiry; payments cannot exceed total', () => {
    const inv = {
      register: 'medication',
      supplierId: ids.sup,
      invoiceDate: '2026-12-12',
      lines: [{ productId: ids.prod, description: 'Paracetamol', qty: 10, unitCost: '2.50' }],
    };
    const bad = CreateInvoiceRequest.safeParse(inv);
    expect(bad.success).toBe(false);
    const ok = { ...inv, lines: [{ ...inv.lines[0], batchNo: 'B1', expiryDate: '2027-06-30' }] };
    expect(CreateInvoiceRequest.safeParse(ok).success).toBe(true);
    const overpaid = { ...ok, payments: [{ amount: '30.00', method: 'cash', paidOn: '2026-12-12' }] };
    expect(CreateInvoiceRequest.safeParse(overpaid).success).toBe(false);
  });
  it('services need no supplier or product', () => {
    expect(
      CreateInvoiceRequest.safeParse({
        register: 'service',
        invoiceDate: '2026-12-12',
        lines: [{ description: 'Security allowance', qty: 1, unitCost: '400' }],
      }).success,
    ).toBe(true);
  });
});

describe('money and stock rules', () => {
  it('adds money exactly', () => {
    expect(addMoney('0.10', '0.20')).toBe('0.30');
    expect(multiplyMoney('2.35', 3)).toBe('7.05');
    expect(multiplyMoney('0.005', 1)).toBe('0.01');
    expect(multiplyMoney('2.35', -3)).toBe('-7.05');
    expect(formatGHS('1250.5')).toBe('GH₵ 1,250.50');
  });
  it('works out a unit cost that gives the total back, however cheap one is', () => {
    expect(unitCostOf('100.00', 3000)).toBe('0.03333333');
    expect(unitCostOf('100.00', 200)).toBe('0.50');
    for (const [total, qty] of [['100.00', 3000], ['0.01', 7], ['0.00', 5], ['1104.55', 999_983], ['12345678.91', 13]] as const) expect(multiplyMoney(unitCostOf(total, qty), qty)).toBe(total);
    expect(lineCosts({ qty: 4, lineTotal: '10.00' })).toEqual({ unitCost: '2.50', lineTotal: '10.00' });
    expect(lineCosts({ qty: 4, unitCost: '2.50' })).toEqual({ unitCost: '2.50', lineTotal: '10.00' });
  });
  it('allocates earliest expiry first and skips expired batches', () => {
    const today = '2026-12-12';
    const r = allocateFefo(
      [
        { batchId: 'c', expiryDate: '2027-09-01', onHand: 100 },
        { batchId: 'a', expiryDate: '2026-11-30', onHand: 50 },
        { batchId: 'b', expiryDate: '2027-01-15', onHand: 20 },
      ],
      30,
      today,
    );
    expect(r.allocations.map((a) => [a.batch.batchId, a.qty])).toEqual([
      ['b', 20],
      ['c', 10],
    ]);
    expect(r.skippedExpired).toBe(50);
    expect(r.shortBy).toBe(0);
    expect(expiryStatus('2026-12-12', today)).toBe('within_30');
    expect(expiryStatus('2026-12-11', today)).toBe('expired');
  });
});

describe('createInvoice validation with half-filled input', () => {
  it('reports field errors instead of throwing on blank amounts', async () => {
    const { CreateInvoiceRequest } = await import('../src/index.ts');
    const r = CreateInvoiceRequest.safeParse({
      register: 'medication',
      supplierId: null,
      invoiceDate: '2026-12-12',
      lines: [{ productId: null, description: '', qty: 1, unitCost: '' }],
      payments: [{ amount: '', method: 'cash', paidOn: '2026-12-12' }],
    });
    expect(r.success).toBe(false);
    const paths = r.error!.issues.map((i) => i.path.join('.'));
    expect(paths).toContain('lines.0.unitCost');
    expect(paths).toContain('supplierId');
  });
});

describe('staff accounts', () => {
  it('treats a blank email as none', async () => {
    const { CreateUserRequest } = await import('../src/schemas/auth.ts');
    const r = CreateUserRequest.safeParse({ name: 'Abena', username: 'abena', email: '', role: 'storekeeper' });
    expect(r.success && r.data.email).toBe(null);
    expect(CreateUserRequest.safeParse({ name: 'Ama', username: 'ama2', email: '', role: 'manager' }).success).toBe(false);
  });
});
