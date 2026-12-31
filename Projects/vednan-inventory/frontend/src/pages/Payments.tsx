/**
 * Payments and cheques. The cheque view answers "which cheques have not
 * cleared yet, and for how much?"; the payments view lists everything paid
 * out, by any method. Unpaid, in both, lists the entries with money still to pay.
 */
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { addMoney, formatGHS, PAYMENT_METHODS, type InvoiceListItem, type PaymentListItem, type PaymentMethod } from '@vednan/shared';
import { Wallet } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { PaymentActions } from '../components/forms/PaymentActions.tsx';
import { PaymentPopUp } from '../components/forms/PaymentPopUp.tsx';
import { RecordPaymentModal } from '../components/forms/RecordPayment.tsx';
import { RequirePermission } from '../components/shell/RequireAuth.tsx';
import { EmptyState } from '../components/ui/EmptyState.tsx';
import { PageHeader, Pager, Panel, SearchField, Segmented, TableSkeleton, useListParams } from '../components/ui/list.tsx';
import { PaymentStateBadge, PaymentStatusBadge } from '../components/ui/StatusBadge.tsx';
import { api } from '../lib/api.ts';
import { formatDate, METHOD_LABEL, REGISTER_LABEL, todayIso } from '../lib/format.ts';
import { allPendingCheques } from '../lib/lists.ts';
import { useCan } from '../lib/session.tsx';

const LIMIT = 25;
type ChequeStatus = 'pending' | 'cleared' | 'bounced' | 'all' | 'unpaid' | 'voided';

function daysBetween(a: string, b: string) {
  return Math.round((new Date(`${b}T00:00:00`).getTime() - new Date(`${a}T00:00:00`).getTime()) / 86_400_000);
}

function Reference({ p }: { p: PaymentListItem }) {
  return <span className="font-mono text-xs">{p.chequeNo ?? p.momoRef ?? p.transferRef ?? '—'}</span>;
}

/** When a payment cleared, or when and why it was deleted. */
function StatusNote({ p }: { p: PaymentListItem }) {
  if (p.status === 'voided')
    return (
      <span className="text-muted block max-w-56 text-xs">
        {p.voidedAt && formatDate(p.voidedAt.slice(0, 10))}: {p.voidReason}
      </span>
    );
  return p.clearedOn && <span className="text-muted block text-xs">on {formatDate(p.clearedOn)}</span>;
}

function Table({ rows, cheques, dim, onOpen }: { rows: PaymentListItem[]; cheques: boolean; dim: boolean; onOpen: (p: PaymentListItem) => void }) {
  const today = todayIso();
  return (
    <>
      <div className={`hidden overflow-x-auto md:block ${dim ? 'opacity-60' : ''}`}>
        <table className="table">
          <thead>
            <tr>
              <th>{cheques ? 'Written' : 'Paid on'}</th>
              <th>To</th>
              <th>{cheques ? 'Cheque' : 'Method'}</th>
              <th className="text-right">Amount</th>
              <th>Status</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {rows.map((p) => {
              const postDated = p.chequeDate && p.chequeDate > today;
              const age = daysBetween(p.chequeDate ?? p.paidOn, today);
              return (
                <tr key={p.id} className={`hover:bg-base-200/60 cursor-pointer ${p.status === 'voided' ? 'text-muted' : ''}`} onClick={() => onOpen(p)}>
                  <td className="whitespace-nowrap tabular-nums">
                    {formatDate(p.paidOn)}
                    {cheques && p.status === 'pending' && <span className={`block text-xs ${postDated ? 'text-info' : age > 14 ? 'text-warning' : 'text-muted'}`}>{postDated ? `Post-dated ${formatDate(p.chequeDate)}` : `${age} days out`}</span>}
                  </td>
                  <td className="max-w-56">
                    <button type="button" className="block max-w-full cursor-pointer truncate text-left font-medium hover:underline">
                      {p.supplierName ?? p.description}
                    </button>
                    <span className="text-muted block truncate text-xs">
                      {REGISTER_LABEL[p.register]}
                      {p.invoiceNo ? ` · ${p.invoiceNo}` : ''}
                    </span>
                  </td>
                  <td>
                    {cheques ? <Reference p={p} /> : METHOD_LABEL[p.method]}
                    <span className="text-muted block text-xs">{cheques ? p.bankName : <Reference p={p} />}</span>
                  </td>
                  <td className="text-right font-medium tabular-nums">{formatGHS(p.amount)}</td>
                  <td>
                    <PaymentStatusBadge status={p.status} />
                    <StatusNote p={p} />
                  </td>
                  <td className="text-right" onClick={(e) => e.stopPropagation()}>
                    <PaymentActions payment={p} />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <ul className="divide-base-300 divide-y md:hidden">
        {rows.map((p) => (
          <li key={p.id} className={`flex items-center gap-1 py-3 pr-2 pl-4 ${p.status === 'voided' ? 'text-muted' : ''}`}>
            <button type="button" className="min-w-0 flex-1 text-left" onClick={() => onOpen(p)}>
              <span className="flex items-baseline justify-between gap-2">
                <span className="truncate text-[15px] font-medium">{p.supplierName ?? p.description}</span>
                <span className="font-display shrink-0 text-[15px] font-semibold tabular-nums">{formatGHS(p.amount)}</span>
              </span>
              <span className="mt-0.5 flex items-end justify-between gap-3">
                <span className="text-muted min-w-0 text-xs">
                  <span className="block truncate">
                    {formatDate(p.paidOn)} · {METHOD_LABEL[p.method]}
                  </span>
                  <span className="block truncate">{[p.bankName, p.chequeNo ?? p.momoRef ?? p.transferRef].filter(Boolean).join(' · ')}</span>
                </span>
                <PaymentStatusBadge status={p.status} />
              </span>
              {p.status === 'voided' && <StatusNote p={p} />}
            </button>
            <PaymentActions payment={p} />
          </li>
        ))}
      </ul>
    </>
  );
}

/** Entries, not payments: nothing, or only a part, has been paid on these yet. */
function UnpaidTable({ rows, dim, onPay }: { rows: InvoiceListItem[]; dim: boolean; onPay?: (i: InvoiceListItem) => void }) {
  const navigate = useNavigate();
  const partPaid = (i: InvoiceListItem) => i.paymentState === 'part_paid' && `${formatGHS(i.amountPaid)} of ${formatGHS(i.total)} paid`;
  return (
    <>
      <div className={`hidden overflow-x-auto md:block ${dim ? 'opacity-60' : ''}`}>
        <table className="table">
          <thead>
            <tr>
              <th>Date</th>
              <th>To</th>
              <th className="text-right">Still to pay</th>
              <th>Status</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {rows.map((i) => (
              <tr key={i.id} className="hover:bg-base-200/60 cursor-pointer" onClick={() => navigate(`/app/registers/${i.id}`)}>
                <td className="whitespace-nowrap tabular-nums">{formatDate(i.invoiceDate)}</td>
                <td className="max-w-56">
                  <Link to={`/app/registers/${i.id}`} className="block truncate font-medium hover:underline" onClick={(e) => e.stopPropagation()}>
                    {i.supplierName ?? i.summary}
                  </Link>
                  <span className="text-muted block truncate text-xs">
                    {REGISTER_LABEL[i.register]}
                    {i.invoiceNo ? ` · ${i.invoiceNo}` : ''}
                  </span>
                </td>
                <td className="text-right font-medium tabular-nums">
                  {formatGHS(i.balance)}
                  {partPaid(i) && <span className="text-muted block text-xs font-normal">{partPaid(i)}</span>}
                </td>
                <td>
                  <PaymentStateBadge state={i.paymentState} />
                </td>
                <td className="text-right" onClick={(e) => e.stopPropagation()}>
                  {onPay && (
                    <button type="button" className="btn btn-sm whitespace-nowrap" onClick={() => onPay(i)}>
                      Record payment
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ul className="divide-base-300 divide-y md:hidden">
        {rows.map((i) => (
          <li key={i.id} className="px-4 py-3">
            <Link to={`/app/registers/${i.id}`} className="block">
              <span className="flex items-baseline justify-between gap-2">
                <span className="truncate text-[15px] font-medium">{i.supplierName ?? i.summary}</span>
                <span className="font-display shrink-0 text-[15px] font-semibold tabular-nums">{formatGHS(i.balance)}</span>
              </span>
              <span className="text-muted mt-0.5 block truncate text-xs">{[formatDate(i.invoiceDate), REGISTER_LABEL[i.register], i.invoiceNo].filter(Boolean).join(' · ')}</span>
              {partPaid(i) && <span className="text-muted block text-xs">{partPaid(i)}</span>}
            </Link>
            <div className="mt-2 flex items-center justify-between gap-3">
              <PaymentStateBadge state={i.paymentState} />
              {onPay && (
                <button type="button" className="btn btn-sm" onClick={() => onPay(i)}>
                  Record payment
                </button>
              )}
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}

function emptyText(status: string | undefined, searching: boolean) {
  if (!searching && status === 'pending') return { title: 'Every cheque has cleared', text: 'There are no cheques waiting at the bank.' };
  if (!searching && status === 'unpaid') return { title: 'Everything is paid', text: 'There are no entries with money still to pay.' };
  if (!searching && status === 'voided') return { title: 'Nothing deleted', text: 'Payments you delete are kept here, so you can restore them.' };
  return { title: 'Nothing matches', text: 'Try a different search or filter.' };
}

function PaymentsScreen() {
  const { values, page, set } = useListParams(['view', 'q', 'status', 'method'] as const);
  const cheques = values.view !== 'all';
  const chequeStatus: ChequeStatus = (['pending', 'cleared', 'bounced', 'all', 'unpaid', 'voided'] as const).find((s) => s === values.status) ?? 'pending';
  const method = PAYMENT_METHODS.find((m) => m === values.method);

  const unpaid = values.status === 'unpaid';
  const { can } = useCan();
  const [paying, setPaying] = useState<InvoiceListItem | null>(null);

  const chequeQuery = { page, limit: LIMIT, q: values.q, status: chequeStatus === 'unpaid' ? undefined : chequeStatus };
  const deleted = values.status === 'voided';
  const payQuery = { page, limit: LIMIT, q: values.q, method: deleted ? undefined : method, status: deleted ? ('voided' as const) : undefined };
  const [open, setOpen] = useState<PaymentListItem | null>(null);
  const chequeList = useQuery({ queryKey: ['cheques', chequeQuery], queryFn: () => api('listCheques', { query: chequeQuery }), enabled: cheques && !unpaid, placeholderData: keepPreviousData });
  const payList = useQuery({ queryKey: ['payments', payQuery], queryFn: () => api('listPayments', { query: payQuery }), enabled: !cheques && !unpaid, placeholderData: keepPreviousData });
  const unpaidQuery = { page, limit: LIMIT, q: values.q, owing: 'true' as const };
  const unpaidList = useQuery({ queryKey: ['invoices', unpaidQuery], queryFn: () => api('listInvoices', { query: unpaidQuery }), enabled: unpaid, placeholderData: keepPreviousData });
  // Headline: everything still pending, whatever page or filter is showing.
  const pendingAll = useQuery({ queryKey: ['cheques', 'pending-all'], queryFn: allPendingCheques });
  const payments = cheques ? chequeList : payList;
  const list = unpaid ? unpaidList : payments;
  const pendingTotal = pendingAll.data ? addMoney('0', ...pendingAll.data.data.map((p) => p.amount)) : null;

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader title="Payments & cheques" sub="What has been paid out, and which cheques are still waiting to clear." />

      <div className="mb-4 grid gap-3 sm:mb-6 sm:grid-cols-2">
        <div className="border-warning/50 bg-warning/10 rounded-2xl border p-4 sm:p-5">
          <p className="text-muted font-mono text-[10.5px] tracking-wider uppercase">Cheques not yet cleared</p>
          {pendingTotal ? <p className="font-display mt-1 text-2xl sm:text-3xl font-semibold tabular-nums">{formatGHS(pendingTotal)}</p> : <div className="skeleton mt-2 h-9 w-48" />}
          <p className="text-muted mt-1 text-sm">{pendingAll.data ? `${pendingAll.data.total} ${pendingAll.data.total === 1 ? 'cheque' : 'cheques'}. Mark each one when the bank clears it.` : ' '}</p>
        </div>
        <div className="border-base-300 bg-base-200/60 rounded-2xl border px-4 py-3 text-[13px] sm:p-5 sm:text-sm">
          <p className="text-muted font-mono text-[10.5px] tracking-wider uppercase">How to record a payment</p>
          <p className="mt-1 sm:mt-2">
            Open the invoice from <Link to="/app/registers" className="link">Registers</Link> and choose <strong>Record payment</strong>. Part-payments are fine; the balance updates straight away.
          </p>
        </div>
      </div>

      <div role="tablist" className="tabs tabs-border mb-4 max-sm:scroll-row max-sm:-mx-4 max-sm:flex-nowrap max-sm:px-2 max-sm:whitespace-nowrap max-sm:[&>.tab]:px-2.5">
        <button type="button" role="tab" aria-selected={cheques} className={`tab ${cheques ? 'tab-active' : ''}`} onClick={() => set({ view: undefined, method: undefined, status: undefined })}>
          Cheques
        </button>
        <button type="button" role="tab" aria-selected={!cheques} className={`tab ${!cheques ? 'tab-active' : ''}`} onClick={() => set({ view: 'all', status: undefined })}>
          All payments
        </button>
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <SearchField value={values.q} onChange={(q) => set({ q })} placeholder={unpaid ? 'Search supplier, item or invoice' : cheques ? 'Search cheque no., supplier or bank' : 'Search supplier, reference or invoice'} />
        {cheques ? (
          <Segmented<ChequeStatus>
            label="Cheque status"
            value={chequeStatus}
            onChange={(s) => set({ status: s === 'pending' ? undefined : s })}
            options={[
              { value: 'pending', label: 'Not cleared' },
              { value: 'cleared', label: 'Cleared' },
              { value: 'bounced', label: 'Bounced' },
              { value: 'all', label: 'All' },
              { value: 'unpaid', label: 'Unpaid' },
              { value: 'voided', label: 'Deleted' },
            ]}
          />
        ) : (
          <Segmented<PaymentMethod | 'unpaid' | 'voided'>
            label="Method"
            value={deleted ? 'voided' : unpaid ? 'unpaid' : method}
            onChange={(m) => set(m === 'voided' || m === 'unpaid' ? { method: undefined, status: m } : { method: m, status: undefined })}
            options={[{ value: undefined, label: 'All' }, ...PAYMENT_METHODS.map((m) => ({ value: m, label: METHOD_LABEL[m] })), { value: 'unpaid', label: 'Unpaid' }, { value: 'voided', label: 'Deleted' }]}
          />
        )}
      </div>

      <Panel bodyClass="p-0">
        {list.isPending ? (
          <TableSkeleton />
        ) : list.isError ? (
          <div className="alert alert-error alert-soft m-4">{list.error.message}</div>
        ) : list.data.data.length === 0 ? (
          <div className="p-6">
            <EmptyState icon={Wallet} {...emptyText(cheques ? chequeStatus : values.status, Boolean(values.q))} />
          </div>
        ) : unpaid ? (
          <UnpaidTable rows={unpaidList.data?.data ?? []} dim={list.isPlaceholderData} onPay={can('payments.record') ? setPaying : undefined} />
        ) : (
          <Table rows={payments.data?.data ?? []} cheques={cheques} dim={list.isPlaceholderData} onOpen={setOpen} />
        )}
      </Panel>
      {list.data && list.data.total > 0 && <Pager page={page} limit={LIMIT} total={list.data.total} onPage={(p) => set({ page: String(p) })} />}
      <PaymentPopUp payment={open} onClose={() => setOpen(null)} />
      {paying && <RecordPaymentModal key={paying.id} open onClose={() => setPaying(null)} invoice={paying} />}
    </div>
  );
}

export function PaymentsPage() {
  return (
    <RequirePermission needs={['payments.view']}>
      <PaymentsScreen />
    </RequirePermission>
  );
}
