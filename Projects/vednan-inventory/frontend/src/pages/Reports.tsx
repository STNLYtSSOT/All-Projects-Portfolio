/**
 * Reports: pick one, pick a period, read it on screen, export it for the
 * accountant. Every report has the same table shape, so one screen shows all.
 * Storekeepers see the stock reports only.
 */
import { useQuery } from '@tanstack/react-query';
import { formatGHS, REPORT_NAMES, STOCK_REPORTS, toPesewas, type MonthlySpend, type Report, type ReportName } from '@vednan/shared';
import { CalendarRange, FileSpreadsheet, FileText, Printer } from 'lucide-react';
import { motion } from 'motion/react';
import { useState } from 'react';
import { SpendChart, type SpendView } from '../components/charts/SpendChart.tsx';
import { DateRangeModal } from '../components/forms/DateRangeModal.tsx';
import { RequirePermission } from '../components/shell/RequireAuth.tsx';
import { PageHeader, Panel, Segmented, TableSkeleton, useListParams } from '../components/ui/list.tsx';
import { api, isApiError } from '../lib/api.ts';
import { IS_DEMO } from '../lib/demo.ts';
import { downloadReport } from '../lib/download.ts';
import { formatDate, formatDateTime, formatInt, formatMonthYear, REPORT_TITLE, SUPPLIER_KIND_LABEL, todayIso } from '../lib/format.ts';
import { ease } from '../lib/motion.ts';
import { useCan } from '../lib/session.tsx';

const REPORT_TEXT: Record<ReportName, string> = {
  'monthly-spend': 'Spend per month in each register.',
  'supplier-summary': 'Invoiced, paid and owed per supplier.',
  'payment-summary': 'Payments by method, cheques by status.',
  'stock-valuation': 'What is on the shelf and what it is worth at cost.',
  'expiry-losses': 'Stock written off as expired or damaged, and its cost.',
  'movement-history': 'Every receipt, issue and adjustment.',
};

type Period = 'month' | '90d' | 'year' | 'all' | 'custom';

function periodRange(p: Period, custom: { from?: string; to?: string }): { from?: string; to?: string } {
  const d = new Date();
  const iso = (x: Date) => x.toISOString().slice(0, 10);
  if (p === 'month') return { from: `${todayIso().slice(0, 7)}-01`, to: todayIso() };
  if (p === '90d') return { from: iso(new Date(d.getTime() - 90 * 86_400_000)), to: todayIso() };
  if (p === 'year') return { from: `${d.getFullYear()}-01-01`, to: todayIso() };
  if (p === 'custom') return custom;
  return {};
}

function cell(v: string | number | null | undefined, type: Report['columns'][number]['type'], key = '') {
  if (v === null || v === undefined || v === '') return '';
  if (typeof v === 'string' && /^\d{4}-\d{2}$/.test(v)) return formatMonthYear(v);
  if (key === 'kind' && v in SUPPLIER_KIND_LABEL) return SUPPLIER_KIND_LABEL[v as keyof typeof SUPPLIER_KIND_LABEL];
  if (type === 'money') return formatGHS(String(v));
  if (type === 'number') return formatInt(Number(v));
  if (type === 'date') return formatDate(String(v));
  return String(v);
}

/** A simple ranked bar list for reports that rank things (top suppliers, top items). */
function RankBars({ report }: { report: Report }) {
  const money = report.columns.find((c) => c.type === 'money');
  const label = report.columns[0];
  if (!money || !label) return null;
  const rows = [...report.rows].filter((r) => r[money.key] !== null).sort((a, b) => toPesewas(String(b[money.key])) - toPesewas(String(a[money.key]))).slice(0, 8);
  const max = Math.max(1, ...rows.map((r) => toPesewas(String(r[money.key]))));
  return (
    <ol className="space-y-3">
      {rows.map((r, i) => (
        <li key={i}>
          <div className="flex justify-between gap-3 text-sm">
            <span className="truncate">{String(r[label.key])}</span>
            <span className="tabular-nums">{formatGHS(String(r[money.key]))}</span>
          </div>
          <div className="bg-base-200 mt-1 h-2 overflow-hidden rounded-full">
            <motion.div className="h-full rounded-full" style={{ background: 'var(--color-series-1)' }} initial={{ width: 0 }} animate={{ width: `${(toPesewas(String(r[money.key])) / max) * 100}%` }} transition={{ duration: 0.5, ease, delay: i * 0.04 }} />
          </div>
        </li>
      ))}
    </ol>
  );
}

function ReportsScreen() {
  const { can } = useCan();
  const allowed = can('reports.export') ? REPORT_NAMES : REPORT_NAMES.filter((n) => (STOCK_REPORTS as readonly string[]).includes(n));
  const { values, set } = useListParams(['report', 'period', 'from', 'to'] as const);
  const name: ReportName = allowed.find((n) => n === values.report) ?? allowed[0]!;
  const asked = (['month', '90d', 'year', 'all', 'custom'] as const).find((p) => p === values.period) ?? 'year';
  const period: Period = asked === 'custom' && !(values.from && values.to) ? 'year' : asked;
  const range = periodRange(period, { from: values.from, to: values.to });
  const rangeText = range.from && range.to ? `${formatDate(range.from)} to ${formatDate(range.to)}` : 'All time';
  const [choosing, setChoosing] = useState(false);
  const [exporting, setExporting] = useState<string | null>(null);
  const [spendView, setSpendView] = useState<SpendView>('chart');
  const [exportError, setExportError] = useState<string | null>(null);

  const report = useQuery({ queryKey: ['report', name, range], queryFn: () => api('getReport', { params: { name }, query: { ...range, format: 'json' } }) });
  const r = report.data;

  const exportAs = async (format: 'xlsx' | 'pdf') => {
    setExporting(format);
    setExportError(null);
    try {
      await downloadReport(name, format, range);
    } catch (err) {
      setExportError(isApiError(err) ? err.message : 'Export failed.');
    } finally {
      setExporting(null);
    }
  };

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader
        title="Reports"
        sub="Read on screen, or export for the accountant."
        actions={
          <>
            <button type="button" className="btn btn-sm" disabled={!r || exporting !== null} onClick={() => void exportAs('xlsx')}>
              {exporting === 'xlsx' ? <span className="loading loading-spinner loading-xs" /> : <FileSpreadsheet className="size-4" />} Excel
            </button>
            <button type="button" className="btn btn-sm" disabled={!r || exporting !== null} onClick={() => void exportAs('pdf')}>
              {exporting === 'pdf' ? <span className="loading loading-spinner loading-xs" /> : <FileText className="size-4" />} PDF
            </button>
            <button type="button" className="btn btn-ghost btn-sm" disabled={!r} onClick={() => window.print()} aria-label="Print">
              <Printer className="size-4" />
            </button>
          </>
        }
      />
      {exportError && <div className="alert alert-error alert-soft mb-4">{exportError}</div>}

      <div className="grid gap-4 sm:gap-6 lg:grid-cols-[16rem_1fr]">
        <nav aria-label="Reports" className="print:hidden">
          <select className="select bg-base-100 w-full font-medium sm:hidden" aria-label="Report" value={name} onChange={(e) => set({ report: e.target.value })}>
            {allowed.map((n) => (
              <option key={n} value={n}>
                {REPORT_TITLE[n]}
              </option>
            ))}
          </select>
          <p className="text-muted mt-1.5 text-xs sm:hidden">{REPORT_TEXT[name]}</p>
          <ul className="max-sm:hidden grid gap-1.5 sm:grid-cols-2 lg:grid-cols-1">
            {allowed.map((n) => (
              <li key={n}>
                <button type="button" onClick={() => set({ report: n })} aria-current={n === name ? 'page' : undefined} className={`w-full rounded-xl border px-4 py-3 text-left transition-colors ${n === name ? 'border-neutral bg-neutral text-neutral-content' : 'border-base-300 bg-base-100 hover:border-base-content/30'}`}>
                  <span className="block text-sm font-medium">{REPORT_TITLE[n]}</span>
                  <span className={`block text-xs ${n === name ? 'opacity-75' : 'text-muted'}`}>{REPORT_TEXT[n]}</span>
                </button>
              </li>
            ))}
          </ul>
        </nav>

        <div className="min-w-0 space-y-4 sm:space-y-6">
          <div className="flex flex-wrap items-center gap-2 sm:gap-3 print:hidden">
            <button type="button" className={`btn btn-sm ${period === 'custom' ? 'btn-neutral' : 'btn-square'}`} onClick={() => setChoosing(true)} aria-label={period === 'custom' ? `Change dates: ${rangeText}` : 'Choose dates'} title="Choose dates">
              <CalendarRange className="size-4" />
              {period === 'custom' && rangeText}
            </button>
            <Segmented<Period>
              label="Period"
              value={period}
              onChange={(p) => set({ period: p === 'year' ? undefined : p, from: undefined, to: undefined })}
              options={[
                { value: 'month', label: 'This month' },
                { value: '90d', label: '90 days' },
                { value: 'year', label: 'This year' },
                { value: 'all', label: 'All time' },
              ]}
            />
            <DateRangeModal
              open={choosing}
              start={range}
              onClose={() => setChoosing(false)}
              onApply={(dates) => {
                set({ period: 'custom', ...dates });
                setChoosing(false);
              }}
            />
          </div>

          {r && name === 'monthly-spend' && r.rows.length > 0 && (
            <Panel title="Spend by month">
              <SpendChart data={r.rows as unknown as MonthlySpend[]} view={spendView} onView={setSpendView} />
            </Panel>
          )}
          {r && name === 'supplier-summary' && r.rows.length > 0 && (
            <Panel title="Biggest suppliers in this period">
              <RankBars report={r} />
            </Panel>
          )}

          <Panel
            title={
              <div>
                <h3 className="text-[15px] font-semibold">{r?.title ?? REPORT_TITLE[name]}</h3>
                <p className="text-muted text-xs">
                  {rangeText}
                  {r && ` · generated ${formatDateTime(r.generatedAt)}`}
                </p>
                {r?.note && <p className="text-warning-content bg-warning/20 mt-2 w-fit rounded-lg px-2 py-1 text-xs">{r.note}</p>}
              </div>
            }
            bodyClass="p-0"
          >
            {report.isPending ? (
              <TableSkeleton rows={6} />
            ) : report.isError ? (
              <div className="alert alert-error alert-soft m-4">{report.error.message}</div>
            ) : r!.rows.length === 0 ? (
              <p className="text-muted p-6 text-sm">Nothing in this period.</p>
            ) : (
              <div className="max-h-[32rem] overflow-auto">
                <table className="table-sm table-pin-rows phone-pin-first table">
                  <thead>
                    <tr>
                      {r!.columns.map((c) => (
                        <th key={c.key} className={c.type === 'money' || c.type === 'number' ? 'text-right' : undefined}>
                          {c.label}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="tabular-nums">
                    {r!.rows.map((row, i) => (
                      <tr key={i}>
                        {r!.columns.map((c) => (
                          <td key={c.key} className={c.type === 'money' || c.type === 'number' ? 'text-right whitespace-nowrap' : undefined}>
                            {cell(row[c.key], c.type, c.key)}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                  {r!.totals && (
                    <tfoot>
                      <tr>
                        {r!.columns.map((c) => (
                          <td key={c.key} className={c.type === 'money' || c.type === 'number' ? 'text-right whitespace-nowrap tabular-nums' : undefined}>
                            {cell(r!.totals![c.key], c.type)}
                          </td>
                        ))}
                      </tr>
                    </tfoot>
                  )}
                </table>
              </div>
            )}
          </Panel>
          {r && <p className="text-muted text-xs">{formatInt(r.rows.length)} rows.{IS_DEMO && ' In this demo the export buttons download a CSV file; the live system produces real Excel and PDF files.'}</p>}
        </div>
      </div>
    </div>
  );
}

export function ReportsPage() {
  return (
    <RequirePermission needs={['reports.export', 'reports.export_stock_only']}>
      <ReportsScreen />
    </RequirePermission>
  );
}
