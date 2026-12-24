/**
 * The prototype's three registers (medication, general items, services and
 * allowances) as tabs over one invoice list.
 */
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { formatGHS, REGISTERS, toPesewas, type PaymentState, type Register } from '@vednan/shared';
import { BookOpenText, ChevronRight, Plus } from 'lucide-react';
import { Link, useNavigate } from 'react-router';
import { RequirePermission } from '../components/shell/RequireAuth.tsx';
import { EmptyState } from '../components/ui/EmptyState.tsx';
import { PageHeader, Pager, Panel, SearchField, Segmented, SortHeader, TableSkeleton, useListParams } from '../components/ui/list.tsx';
import { InvoiceStatusBadge, PaymentStateBadge } from '../components/ui/StatusBadge.tsx';
import { api } from '../lib/api.ts';
import { formatDate, PAYMENT_STATE_LABEL, REGISTER_LABEL } from '../lib/format.ts';
import { useCan } from '../lib/session.tsx';

const LIMIT = 25;

/** Who can add to which register. */
export function canRecord(can: (p: 'invoices.receive' | 'services.record') => boolean, r: Register) {
  return r === 'service' ? can('services.record') : can('invoices.receive');
}

function RegistersScreen() {
  const navigate = useNavigate();
  const { can } = useCan();
  const { values, page, set } = useListParams(['register', 'q', 'pay', 'status', 'sort'] as const);
  const register: Register = REGISTERS.find((r) => r === values.register) ?? 'medication';
  const pay = (['unpaid', 'part_paid', 'paid'] as const).find((p) => p === values.pay);
  const status = (['draft', 'received', 'voided'] as const).find((s) => s === values.status);
  const query = { page, limit: LIMIT, register, q: values.q, paymentState: pay, status, sort: values.sort };
  const list = useQuery({ queryKey: ['invoices', query], queryFn: () => api('listInvoices', { query }), placeholderData: keepPreviousData });
  const rows = list.data?.data ?? [];
  const filtered = Boolean(values.q || pay || status);
  const newHref = register === 'medication' ? '/app/receive' : `/app/receive?register=${register}`;

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader
        title="Registers"
        sub="Every invoice and allowance, what it cost and how much is still to pay."
        actions={
          canRecord(can, register) && (
            <Link to={newHref} className="btn btn-neutral btn-sm">
              <Plus className="size-4" /> {register === 'service' ? 'Record a service' : 'New invoice'}
            </Link>
          )
        }
      />

      <div role="tablist" className="tabs tabs-border mb-4">
        {REGISTERS.map((r) => (
          <button key={r} type="button" role="tab" aria-selected={r === register} className={`tab ${r === register ? 'tab-active' : ''}`} onClick={() => set({ register: r === 'medication' ? undefined : r, status: undefined })}>
            {REGISTER_LABEL[r]}
          </button>
        ))}
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <SearchField value={values.q} onChange={(q) => set({ q })} placeholder="Search invoice no., supplier or item" />
        <Segmented<PaymentState>
          label="Payment"
          value={pay}
          onChange={(p) => set({ pay: p })}
          options={[{ value: undefined, label: 'All' }, ...(['unpaid', 'part_paid', 'paid'] as const).map((p) => ({ value: p, label: PAYMENT_STATE_LABEL[p] }))]}
        />
        {register === 'medication' && (
          <select className="select select-sm bg-base-100 w-full sm:ml-auto sm:w-48" value={status ?? ''} onChange={(e) => set({ status: e.target.value || undefined })} aria-label="Status">
            <option value="">Any status</option>
            <option value="draft">Waiting to receive</option>
            <option value="received">Received</option>
            <option value="voided">Voided</option>
          </select>
        )}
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
                  <button type="button" className="btn btn-sm" onClick={() => set({ q: undefined, pay: undefined, status: undefined })}>
                    Clear filters
                  </button>
                )
              }
            />
          </div>
        ) : (
          <>
            <div className={`hidden overflow-x-auto md:block ${list.isPlaceholderData ? 'opacity-60' : ''}`}>
              <table className="table">
                <thead>
                  <tr>
                    <SortHeader field="invoiceDate" sort={values.sort ?? '-invoiceDate'} onSort={(sort) => set({ sort })}>
                      Date
                    </SortHeader>
                    <th>{register === 'service' ? 'Paid to' : 'Supplier'}</th>
                    <th>Items</th>
                    <SortHeader field="total" sort={values.sort} onSort={(sort) => set({ sort })} align="right">
                      Total
                    </SortHeader>
                    <SortHeader field="balance" sort={values.sort} onSort={(sort) => set({ sort })} align="right">
                      Still to pay
                    </SortHeader>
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
                      <td className="max-w-48 truncate">{i.supplierName ?? '—'}</td>
                      <td className="max-w-64 truncate text-sm">{i.summary}</td>
                      <td className="text-right tabular-nums">{formatGHS(i.total)}</td>
                      <td className="text-right tabular-nums">{toPesewas(i.balance) > 0 ? formatGHS(i.balance) : <span className="text-muted">—</span>}</td>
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
                  <Link to={`/app/registers/${i.id}`} className="active:bg-base-200 flex items-center gap-3 px-4 py-3">
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium">{i.supplierName ?? i.summary}</p>
                      <p className="text-muted truncate text-xs">
                        {formatDate(i.invoiceDate)} · {i.summary}
                      </p>
                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                        {i.status !== 'voided' && <PaymentStateBadge state={i.paymentState} />}
                        {i.status !== 'received' && <InvoiceStatusBadge status={i.status} />}
                      </div>
                    </div>
                    <p className="font-display font-semibold tabular-nums">{formatGHS(i.total)}</p>
                    <ChevronRight className="text-muted size-4" />
                  </Link>
                </li>
              ))}
            </ul>
          </>
        )}
      </Panel>
      {list.data && list.data.total > 0 && <Pager page={page} limit={LIMIT} total={list.data.total} onPage={(p) => set({ page: String(p) })} />}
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
