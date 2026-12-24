/**
 * The prototype's three registers (medication, general items, services and
 * allowances) as tabs over one invoice list.
 */
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { formatGHS, REGISTERS, SERVICE_DESCRIPTION_LABEL, toPesewas, type InvoiceDetail, type InvoiceListItem, type PaymentState, type Register } from '@vednan/shared';
import { BookOpenText, CheckCircle2, FileSpreadsheet, FileText, Plus, X } from 'lucide-react';
import { useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { PurchaseForm } from '../components/forms/PurchaseForm.tsx';
import { RequirePermission } from '../components/shell/RequireAuth.tsx';
import { EmptyState } from '../components/ui/EmptyState.tsx';
import { PageHeader, Pager, Panel, PhoneFilters, SearchField, Segmented, SortHeader, TableSkeleton, useListParams } from '../components/ui/list.tsx';
import { PopUp } from '../components/ui/PopUp.tsx';
import { InvoiceStatusBadge, PaymentStateBadge } from '../components/ui/StatusBadge.tsx';
import { api, isApiError } from '../lib/api.ts';
import { downloadRegisters } from '../lib/download.ts';
import { formatDate, METHOD_LABEL, PAYMENT_STATE_LABEL, REGISTER_LABEL } from '../lib/format.ts';
import { useCan } from '../lib/session.tsx';

const LIMIT = 25;

type Payment = InvoiceListItem['payments'][number];

/** One line per payment, so an entry paid in parts reads across the row. */
function PerPayment({ i, pick }: { i: InvoiceListItem; pick: (p: Payment) => React.ReactNode }) {
  if (!i.payments.length) return <span className="text-muted">—</span>;
  return i.payments.map((p) => (
    <span key={p.id} className="block whitespace-nowrap">
      {pick(p) ?? <span className="text-muted">—</span>}
    </span>
  ));
}

const clearance = (p: Payment) => (p.method !== 'cheque' ? null : p.clearedOn ? formatDate(p.clearedOn) : <span className="text-warning-content bg-warning/20 rounded px-1.5 py-0.5 text-xs font-medium">Pending</span>);

/** Every register for the chosen dates, as one file. */
function ExportButtons({ from, to }: { from?: string; to?: string }) {
  const [busy, setBusy] = useState<'xlsx' | 'pdf' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const run = async (format: 'xlsx' | 'pdf') => {
    setBusy(format);
    setError(null);
    try {
      await downloadRegisters(format, { from, to });
    } catch (err) {
      setError(isApiError(err) ? err.message : 'Export failed.');
    } finally {
      setBusy(null);
    }
  };
  return (
    <>
      {error && <span className="text-error self-center text-sm">{error}</span>}
      {(['pdf', 'xlsx'] as const).map((f) => {
        const Icon = f === 'pdf' ? FileText : FileSpreadsheet;
        return (
          <button key={f} type="button" className="btn btn-sm" disabled={busy !== null} onClick={() => void run(f)} title="All three registers, for the dates chosen below" aria-label={`Export registers as ${f === 'pdf' ? 'PDF' : 'Excel'}`}>
            {busy === f ? <span className="loading loading-spinner loading-xs" /> : <Icon className="size-4" />} {f === 'pdf' ? 'PDF' : 'Excel'}
          </button>
        );
      })}
    </>
  );
}

function RegistersScreen() {
  const navigate = useNavigate();
  const { can, canRecord } = useCan();
  const { values, page, set } = useListParams(['register', 'q', 'pay', 'status', 'sort', 'from', 'to'] as const);
  const register: Register = REGISTERS.find((r) => r === values.register) ?? 'medication';
  const pay = (['unpaid', 'part_paid', 'paid'] as const).find((p) => p === values.pay);
  const status = (['draft', 'received', 'voided'] as const).find((s) => s === values.status);
  const query = { page, limit: LIMIT, register, q: values.q, paymentState: pay, status, sort: values.sort, from: values.from, to: values.to };
  const list = useQuery({ queryKey: ['invoices', query], queryFn: () => api('listInvoices', { query }), placeholderData: keepPreviousData });
  const rows = list.data?.data ?? [];
  const [adding, setAdding] = useState(false);
  const [saved, setSaved] = useState<InvoiceDetail | null>(null);
  const unsaved = useRef<(() => boolean) | null>(null);
  const filtered = Boolean(values.q || pay || status || values.from || values.to);

  return (
    <div className="mx-auto max-w-7xl">
      <PageHeader
        title="Registers"
        sub="Every purchase and allowance, how it was paid and what is still to pay."
        actions={
          <>
            {can('reports.export') && <ExportButtons from={values.from} to={values.to} />}
            {canRecord(register) && (
              <button
                type="button"
                className="btn btn-neutral btn-sm"
                onClick={() => {
                  setSaved(null);
                  setAdding(true);
                }}
              >
                <Plus className="size-4" /> New entry
              </button>
            )}
          </>
        }
      />

      <div role="tablist" className="tabs tabs-border mb-4 max-sm:scroll-row max-sm:-mx-4 max-sm:flex-nowrap max-sm:px-2 max-sm:whitespace-nowrap max-sm:[&>.tab]:px-2.5">
        {REGISTERS.map((r) => (
          <button key={r} type="button" role="tab" aria-selected={r === register} className={`tab ${r === register ? 'tab-active' : ''}`} onClick={() => set({ register: r === 'medication' ? undefined : r, status: undefined })}>
            {REGISTER_LABEL[r]}
          </button>
        ))}
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <SearchField beside value={values.q} onChange={(q) => set({ q })} placeholder={register === 'service' ? 'Search description, cheque no., bank…' : 'Search supplier, item, cheque no., bank…'} />
        <Segmented<PaymentState>
          label="Payment"
          value={pay}
          onChange={(p) => set({ pay: p })}
          options={[{ value: undefined, label: 'All' }, ...(['unpaid', 'part_paid', 'paid'] as const).map((p) => ({ value: p, label: PAYMENT_STATE_LABEL[p] }))]}
        />
        <PhoneFilters on={[values.from, values.to, status].filter(Boolean).length}>
          <div className="flex items-center gap-2">
            <input type="date" className="input input-sm w-36 max-sm:min-w-0 max-sm:flex-1" aria-label="From" value={values.from ?? ''} max={values.to} onChange={(e) => set({ from: e.target.value || undefined })} />
            <span className="text-muted text-sm">to</span>
            <input type="date" className="input input-sm w-36 max-sm:min-w-0 max-sm:flex-1" aria-label="To" value={values.to ?? ''} min={values.from} onChange={(e) => set({ to: e.target.value || undefined })} />
          </div>
          <select className="select select-sm bg-base-100 w-full sm:ml-auto sm:w-44" value={status ?? ''} onChange={(e) => set({ status: e.target.value || undefined })} aria-label="Status">
            <option value="">{register === 'medication' ? 'Any status' : 'Entries'}</option>
            {register === 'medication' && (
              <>
                <option value="draft">Waiting to receive</option>
                <option value="received">Received</option>
              </>
            )}
            <option value="voided">Deleted</option>
          </select>
        </PhoneFilters>
      </div>

      <Panel bodyClass="p-0" className="overflow-hidden">
        {list.isPending ? (
          <TableSkeleton />
        ) : list.isError ? (
          <div className="alert alert-error alert-soft m-4">{list.error.message}</div>
        ) : rows.length === 0 ? (
          <div className="p-6">
            <EmptyState
              icon={BookOpenText}
              title={filtered ? 'Nothing matches' : 'Nothing recorded yet'}
              text={filtered ? 'Try a different search or clear the filters.' : 'Entries in this register will appear here.'}
              action={
                filtered && (
                  <button type="button" className="btn btn-sm" onClick={() => set({ q: undefined, pay: undefined, status: undefined, from: undefined, to: undefined })}>
                    Clear filters
                  </button>
                )
              }
            />
          </div>
        ) : (
          <>
            <div className={`hidden overflow-x-auto md:block ${list.isPlaceholderData ? 'opacity-60' : ''}`}>
              <table className="table [&_td]:px-2.5 [&_th]:px-2.5">
                <thead>
                  <tr>
                    <SortHeader field="invoiceDate" sort={values.sort ?? '-invoiceDate'} onSort={(sort) => set({ sort })}>
                      Date
                    </SortHeader>
                    <th>{register === 'service' ? SERVICE_DESCRIPTION_LABEL : 'Supplier'}</th>
                    <SortHeader field="total" sort={values.sort} onSort={(sort) => set({ sort })} align="right">
                      Amount
                    </SortHeader>
                    <th>Payment</th>
                    <th>Bank</th>
                    <th>Cheque no.</th>
                    <th>Date cleared</th>
                    <th>Entered by</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((i) => (
                    <tr key={i.id} className={`hover:bg-base-200/60 cursor-pointer ${i.status === 'voided' ? 'text-muted line-through decoration-1' : ''}`} onClick={() => navigate(`/app/registers/${i.id}`)}>
                      <td className="whitespace-nowrap tabular-nums">
                        <Link to={`/app/registers/${i.id}`} className="hover:underline" onClick={(e) => e.stopPropagation()}>
                          {formatDate(i.invoiceDate)}
                        </Link>
                        <span className="text-muted block font-mono text-xs no-underline">{i.invoiceNo ?? '—'}</span>
                      </td>
                      <td className="max-w-48">
                        <span className="block truncate">{i.supplierName ?? i.summary}</span>
                        {i.supplierName && <span className="text-muted block truncate text-xs">{i.summary}</span>}
                      </td>
                      <td className="text-right whitespace-nowrap tabular-nums">
                        {formatGHS(i.total)}
                        {i.payments.length > 0 && toPesewas(i.balance) > 0 && <span className="text-muted block text-xs">{formatGHS(i.balance)} to pay</span>}
                      </td>
                      <td className="text-sm">
                        <PerPayment i={i} pick={(p) => METHOD_LABEL[p.method]} />
                      </td>
                      <td className="text-sm">
                        <PerPayment i={i} pick={(p) => p.bankName} />
                      </td>
                      <td className="font-mono text-xs leading-5">
                        <PerPayment i={i} pick={(p) => p.chequeNo} />
                      </td>
                      <td className="text-sm tabular-nums">
                        <PerPayment i={i} pick={clearance} />
                      </td>
                      <td className="max-w-36 truncate text-sm">{i.enteredByName ?? '—'}</td>
                      <td>
                        <div className="flex flex-col items-start gap-1">
                          {i.status !== 'voided' && <PaymentStateBadge state={i.paymentState} />}
                          {i.status !== 'received' && <InvoiceStatusBadge status={i.status} />}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <ul className="divide-base-300 divide-y md:hidden">
              {rows.map((i) => (
                <li key={i.id}>
                  <Link to={`/app/registers/${i.id}`} className={`active:bg-base-200 block px-4 py-3 ${i.status === 'voided' ? 'text-muted' : ''}`}>
                    <div className="flex items-baseline justify-between gap-2 text-[15px]">
                      <p className="truncate font-medium">{i.supplierName ?? i.summary}</p>
                      <p className="font-display shrink-0 font-semibold tabular-nums">{formatGHS(i.total)}</p>
                    </div>
                    <div className="mt-0.5 flex items-end justify-between gap-3">
                      <div className="text-muted min-w-0 text-xs">
                        <p className="truncate">
                          {formatDate(i.invoiceDate)}
                          {i.supplierName && ` · ${i.summary}`}
                        </p>
                        {i.payments.length > 0 && <p className="mt-0.5 truncate">{i.payments.map((p) => [METHOD_LABEL[p.method], p.bankName, p.chequeNo].filter(Boolean).join(' ')).join(' · ')}</p>}
                      </div>
                      <div className="flex shrink-0 flex-col items-end gap-1">
                        {i.status !== 'voided' && <PaymentStateBadge state={i.paymentState} />}
                        {i.status !== 'received' && <InvoiceStatusBadge status={i.status} />}
                      </div>
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          </>
        )}
      </Panel>
      {list.data && list.data.total > 0 && <Pager page={page} limit={LIMIT} total={list.data.total} onPage={(p) => set({ page: String(p) })} />}

      <PopUp open={adding} onClose={() => setAdding(false)} title="New entry" sub={REGISTER_LABEL[register]} discard={{ question: 'Discard this entry?', needed: () => unsaved.current?.() ?? false }}>
        {adding && (
          <div className="mx-auto max-w-4xl p-4 sm:p-6">
            <PurchaseForm
              registers={[register]}
              start={{ amountOnly: true }}
              unsaved={unsaved}
              onSaved={(inv) => {
                setAdding(false);
                setSaved(inv);
              }}
            />
          </div>
        )}
      </PopUp>

      {/* Floats, so the list stays where it was. */}
      {saved && (
        <div className="toast toast-center bottom-20 z-20 lg:bottom-4">
          <div role="status" className="alert alert-success shadow-lg">
            <CheckCircle2 className="size-5" />
            <span>
              Saved {saved.supplierName ?? saved.lines[0]?.description}, {formatGHS(saved.total)}.{' '}
              <Link to={`/app/registers/${saved.id}`} className="underline">
                Open it
              </Link>
            </span>
            <button type="button" className="btn btn-ghost btn-circle btn-xs" onClick={() => setSaved(null)} aria-label="Close message">
              <X className="size-3.5" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export function RegistersPage() {
  return (
    <RequirePermission needs={['invoices.view']}>
      <RegistersScreen />
    </RequirePermission>
  );
}
