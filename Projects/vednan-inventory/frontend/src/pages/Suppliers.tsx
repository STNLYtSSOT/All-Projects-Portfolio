/** Suppliers with what has been invoiced, what has been paid and what is still owed. */
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { formatGHS, toPesewas, type SupplierKind } from '@vednan/shared';
import { ChevronRight, Phone, Plus, Truck } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { SupplierFormModal } from '../components/forms/SupplierForm.tsx';
import { RequirePermission } from '../components/shell/RequireAuth.tsx';
import { EmptyState } from '../components/ui/EmptyState.tsx';
import { PageHeader, Pager, Panel, SearchField, Segmented, SortHeader, TableSkeleton, useListParams } from '../components/ui/list.tsx';
import { api } from '../lib/api.ts';
import { formatDate, SUPPLIER_KIND_LABEL } from '../lib/format.ts';
import { useCan } from '../lib/session.tsx';

const LIMIT = 25;

function Balance({ amount }: { amount: string }) {
  const owed = toPesewas(amount) > 0;
  return <span className={`tabular-nums ${owed ? 'font-semibold' : 'text-muted'}`}>{owed ? formatGHS(amount) : 'Settled'}</span>;
}

function SuppliersScreen() {
  const navigate = useNavigate();
  const { can } = useCan();
  const [adding, setAdding] = useState(false);
  const { values, page, set } = useListParams(['q', 'kind', 'owed', 'sort'] as const);
  const kind = (['medical', 'general', 'service'] as const).find((k) => k === values.kind);
  const query = { page, limit: LIMIT, q: values.q, kind, withBalance: values.owed === 'true' ? ('true' as const) : undefined, sort: values.sort, active: 'true' as const };
  const list = useQuery({ queryKey: ['suppliers', query], queryFn: () => api('listSuppliers', { query }), placeholderData: keepPreviousData });
  const rows = list.data?.data ?? [];
  const filtered = Boolean(values.q || kind || values.owed);

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader
        title="Suppliers"
        sub="Who you buy from, what you have paid, and what is still owed."
        actions={
          can('suppliers.manage') && (
            <button type="button" className="btn btn-neutral btn-sm" onClick={() => setAdding(true)}>
              <Plus className="size-4" /> Add supplier
            </button>
          )
        }
      />

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <SearchField value={values.q} onChange={(q) => set({ q })} placeholder="Search name, phone or contact" />
        <Segmented<SupplierKind>
          label="Supplier type"
          value={kind}
          onChange={(k) => set({ kind: k })}
          options={[{ value: undefined, label: 'All' }, ...(['medical', 'general', 'service'] as const).map((k) => ({ value: k, label: SUPPLIER_KIND_LABEL[k] }))]}
        />
        <label className="label ml-auto cursor-pointer gap-2 text-sm">
          <input type="checkbox" className="toggle toggle-sm" checked={values.owed === 'true'} onChange={(e) => set({ owed: e.target.checked ? 'true' : undefined })} />
          <span className="text-base-content">Only with a balance</span>
        </label>
      </div>

      <Panel bodyClass="p-0" className="overflow-hidden">
        {list.isPending ? (
          <TableSkeleton />
        ) : list.isError ? (
          <div className="alert alert-error alert-soft m-4">{list.error.message}</div>
        ) : rows.length === 0 ? (
          <div className="p-6">
            <EmptyState
              icon={Truck}
              title={filtered ? 'Nothing matches' : 'No suppliers yet'}
              text={filtered ? 'Try a different search or clear the filters.' : 'Add your first supplier to start recording invoices.'}
              action={
                filtered && (
                  <button type="button" className="btn btn-sm" onClick={() => set({ q: undefined, kind: undefined, owed: undefined })}>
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
                    <SortHeader field="name" sort={values.sort ?? 'name'} onSort={(sort) => set({ sort })}>
                      Supplier
                    </SortHeader>
                    <th>Type</th>
                    <SortHeader field="lastInvoiceDate" sort={values.sort} onSort={(sort) => set({ sort })}>
                      Last invoice
                    </SortHeader>
                    <SortHeader field="totalInvoiced" sort={values.sort} onSort={(sort) => set({ sort })} align="right">
                      Invoiced
                    </SortHeader>
                    <SortHeader field="totalPaid" sort={values.sort} onSort={(sort) => set({ sort })} align="right">
                      Paid
                    </SortHeader>
                    <SortHeader field="balance" sort={values.sort} onSort={(sort) => set({ sort })} align="right">
                      Owed
                    </SortHeader>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((s) => (
                    <tr key={s.id} className="hover:bg-base-200/60 cursor-pointer" onClick={() => navigate(`/app/suppliers/${s.id}`)}>
                      <td>
                        <Link to={`/app/suppliers/${s.id}`} className="font-medium hover:underline" onClick={(e) => e.stopPropagation()}>
                          {s.name}
                        </Link>
                        <span className="text-muted block text-xs">{[s.contactPerson, s.phone].filter(Boolean).join(' · ') || '—'}</span>
                      </td>
                      <td className="text-muted text-sm">{SUPPLIER_KIND_LABEL[s.kind]}</td>
                      <td className="text-sm whitespace-nowrap tabular-nums">{formatDate(s.lastInvoiceDate)}</td>
                      <td className="text-right tabular-nums">{formatGHS(s.totalInvoiced)}</td>
                      <td className="text-right tabular-nums">{formatGHS(s.totalPaid)}</td>
                      <td className="text-right">
                        <Balance amount={s.balance} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <ul className="divide-base-300 divide-y md:hidden">
              {rows.map((s) => (
                <li key={s.id}>
                  <Link to={`/app/suppliers/${s.id}`} className="active:bg-base-200 flex items-center gap-3 px-4 py-3">
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium">{s.name}</p>
                      <p className="text-muted flex items-center gap-1 truncate text-xs">
                        {SUPPLIER_KIND_LABEL[s.kind]}
                        {s.phone && (
                          <>
                            {' · '}
                            <Phone className="size-3" /> {s.phone}
                          </>
                        )}
                      </p>
                    </div>
                    <div className="text-right text-sm">
                      <Balance amount={s.balance} />
                      <p className="text-muted text-xs">owed</p>
                    </div>
                    <ChevronRight className="text-muted size-4" />
                  </Link>
                </li>
              ))}
            </ul>
          </>
        )}
      </Panel>
      {list.data && list.data.total > 0 && <Pager page={page} limit={LIMIT} total={list.data.total} onPage={(p) => set({ page: String(p) })} />}

      <SupplierFormModal open={adding} onClose={() => setAdding(false)} onSaved={(s) => navigate(`/app/suppliers/${s.id}`)} />
    </div>
  );
}

export function SuppliersPage() {
  return (
    <RequirePermission needs={['suppliers.view']}>
      <SuppliersScreen />
    </RequirePermission>
  );
}
