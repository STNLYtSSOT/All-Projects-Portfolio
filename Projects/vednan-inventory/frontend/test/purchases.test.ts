/** What the Purchases form sends: services as totals, and payments from the chosen mode. */
import { describe, expect, it } from 'vitest';
import { blankLine, costBoxes, lineFor, lineRequest, serviceLine } from '../src/components/forms/InvoiceLine.tsx';
import { modeDefaults, modeErrors, modePayments, type ModeDraft } from '../src/components/forms/PaymentFields.tsx';
import { todayIso } from '../src/lib/format.ts';

const cheque = (over: Partial<ModeDraft> = {}, payment: Partial<ModeDraft['payment']> = {}): ModeDraft => ({ ...modeDefaults(), mode: 'cheque', ...over, payment: { ...modeDefaults().payment, bankId: 'b', chequeNo: '1', ...payment } });

describe('service lines', () => {
  it('turns quantity and cost into one total', () => {
    expect(serviceLine({ ...blankLine, qty: 3, unitCost: '50.00' })).toMatchObject({ qty: 1, unitCost: '150.00' });
    expect(serviceLine(blankLine)).toMatchObject({ qty: 1, unitCost: '' });
  });

  it('sends an old service back as it was until its total is changed', () => {
    const line = serviceLine({ ...blankLine, description: 'Night duty', qty: 3, unitCost: '50.00', saved: { qty: 3, unitCost: '50.00', lineTotal: '145.00' } });
    expect(line.unitCost).toBe('145.00');
    expect(lineRequest(line, 'service')).toMatchObject({ qty: 3, unitCost: '50.00', lineTotal: '145.00' });
    const changed = lineRequest({ ...line, unitCost: '160.00' }, 'service');
    expect(changed).toMatchObject({ qty: 1, unitCost: '160.00' });
    expect(changed).not.toHaveProperty('lineTotal');
  });
});

describe('medication lines', () => {
  it('sends the total as typed and never a unit cost', () => {
    const sent = lineRequest({ ...lineFor('medication'), qty: 3000, lineTotal: ' 100 ' }, 'medication');
    expect(sent).toMatchObject({ qty: 3000, lineTotal: '100' });
    expect(sent).not.toHaveProperty('unitCost');
  });

  it('keeps what was typed when the type changes', () => {
    const med = lineFor('medication', { ...blankLine, qty: 4, unitCost: '2.50' });
    expect(med).toMatchObject({ qty: 4, lineTotal: '10.00' });
    expect(lineFor('general', med)).toMatchObject({ qty: 4, unitCost: '', lineTotal: '10.00' });
    expect(lineFor('service', med)).toMatchObject({ qty: 1, unitCost: '10.00', lineTotal: null });
  });
});

describe('general lines', () => {
  const line = { ...lineFor('general'), description: 'Gloves', qty: 12 };

  it('works out the total from the unit cost, and the unit cost from the total', () => {
    expect(costBoxes({ ...line, unitCost: '2.50' })).toEqual({ unitCost: '2.50', lineTotal: '30.00' });
    expect(costBoxes({ ...line, lineTotal: '100' })).toEqual({ unitCost: '8.33', lineTotal: '100' });
    for (const qty of [0, 1.5, NaN]) expect(costBoxes({ ...line, qty, lineTotal: '100' }).unitCost).toBe('');
    expect(costBoxes(line)).toEqual({ unitCost: '', lineTotal: '' });
  });

  it('sends only the one that was typed, so an uneven total is saved exactly', () => {
    expect(lineRequest({ ...line, lineTotal: '100' }, 'general')).toMatchObject({ qty: 12, lineTotal: '100' });
    expect(lineRequest({ ...line, lineTotal: '100' }, 'general')).not.toHaveProperty('unitCost');
    expect(lineRequest({ ...line, unitCost: '2.50' }, 'general')).not.toHaveProperty('lineTotal');
  });

  it('opens a saved line by its total when its unit cost is too fine to type', () => {
    const saved = (unitCost: string, lineTotal: string) => lineFor('general', { ...line, unitCost, saved: { qty: 12, unitCost, lineTotal } });
    expect(saved('8.33333333', '100.00')).toMatchObject({ unitCost: '', lineTotal: '100.00' });
    expect(saved('2.50', '30.00')).toMatchObject({ unitCost: '2.50', lineTotal: null });
  });
});

describe('mode of payment', () => {
  it('needs a choice, and saves nothing as paid when it is not', () => {
    expect(modeErrors(modeDefaults(), '2026-12-01', 9000).mode).toBeTruthy();
    expect(modeErrors({ ...modeDefaults(), mode: 'unpaid' }, '2026-12-01', 9000)).toEqual({});
    expect(modePayments({ ...modeDefaults(), mode: 'unpaid' }, '90.00', '2026-12-01', true)).toEqual([]);
  });

  it('pays the total on the invoice date, and dates a cheque the same unless post-dated', () => {
    expect(modePayments(cheque({}, { chequeDate: '2027-01-01' }), '90.00', '2026-12-01', true)).toMatchObject([{ amount: '90.00', method: 'cheque', paidOn: '2026-12-01', chequeDate: '2026-12-01' }]);
    expect(modePayments(cheque({ postDated: true }, { chequeDate: '2027-01-01' }), '90.00', '2026-12-01', true)).toMatchObject([{ paidOn: '2026-12-01', chequeDate: '2027-01-01' }]);
  });

  it('sends a part payment, which must be more than nothing and less than the total', () => {
    const part = (amount: string) => cheque({ partPaid: true }, { amount });
    expect(modePayments(part('40.00'), '90.00', '2026-12-01', true)).toMatchObject([{ amount: '40.00' }]);
    expect(modeErrors(part('40.00'), '2026-12-01', 9000)).toEqual({});
    for (const wrong of ['', '0', 'abc', '90.00', '90.01']) expect(modeErrors(part(wrong), '2026-12-01', 9000).amount).toBeTruthy();
    // Left over from before switching back to a full payment.
    expect(modePayments(cheque({}, { amount: '40.00' }), '90.00', '2026-12-01', true)).toMatchObject([{ amount: '90.00' }]);
  });

  it('checks the post-dated and cleared dates', () => {
    expect(modeErrors(cheque({ postDated: true }), '2026-12-01', 9000).chequeDate).toBeTruthy();
    expect(modeErrors(cheque({ postDated: true }, { chequeDate: '2026-12-01' }), '2026-12-01', 9000).chequeDate).toBeTruthy();
    expect(modeErrors(cheque({ postDated: true }, { chequeDate: '2026-12-02' }), '2026-12-01', 9000)).toEqual({});
    expect(modeErrors(cheque({}, { clearedOn: '9999-01-01' }), todayIso(), 9000).clearedOn).toBeTruthy();
  });
});
