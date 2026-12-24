import type { QueryClient } from '@tanstack/react-query';

const MONEY = ['invoice', 'invoices', 'payments', 'cheques', 'dashboard', 'suppliers', 'supplier'];

/** Reload everything a payment shows up in. */
export function refreshMoney(qc: QueryClient) {
  for (const k of MONEY) void qc.invalidateQueries({ queryKey: [k] });
}

/** Reload everything an entry shows up in, its stock included. */
export function refreshEntries(qc: QueryClient) {
  refreshMoney(qc);
  for (const k of ['products', 'product', 'alerts']) void qc.invalidateQueries({ queryKey: [k] });
}
