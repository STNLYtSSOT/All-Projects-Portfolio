/**
 * One product: live figures, its batches in the order they should be used
 * (first to expire, first out) and the full movement history.
 */
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { formatGHS } from '@vednan/shared';
import { ArrowLeft, Pencil, ShieldAlert } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Link, useParams } from 'react-router';
import { ProductFormModal } from '../components/forms/ProductForm.tsx';
import { ProductPlaces } from '../components/forms/ProductPlaces.tsx';
import { RequirePermission } from '../components/shell/RequireAuth.tsx';
import { PageHeader, Pager, Panel, TableSkeleton } from '../components/ui/list.tsx';
import { ExpiryBadge, StockBadge } from '../components/ui/StatusBadge.tsx';
import { api, isApiError } from '../lib/api.ts';
import { capitalise, formatDate, formatDateTime, formatInt, MOVEMENT_LABEL, relativeDays, unitLabel } from '../lib/format.ts';
import { useCan } from '../lib/session.tsx';

const MOVES = 15;

function Stat({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="border-base-300 bg-base-200/60 rounded-2xl border p-3.5 sm:p-4">
      <p className="text-muted font-mono text-[10.5px] tracking-wider uppercase">{label}</p>
      <p className="font-display mt-1 text-lg sm:text-xl font-semibold tabular-nums">{value}</p>
      {note && <p className="text-muted mt-0.5 text-xs">{note}</p>}
    </div>
  );
}

/** Everything about one product: on its own page, and inside the Stock tab's pop-up. */
export function ProductView({ id, back }: { id: string; back?: ReactNode }) {
  const { can } = useCan();
  const [editing, setEditing] = useState(false);
  const [movePage, setMovePage] = useState(1);
  const product = useQuery({ queryKey: ['product', id], queryFn: () => api('getProduct', { params: { id } }) });
  const batches = useQuery({ queryKey: ['product', id, 'batches'], queryFn: () => api('listProductBatches', { params: { id } }) });
  const moves = useQuery({
    queryKey: ['product', id, 'movements', movePage],
    queryFn: () => api('listProductMovements', { params: { id }, query: { page: movePage, limit: MOVES } }),
    placeholderData: keepPreviousData,
  });

  if (product.isError)
    return (
      <div className="mx-auto max-w-6xl">
        {back}
        <div className="alert alert-error alert-soft mt-4">{isApiError(product.error, 'NOT_FOUND') ? 'This product does not exist.' : product.error.message}</div>
      </div>
    );
  const p = product.data;
  const unit = p ? unitLabel(p.unit, p.onHand) : '';
  const expired = (batches.data ?? []).filter((b) => b.expiryStatus === 'expired');
  const expiredQty = expired.reduce((n, b) => n + b.onHand, 0);
  const useFirst = batches.data?.find((b) => b.expiryStatus !== 'expired')?.id;

  return (
    <div className="mx-auto max-w-6xl">
      {!p ? (
        <div className="mb-6 space-y-2">
          {back}
          <div className="skeleton h-9 w-72" />
          <div className="skeleton h-5 w-48" />
        </div>
      ) : (
        <PageHeader
          back={back}
          title={
            <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
              {p.name}
              {p.strength && <span className="font-serif font-normal italic">{p.strength}</span>}
            </span>
          }
          sub={
            <span className="flex flex-wrap items-center gap-2">
              <StockBadge status={p.stockStatus} />
              {p.isControlled && (
                <span className="badge badge-sm badge-outline gap-1">
                  <ShieldAlert className="size-3" /> Controlled
                </span>
              )}
              <span>
                {capitalise(p.form)} · {p.categoryName}
                {p.genericName && p.genericName !== p.name ? ` · ${p.genericName}` : ''}
              </span>
            </span>
          }
          actions={
            can('catalogue.manage') && (
              <button type="button" className="btn btn-sm" onClick={() => setEditing(true)}>
                <Pencil className="size-3.5" /> Edit
              </button>
            )
          }
        />
      )}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {!p ? (
          Array.from({ length: 4 }, (_, i) => <div key={i} className="skeleton h-24 rounded-2xl" />)
        ) : (
          <>
            <Stat
              label="Usable stock"
              value={`${formatInt(p.onHand)} ${unit}`}
              note={expiredQty ? `Plus ${formatInt(expiredQty)} expired, to be written off` : p.packSize > 1 ? `≈ ${formatInt(Math.floor(p.onHand / p.packSize))} packs of ${p.packSize}` : undefined}
            />
            <Stat label="Stock value" value={formatGHS(p.stockValue)} note="At cost" />
            <Stat label="Reorder level" value={formatInt(p.reorderLevel)} note={p.reorderQty ? `Usually order ${formatInt(p.reorderQty)}` : undefined} />
            <Stat
              label="First expiry"
              value={formatDate(p.nearestExpiry)}
              note={batches.data ? `${batches.data.length} ${batches.data.length === 1 ? 'batch' : 'batches'} on the shelf${expired.length ? `, ${expired.length} expired` : ''}` : undefined}
            />
          </>
        )}
      </div>

      {p && <ProductPlaces productId={p.id} unit={p.unit} />}

      <Panel title="Batches" action={<span className="text-muted text-xs">Use from the top: first to expire, first out</span>} className="mt-4 sm:mt-6" bodyClass="p-0">
        {batches.isPending ? (
          <TableSkeleton rows={3} />
        ) : !batches.data?.length ? (
          <p className="text-muted p-5 text-sm">No stock on hand. Received batches will appear here.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="phone-rows table">
              <thead>
                <tr>
                  <th>Batch</th>
                  <th>Expiry</th>
                  <th>Where</th>
                  <th className="text-right">On hand</th>
                  <th className="text-right">Unit cost</th>
                  <th className="text-right">Value</th>
                </tr>
              </thead>
              <tbody>
                {batches.data.map((b) => (
                  <tr key={b.id} className={b.expiryStatus === 'expired' ? 'bg-error/5' : undefined}>
                    <td className="max-sm:col-span-2">
                      <span className="font-mono text-sm">{b.batchNo}</span>
                      {b.id === useFirst && <span className="badge badge-xs badge-neutral ml-2">Use first</span>}
                      <span className="text-muted block text-xs">{b.supplierName ?? '—'}</span>
                    </td>
                    <td className="whitespace-nowrap max-sm:order-1 max-sm:col-span-2 max-sm:flex max-sm:items-center max-sm:gap-2">
                      <span className="text-sm tabular-nums max-sm:text-xs">{formatDate(b.expiryDate)}</span>
                      <div className="mt-0.5">
                        <ExpiryBadge status={b.expiryStatus} label={b.daysToExpiry < 0 ? `Expired ${relativeDays(b.daysToExpiry)}` : b.expiryStatus === 'ok' ? undefined : relativeDays(b.daysToExpiry)} />
                      </div>
                    </td>
                    <td className="text-muted text-sm max-sm:order-2 max-sm:col-span-2 max-sm:text-xs">{b.byLocation.map((l) => `${l.locationName} (${formatInt(l.onHand)})`).join(', ')}</td>
                    <td className="text-right tabular-nums max-sm:font-semibold">
                      {formatInt(b.onHand)}
                      {p && <span className="text-muted text-xs font-normal sm:hidden"> {unitLabel(p.unit, b.onHand)}</span>}
                    </td>
                    <td className="max-sm:text-muted text-right tabular-nums max-sm:order-2 max-sm:text-xs">
                      <span className="sm:hidden">at </span>
                      {formatGHS(b.unitCost)}
                    </td>
                    <td className="text-right tabular-nums max-sm:order-1 max-sm:text-xs">{formatGHS(b.value)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      <Panel title="Movement history" className="mt-4 sm:mt-6" bodyClass="p-0">
        {moves.isPending ? (
          <TableSkeleton rows={5} />
        ) : !moves.data?.data.length ? (
          <p className="text-muted p-5 text-sm">No movements yet.</p>
        ) : (
          <div className={`overflow-x-auto ${moves.isPlaceholderData ? 'opacity-60' : ''}`}>
            <table className="table-sm phone-rows table">
              <thead>
                <tr>
                  <th>When</th>
                  <th>What</th>
                  <th>Batch</th>
                  <th className="text-right">Qty</th>
                  <th>By</th>
                </tr>
              </thead>
              <tbody>
                {moves.data.data.map((m) => (
                  <tr key={m.id}>
                    <td className="max-sm:text-muted text-sm whitespace-nowrap tabular-nums max-sm:order-1 max-sm:text-xs">{formatDateTime(m.movedAt)}</td>
                    <td className="max-sm:col-span-2">
                      <span className="text-sm">{MOVEMENT_LABEL[m.type]}</span>
                      <span className="text-muted block text-xs">{[m.locationName, m.reason].filter(Boolean).join(' · ')}</span>
                    </td>
                    <td className="max-sm:text-muted font-mono text-xs max-sm:order-1 max-sm:truncate">{m.batchNo}</td>
                    <td className={`text-right font-medium tabular-nums ${m.qty > 0 ? 'text-success' : ''}`}>
                      {m.qty > 0 ? '+' : '−'}
                      {formatInt(Math.abs(m.qty))}
                    </td>
                    <td className="text-muted text-sm max-sm:order-1 max-sm:text-xs">{m.createdByName ?? '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
      {moves.data && moves.data.total > MOVES && (
        <div className="pb-2">
          <Pager page={movePage} limit={MOVES} total={moves.data.total} onPage={setMovePage} />
        </div>
      )}

      {p && <ProductFormModal open={editing} onClose={() => setEditing(false)} product={p} />}
    </div>
  );
}

export function ProductDetailPage() {
  const { id = '' } = useParams();
  return (
    <RequirePermission needs={['stock.view']}>
      <ProductView
        key={id}
        id={id}
        back={
          <Link to="/app/stock" className="text-muted hover:text-base-content mb-2 inline-flex items-center gap-1 text-sm">
            <ArrowLeft className="size-4" /> Stock
          </Link>
        }
      />
    </RequirePermission>
  );
}
