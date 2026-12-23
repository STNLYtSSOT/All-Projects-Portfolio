/** The catalogue with live on-hand, status and nearest expiry: a table on desktop, cards on phones. */
import { formatGHS, type ProductListItem } from '@vednan/shared';
import { ChevronRight, ShieldAlert } from 'lucide-react';
import type { ReactNode } from 'react';
import { capitalise, formatDate, formatInt, unitLabel } from '../../lib/format.ts';
import { SortHeader } from '../ui/list.tsx';
import { ExpiryBadge, StockBadge } from '../ui/StatusBadge.tsx';

function productLine(p: ProductListItem) {
  return [p.strength, capitalise(p.form), p.genericName && p.genericName !== p.name ? p.genericName : null].filter(Boolean).join(' · ');
}

interface StockTableProps {
  rows: ProductListItem[];
  /** Showing one place only, so the split between places is left out. */
  onePlace?: boolean;
  /** With this, headings sort and stay in view while the rows scroll. */
  sorting?: { sort: string | undefined; onSort: (sort: string) => void };
  /** With this, each product is a button that opens it. */
  onOpen?: (id: string) => void;
}

export function StockTable({ rows, onePlace, sorting, onOpen }: StockTableProps) {
  const head = (field: string, label: string, align?: 'right'): ReactNode =>
    sorting ? (
      <SortHeader field={field} sort={sorting.sort} onSort={sorting.onSort} align={align}>
        {label}
      </SortHeader>
    ) : (
      <th className={align === 'right' ? 'text-right' : undefined}>{label}</th>
    );
  return (
    <>
      <div className="hidden md:block">
        <table className="table">
          <thead className={sorting ? 'bg-base-100 sticky top-0 z-10' : undefined}>
            <tr>
              {head('name', 'Product')}
              <th>Category</th>
              {head('onHand', 'On hand', 'right')}
              <th>Status</th>
              {head('nearestExpiry', 'First expiry')}
              {head('stockValue', 'Value', 'right')}
            </tr>
          </thead>
          <tbody>
            {rows.map((p) => (
              <tr key={p.id} className="hover:bg-base-200/60 cursor-pointer" onClick={onOpen && (() => onOpen(p.id))}>
                <td>
                  <span className="flex items-center gap-1.5 font-medium">
                    {onOpen ? (
                      <button type="button" className="cursor-pointer text-left hover:underline" onClick={(e) => (e.stopPropagation(), onOpen(p.id))}>
                        {p.name}
                      </button>
                    ) : (
                      p.name
                    )}
                    {p.isControlled && <ShieldAlert className="text-accent size-3.5" aria-label="Controlled drug" />}
                  </span>
                  <span className="text-muted text-xs">{productLine(p)}</span>
                </td>
                <td className="text-muted text-sm">{p.categoryName}</td>
                <td className="text-right whitespace-nowrap tabular-nums">
                  {formatInt(p.onHand)} <span className="text-muted text-xs">{unitLabel(p.unit, p.onHand)}</span>
                  {!onePlace && p.byLocation.length > 1 && <span className="text-muted block text-xs">{p.byLocation.map((l) => `${l.locationName} ${formatInt(l.onHand)}`).join(' · ')}</span>}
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
      <ul className="divide-base-300 divide-y md:hidden">
        {rows.map((p) => {
          const body = (
            <>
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
            </>
          );
          const row = 'active:bg-base-200 flex w-full items-center gap-3 px-4 py-3 text-left';
          return (
            <li key={p.id}>
              {onOpen ? (
                <button type="button" className={row} onClick={() => onOpen(p.id)}>
                  {body}
                </button>
              ) : (
                <div className={row}>{body}</div>
              )}
            </li>
          );
        })}
      </ul>
    </>
  );
}
