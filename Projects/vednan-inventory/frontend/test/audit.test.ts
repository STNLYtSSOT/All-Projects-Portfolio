/** The audit log reads as plain sentences, and never shows an id, a field name or raw data. */
import { AUDIT_ACTIONS, type AuditAction, type AuditEntry } from '@vednan/shared';
import { describe, expect, it } from 'vitest';
import { auditDetails, auditPerson, auditSentence } from '../src/lib/audit.ts';

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const [INV, BATCH, STORE, PHARMACY, USER, ME, BANK, SERVICE, PRODUCT] = [1, 2, 3, 4, 5, 6, 7, 8, 9].map(id) as [string, string, string, string, string, string, string, string, string];
const names = { [INV]: 'Ernest Chemists', [BATCH]: 'Paracetamol 500 mg, batch P1', [STORE]: 'Main Store', [PHARMACY]: 'Pharmacy', [USER]: 'Akosua Boateng', [BANK]: 'GCB Bank', [SERVICE]: 'for Generator servicing', [PRODUCT]: 'Paracetamol 500 mg' };
const entry = (action: AuditAction, entity: string, more: Partial<AuditEntry> = {}): AuditEntry => ({ id: id(99), at: '2026-12-23T09:56:00.000Z', userId: ME, userName: 'Ama Owusu', action, entity, entityId: null, before: null, after: null, names, ip: '127.0.0.1', device: 'Demo browser', ...more });

const cash = { id: id(50), invoiceId: INV, amount: '200.00', method: 'cash', paidOn: '2026-12-20', status: 'cleared', clearedOn: '2026-12-20', voidReason: null, voidedAt: null };
const cheque = { ...cash, method: 'cheque', bankId: BANK, chequeNo: '104258', status: 'pending', clearedOn: null };

describe('sentences', () => {
  it.each<[string, AuditEntry]>([
    ['recorded a GH₵ 200.00 cash payment to Ernest Chemists', entry('create', 'payment', { after: cash })],
    ['deleted the GH₵ 200.00 cash payment to Ernest Chemists', entry('delete', 'payment', { before: cash, after: { ...cash, status: 'voided' } })],
    ['changed the GH₵ 200.00 MoMo payment for Generator servicing', entry('update', 'payment', { before: cash, after: { ...cash, method: 'momo', invoiceId: SERVICE } })],
    ['marked the GH₵ 200.00 cheque to Ernest Chemists (number 104258) as cleared', entry('clear_cheque', 'payment', { before: cheque, after: cheque })],
    ['marked the GH₵ 200.00 cheque to Ernest Chemists (number 104258) as bounced', entry('update', 'payment', { before: cheque, after: { ...cheque, status: 'bounced' } })],
    ['recorded a GH₵ 40.00 purchase from Ernest Chemists', entry('create', 'invoice', { entityId: INV, after: { total: '40.00', supplierId: null } })],
    ['deleted the GH₵ 610.00 entry for Generator servicing', entry('delete', 'invoice', { entityId: SERVICE, before: { total: '610.00' }, after: { total: '610.00' } })],
    ['downloaded the Monthly expenditure report as PDF', entry('export', 'report', { after: { name: 'monthly-spend', format: 'pdf' } })],
    ['downloaded the purchase register as Excel', entry('export', 'report', { after: { name: 'purchase-register', format: 'xlsx' } })],
    ['issued 20 × Paracetamol 500 mg, batch P1 to Ward A', entry('create', 'issue', { after: { issuedTo: 'Ward A', lines: [{ batchId: BATCH, qty: 20 }] } })],
    ['moved 2 items from Main Store to Pharmacy', entry('create', 'transfer', { after: { fromLocationId: STORE, toLocationId: PHARMACY, lines: [{ batchId: BATCH, qty: 1 }, { batchId: BATCH, qty: 2 }] } })],
    ['changed the minimum stock of Paracetamol 500 mg at Pharmacy', entry('update', 'product', { entityId: PRODUCT, before: { locationId: PHARMACY, minLevel: null }, after: { locationId: PHARMACY, minLevel: 50 } })],
    ['removed Akosua Boateng’s access', entry('disable', 'user', { entityId: USER })],
    ['gave Akosua Boateng a new PIN', entry('reset_pin', 'user', { entityId: USER, after: { method: 'pin' } })],
    ['changed their own password', entry('update', 'user', { entityId: ME, after: { passwordChanged: true } })],
    ['switched phone notifications on', entry('update', 'user', { entityId: ME, after: { phoneAlerts: true } })],
    ['entered a new expiry date for the web address', entry('update', 'settings', { before: { clinicName: 'V', webAddressExpiresOn: '2027-12-24' }, after: { clinicName: 'V', webAddressExpiresOn: '2028-12-24' } })],
    ['changed the clinic settings', entry('update', 'settings', { before: { clinicName: 'V' }, after: { clinicName: 'W' } })],
    ['signed in', entry('sign_in', 'session', { after: { method: 'password' } })],
  ])('%s', (text, e) => expect(auditSentence(e)).toBe(text));

  it('has words for every action, whatever the record holds', () => {
    for (const action of AUDIT_ACTIONS)
      for (const entity of ['payment', 'invoice', 'product', 'supplier', 'user', 'device', 'count', 'adjustment', 'settings', 'bank', 'issue', 'transfer', 'import', 'database', 'session', 'report'])
        for (const after of [null, { odd: { deep: [1] }, supplierId: id(77), thing: id(78) }]) {
          const e = entry(action, entity, { entityId: id(77), after, names: {} });
          const text = `${auditSentence(e)} ${JSON.stringify(auditDetails(e))}`;
          expect(text).not.toMatch(/undefined|null|NaN|object Object|0000-4000|odd|deep|_/);
          expect(auditSentence(e)).not.toMatch(/ {2}|^ | $/);
        }
  });

  it('names whoever did it, or says it was the system', () => {
    expect(auditPerson(entry('backup', 'database', { userName: null }))).toBe('The system');
    expect(auditPerson(entry('sign_in_failed', 'session', { userName: null }))).toBe('Someone');
  });
});

describe('details', () => {
  it('show only what an edit changed, in cedis and plain dates', () => {
    expect(auditDetails(entry('update', 'payment', { before: cheque, after: { ...cheque, amount: '250.00', paidOn: '2026-12-21', updatedAt: 'x' } }))).toEqual([
      { label: 'Amount', from: 'GH₵ 200.00', to: 'GH₵ 250.00' },
      { label: 'Paid on', from: '20 Dec 2026', to: '21 Dec 2026' },
    ]);
  });

  it('show only the lines of a list that differ', () => {
    const before = { total: '30.00', lines: ['1 × Pens at GH₵ 10.00', '2 × Paper at GH₵ 10.00, batch B, expires 2027-01-31'] };
    expect(auditDetails(entry('update', 'invoice', { before, after: { total: '30.00', lines: ['1 × Pens at GH₵ 10.00', '2 × Card at GH₵ 10.00'] } }))).toEqual([{ label: 'Items', from: ['2 × Paper at GH₵ 10.00, batch B, expires 31 Jan 2027'], to: ['2 × Card at GH₵ 10.00'] }]);
  });

  it("use the client's wording for a service", () => {
    const before = { register: 'service', lines: ['1 × Plumbing at GH₵ 10.00'] };
    const after = { register: 'service', lines: ['1 × Cleaning at GH₵ 10.00'] };
    expect(auditDetails(entry('update', 'invoice', { before, after }))).toEqual([{ label: 'Description / Service type', from: before.lines, to: after.lines }]);
  });

  it('give the reason for a deletion, also after a restore', () => {
    const gone = { ...cash, status: 'voided', voidReason: 'Entered twice', voidedAt: '2026-12-23T09:00:00Z', voidedBy: USER };
    expect(auditDetails(entry('delete', 'payment', { before: cash, after: gone }))).toEqual([
      { label: 'Paid to', value: 'Ernest Chemists' },
      { label: 'Amount', value: 'GH₵ 200.00' },
      { label: 'Method', value: 'Cash' },
      { label: 'Paid on', value: '20 Dec 2026' },
      { label: 'Reason', value: 'Entered twice' },
    ]);
    expect(auditDetails(entry('restore', 'payment', { before: gone, after: cash }))).toContainEqual({ label: 'Why it was deleted', value: 'Entered twice' });
  });

  it('say which dates a download covered', () => {
    expect(auditDetails(entry('export', 'report', { after: { name: 'monthly-spend', format: 'pdf', from: '2026-01-01', to: '2026-12-23', rows: 12 } }))).toEqual([{ label: 'Dates covered', value: '1 Jan 2026 to 23 Dec 2026' }]);
    expect(auditDetails(entry('export', 'report', { after: { name: 'monthly-spend', format: 'pdf', from: null, to: null } }))).toEqual([{ label: 'Dates covered', value: 'All time' }]);
  });
});
