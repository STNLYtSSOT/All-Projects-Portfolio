import { useId, useRef, useState } from 'react';
import { CURRENCY_SYMBOLS, type CurrencyCode, formatCurrency, getRate } from '../lib/currency';
import {
  LAST_12_MONTHS, MONTH_NAMES, type MonthlyRow, type Period,
  axisTicks, currentMonthKey, monthName, monthsInPeriod, previousMonthKey, yearsWithData,
} from '../lib/monthlySeries';
import Icon from './Icon';

export interface ChartSeries {
  key: string;
  label: string;
  /** Background class for the bar, e.g. "bg-indigo-500". */
  fill: string;
}

interface MonthlyBarChartProps {
  title: string;
  /** Completes "GH₵4,800 ___ in 2026", e.g. "collected". */
  verb: string;
  /** How months are assigned, shown under the chart. */
  note: string;
  emptyText: string;
  /** Drawn from the baseline up. */
  series: ChartSeries[];
  rows: MonthlyRow[];
  currency: CurrencyCode;
}

export default function MonthlyBarChart({ title, verb, note, emptyText, series, rows, currency }: MonthlyBarChartProps) {
  const [period, setPeriod] = useState<Period>(LAST_12_MONTHS);
  const [selectedMonth, setSelectedMonth] = useState<string | null>(null);
  const [view, setView] = useState<'chart' | 'table'>('chart');
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [isEnlarged, setIsEnlarged] = useState(false);
  const titleId = useId();

  const isEmpty = rows.length === 0;
  const valuesByMonth = new Map(rows.map(row => [row.month, row.values]));
  const amount = (month: string, key: string) => valuesByMonth.get(month)?.[key] ?? 0;
  const totalFor = (month: string) => series.reduce((sum, s) => sum + amount(month, s.key), 0);
  const show = (ghs: number) => formatCurrency(ghs, currency);

  const months = monthsInPeriod(period);
  const thisMonth = currentMonthKey();

  const headline = show(selectedMonth ? totalFor(selectedMonth) : months.reduce((sum, m) => sum + totalFor(m), 0));
  const headlineText = selectedMonth
    ? `${verb} in ${monthName(selectedMonth)} ${selectedMonth.slice(0, 4)}`
    : period === LAST_12_MONTHS ? `${verb} in the last 12 months` : `${verb} in ${period}`;

  // Compares the chosen month, or this month so far, with the one before it.
  const comparedMonth = selectedMonth ?? (period === LAST_12_MONTHS ? thisMonth : null);
  const comparison = (() => {
    if (!comparedMonth) return null;
    const before = totalFor(previousMonthKey(comparedMonth));
    const now = totalFor(comparedMonth);
    if (before <= 0 || (now <= 0 && comparedMonth > thisMonth)) return null;
    const change = Math.round(((now - before) / before) * 100);
    const subject = comparedMonth === thisMonth ? 'This month so far: ' : '';
    const suffix = selectedMonth ? 'the month before' : 'last month';
    if (change === 0) return { icon: null, text: `${subject}same as ${suffix}` };
    return change > 0
      ? { icon: 'up' as const, text: `${subject}${change}% more than ${suffix}` }
      : { icon: 'down' as const, text: `${subject}${-change}% less than ${suffix}` };
  })();

  const choosePeriod = (next: Period) => {
    setPeriod(next);
    setSelectedMonth(null);
  };

  const summary = (
    <div className="min-w-0">
      <p className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
        <span className="font-display text-xl font-bold tracking-tight text-ink">{headline}</span>
        <span className="text-sm text-soft">{headlineText}</span>
      </p>
      {comparison && (
        <p className="mt-1 flex items-center gap-1.5 text-xs text-soft">
          {comparison.icon && <Icon name={comparison.icon} className="w-3.5 h-3.5 shrink-0" />}
          {comparison.text}
        </p>
      )}
    </div>
  );

  const renderBody = (large: boolean) => (
    <>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-3">
        <select
          aria-label={`Period for ${title}`}
          value={period}
          onChange={event => choosePeriod(event.target.value)}
          className="h-9 w-40 px-3 rounded-lg border border-line bg-surface text-xs text-ink cursor-pointer"
        >
          <option value={LAST_12_MONTHS}>Last 12 months</option>
          {yearsWithData(rows).map(year => <option key={year} value={year}>{year}</option>)}
        </select>
        {period !== LAST_12_MONTHS && (
          <div role="group" aria-label="Month" className={`flex flex-wrap gap-0.5 order-last basis-full ${large ? 'lg:order-none lg:basis-auto' : ''}`}>
            {[null, ...months].map((month, i) => {
              const isActive = selectedMonth === month;
              return (
                <button
                  key={month ?? 'all'}
                  type="button"
                  aria-pressed={isActive}
                  onClick={() => setSelectedMonth(month)}
                  className={`px-2 py-1 rounded-lg text-2xs font-medium transition-colors cursor-pointer ${isActive ? 'bg-indigo-600 text-white' : 'text-soft hover:bg-raised hover:text-ink'}`}
                >
                  {month ? MONTH_NAMES[i - 1] : 'All months'}
                </button>
              );
            })}
          </div>
        )}
        <div role="group" aria-label="Show as" className="ml-auto flex p-0.5 rounded-lg bg-raised">
          {(['chart', 'table'] as const).map(option => (
            <button
              key={option}
              type="button"
              aria-pressed={view === option}
              onClick={() => setView(option)}
              className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md text-2xs font-medium transition-colors cursor-pointer ${view === option ? 'bg-surface text-ink' : 'text-soft hover:text-ink'}`}
            >
              <Icon name={option === 'chart' ? 'bars' : 'table'} className="w-3.5 h-3.5" />
              {option === 'chart' ? 'Chart' : 'Table'}
            </button>
          ))}
        </div>
      </div>

      {series.length > 1 && (
        <ul className="mt-4 flex flex-wrap gap-x-4 gap-y-1">
          {series.map(s => (
            <li key={s.key} className="flex items-center gap-2 text-xs text-ink"><span className={`w-2.5 h-2.5 rounded-xs ${s.fill}`} />{s.label}</li>
          ))}
        </ul>
      )}

      <div className={`mt-4 ${large ? 'h-[min(30rem,52dvh)]' : 'h-64'}`}>
        {view === 'chart'
          ? <Bars months={months} selectedMonth={selectedMonth} series={series} amount={amount} currency={currency} label={`${title}: ${headline} ${headlineText}`} />
          : <MonthTable months={selectedMonth ? [selectedMonth] : months} series={series} amount={amount} totalFor={totalFor} show={show} title={title} />}
      </div>
      <p className="mt-3 text-2xs text-soft">{note}</p>
    </>
  );

  return (
    <section aria-labelledby={titleId} className="min-w-0 flex flex-col rounded-2xl border border-line bg-surface">
      <div className="flex items-start justify-between gap-4 px-5 sm:px-6 py-4 border-b border-line">
        <div className="min-w-0">
          <h3 id={titleId} className="text-base font-bold text-ink">{title}</h3>
          {!isEmpty && <div className="mt-1">{summary}</div>}
        </div>
        {!isEmpty && (
          <button
            type="button"
            onClick={() => { setIsEnlarged(true); dialogRef.current?.showModal(); }}
            className="shrink-0 flex items-center gap-2 px-3 py-2 rounded-lg bg-raised hover:bg-line text-xs font-medium text-ink transition-colors cursor-pointer"
          >
            <Icon name="enlarge" className="w-3.5 h-3.5" />Enlarge
          </button>
        )}
      </div>
      <div className="flex-1 flex flex-col justify-end px-5 sm:px-6 py-5">
        {isEmpty ? <p className="m-auto py-12 max-w-xs text-center text-sm text-soft">{emptyText}</p> : renderBody(false)}
      </div>

      {/* A native dialog keeps focus inside and closes with Escape. */}
      <dialog
        ref={dialogRef}
        aria-label={title}
        onClose={() => setIsEnlarged(false)}
        onClick={event => { if (event.target === event.currentTarget) dialogRef.current?.close(); }}
        className="m-auto w-[min(72rem,calc(100vw-2rem))] max-w-none max-h-[calc(100dvh-2rem)] rounded-2xl border border-line bg-surface text-ink backdrop:bg-black/70 backdrop:backdrop-blur-sm"
      >
        {isEnlarged && (
          <>
            <div className="flex items-center justify-between gap-4 px-5 sm:px-6 py-3 border-b border-line">
              <h3 className="text-base font-bold">{title}</h3>
              <button type="button" aria-label="Close" onClick={() => dialogRef.current?.close()} className="h-9 w-9 grid place-items-center rounded-lg text-soft hover:bg-raised hover:text-ink transition-colors cursor-pointer">
                <Icon name="close" className="w-4 h-4" />
              </button>
            </div>
            <div className="px-5 sm:px-6 py-5">
              <div className="mb-4">{summary}</div>
              {renderBody(true)}
            </div>
          </>
        )}
      </dialog>
    </section>
  );
}

interface BarsProps {
  months: string[];
  selectedMonth: string | null;
  series: ChartSeries[];
  amount: (month: string, key: string) => number;
  currency: CurrencyCode;
  label: string;
}

function Bars({ months, selectedMonth, series, amount, currency, label }: BarsProps) {
  const [activeMonth, setActiveMonth] = useState<string | null>(null);

  // The scale is worked out in the currency on screen, so its steps are round numbers there.
  const rate = getRate(currency);
  const converted = (month: string, key: string) => Math.max(0, amount(month, key)) / rate;
  const stackOf = (month: string) => series.reduce((sum, s) => sum + converted(month, s.key), 0);
  const ticks = axisTicks(Math.max(...months.map(stackOf)));
  const top = ticks[ticks.length - 1] || 1;
  const compact = top >= 10000;
  const axisLabel = (value: number) =>
    `${CURRENCY_SYMBOLS[currency]}${value.toLocaleString('en-US', compact ? { notation: 'compact', maximumFractionDigits: 1 } : { maximumFractionDigits: 2 })}`;

  return (
    <div role="group" aria-label={label} className="h-full flex gap-2 pt-2">
      <div aria-hidden="true" className="relative mb-6 w-15 shrink-0 text-2xs text-soft tabular">
        {ticks.map(tick => <span key={tick} style={{ bottom: `${(tick / top) * 100}%` }} className="absolute right-0 translate-y-1/2 whitespace-nowrap">{axisLabel(tick)}</span>)}
      </div>
      <div className="relative flex-1 min-w-0">
        <div aria-hidden="true" className="absolute inset-x-0 top-0 bottom-6">
          {ticks.map(tick => <div key={tick} style={{ bottom: `${(tick / top) * 100}%` }} className="absolute inset-x-0 h-px bg-line" />)}
        </div>
        <div className="absolute inset-0 flex">
          {months.map((month, index) => {
            const isActive = activeMonth === month;
            const isDimmed = selectedMonth !== null && selectedMonth !== month;
            const parts = series.filter(s => converted(month, s.key) > 0);
            const stack = stackOf(month);
            const readout = series.map(s => `${s.label} ${formatCurrency(amount(month, s.key), currency)}`).join(', ');
            // Keeps the readout inside the chart at both ends.
            const side = index < 3 ? 'left-0' : index > 8 ? 'right-0' : 'left-1/2 -translate-x-1/2';
            return (
              <div
                key={month}
                role="img"
                tabIndex={0}
                aria-label={`${monthName(month)} ${month.slice(0, 4)}: ${readout}`}
                onPointerEnter={() => setActiveMonth(month)}
                onPointerLeave={() => setActiveMonth(null)}
                onFocus={() => setActiveMonth(month)}
                onBlur={() => setActiveMonth(null)}
                className="relative flex-1 min-w-0 flex flex-col rounded-md"
              >
                <div className="flex-1 min-h-0 flex items-end justify-center">
                  <div
                    style={{ height: `${(stack / top) * 100}%` }}
                    className={`w-3/5 max-w-6 flex flex-col-reverse gap-0.5 transition-opacity ${isDimmed ? 'opacity-30' : ''} ${isActive ? 'brightness-115' : ''}`}
                  >
                    {parts.map((s, i) => (
                      <div key={s.key} style={{ flexGrow: converted(month, s.key) }} className={`min-h-px basis-0 ${s.fill} ${i === parts.length - 1 ? 'rounded-t-sm' : ''}`} />
                    ))}
                  </div>
                </div>
                <span aria-hidden="true" className={`h-6 pt-2 text-center text-2xs leading-4 ${selectedMonth === month ? 'text-ink font-semibold' : 'text-soft'}`}>
                  <span className="sm:hidden">{monthName(month)[0]}</span>
                  <span className="hidden sm:inline">{monthName(month)}</span>
                </span>
                {isActive && (
                  <div aria-hidden="true" style={{ bottom: `calc(${Math.min(60, (stack / top) * 100)}% + 1.75rem)` }} className={`absolute z-10 ${side} px-3 py-2 rounded-lg border border-line bg-raised shadow-lg pointer-events-none whitespace-nowrap text-2xs`}>
                    <p className="mb-1 text-soft">{monthName(month)} {month.slice(0, 4)}</p>
                    {(parts.length > 0 ? [...parts].reverse() : series.slice(0, 1)).map(s => (
                      <p key={s.key} className="flex items-center gap-2">
                        <span className={`w-2.5 h-0.5 rounded-full ${s.fill}`} />
                        <span className="font-semibold text-ink tabular">{formatCurrency(amount(month, s.key), currency)}</span>
                        {series.length > 1 && parts.length > 0 && <span className="text-soft">{s.label}</span>}
                      </p>
                    ))}
                    {parts.length > 1 && <p className="mt-1 pt-1 border-t border-line font-semibold text-ink tabular">{formatCurrency(parts.reduce((sum, s) => sum + amount(month, s.key), 0), currency)} <span className="font-normal text-soft">in total</span></p>}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

interface MonthTableProps {
  months: string[];
  series: ChartSeries[];
  amount: (month: string, key: string) => number;
  totalFor: (month: string) => number;
  show: (ghs: number) => string;
  title: string;
}

function MonthTable({ months, series, amount, totalFor, show, title }: MonthTableProps) {
  const hasParts = series.length > 1;
  return (
    <div className="h-full overflow-auto" tabIndex={0} role="region" aria-label={`${title}, table`}>
      <table className="w-full text-xs text-left">
        <thead className="sticky top-0 bg-surface text-soft">
          <tr className="border-b border-line">
            <th scope="col" className="py-2 pr-4 font-medium">Month</th>
            {hasParts && series.map(s => <th key={s.key} scope="col" className="py-2 px-3 font-medium text-right whitespace-nowrap">{s.label}</th>)}
            <th scope="col" className="py-2 pl-3 font-medium text-right">{hasParts ? 'Total' : series[0].label}</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {months.map(month => (
            <tr key={month}>
              <th scope="row" className="py-2 pr-4 font-medium text-ink whitespace-nowrap">{monthName(month)} {month.slice(0, 4)}</th>
              {hasParts && series.map(s => <td key={s.key} className="py-2 px-3 text-right text-soft whitespace-nowrap">{show(amount(month, s.key))}</td>)}
              <td className="py-2 pl-3 text-right font-semibold text-ink whitespace-nowrap">{show(totalFor(month))}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
