/**
 * The company's financial position, worked out one way for every page.
 *
 * Assets = Liabilities + Equity, with these effects:
 * - Capital, dues and loans bring cash in.
 * - Buying an investment turns cash into an investment. Capital itself stays
 *   the same, because the owners' claim on the company has not changed.
 * - Selling one brings its proceeds back as cash. The difference from its cost
 *   is a realised gain or loss in equity. A total loss is a sale for nothing.
 * - A change in an investment's value is an unrealised gain or loss in equity.
 * - An unpaid bill is owed now, and lowers equity as a cost.
 * - Dues owed are a receivable. Dues paid in advance are a liability.
 *
 * All amounts are in GHS.
 */
export interface LedgerRow { entry_type: string; category: string | null; amount_in_ghs: number | string | null }
export interface InvestmentRow { asset_class: string | null; invested_amount_ghs: number | string | null; current_valuation_ghs: number | string | null }
/** A position keeps only the cost of what is still held, so each sale carries its own share. */
export interface SaleRow { proceeds_ghs: number | string | null; cost_ghs: number | string | null }
export interface DuesTotals { collected_ghs?: number | string | null; outstanding_ghs?: number | string | null; credit_ghs?: number | string | null }

const sumOf = <T>(rows: T[], amount: (row: T) => number | string | null): number =>
  rows.reduce((sum, row) => sum + Number(amount(row) || 0), 0);

type LiabilityKind = 'loans' | 'payables' | 'accrued' | 'other';
type CapitalKind = 'paidIn' | 'retained' | 'shareholder' | 'other';

// Categories are typed by hand, so each entry goes to the first match and is
// counted exactly once.
export const liabilityKind = (category: string): LiabilityKind => {
  if (/accrued|interest/i.test(category)) return 'accrued';
  if (/debt|loan|borrow|notes? payable/i.test(category)) return 'loans';
  if (/payable/i.test(category)) return 'payables';
  return 'other';
};

export const capitalKind = (category: string): CapitalKind => {
  if (/shareholder/i.test(category)) return 'shareholder';
  if (/earnings/i.test(category)) return 'retained';
  if (/capital/i.test(category)) return 'paidIn';
  return 'other';
};

export function getFinancialPosition(ledgers: LedgerRow[], investments: InvestmentRow[], dues: DuesTotals | null | undefined, sales: SaleRow[]) {
  const capital: Record<CapitalKind, number> = { paidIn: 0, retained: 0, shareholder: 0, other: 0 };
  const owed: Record<LiabilityKind, number> = { loans: 0, payables: 0, accrued: 0, other: 0 };
  ledgers.forEach(row => {
    const amount = Number(row.amount_in_ghs || 0);
    if (row.entry_type === 'capital') capital[capitalKind(row.category || '')] += amount;
    if (row.entry_type === 'liabilities') owed[liabilityKind(row.category || '')] += amount;
  });

  const duesCollected = Number(dues?.collected_ghs ?? 0);
  const duesReceivable = Number(dues?.outstanding_ghs ?? 0);
  const duesInAdvance = Number(dues?.credit_ghs ?? 0);
  const invested = sumOf(investments, row => row.invested_amount_ghs);
  const investmentsValue = sumOf(investments, row => row.current_valuation_ghs);

  const totalCapital = capital.paidIn + capital.retained + capital.shareholder + capital.other;
  const saleProceeds = sumOf(sales, row => row.proceeds_ghs);
  const costOfSales = sumOf(sales, row => row.cost_ghs);
  const realisedGain = saleProceeds - costOfSales;
  const cashBalance = totalCapital + duesCollected + owed.loans - invested + realisedGain;
  // Spending more than was recorded is an overdraft, which is owed, not a
  // negative asset.
  const cash = Math.max(0, cashBalance);
  const overdraft = Math.max(0, -cashBalance);

  const unpaidCosts = owed.payables + owed.accrued + owed.other;
  const memberDues = duesCollected + duesReceivable - duesInAdvance;
  const unrealisedGain = investmentsValue - invested;

  const totalAssets = cash + duesReceivable + investmentsValue;
  const totalLiabilities = owed.loans + unpaidCosts + duesInAdvance + overdraft;
  const totalEquity = totalCapital + memberDues + unrealisedGain + realisedGain - unpaidCosts;

  return {
    cash, overdraft, spentOnInvestments: invested + costOfSales, saleProceeds, duesCollected, duesReceivable, duesInAdvance, investmentsValue,
    capital, totalCapital, owed, unpaidCosts, memberDues, unrealisedGain, realisedGain,
    totalAssets, totalLiabilities, totalEquity,
  };
}

export type FinancialPosition = ReturnType<typeof getFinancialPosition>;
