/**
 * Stock: the catalogue with live on-hand, status and nearest expiry.
 * Table on desktop, cards on phones. Filters are kept in the URL.
 */
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { formatGHS, type ProductListItem, type StockStatus } from '@vednan/shared';
import { ChevronRight, PackageSearch, Plus, ShieldAlert } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { ProductFormModal } from '../components/forms/ProductForm.tsx';
import { RequirePermission } from '../components/shell/RequireAuth.tsx';
import { EmptyState } from '../components/ui/EmptyState.tsx';
import { PageHeader, Pager, Panel, SearchField, Segmented, SortHeader, TableSkeleton, useListParams } from '../components/ui/list.tsx';
import { ExpiryBadge, StockBadge } from '../components/ui/StatusBadge.tsx';
import { api } from '../lib/api.ts';
import { capitalise, formatDate, formatInt, unitLabel } from '../lib/format.ts';
import { useCan } from '../lib/session.tsx';

const LIMIT = 25;

function productLine(p: ProductListItem) {
  return [p.strength, capitalise(p.form), p.genericName && p.genericName !== p.name ? p.genericName : null].filter(Boolean).join(' · ');
}

function StockScreen() {
  const navigate = useNavigate();
  const { can } = useCan();
  const [adding, setAdding] = useState(false);
  const { values, page, set } = useListParams(['q', 'status', 'category', 'place', 'sort'] as const);
  const status = (['ok', 'low', 'out'] as const).find((s) => s === values.status);

  const categories = useQuery({ queryKey: ['categories'], queryFn: () => api('listCategories') });
  const locations = useQuery({ queryKey: ['locations'], queryFn: () => api('listLocations') });
  const places = (locations.data ?? []).filter((l) => l.isActive);
  const place = places.find((l) => l.id === values.place);
  const query = { page, limit: LIMIT, q: values.q, stockStatus: status, categoryId: values.category, locationId: values.place, sort: values.sort, active: 'true' as const };
  const list = useQuery({ queryKey: ['products', query], queryFn: () => api('listProducts', { query }), placeholderData: keepPreviousData });

  const rows = list.data?.data ?? [];
  const filtered = Boolean(values.q || status || values.category || values.place);

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader
        title="Stock"
        sub={place ? `What is at ${place.name} now. Running low here follows the minimum set for this place.` : 'Everything on the shelves, with what is running low and what expires first.'}
        actions={
          can('catalogue.manage') && (
            <button type="button" className="btn btn-neutral btn-sm" onClick={() => setAdding(true)}>
              <Plus className="size-4" /> Add product
            </button>
          )
        }
      />

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <SearchField value={values.q} onChange={(q) => set({ q })} placeholder="Search name, strength or barcode" />
        <Segmented<StockStatus>
          label="Stock status"
          value={status}
          onChange={(s) => set({ status: s })}
          options={[
            { value: undefined, label: 'All' },
            { value: 'low', label: 'Running low' },
            { value: 'out', label: 'Out of stock' },
            { value: 'ok', label: 'In stock' },
          ]}
        />
        {places.length > 1 && (
          <select className="select select-sm bg-base-100 w-full sm:ml-auto sm:w-44" value={values.place ?? ''} onChange={(e) => set({ place: e.target.value || undefined })} aria-label="Place">
            <option value="">All places</option>
            {places.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name}
              </option>
            ))}
          </select>
        )}
        <select className={`select select-sm bg-base-100 w-full sm:w-44 ${places.length > 1 ? '' : 'sm:ml-auto'}`} value={values.category ?? ''} onChange={(e) => set({ category: e.target.value || undefined })} aria-label="Category">
          <option value="">All categories</option>
          {categories.data?.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </div>

      <Panel bodyClass="p-0" className="overflow-hidden">
        {list.isPending ? (
          <TableSkeleton />
        ) : list.isError ? (
          <div className="alert alert-error alert-soft m-4">{list.error.message}</div>
        ) : rows.length === 0 ? (
          <div className="p-6">
            <EmptyState
              icon={PackageSearch}
              title={filtered ? 'Nothing matches' : 'No products yet'}
              text={filtered ? 'Try a different search or clear the filters.' : 'Add the first product to start tracking stock.'}
              action={
                filtered && (
                  <button type="button" className="btn btn-sm" onClick={() => set({ q: undefined, status: undefined, category: undefined, place: undefined })}>
                    Clear filters
                  </button>
                )
              }
            />
          </div>
        ) : (
          <>
            {/* Desktop table */}
            <div className={`hidden overflow-x-auto md:block ${list.isPlaceholderData ? 'opacity-60' : ''}`}>
              <table className="table">
                <thead>
                  <tr>
                    <SortHeader field="name" sort={values.sort ?? 'name'} onSort={(sort) => set({ sort })}>
                      Product
                    </SortHeader>
                    <th>Category</th>
                    <SortHeader field="onHand" sort={values.sort} onSort={(sort) => set({ sort })} align="right">
                      On hand
                    </SortHeader>
                    <th>Status</th>
                    <SortHeader field="nearestExpiry" sort={values.sort} onSort={(sort) => set({ sort })}>
                      First expiry
                    </SortHeader>
                    <SortHeader field="stockValue" sort={values.sort} onSort={(sort) => set({ sort })} align="right">
                      Value
                    </SortHeader>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((p) => (
                    <tr key={p.id} className="hover:bg-base-200/60 cursor-pointer" onClick={() => navigate(`/app/stock/${p.id}`)}>
                      <td>
                        <Link to={`/app/stock/${p.id}`} className="flex items-center gap-1.5 font-medium hover:underline" onClick={(e) => e.stopPropagation()}>
                          {p.name}
                          {p.isControlled && <ShieldAlert className="text-accent size-3.5" aria-label="Controlled drug" />}
                        </Link>
                        <span className="text-muted text-xs">{productLine(p)}</span>
                      </td>
                      <td className="text-muted text-sm">{p.categoryName}</td>
                      <td className="text-right whitespace-nowrap tabular-nums">
                        {formatInt(p.onHand)} <span className="text-muted text-xs">{unitLabel(p.unit, p.onHand)}</span>
                        {!place && p.byLocation.length > 1 && <span className="text-muted block text-xs">{p.byLocation.map((l) => `${l.locationName} ${formatInt(l.onHand)}`).join(' · ')}</span>}
                      </td>
                      <td>
                        <StockBadge status={p.stockStatus} />
                      </td>
                      <td className="whitespace-nowrap">
                        {p.nearestExpiry && p.nearestExpiryStatus ? (
                          <div className="flex flex-col items-start gap-0.5">
                            <span className="text-sm tabular-nums">{formatDate(p.nearestExpiry)}</span>
                            {p.nearestExpiryStatus !== 'ok' && <ExpiryBadge status={p.nearestExpiryStatus} />}
                          </div>
                        ) : (
                          <span className="text-muted">—</span>
                        )}
                      </td>
                      <td className="text-right tabular-nums">{formatGHS(p.stockValue)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {/* Phone cards */}
            <ul className="divide-base-300 divide-y md:hidden">
              {rows.map((p) => (
                <li key={p.id}>
                  <Link to={`/app/stock/${p.id}`} className="active:bg-base-200 flex items-center gap-3 px-4 py-3">
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium">{p.name}</p>
                      <p className="text-muted truncate text-xs">{productLine(p)}</p>
                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                        <StockBadge status={p.stockStatus} />
                        {p.nearestExpiryStatus && p.nearestExpiryStatus !== 'ok' && <ExpiryBadge status={p.nearestExpiryStatus} />}
                      </div>
                    </div>
                    <div className="text-right">
                      <p className="font-display font-semibold tabular-nums">{formatInt(p.onHand)}</p>
                      <p className="text-muted text-xs">{unitLabel(p.unit, p.onHand)}</p>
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

      <ProductFormModal open={adding} onClose={() => setAdding(false)} onSaved={(p) => navigate(`/app/stock/${p.id}`)} />
    </div>
  );
}

export function StockPage() {
  return (
    <RequirePermission needs={['stock.view']}>
      <StockScreen />
    </RequirePermission>
  );
}
