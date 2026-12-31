import { type CurrencyCode } from './currency';

export const ASSET_CLASSES = ['Equities', 'Fixed Income', 'Real Estate', 'Forex', 'Cash Reserve'] as const;
export type AssetClass = typeof ASSET_CLASSES[number];

/** What is still held. A sold part moves its share of the cost to a Sale. */
export interface Position {
  id: string;
  vehicle_name: string;
  asset_class: AssetClass;
  invested_base_currency: CurrencyCode;
  input_invested_amount: number;
  input_current_valuation: number;
  invested_amount_ghs: number;
  current_valuation_ghs: number;
  fx_rate_used?: number | null;
  units?: number | null;
  purchased_on?: string | null;
  closed_on?: string | null;
  created_at: string;
  valued_at?: string | null;
  /** Ghana Stock Exchange code. Set when the price updates by itself. */
  ticker?: string | null;
  unit_price?: number | null;
  price_date?: string | null;
  price_source?: string | null;
}

export interface Sale {
  id: string;
  investment_id: string;
  sold_on: string;
  units: number | null;
  proceeds_ghs: number;
  cost_ghs: number;
  note: string;
  created_at: string;
}

/** Today on the reader's own calendar, as "YYYY-MM-DD" for a date input. */
export const todayKey = (now = new Date()): string =>
  [now.getFullYear(), now.getMonth() + 1, now.getDate()].map(part => String(part).padStart(2, '0')).join('-');

/** The names the Stats page gives each asset class. */
export const CLASS_LABELS: Record<string, string> = {
  'Equities': 'Growth Equities',
  'Fixed Income': 'Treasury Bonds',
  'Real Estate': 'Real Estate / REITs',
  'Forex': 'Forex',
  'Cash Reserve': 'Cash Liquidity',
};
