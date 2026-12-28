import { useEffect, useState } from 'react';
import { supabase } from '../supabaseClient';
import { type CurrencyCode } from '../lib/currency';
import CurrencySwitcher from './CurrencySwitcher';

interface MemberOverviewProps {
  isDarkMode: boolean;
  activeCurrency: CurrencyCode;
  setActiveCurrency: (curr: CurrencyCode) => void;
  formatGlobalValue: (ghsAmount: number) => string;
  onNavigateToDues: () => void;
}

interface Payment { id: string; amount_paid_ghs: number; created_at: string }

interface Figures { groupTotal: number; paid: number; owed: number; payments: Payment[] }

/**
 * What a General Member sees on the Dashboard: their own dues, and the one
 * group figure that is already on the public page. Everything else about the
 * group's money is for staff tiers, and the database enforces that.
 */
export default function MemberOverview({ isDarkMode, activeCurrency, setActiveCurrency, formatGlobalValue, onNavigateToDues }: MemberOverviewProps) {
  const [figures, setFigures] = useState<Figures | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const load = async () => {
      try {
        const [totalRes, summaryRes, paymentsRes] = await Promise.all([
          supabase.rpc('get_public_total_assets'),
          supabase.rpc('get_member_dues_summary'),
          supabase.from('member_dues_ledgers').select('id, amount_paid_ghs, created_at').order('created_at', { ascending: false }).limit(4),
        ]);
        const loadError = totalRes.error || summaryRes.error || paymentsRes.error;
        if (loadError) throw loadError;

        const own = summaryRes.data?.[0];
        setFigures({
          groupTotal: Number(totalRes.data ?? 0),
          paid: Number(own?.amount_paid_ghs ?? 0),
          owed: Number(own?.outstanding_ghs ?? 0),
          payments: paymentsRes.data ?? [],
        });
      } catch (err) {
        console.error('Failed loading the member overview:', err);
      } finally {
        setLoading(false);
      }
    };
    void load();
  }, []);

  // After a failed load the figures are unknown, not zero.
  const showValue = (ghs?: number) => (ghs === undefined ? '—' : formatGlobalValue(ghs));

  const cards = [
    { label: 'Dues you have paid', ghs: figures?.paid },
    { label: 'Dues you owe', ghs: figures?.owed },
    { label: 'Group total assets', ghs: figures?.groupTotal },
  ];

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <h2 className="text-2xl font-bold tracking-tight">Overview</h2>
        <CurrencySwitcher isDarkMode={isDarkMode} value={activeCurrency} onChange={setActiveCurrency} className="self-start sm:self-center" />
      </div>

      {!loading && !figures && (
        <p role="alert" className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/30 text-sm font-medium text-amber-500">
          Your figures could not be loaded, so they are not shown. Check your connection and refresh the page.
        </p>
      )}

      {loading ? (
        <div role="status" aria-label="Loading your figures" className="grid sm:grid-cols-3 gap-5 animate-pulse">
          {cards.map(card => <div key={card.label} className="h-32 rounded-2xl bg-raised" />)}
          <div className="sm:col-span-3 h-64 rounded-2xl bg-raised" />
        </div>
      ) : (
        <div className="grid sm:grid-cols-3 gap-5">
          {cards.map(card => (
            <section key={card.label} className="min-w-0 p-6 rounded-2xl bg-surface border border-line">
              <h3 className="text-sm font-medium font-sans text-soft">{card.label}</h3>
              <p className="font-display text-2xl font-bold tracking-tight mt-2 wrap-break-word">{showValue(card.ghs)}</p>
            </section>
          ))}

          <section className="sm:col-span-3 min-w-0 p-6 rounded-2xl bg-surface border border-line">
            <h3 className="text-base font-bold">Your recent payments</h3>
            {!figures?.payments.length ? (
              <p className="text-sm text-soft mt-4">{figures ? 'No dues payments recorded yet.' : 'Could not load your payments.'}</p>
            ) : (
              <ul className="mt-2 divide-y divide-line">
                {figures.payments.map(payment => (
                  <li key={payment.id} className="flex items-center justify-between gap-4 py-3.5">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold">Dues payment</p>
                      <p className="text-xs text-soft">{new Date(payment.created_at).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}</p>
                    </div>
                    <p className="text-sm font-bold tabular shrink-0 text-emerald-400">+{formatGlobalValue(Number(payment.amount_paid_ghs))}</p>
                  </li>
                ))}
              </ul>
            )}
            <button type="button" onClick={onNavigateToDues} className="mt-6 text-sm font-semibold text-sky-400 hover:underline cursor-pointer">See all your dues</button>
          </section>
        </div>
      )}
    </div>
  );
}
