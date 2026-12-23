/**
 * Spend per month (or per year), stacked by register. Colours come from the theme's validated
 * series tokens; a legend names every series and a table view gives the exact
 * figures, so nothing depends on telling colours apart.
 */
import { formatGHS, toPesewas, type MonthlySpend } from '@vednan/shared';
import { BarChart3, Table2 } from 'lucide-react';
import type { ReactNode } from 'react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis, type TooltipContentProps } from 'recharts';
import { formatGHSShort, formatMonth } from '../../lib/format.ts';
import { usePhone } from '../../lib/phone.ts';

const SERIES = [
  { key: 'medication', label: 'Medication', color: 'var(--color-series-1)' },
  { key: 'general', label: 'General items', color: 'var(--color-series-2)' },
  { key: 'service', label: 'Services', color: 'var(--color-series-3)' },
] as const;
type Key = (typeof SERIES)[number]['key'];

/** A row is a month ("2026-03") or a whole year ("2026"). */
const isYear = (m: string) => m.length === 4;
const rowName = (m: string, month: 'long' | 'short') => (isYear(m) ? m : new Date(`${m}-01T00:00:00`).toLocaleDateString('en-GB', { month, year: 'numeric' }));

type Row = { month: string; label: string; total: number } & Record<Key, number>;

/** A bar segment; only the top non-empty segment of each column gets rounded corners. */
function Segment(props: { x?: number; y?: number; width?: number; height?: number; fill?: string; payload?: Row; dataKey?: Key }) {
  const { x = 0, y = 0, width = 0, height = 0, fill, payload, dataKey } = props;
  if (height <= 0 || !payload || !dataKey) return null;
  const top = [...SERIES].reverse().find((s) => payload[s.key] > 0)?.key === dataKey;
  const r = top ? Math.min(4, width / 2, height) : 0;
  const d = `M${x},${y + height} V${y + r} Q${x},${y} ${x + r},${y} H${x + width - r} Q${x + width},${y} ${x + width},${y + r} V${y + height} Z`;
  return <path d={d} fill={fill} stroke="var(--color-base-100)" strokeWidth={2} paintOrder="stroke" />;
}

function SpendTooltip({ active, payload }: TooltipContentProps) {
  const row = payload?.[0]?.payload as Row | undefined;
  if (!active || !row) return null;
  return (
    <div className="border-base-300 bg-base-100 min-w-48 rounded-xl border p-3 text-sm shadow-lg">
      <p className="font-medium">{rowName(row.month, 'long')}</p>
      <ul className="mt-2 space-y-1">
        {[...SERIES].reverse().map((s) => (
          <li key={s.key} className="flex items-center justify-between gap-4">
            <span className="flex items-center gap-2">
              <span className="size-2.5 rounded-sm" style={{ background: s.color }} aria-hidden />
              {s.label}
            </span>
            <span className="tabular-nums">{formatGHS(row[s.key].toFixed(2))}</span>
          </li>
        ))}
      </ul>
      <p className="border-base-300 mt-2 flex justify-between border-t pt-2 font-medium">
        <span>Total</span>
        <span className="tabular-nums">{formatGHS(row.total.toFixed(2))}</span>
      </p>
    </div>
  );
}

export type SpendView = 'chart' | 'table';

interface SpendChartProps {
  data: MonthlySpend[];
  /** What is shown, for screen readers, e.g. "the last 12 months". */
  period?: string;
  view: SpendView;
  onView: (v: SpendView) => void;
  /** Fills a pop-up instead of a panel. */
  large?: boolean;
  /** Clicking the graph or the table, but not the buttons above it. */
  onOpen?: () => void;
  /** The period picker. A phone puts it on one line with the buttons. */
  picker?: ReactNode;
}

export function SpendChart({ data, period, view, onView, large, onOpen, picker }: SpendChartProps) {
  const phone = usePhone();
  const rows: Row[] = data.map((m) => ({
    month: m.month,
    label: isYear(m.month) ? m.month : phone ? formatMonth(m.month).slice(0, 3) : formatMonth(m.month),
    medication: toPesewas(m.medication) / 100,
    general: toPesewas(m.general) / 100,
    service: toPesewas(m.service) / 100,
    total: toPesewas(m.total) / 100,
  }));
  return (
    <div className="max-sm:grid max-sm:grid-cols-[minmax(0,1fr)_auto] max-sm:items-center max-sm:gap-3">
      {picker}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 max-sm:contents">
        <ul className={`flex flex-wrap gap-x-4 gap-y-1 text-sm max-sm:gap-x-3 max-sm:text-xs ${picker ? 'max-sm:order-3 max-sm:col-span-2' : 'max-sm:order-1'}`} aria-label="Legend">
          {SERIES.map((s) => (
            <li key={s.key} className="flex items-center gap-2">
              <span className="size-2.5 rounded-sm" style={{ background: s.color }} aria-hidden />
              {s.label}
            </li>
          ))}
        </ul>
        <div className="join max-sm:order-1 max-[24rem]:[&_svg]:hidden" role="group" aria-label="View">
          <button type="button" className={`btn btn-xs join-item max-sm:btn-sm max-sm:px-2.5 ${view === 'chart' ? 'btn-active' : ''}`} onClick={() => onView('chart')} aria-pressed={view === 'chart'}>
            <BarChart3 className="size-3.5" /> Chart
          </button>
          <button type="button" className={`btn btn-xs join-item max-sm:btn-sm max-sm:px-2.5 ${view === 'table' ? 'btn-active' : ''}`} onClick={() => onView('table')} aria-pressed={view === 'table'}>
            <Table2 className="size-3.5" /> Table
          </button>
        </div>
      </div>
      {view === 'chart' ? (
        <div className={`max-sm:order-4 max-sm:col-span-2 ${large ? 'h-[calc(86dvh-15rem)] min-h-64' : 'h-56 sm:h-64'} ${onOpen ? 'cursor-pointer' : ''}`} onClick={onOpen} role="img" aria-label={`Spend${period ? ` for ${period}` : ''}, stacked by register. Switch to table view for exact figures.`}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={rows} margin={{ top: 4, right: 4, bottom: 0, left: 0 }} barCategoryGap="28%">
              <CartesianGrid vertical={false} stroke="var(--color-base-300)" strokeDasharray="0" />
              <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fill: 'var(--color-muted)', fontSize: phone ? 10 : 11 }} interval={0} tickMargin={8} />
              <YAxis tickLine={false} axisLine={false} width={phone ? 34 : 56} tick={{ fill: 'var(--color-muted)', fontSize: phone ? 10 : 11 }} tickFormatter={(v: number) => (phone ? formatGHSShort(v).replace('GH₵', '') : formatGHSShort(v))} />
              <Tooltip content={SpendTooltip} cursor={{ fill: 'var(--color-base-200)' }} />
              {SERIES.map((s) => (
                <Bar key={s.key} dataKey={s.key} name={s.label} stackId="spend" maxBarSize={72} fill={s.color} shape={Segment} isAnimationActive animationDuration={600} />
              ))}
            </BarChart>
          </ResponsiveContainer>
        </div>
      ) : (
        <div className={`max-sm:order-4 max-sm:col-span-2 max-sm:-mx-4 max-sm:overflow-x-auto ${large ? '' : 'max-h-64 overflow-auto'} ${onOpen ? 'cursor-pointer' : ''}`} onClick={onOpen}>
          <table className="table-sm phone-pin-first table">
            <thead className="bg-base-100 sticky top-0">
              <tr>
                <th>{data[0] && isYear(data[0].month) ? 'Year' : 'Month'}</th>
                {SERIES.map((s) => (
                  <th key={s.key} className="text-right">
                    {s.label}
                  </th>
                ))}
                <th className="text-right">Total</th>
              </tr>
            </thead>
            <tbody className="tabular-nums">
              {[...data].reverse().map((m) => (
                <tr key={m.month}>
                  <td>{rowName(m.month, 'short')}</td>
                  <td className="text-right">{formatGHS(m.medication)}</td>
                  <td className="text-right">{formatGHS(m.general)}</td>
                  <td className="text-right">{formatGHS(m.service)}</td>
                  <td className="text-right font-medium">{formatGHS(m.total)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
