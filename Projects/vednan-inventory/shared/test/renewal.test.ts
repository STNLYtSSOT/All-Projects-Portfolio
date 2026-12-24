/** When the web address reminder shows, and when an email is due. */
import { describe, expect, it } from 'vitest';
import { expiryDateProblem, renewalEmailDue, renewalStage } from '../src/index.ts';

const EXP = '2027-12-24';

describe('web address renewal', () => {
  it.each([
    ['2027-10-24', 'none', null],
    ['2027-10-25', 'soon', 60],
    ['2027-11-23', 'soon', 60],
    ['2027-11-24', 'soon', 30],
    ['2027-12-09', 'soon', 30],
    ['2027-12-10', 'urgent', 14],
    ['2027-12-17', 'urgent', 7],
    ['2027-12-21', 'urgent', 3],
    ['2027-12-23', 'urgent', 1],
    ['2027-12-24', 'urgent', 1],
    ['2027-12-25', 'expired', null],
  ])('on %s: %s, email %s', (today, stage, email) => {
    expect([renewalStage(EXP, today), renewalEmailDue(EXP, today)]).toEqual([stage, email]);
  });

  it('refuses dates that cannot be right', () => {
    expect(expiryDateProblem('2028-12-24', EXP)).toBeNull();
    expect(expiryDateProblem('2037-12-24', EXP)).toBeNull();
    expect(expiryDateProblem('2072-12-24', EXP)).toContain('10 years');
    expect(expiryDateProblem('2027-12-23', EXP)).toContain('passed');
  });
});
