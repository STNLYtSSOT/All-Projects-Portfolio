import { supabase } from '../supabaseClient';

export type CurrencyCode = 'GHS' | 'USD' | 'EUR' | 'GBP';

export const CURRENCY_SYMBOLS: Record<CurrencyCode, string> = {
  GHS: 'GH₵',
  USD: '$',
  EUR: '€',
  GBP: '£',
};

export const CURRENCY_LIST: CurrencyCode[] = ['GHS', 'USD', 'EUR', 'GBP'];

/**
 * Emergency fallback only — NOT the normal source of rates.
 *
 * These were the values previously hardcoded throughout the app. They
 * survive solely so the application still renders if the rate cache is
 * unreachable (network failure, RLS issue, or a brand-new database
 * where the seed row hasn't been inserted yet). Showing slightly stale
 * figures with a visible warning is strictly better than a financial
 * dashboard rendering blanks or zeroes.
 *
 * Whenever these are in use, isUsingFallbackRates() returns true and
 * the UI surfaces that state rather than hiding it.
 */
const FALLBACK_RATES: Record<CurrencyCode, number> = {
  GHS: 1.0,
  USD: 15.10,
  EUR: 16.35,
  GBP: 19.20,
};

let activeRates: Record<CurrencyCode, number> = { ...FALLBACK_RATES };
let ratesFetchedAt: string | null = null;
let usingFallback = true;

/**
 * Loads the server-cached rates (populated daily by the
 * refresh-exchange-rates Edge Function). Called once at app startup.
 * Never throws — a failure just leaves the fallback in place.
 */
export async function loadExchangeRates(): Promise<void> {
  try {
    const { data, error } = await supabase
      .from('exchange_rates')
      .select('rates, fetched_at, source')
      .eq('id', true)
      .single();

    if (error || !data?.rates) return;

    const incoming = data.rates as Record<string, number>;
    // Only accept a complete, positive set — a partial payload would
    // silently mis-convert whichever currency was missing.
    const isComplete = CURRENCY_LIST.every(c => typeof incoming[c] === 'number' && incoming[c] > 0);
    if (!isComplete) return;

    activeRates = {
      GHS: incoming.GHS,
      USD: incoming.USD,
      EUR: incoming.EUR,
      GBP: incoming.GBP,
    };
    ratesFetchedAt = data.fetched_at;
    usingFallback = data.source === 'seed';
  } catch (err) {
    console.error('Exchange rate load failed; using fallback rates:', err);
  }
}

/** Current rate for one currency: how many GHS one unit is worth. */
export function getRate(currency: CurrencyCode): number {
  return activeRates[currency] ?? FALLBACK_RATES[currency];
}

export function getAllRates(): Record<CurrencyCode, number> {
  return { ...activeRates };
}

export function getRatesFetchedAt(): string | null {
  return ratesFetchedAt;
}

/** True when displayed conversions are NOT based on live fetched data. */
export function isUsingFallbackRates(): boolean {
  return usingFallback;
}

/**
 * Converts a GHS base amount into the active display currency.
 *
 * Note this is display-time conversion (Option B): the stored
 * amount_in_ghs is never recomputed. Historical records keep the GHS
 * value they were created with, and each also stores the fx_rate_used
 * that produced it (Option A) so the original entry can always be
 * reconstructed exactly.
 */
export function formatCurrency(
  ghsAmount: number,
  currency: CurrencyCode,
  options: { minimumFractionDigits?: number; maximumFractionDigits?: number } = {}
): string {
  const converted = ghsAmount / getRate(currency);
  const { minimumFractionDigits = 2, maximumFractionDigits = 2 } = options;
  return `${CURRENCY_SYMBOLS[currency]}${converted.toLocaleString(undefined, {
    minimumFractionDigits,
    maximumFractionDigits,
  })}`;
}
