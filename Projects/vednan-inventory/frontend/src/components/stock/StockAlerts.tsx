/**
 * What needs attention in stock: products to reorder, batches near their expiry,
 * and places to top up from another place. Used short on the page and in full in
 * the pop-up.
 */
import { formatGHS, type ExpiryAlert, type LowStockAlert, type PlaceStockAlert } from '@vednan/shared';
import { CheckCircle2 } from 'lucide-react';
import { Link } from 'react-router';
import { formatDate, formatInt, relativeDays, unitLabel } from '../../lib/format.ts';
import { useCan } from '../../lib/session.tsx';
import { ExpiryBadge } from '../ui/StatusBadge.tsx';

export const ALERT_LISTS = ['low', 'expiring', 'topup'] as const;
export type AlertList = (typeof ALERT_LISTS)[number];

/** The card counts 30 days; this list looks 90 days ahead, so its name says so. */
export const EXPIRY_LIST_DAYS = 90;

export const ALERT_INFO: Record<AlertList, { label: string; sub: string; clear: string }> = {
  low: { label: 'Needs reordering', sub: 'At or below the reorder level, most urgent first', clear: 'Everything is above its reorder level.' },
  expiring: { label: `Expiring soon (${EXPIRY_LIST_DAYS} days)`, sub: `Expires in the next ${EXPIRY_LIST_DAYS} days or already expired, earliest first`, clear: `No stock expires in the next ${EXPIRY_LIST_DAYS} days.` },
  topup: { label: 'Top up from another place', sub: 'Low in one place, with stock you can move from another', clear: 'Every place has enough.' },
};

export type AlertData = { low: LowStockAlert[] | undefined; expiring: ExpiryAlert[] | undefined; topup: PlaceStockAlert[] | undefined };

interface AlertRowsProps {
  list: AlertList;
  data: AlertData;
  /** Only the first few, for the page. */
  limit?: number;
  /** With this, each product is a button that opens it. */
  onOpen?: (productId: string) => void;
}

export function AlertRows({ list, data, limit, onOpen }: AlertRowsProps) {
  const { can } = useCan();
  if (!data[list]!.length)
    return (
      <p className="text-muted flex items-center gap-2 px-4 py-6 text-sm sm:px-5">
        <CheckCircle2 className="text-success size-4" /> {ALERT_INFO[list].clear}
      </p>
    );
  const name = (id: string, text: string) =>
    onOpen ? (
      <button type="button" className="block max-w-full cursor-pointer truncate text-left font-medium hover:underline" onClick={(e) => (e.stopPropagation(), onOpen(id))}>
        {text}
      </button>
    ) : (
      <span className="block truncate font-medium">{text}</span>
    );
  const row = (id: string) => ({ className: 'hover:bg-base-200/60 cursor-pointer', onClick: onOpen && (() => onOpen(id)) });
  const head = onOpen ? 'bg-base-100 sticky top-0 z-10' : undefined;

  if (list === 'low')
    return (
      <table className="table">
        <thead className={head}>
          <tr>
            <th>Product</th>
            <th className="hidden sm:table-cell">Last supplier</th>
            <th className="text-right">On hand</th>
            <th className="text-right">Order</th>
          </tr>
        </thead>
        <tbody>
          {data.low!.slice(0, limit).map((a) => (
            <tr key={a.productId} {...row(a.productId)}>
              <td className="w-full max-w-0">
                {name(a.productId, a.productName)}
                <span className="text-muted block truncate text-xs">{a.categoryName}</span>
              </td>
              <td className="text-muted hidden text-sm whitespace-nowrap sm:table-cell">{a.lastSupplierName ?? '—'}</td>
              <td className="text-right whitespace-nowrap tabular-nums">
                <span className={a.onHand <= 0 ? 'text-error font-medium' : ''}>{formatInt(a.onHand)}</span>
                <span className="text-muted block text-xs">min {formatInt(a.reorderLevel)}</span>
              </td>
              <td className="text-right whitespace-nowrap tabular-nums">
                {formatInt(a.suggestedOrderQty)} <span className="text-muted text-xs">{unitLabel(a.unit, a.suggestedOrderQty)}</span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    );

  if (list === 'expiring')
    return (
      <table className="table">
        <thead className={head}>
          <tr>
            <th>Product</th>
            <th>Expiry</th>
            <th className="hidden text-right sm:table-cell">Left</th>
            <th className="text-right">Value</th>
          </tr>
        </thead>
        <tbody>
          {data.expiring!.slice(0, limit).map((e) => (
            <tr key={e.batchId} {...row(e.productId)}>
              <td className="w-full max-w-0">
                {name(e.productId, e.productName)}
                <span className="text-muted block truncate font-mono text-xs">{e.batchNo}</span>
              </td>
              <td className="whitespace-nowrap">
                <span className="mb-0.5 block text-sm tabular-nums">{formatDate(e.expiryDate)}</span>
                <ExpiryBadge status={e.expiryStatus} label={e.daysToExpiry < 0 ? `Expired ${relativeDays(e.daysToExpiry)}` : relativeDays(e.daysToExpiry)} />
              </td>
              <td className="hidden text-right tabular-nums sm:table-cell">{formatInt(e.onHand)}</td>
              <td className="text-right whitespace-nowrap tabular-nums">{formatGHS(e.value)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    );

  return (
    <table className="table">
      <thead className={head}>
        <tr>
          <th>Product</th>
          <th className="text-right">Left there</th>
          <th className="hidden sm:table-cell">Can come from</th>
          <th>
            <span className="sr-only">Move</span>
          </th>
        </tr>
      </thead>
      <tbody>
        {data.topup!.slice(0, limit).map((a) => (
          <tr key={`${a.locationId}-${a.productId}`} {...row(a.productId)}>
            <td className="w-full max-w-0">
              {name(a.productId, a.productName)}
              <span className="text-muted block truncate text-xs">
                {a.locationName}
                {a.minLevel ? `, minimum ${formatInt(a.minLevel)}` : ''}
              </span>
            </td>
            <td className={`text-right whitespace-nowrap tabular-nums ${a.onHand <= 0 ? 'text-error font-medium' : ''}`}>{a.onHand <= 0 ? 'None left' : `${formatInt(a.onHand)} ${unitLabel(a.unit, a.onHand)}`}</td>
            <td className="text-muted hidden text-sm whitespace-nowrap sm:table-cell">{a.fromLocationName ? `${formatInt(a.elsewhere)} in ${a.fromLocationName}` : 'None elsewhere, reorder'}</td>
            <td className="text-right">
              {can('stock.move') && a.fromLocationId && (
                <Link to={`/app/stock-flow?do=move&from=${a.fromLocationId}&to=${a.locationId}&product=${a.productId}`} className="btn btn-xs" aria-label={`Move ${a.productName} to ${a.locationName}`} onClick={(e) => e.stopPropagation()}>
                  Move
                </Link>
              )}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
