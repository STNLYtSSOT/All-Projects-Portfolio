/**
 * Day 1 placeholder: proves the theme and the mock API work end to end.
 * Day 2 replaces this with the landing page, sign-in and app shell.
 */
import { useEffect, useState } from 'react';
import { formatGHS, type DashboardSummary } from '@vednan/shared';

const API = import.meta.env.VITE_API_URL ?? '/api/v1';
/** Demo manager account from the mock data (src/mocks/seed.ts). */
const DEMO = { username: 'kwame', password: 'Vednan-Demo-2026', totp: '123456' };

export function App() {
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      const login = await fetch(`${API}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ method: 'password', ...DEMO }),
      });
      if (!login.ok) throw new Error(`Sign-in failed (${login.status})`);
      const res = await fetch(`${API}/dashboard/summary`);
      if (!res.ok) throw new Error(`Dashboard failed (${res.status})`);
      setSummary((await res.json()) as DashboardSummary);
    })().catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)));
  }, []);

  return (
    <main className="mx-auto max-w-5xl p-8">
      <span className="badge badge-outline font-mono text-xs tracking-widest uppercase">Day 1 · contract + mocks</span>
      <h1 className="mt-4 text-5xl font-semibold">
        Vednan inventory <span className="font-serif font-normal italic">is wired up</span>
      </h1>
      <p className="text-muted mt-3">Data below comes from the mock API, validated against the shared contract.</p>
      {error && <div className="alert alert-error mt-6">{error}</div>}
      {!summary && !error && <span className="loading loading-dots mt-6" />}
      {summary && (
        <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[
            ['Stock value', formatGHS(summary.kpis.stockValue)],
            ['Below reorder', String(summary.kpis.itemsBelowReorder)],
            ['Expiring in 30 days', String(summary.kpis.expiringIn30Days)],
            ['Pending cheques', `${summary.kpis.pendingCheques.count} · ${formatGHS(summary.kpis.pendingCheques.amount)}`],
          ].map(([label, value]) => (
            <div key={label} className="card border-base-300 bg-base-200 border">
              <div className="card-body p-5">
                <p className="text-muted font-mono text-xs tracking-wider uppercase">{label}</p>
                <p className="font-display text-2xl font-semibold">{value}</p>
              </div>
            </div>
          ))}
        </div>
      )}
    </main>
  );
}
