import { useEffect, useState, type ReactNode } from 'react';
import { supabase } from '../supabaseClient';
import { formatDateKey } from '../lib/dues';
import { liabilityKind, type FinancialPosition } from '../lib/financialPosition';
import { CLASS_LABELS, type Position, type Sale } from '../lib/investments';

/** What each Stats card shows once enlarged. All amounts come in as GHS. */
type Show = (ghs: number) => string;

const LIABILITY_LABELS = { loans: 'Loans', payables: 'Unpaid bills', accrued: 'Interest and accrued costs', other: 'Other liabilities' };
const CLASS_FILLS: Record<string, string> = { 'Equities': 'bg-indigo-500', 'Fixed Income': 'bg-cyan-600', 'Real Estate': 'bg-amber-600', 'Forex': 'bg-rose-500', 'Cash Reserve': 'bg-slate-400' };

const sharePct = (part: number, whole: number) => (whole > 0 ? (part / whole) * 100 : 0);
const signedPct = (value: number) => `${value > 0 ? '+' : ''}${value.toFixed(1)}%`;
const signed = (ghs: number, show: Show) => `${ghs > 0 ? '+' : ghs < 0 ? '-' : ''}${show(Math.abs(ghs))}`;
const resultColour = (ghs: number) => (ghs > 0 ? 'text-emerald-500' : ghs < 0 ? 'text-rose-500' : 'text-soft');

function Headline({ value, children }: { value: string; children: ReactNode }) {
  return (
    <div>
      <p className="font-display text-4xl sm:text-5xl font-extrabold tracking-tight wrap-break-word">{value}</p>
      <p className="mt-2 text-sm text-soft">{children}</p>
    </div>
  );
}

function Panel({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return (
    <section className="min-w-0 p-5 rounded-xl bg-raised">
      <h4 className="text-sm font-bold">{title}</h4>
      {note && <p className="mt-0.5 text-2xs text-soft">{note}</p>}
      <div className="mt-3">{children}</div>
    </section>
  );
}

function Tiles({ items }: { items: { label: string; value: string; colour?: string }[] }) {
  return (
    <dl className="grid grid-cols-2 lg:grid-cols-4 gap-3">
      {items.map(item => (
        <div key={item.label} className="min-w-0 p-4 rounded-xl bg-raised">
          <dt className="text-2xs text-soft">{item.label}</dt>
          <dd className={`mt-1 text-lg font-bold tabular wrap-break-word ${item.colour ?? ''}`}>{item.value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Lines that add up to a total. */
function Sum({ lines, total }: { lines: { label: string; text: string }[]; total: { label: string; text: string } }) {
  return (
    <dl className="text-sm">
      {lines.map(line => (
        <div key={line.label} className="flex justify-between gap-4 py-2">
          <dt className="text-soft">{line.label}</dt>
          <dd className="font-semibold tabular whitespace-nowrap">{line.text}</dd>
        </div>
      ))}
      <div className="flex justify-between gap-4 pt-3 mt-1 border-t border-line font-bold">
        <dt>{total.label}</dt>
        <dd className="tabular whitespace-nowrap">{total.text}</dd>
      </div>
    </dl>
  );
}

function Bar({ pct, fill }: { pct: number; fill: string }) {
  return <div className="h-2 rounded-full bg-line overflow-hidden"><div style={{ width: `${Math.max(0, Math.min(100, pct))}%` }} className={`h-full rounded-full ${fill}`} /></div>;
}

const owedLines = (position: FinancialPosition) => [
  ...(['loans', 'payables', 'accrued', 'other'] as const).map(kind => ({ label: LIABILITY_LABELS[kind], ghs: position.owed[kind] })),
  { label: 'Dues paid in advance', ghs: position.duesInAdvance },
  { label: 'Spent beyond recorded cash', ghs: position.overdraft },
].filter(line => line.ghs !== 0);

export function NetPositionDetails({ position, show }: { position: FinancialPosition; show: Show }) {
  const held = [
    { label: 'Cash', ghs: position.cash, fill: 'bg-indigo-500' },
    { label: 'Investments', ghs: position.investmentsValue, fill: 'bg-cyan-500' },
    { label: 'Dues owed by members', ghs: position.duesReceivable, fill: 'bg-slate-400' },
  ];
  // The same figure from the other side: where the money came from.
  const sources = [
    { label: 'Capital put in', ghs: position.totalCapital },
    { label: 'Dues collected', ghs: position.duesCollected },
    { label: 'Dues still owed by members', ghs: position.duesReceivable },
    { label: 'Dues paid in advance', ghs: -position.duesInAdvance },
    { label: 'Result of sales and losses', ghs: position.realisedGain },
    { label: 'Change in value of investments held', ghs: position.unrealisedGain },
    { label: 'Unpaid costs', ghs: -position.unpaidCosts },
  ].filter(line => line.ghs !== 0);

  return (
    <div className="space-y-6">
      <Headline value={show(position.totalAssets - position.totalLiabilities)}>
        {show(position.totalAssets)} held, minus {show(position.totalLiabilities)} owed.
      </Headline>
      {position.totalAssets > 0 && (
        <div>
          <div className="flex gap-1 h-3" aria-hidden="true">
            {held.filter(part => part.ghs > 0).map(part => <div key={part.label} style={{ width: `${sharePct(part.ghs, position.totalAssets)}%` }} className={`rounded-full ${part.fill}`} />)}
          </div>
          <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-xs">
            {held.map(part => (
              <li key={part.label} className="flex items-center gap-2"><span className={`w-2.5 h-2.5 rounded-xs ${part.fill}`} />{part.label} <span className="font-semibold">{Math.round(sharePct(part.ghs, position.totalAssets))}%</span></li>
            ))}
          </ul>
        </div>
      )}
      <div className="grid lg:grid-cols-2 gap-4">
        <Panel title="What it is made of">
          <Sum
            lines={[
              ...held.map(part => ({ label: part.label, text: show(part.ghs) })),
              ...owedLines(position).map(line => ({ label: `Owed: ${line.label.toLowerCase()}`, text: signed(-line.ghs, show) })),
              ...(position.totalLiabilities === 0 ? [{ label: 'Liabilities', text: show(0) }] : []),
            ]}
            total={{ label: 'Net position', text: show(position.totalAssets - position.totalLiabilities) }}
          />
        </Panel>
        <Panel title="Where it came from">
          <Sum lines={sources.map(line => ({ label: line.label, text: signed(line.ghs, show) }))} total={{ label: 'Net position', text: show(position.totalEquity) }} />
        </Panel>
      </div>
    </div>
  );
}

export interface LiabilityEntry { id: string; description: string | null; category: string | null; amount_in_ghs: number; created_at: string }

const LISTED_LIABILITIES = 6;

export function LiabilityDetails({ position, entries, show }: { position: FinancialPosition; entries: LiabilityEntry[]; show: Show }) {
  const { totalAssets, totalLiabilities } = position;
  const lines = owedLines(position);
  const largest = Math.max(totalAssets, totalLiabilities, 1);
  const biggestFirst = [...entries].sort((a, b) => Number(b.amount_in_ghs) - Number(a.amount_in_ghs));

  return (
    <div className="space-y-6">
      <Headline value={totalAssets > 0 ? `${Math.round(sharePct(totalLiabilities, totalAssets))}%` : '—'}>
        {totalAssets <= 0 ? 'No assets recorded yet.'
          : totalLiabilities === 0 ? 'The company owes nothing right now, so everything it holds is its own.'
          : `${show(totalLiabilities)} is owed against ${show(totalAssets)} held.`}
      </Headline>
      <Panel title="Held against owed" note="Bars are drawn to the same scale.">
        <div className="space-y-4">
          {[{ label: 'Assets', ghs: totalAssets, fill: 'bg-indigo-500' }, { label: 'Liabilities', ghs: totalLiabilities, fill: 'bg-rose-500' }].map(row => (
            <div key={row.label} className="space-y-1.5">
              <div className="flex justify-between gap-4 text-sm"><span className="text-soft">{row.label}</span><span className="font-semibold tabular">{show(row.ghs)}</span></div>
              <Bar pct={sharePct(row.ghs, largest)} fill={row.fill} />
            </div>
          ))}
        </div>
      </Panel>
      {totalLiabilities > 0 && (
        <div className="grid lg:grid-cols-2 gap-4">
          <Panel title="What is owed">
            <Sum lines={lines.map(line => ({ label: line.label, text: show(line.ghs) }))} total={{ label: 'Total liabilities', text: show(totalLiabilities) }} />
          </Panel>
          <Panel title="Largest entries">
            {biggestFirst.length === 0 ? <p className="py-2 text-sm text-soft">No liabilities have been recorded.</p> : (
              <ul className="divide-y divide-line text-sm">
                {biggestFirst.slice(0, LISTED_LIABILITIES).map(entry => (
                  <li key={entry.id} className="flex justify-between gap-4 py-2.5">
                    <div className="min-w-0">
                      <p className="font-medium wrap-break-word">{entry.description || entry.category}</p>
                      <p className="text-2xs text-soft">{LIABILITY_LABELS[liabilityKind(entry.category || '')]}, added {new Date(entry.created_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}</p>
                    </div>
                    <span className="font-semibold tabular whitespace-nowrap">{show(Number(entry.amount_in_ghs))}</span>
                  </li>
                ))}
              </ul>
            )}
            {biggestFirst.length > LISTED_LIABILITIES && <p className="mt-2 text-2xs text-soft">{biggestFirst.length - LISTED_LIABILITIES} more on the Liabilities page.</p>}
          </Panel>
        </div>
      )}
    </div>
  );
}

export interface DuesFigures { expected: number; applied: number; outstanding: number; credit: number }

interface MemberDues { id: string; name: string; status: string; amount_due_ghs: number; outstanding_ghs: number; credit_ghs: number; missed_months_count: number; top_up_left_ghs: number | null; top_up_pay_by: string | null }

export function DuesDetails({ figures, paidPct, showsMembers, show }: { figures: DuesFigures; paidPct: number; showsMembers: boolean; show: Show }) {
  return (
    <div className="space-y-6">
      <Headline value={`${paidPct}%`}>
        {figures.outstanding > 0 ? `${show(figures.applied)} paid of the ${show(figures.expected)} due so far.` : 'Nothing is outstanding.'}
      </Headline>
      <Bar pct={paidPct} fill="bg-sky-500" />
      <Tiles items={[
        { label: 'Due so far', value: show(figures.expected) },
        { label: 'Paid towards it', value: show(figures.applied) },
        { label: 'Still outstanding', value: show(figures.outstanding) },
        { label: 'Paid in advance', value: show(figures.credit) },
      ]} />
      {showsMembers && <MemberProgress show={show} />}
    </div>
  );
}

/** For the finance team only: the database gives anyone else just their own row. */
function MemberProgress({ show }: { show: Show }) {
  const [members, setMembers] = useState<MemberDues[] | null>(null);
  const [hasError, setHasError] = useState(false);

  useEffect(() => {
    let isCurrent = true;
    void supabase.rpc('get_member_dues_summary').then(({ data, error }) => {
      if (!isCurrent) return;
      if (error) setHasError(true);
      else setMembers(data as MemberDues[]);
    });
    return () => { isCurrent = false; };
  }, []);

  const statusOf = (m: MemberDues) => {
    const owed = Number(m.outstanding_ghs);
    if (m.status === 'Not started') return 'Not started';
    if (owed <= 0) return Number(m.credit_ghs) > 0 ? `Paid, with ${show(Number(m.credit_ghs))} in advance` : 'All paid';
    const missed = m.missed_months_count > 0 ? `, ${m.missed_months_count} ${m.missed_months_count === 1 ? 'month' : 'months'} missed` : '';
    const topUp = Number(m.top_up_left_ghs) > 0 && m.top_up_pay_by ? `, top-up due by ${formatDateKey(m.top_up_pay_by)}` : '';
    return `${show(owed)} left${missed}${topUp}`;
  };

  return (
    <Panel title="Member by member">
      {hasError ? <p role="alert" className="py-2 text-sm text-amber-500">The members could not be loaded. Close this and try again.</p>
        : !members ? <p role="status" className="py-2 text-sm text-soft">Loading members…</p>
        : members.length === 0 ? <p className="py-2 text-sm text-soft">No members owe dues yet.</p> : (
          <ul className="grid lg:grid-cols-2 gap-x-8 gap-y-5">
            {[...members].sort((a, b) => Number(b.outstanding_ghs) - Number(a.outstanding_ghs) || a.name.localeCompare(b.name)).map(m => {
              const due = Number(m.amount_due_ghs);
              const paid = due - Number(m.outstanding_ghs);
              const pct = due > 0 ? sharePct(paid, due) : 100;
              const hasStarted = m.status !== 'Not started';
              return (
                <li key={m.id} className="min-w-0 space-y-1.5">
                  <div className="flex justify-between gap-4 text-sm"><span className="min-w-0 font-medium wrap-break-word">{m.name}</span><span className="font-semibold tabular">{hasStarted ? `${Math.floor(pct)}%` : '—'}</span></div>
                  <Bar pct={hasStarted ? pct : 0} fill={pct >= 100 ? 'bg-emerald-500' : 'bg-sky-500'} />
                  <p className="text-2xs text-soft">{hasStarted && `${show(paid)} of ${show(due)}. `}{statusOf(m)}</p>
                </li>
              );
            })}
          </ul>
        )}
    </Panel>
  );
}

export function PortfolioDetails({ positions, sales, cashGhs, show }: { positions: Position[]; sales: Sale[]; cashGhs: number; show: Show }) {
  const held = positions.filter(p => !p.closed_on).sort((a, b) => Number(b.current_valuation_ghs) - Number(a.current_valuation_ghs));
  const valueOf = (rows: Position[]) => rows.reduce((sum, p) => sum + Number(p.current_valuation_ghs), 0);
  const costOf = (rows: Position[]) => rows.reduce((sum, p) => sum + Number(p.invested_amount_ghs), 0);
  const value = valueOf(held);
  const cost = costOf(held);
  const realised = sales.reduce((sum, s) => sum + Number(s.proceeds_ghs) - Number(s.cost_ghs), 0);
  const classes = [...new Set(held.map(p => p.asset_class as string))]
    .map(assetClass => ({ assetClass, rows: held.filter(p => p.asset_class === assetClass) }))
    .sort((a, b) => valueOf(b.rows) - valueOf(a.rows));

  return (
    <div className="space-y-6">
      <Headline value={show(value)}>
        {held.length === 0 ? 'Nothing is held right now.' : `What ${held.length === 1 ? 'the 1 investment' : `the ${held.length} investments`} held ${held.length === 1 ? 'is' : 'are'} worth now.`}
      </Headline>
      <Tiles items={[
        { label: 'Paid for them', value: show(cost) },
        { label: 'Gain or loss so far', value: signed(value - cost, show), colour: resultColour(value - cost) },
        { label: 'Return', value: cost > 0 ? signedPct(sharePct(value - cost, cost)) : '—', colour: resultColour(value - cost) },
        { label: 'Result of sales and losses', value: signed(realised, show), colour: resultColour(realised) },
      ]} />

      {held.length > 0 && (
        <div className="grid lg:grid-cols-2 gap-4">
          <Panel title="Share in each asset class">
            <div className="space-y-4">
              {classes.map(({ assetClass, rows }) => (
                <div key={assetClass} className="space-y-1.5">
                  <div className="flex justify-between gap-4 text-sm"><span className="text-soft">{CLASS_LABELS[assetClass] ?? assetClass}</span><span className="font-semibold tabular">{show(valueOf(rows))}, {Math.round(sharePct(valueOf(rows), value))}%</span></div>
                  <Bar pct={sharePct(valueOf(rows), value)} fill={CLASS_FILLS[assetClass] ?? 'bg-slate-500'} />
                </div>
              ))}
            </div>
            <p className="mt-4 text-2xs text-soft">These shares cover investments only. The company also has {show(cashGhs)} in cash, which is not part of the portfolio, so Cash Liquidity counts only money placed in a cash reserve investment.</p>
          </Panel>
          <Panel title="Each investment">
            <ul className="divide-y divide-line text-sm">
              {held.map(p => {
                const change = Number(p.current_valuation_ghs) - Number(p.invested_amount_ghs);
                return (
                  <li key={p.id} className="flex justify-between gap-4 py-3 first:pt-1">
                    <div className="min-w-0">
                      <p className="font-medium wrap-break-word">{p.vehicle_name}</p>
                      <p className="text-2xs text-soft">{Math.round(sharePct(Number(p.current_valuation_ghs), value))}% of the portfolio{p.units != null && `, ${Number(p.units).toLocaleString()} shares`}</p>
                      <p className="text-2xs text-soft">Paid {show(Number(p.invested_amount_ghs))}{p.purchased_on && ` on ${formatDateKey(p.purchased_on)}`}</p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="font-semibold tabular">{show(Number(p.current_valuation_ghs))}</p>
                      <p className={`text-2xs font-semibold tabular ${resultColour(change)}`}>{signed(change, show)}</p>
                      {Number(p.invested_amount_ghs) > 0 && <p className={`text-2xs font-semibold tabular ${resultColour(change)}`}>{signedPct(sharePct(change, Number(p.invested_amount_ghs)))}</p>}
                    </div>
                  </li>
                );
              })}
            </ul>
          </Panel>
        </div>
      )}

      {sales.length > 0 && (
        <Panel title="Sold or lost">
          <ul className="divide-y divide-line text-sm">
            {sales.map(sale => {
              const result = Number(sale.proceeds_ghs) - Number(sale.cost_ghs);
              return (
                <li key={sale.id} className="flex justify-between gap-4 py-2.5">
                  <div className="min-w-0">
                    <p className="font-medium wrap-break-word">{positions.find(p => p.id === sale.investment_id)?.vehicle_name}</p>
                    <p className="text-2xs text-soft wrap-break-word">{Number(sale.proceeds_ghs) === 0 ? 'Lost' : 'Sold'} {formatDateKey(sale.sold_on)}. {sale.note}</p>
                  </div>
                  <span className={`font-semibold tabular whitespace-nowrap ${resultColour(result)}`}>{signed(result, show)}</span>
                </li>
              );
            })}
          </ul>
        </Panel>
      )}
    </div>
  );
}
