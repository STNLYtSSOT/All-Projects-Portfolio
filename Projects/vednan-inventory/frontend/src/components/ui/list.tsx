/**
 * Building blocks for list screens. Filters live in the URL, so a filtered
 * list can be bookmarked, shared, and survives the back button.
 */
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, Search, SlidersHorizontal, X } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router';
import { formatInt } from '../../lib/format.ts';
import { NAV } from '../shell/nav.ts';

/** Read and write list filters in the query string. Changing a filter goes back to page 1. */
export function useListParams<K extends string>(keys: readonly K[]) {
  const [sp, setSp] = useSearchParams();
  const values = Object.fromEntries(keys.map((k) => [k, sp.get(k) ?? undefined])) as Record<K, string | undefined>;
  const page = Math.max(1, Number(sp.get('page') ?? 1) || 1);
  const set = (patch: Partial<Record<K | 'page', string | undefined>>) => {
    setSp(
      (prev) => {
        const next = new URLSearchParams(prev);
        for (const [k, v] of Object.entries(patch)) {
          if (v === undefined || v === '') next.delete(k);
          else next.set(k, String(v));
        }
        if (!('page' in patch)) next.delete('page');
        return next;
      },
      { replace: true },
    );
  };
  return { values, page, set };
}

/** Search box that waits for a pause in typing before filtering. */
export function SearchField({ value, onChange, placeholder, beside }: { /** Leaves room on a phone for the Filters button. */ beside?: boolean; value: string | undefined; onChange: (v: string | undefined) => void; placeholder: string }) {
  const [text, setText] = useState(value ?? '');
  useEffect(() => setText(value ?? ''), [value]);
  useEffect(() => {
    const t = setTimeout(() => {
      if (text.trim() !== (value ?? '')) onChange(text.trim() || undefined);
    }, 250);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text]);
  return (
    <label className={`input input-sm bg-base-100 sm:w-72 ${beside ? 'max-sm:-order-2 max-sm:min-w-0 max-sm:flex-1' : 'w-full'}`}>
      <Search className="text-muted size-4" strokeWidth={1.6} />
      <input type="search" value={text} onChange={(e) => setText(e.target.value)} placeholder={placeholder} aria-label={placeholder} />
      {text && (
        <button type="button" className="btn btn-ghost btn-circle btn-xs" onClick={() => setText('')} aria-label="Clear search">
          <X className="size-3.5" />
        </button>
      )}
    </label>
  );
}

/**
 * Filters that a phone keeps behind a button, which says how many are on. On wider
 * screens they are simply part of the row. Goes last, after a `beside` search box.
 */
export function PhoneFilters({ on, children }: { /** How many of them are in use. */ on: number; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className={`btn btn-sm max-sm:-order-1 sm:hidden ${on || open ? 'btn-neutral' : ''}`} style={{ height: '2.5rem' }} aria-expanded={open} onClick={() => setOpen(!open)}>
        <SlidersHorizontal className="size-4" /> Filters{on > 0 && ` (${on})`}
      </button>
      <div className={open ? 'bg-base-200/60 border-base-300 max-sm:grid max-sm:w-full max-sm:gap-3 max-sm:rounded-2xl max-sm:border max-sm:p-3 sm:contents' : 'hidden sm:contents'}>{children}</div>
    </>
  );
}

/** Segmented filter (All / Running low / Out of stock). */
export function Segmented<V extends string>({ value, options, onChange, label, wrap }: { /** On phones, stack the options over more lines instead of scrolling sideways. */ wrap?: boolean; value: V | undefined; options: { value: V | undefined; label: string; count?: number }[]; onChange: (v: V | undefined) => void; label: string }) {
  return (
    <div role="radiogroup" aria-label={label} className={`bg-base-200 border-base-300 inline-flex max-w-full border p-0.5 ${wrap ? 'flex-wrap rounded-2xl sm:rounded-full' : 'overflow-x-auto rounded-full max-sm:[scrollbar-width:none]'}`}>
      {options.map((o) => {
        const active = o.value === value;
        return (
          <button
            key={o.label}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange(o.value)}
            className={`rounded-full px-3 py-1 text-xs font-medium whitespace-nowrap max-sm:py-1.5 transition-colors ${active ? 'bg-base-100 shadow-sm' : 'text-muted hover:text-base-content'}`}
          >
            {o.label}
            {o.count !== undefined && <span className="text-muted ml-1 tabular-nums">{o.count}</span>}
          </button>
        );
      })}
    </div>
  );
}

/** Table header cell that toggles ?sort=field / -field. */
export function SortHeader({ field, sort, onSort, children, align = 'left' }: { field: string; sort: string | undefined; onSort: (s: string) => void; children: ReactNode; align?: 'left' | 'right' }) {
  const active = sort === field || sort === `-${field}`;
  const desc = sort === `-${field}`;
  return (
    <th className={align === 'right' ? 'text-right' : undefined} aria-sort={active ? (desc ? 'descending' : 'ascending') : 'none'}>
      <button type="button" className={`inline-flex items-center gap-1 hover:underline ${active ? 'text-base-content' : ''}`} onClick={() => onSort(active && !desc ? `-${field}` : field)}>
        {children}
        {active && (desc ? <ArrowDown className="size-3" /> : <ArrowUp className="size-3" />)}
      </button>
    </th>
  );
}

export function Pager({ page, limit, total, onPage }: { page: number; limit: number; total: number; onPage: (p: number) => void }) {
  const pages = Math.max(1, Math.ceil(total / limit));
  const from = total === 0 ? 0 : (page - 1) * limit + 1;
  const to = Math.min(total, page * limit);
  return (
    <div className="text-muted flex items-center justify-between gap-3 px-1 pt-3 text-sm">
      <span className="tabular-nums">
        {formatInt(from)}–{formatInt(to)} of {formatInt(total)}
      </span>
      <div className="join">
        <button type="button" className="btn btn-sm join-item" disabled={page <= 1} onClick={() => onPage(page - 1)} aria-label="Previous page">
          <ChevronLeft className="size-4" />
        </button>
        <span className="btn btn-sm join-item pointer-events-none tabular-nums">
          {page} / {pages}
        </span>
        <button type="button" className="btn btn-sm join-item" disabled={page >= pages} onClick={() => onPage(page + 1)} aria-label="Next page">
          <ChevronRight className="size-4" />
        </button>
      </div>
    </div>
  );
}

/** Rows of grey bars while a table loads. */
export function TableSkeleton({ rows = 8 }: { rows?: number }) {
  return (
    <div className="space-y-2 p-4">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="skeleton h-9 w-full rounded-lg" />
      ))}
    </div>
  );
}

/** Rounded bordered panel used for every block inside the app. */
export function Panel({ title, action, children, className = '', bodyClass = 'p-4 sm:p-5' }: { title?: ReactNode; action?: ReactNode; children: ReactNode; className?: string; bodyClass?: string }) {
  return (
    <section className={`border-base-300 bg-base-100 rounded-2xl border ${className}`}>
      {(title || action) && (
        <header className="border-base-300 flex flex-wrap items-center justify-between gap-3 border-b px-4 py-3 sm:px-5 sm:py-3.5">
          {typeof title === 'string' ? <h3 className="text-[15px] font-semibold">{title}</h3> : title}
          {action}
        </header>
      )}
      <div className={bodyClass}>{children}</div>
    </section>
  );
}

/** Page heading with an optional line underneath and actions on the right. */
export function PageHeader({ title, sub, actions, back }: { title: ReactNode; sub?: ReactNode; actions?: ReactNode; back?: ReactNode }) {
  // A phone already has the tab's name in the bar at the top.
  const named = NAV.some((n) => n.label === title);
  return (
    <div className="mb-4 flex flex-wrap items-end justify-between gap-3 sm:mb-6 sm:gap-4">
      <div className="min-w-0">
        {back}
        <h2 className={`${named ? 'max-sm:sr-only' : ''} text-2xl font-semibold tracking-tight sm:text-3xl`}>{title}</h2>
        {sub && <p className={`text-muted max-sm:text-sm ${named ? 'sm:mt-1' : 'mt-1'}`}>{sub}</p>}
      </div>
      {actions && <div className={`flex flex-wrap gap-2 ${named ? 'max-sm:w-full max-sm:[&>.btn-neutral]:flex-1' : ''}`}>{actions}</div>}
    </div>
  );
}
