export type CurrencyCode = 'GHS' | 'USD' | 'EUR' | 'GBP';

export const EXCHANGE_RATES: Record<CurrencyCode, number> = {
  GHS: 1.0,
  USD: 15.10,
  EUR: 16.35,
  GBP: 19.20,
};

export const CURRENCY_SYMBOLS: Record<CurrencyCode, string> = {
  GHS: 'GH₵',
  USD: '$',
  EUR: '€',
  GBP: '£',
};

export const CURRENCY_LIST: CurrencyCode[] = ['GHS', 'USD', 'EUR', 'GBP'];

/**
 * Converts a GHS base amount into the active currency and formats it
 * with the correct symbol. Replaces the identical formatCurrency /
 * formatCurrencyValue / formatGlobalValue functions previously
 * duplicated in DashboardLayout, InterestCalculatorView,
 * InvestmentPortfolioView, MemberDuesView, StatsView, and
 * BalanceSheetView.
 */
export function formatCurrency(
  ghsAmount: number,
  currency: CurrencyCode,
  options: { minimumFractionDigits?: number; maximumFractionDigits?: number } = {}
): string {
  const converted = ghsAmount / EXCHANGE_RATES[currency];
  const { minimumFractionDigits = 2, maximumFractionDigits = 2 } = options;
  return `${CURRENCY_SYMBOLS[currency]}${converted.toLocaleString(undefined, {
    minimumFractionDigits,
    maximumFractionDigits,
  })}`;
}
