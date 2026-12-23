/** What the Receive stock form sends: services as totals, and payments from the chosen mode. */
import { describe, expect, it } from 'vitest';
import { blankLine, lineRequest, serviceLine } from '../src/components/forms/InvoiceLine.tsx';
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

describe('mode of payment', () => {
  it('needs a choice, and saves nothing as paid when it is not', () => {
    expect(modeErrors(modeDefaults(), '2026-12-01').mode).toBeTruthy();
    expect(modeErrors({ ...modeDefaults(), mode: 'unpaid' }, '2026-12-01')).toEqual({});
    expect(modePayments({ ...modeDefaults(), mode: 'unpaid' }, '90.00', '2026-12-01', true)).toEqual([]);
  });

  it('pays the total on the invoice date, and dates a cheque the same unless post-dated', () => {
    expect(modePayments(cheque({}, { chequeDate: '2027-01-01' }), '90.00', '2026-12-01', true)).toMatchObject([{ amount: '90.00', method: 'cheque', paidOn: '2026-12-01', chequeDate: '2026-12-01' }]);
    expect(modePayments(cheque({ postDated: true }, { chequeDate: '2027-01-01' }), '90.00', '2026-12-01', true)).toMatchObject([{ paidOn: '2026-12-01', chequeDate: '2027-01-01' }]);
  });

  it('checks the post-dated and cleared dates', () => {
    expect(modeErrors(cheque({ postDated: true }), '2026-12-01').chequeDate).toBeTruthy();
    expect(modeErrors(cheque({ postDated: true }, { chequeDate: '2026-12-01' }), '2026-12-01').chequeDate).toBeTruthy();
    expect(modeErrors(cheque({ postDated: true }, { chequeDate: '2026-12-02' }), '2026-12-01')).toEqual({});
    expect(modeErrors(cheque({}, { clearedOn: '9999-01-01' }), todayIso()).clearedOn).toBeTruthy();
  });
});
