import { useSyncExternalStore } from 'react';
import { supabase } from '../supabaseClient';

export type CurrencyCode = 'GHS' | 'USD' | 'EUR' | 'GBP';

export const CURRENCY_SYMBOLS: Record<CurrencyCode, string> = {
  GHS: 'GH₵',
  USD: '$',
  EUR: '€',
  GBP: '£',
};

export const CURRENCY_LIST: CurrencyCode[] = ['GHS', 'USD', 'EUR', 'GBP'];

/** What every page opens in. The records themselves are kept in cedis. */
export const DEFAULT_CURRENCY: CurrencyCode = 'GHS';

/** Where the figures on screen currently come from. */
export type RateSource = 'server' | 'browser' | 'fallback';

export interface RatesSnapshot {
  /** How many GHS one unit of each currency is worth. */
  rates: Record<CurrencyCode, number>;
  /** When the provider last updated these rates (ISO), if known. */
  fetchedAt: string | null;
  source: RateSource;
}

/** Credit line required by the free exchange-rate endpoint's terms. */
export const RATES_ATTRIBUTION_URL = 'https://www.exchangerate-api.com';

/**
 * Emergency fallback only. Used when neither the server cache nor the
 * browser fetch produced rates. Whenever these are on screen,
 * isUsingFallbackRates() is true and the UI says so.
 */
const FALLBACK_RATES: Record<CurrencyCode, number> = {
  GHS: 1.0,
  USD: 15.10,
  EUR: 16.35,
  GBP: 19.20,
};

// ---------------------------------------------------------------------
// How rates are obtained, in order of preference:
//   1. The shared server cache (public.exchange_rates), refreshed daily
//      by the refresh-exchange-rates Edge Function.
//   2. A direct browser fetch, only when the cache is missing, still the
//      'seed' placeholder, or older than STALE_AFTER_MS.
//   3. The hard-coded fallback above, with a visible warning.
// ---------------------------------------------------------------------
const PROVIDER_URL = 'https://open.er-api.com/v6/latest/USD';
const STALE_AFTER_MS = 36 * 60 * 60 * 1000;          // daily source + slack
const BROWSER_MIN_INTERVAL_MS = 60 * 60 * 1000;      // provider asks for <= 1 request/hour
const RATE_LIMIT_BACKOFF_MS = 20 * 60 * 1000;        // provider's 429 penalty window
const FAILURE_BACKOFF_MS = 6 * 60 * 60 * 1000;       // e.g. CORS blocked or provider down
const REFRESH_INTERVAL_MS = 60 * 60 * 1000;
const FOCUS_REFRESH_MIN_GAP_MS = 10 * 60 * 1000;
const FETCH_TIMEOUT_MS = 8000;
const BROWSER_CACHE_KEY = 'quadra_fx_browser_cache_v1';

// ---------------------------------------------------------------------
// Shared store. Rates used to live in plain module variables, so a
// late-arriving load never re-rendered anything already on screen. Now
// every change notifies subscribers (see useExchangeRates).
// ---------------------------------------------------------------------
let snapshot: RatesSnapshot = {
  rates: { ...FALLBACK_RATES },
  fetchedAt: null,
  source: 'fallback',
};
const listeners = new Set<() => void>();

function setSnapshot(next: RatesSnapshot) {
  snapshot = next;
  listeners.forEach((listener) => listener());
}

export function subscribeToRates(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function getRatesSnapshot(): RatesSnapshot {
  return snapshot;
}

/** Subscribe a component to rate changes. Call once near the top of the tree. */
export function useExchangeRates(): RatesSnapshot {
  return useSyncExternalStore(subscribeToRates, getRatesSnapshot, getRatesSnapshot);
}

// ---------------------------------------------------------------------
// Parsing and normalising
// ---------------------------------------------------------------------
function parseRates(raw: unknown): Record<CurrencyCode, number> | null {
  if (!raw || typeof raw !== 'object') return null;
  const incoming = raw as Record<string, unknown>;
  const out = {} as Record<CurrencyCode, number>;
  for (const code of CURRENCY_LIST) {
    const value = incoming[code];
    // A partial payload would silently mis-convert the missing currency.
    if (typeof value !== 'number' || !(value > 0)) return null;
    out[code] = value;
  }
  return out;
}

/** Converts "units of X per USD" into this app's "GHS per unit of X". */
function normalizeFromUsd(usd: Record<string, number>): Record<CurrencyCode, number> | null {
  const ghsPerUsd = usd.GHS;
  if (!ghsPerUsd || ghsPerUsd <= 0) return null;

  const out = { GHS: 1.0 } as Record<CurrencyCode, number>;
  for (const code of CURRENCY_LIST) {
    if (code === 'GHS') continue;
    const perUsd = usd[code];
    if (!perUsd || perUsd <= 0) return null;
    const value = ghsPerUsd / perUsd;
    // Same sanity bound as the server function: refuse garbage.
    if (value < 1 || value > 1000) return null;
    out[code] = value;
  }
  return out;
}

function ageMs(iso: string | null): number {
  if (!iso) return Number.POSITIVE_INFINITY;
  const t = Date.parse(iso);
  return Number.isNaN(t) ? Number.POSITIVE_INFINITY : Date.now() - t;
}

// ---------------------------------------------------------------------
// Browser fetch (layer 2)
// ---------------------------------------------------------------------
interface BrowserCacheEntry {
  rates: Record<CurrencyCode, number>;
  fetchedAt: string;   // provider's own update time
  savedAt: number;     // when this browser stored it
}

let browserBlockedUntil = 0;

function readBrowserCache(): BrowserCacheEntry | null {
  try {
    const raw = window.localStorage.getItem(BROWSER_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<BrowserCacheEntry>;
    const rates = parseRates(parsed.rates);
    if (!rates || typeof parsed.fetchedAt !== 'string' || typeof parsed.savedAt !== 'number') return null;
    return { rates, fetchedAt: parsed.fetchedAt, savedAt: parsed.savedAt };
  } catch {
    return null;
  }
}

function writeBrowserCache(entry: BrowserCacheEntry) {
  try {
    window.localStorage.setItem(BROWSER_CACHE_KEY, JSON.stringify(entry));
  } catch {
    // Storage can be unavailable (private mode, quota). Harmless.
  }
}

async function fetchRatesFromBrowser(): Promise<{ rates: Record<CurrencyCode, number>; fetchedAt: string } | null> {
  const cached = readBrowserCache();
  const cachedResult = cached ? { rates: cached.rates, fetchedAt: cached.fetchedAt } : null;

  // A recent result from an earlier page load: reuse it, don't hit the provider again.
  if (cached && Date.now() - cached.savedAt < BROWSER_MIN_INTERVAL_MS) return cachedResult;
  if (Date.now() < browserBlockedUntil) return cachedResult;

  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

  try {
    const res = await fetch(PROVIDER_URL, { signal: controller.signal });

    if (res.status === 429) {
      browserBlockedUntil = Date.now() + RATE_LIMIT_BACKOFF_MS;
      return cachedResult;
    }
    if (!res.ok) throw new Error(`FX provider returned ${res.status}`);

    const payload = await res.json();
    if (payload?.result !== 'success' || !payload.rates) throw new Error('FX provider returned an unsuccessful payload.');

    const rates = normalizeFromUsd(payload.rates as Record<string, number>);
    if (!rates) throw new Error('FX provider returned unusable rates.');

    const fetchedAt = typeof payload.time_last_update_unix === 'number'
      ? new Date(payload.time_last_update_unix * 1000).toISOString()
      : new Date().toISOString();

    writeBrowserCache({ rates, fetchedAt, savedAt: Date.now() });
    return { rates, fetchedAt };
  } catch (err) {
    // Includes CORS blocks and timeouts. Back off so a broken provider
    // isn't retried on every refresh.
    browserBlockedUntil = Date.now() + FAILURE_BACKOFF_MS;
    console.error('Browser exchange-rate fetch failed:', err);
    return cachedResult;
  } finally {
    window.clearTimeout(timer);
  }
}

// ---------------------------------------------------------------------
// Loading and background refresh
// ---------------------------------------------------------------------
let inFlight: Promise<void> | null = null;
let lastLoadAt = 0;

/**
 * Loads rates using the layered strategy above. Never throws: a total
 * failure just leaves whatever is already on screen in place.
 */
export async function loadExchangeRates(): Promise<void> {
  lastLoadAt = Date.now();

  let server: { rates: Record<CurrencyCode, number>; fetchedAt: string | null; isSeed: boolean } | null = null;
  try {
    const { data, error } = await supabase
      .from('exchange_rates')
      .select('rates, fetched_at, source')
      .eq('id', true)
      .single();

    if (!error && data) {
      const rates = parseRates(data.rates);
      if (rates) server = { rates, fetchedAt: data.fetched_at, isSeed: data.source === 'seed' };
    }
  } catch (err) {
    console.error('Exchange rate cache read failed:', err);
  }

  // Layer 1: a fresh, genuine server cache.
  if (server && !server.isSeed && ageMs(server.fetchedAt) < STALE_AFTER_MS) {
    setSnapshot({ rates: server.rates, fetchedAt: server.fetchedAt, source: 'server' });
    return;
  }

  // Layer 2: cache missing, placeholder, or stale. Try the browser fetch.
  const browser = await fetchRatesFromBrowser();
  if (browser && (!server || server.isSeed || ageMs(browser.fetchedAt) < ageMs(server.fetchedAt))) {
    setSnapshot({ rates: browser.rates, fetchedAt: browser.fetchedAt, source: 'browser' });
    return;
  }

  // Layer 3: use what the server had, even if stale, and label it honestly.
  if (server) {
    setSnapshot(
      server.isSeed
        ? { rates: server.rates, fetchedAt: null, source: 'fallback' }
        : { rates: server.rates, fetchedAt: server.fetchedAt, source: 'server' },
    );
  }
  // No server row and no browser result: the existing snapshot stays.
}

/** Coalesces overlapping calls into one. */
export function refreshRates(): Promise<void> {
  if (!inFlight) {
    inFlight = loadExchangeRates().finally(() => { inFlight = null; });
  }
  return inFlight;
}

/**
 * Keeps rates fresh while the app is open: hourly, and when the tab
 * becomes visible again (throttled). Returns a stop function.
 */
export function startRateRefresh(): () => void {
  const onInterval = () => {
    if (document.visibilityState === 'visible') void refreshRates();
  };
  const onVisibility = () => {
    if (document.visibilityState === 'visible' && Date.now() - lastLoadAt > FOCUS_REFRESH_MIN_GAP_MS) {
      void refreshRates();
    }
  };

  const intervalId = window.setInterval(onInterval, REFRESH_INTERVAL_MS);
  document.addEventListener('visibilitychange', onVisibility);
  return () => {
    window.clearInterval(intervalId);
    document.removeEventListener('visibilitychange', onVisibility);
  };
}

// ---------------------------------------------------------------------
// Readers (unchanged names, so existing components keep working)
// ---------------------------------------------------------------------

/** Current rate for one currency: how many GHS one unit is worth. */
export function getRate(currency: CurrencyCode): number {
  return snapshot.rates[currency] ?? FALLBACK_RATES[currency];
}

export function getAllRates(): Record<CurrencyCode, number> {
  return { ...snapshot.rates };
}

export function getRatesFetchedAt(): string | null {
  return snapshot.fetchedAt;
}

export function getRatesSource(): RateSource {
  return snapshot.source;
}

/** True when displayed conversions are NOT based on real fetched data. */
export function isUsingFallbackRates(): boolean {
  return snapshot.source === 'fallback';
}

/** True when real rates are on screen but older than expected. */
export function areRatesStale(): boolean {
  return snapshot.source !== 'fallback' && ageMs(snapshot.fetchedAt) > STALE_AFTER_MS;
}

/**
 * Converts a GHS base amount into the active display currency.
 *
 * Display-time conversion: the stored amount_in_ghs is never recomputed.
 * Historical records keep the GHS value they were created with, and each
 * also stores the fx_rate_used that produced it, so the original entry
 * can always be reconstructed exactly.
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
