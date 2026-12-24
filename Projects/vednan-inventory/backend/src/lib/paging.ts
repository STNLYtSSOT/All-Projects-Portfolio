/** Small helpers shared by the list endpoints. */
import type { ListQuery } from '@vednan/shared';

/** The clinic is in Ghana (UTC+0 all year), so "today" is the UTC date. */
export const todayOf = (now: Date) => now.toISOString().slice(0, 10);

/** Database timestamps come back as text in the driver's format; the API sends ISO 8601. */
export const iso = (v: string | Date) => new Date(v).toISOString();
export const isoOrNull = (v: string | Date | null | undefined) => (v ? iso(v) : null);

/** Escape % and _ for ILIKE. */
export const like = (q: string) => `%${q.replace(/[%_\\]/g, '\\$&')}%`;

/** End of an inclusive YYYY-MM-DD range, as the start of the next day. The day after the last one there is has no date. */
export const nextDay = (d: string) => (d >= '9999-12-31' ? 'infinity' : new Date(Date.parse(`${d}T00:00:00Z`) + 86_400_000).toISOString());

type PageInput = Pick<ListQuery, 'page' | 'limit' | 'q' | 'sort'>;

/**
 * Search, sort and page rows already in memory. Used for the short lists
 * (products, suppliers, stock levels: hundreds of rows) whose figures are
 * worked out per row; the long lists (invoices, movements, audit) page in SQL.
 * Same behaviour as the mock API, so the screens act the same on both.
 */
export function paginate<T>(rows: T[], query: PageInput, text?: (row: T) => string, defaultSort?: string) {
  let out = rows;
  const q = query.q?.toLowerCase();
  if (q && text) out = out.filter((r) => text(r).toLowerCase().includes(q));
  const sort = query.sort ?? defaultSort;
  if (sort) {
    const desc = sort.startsWith('-');
    const key = (desc ? sort.slice(1) : sort) as keyof T;
    out = [...out].sort((a, b) => {
      const av = a[key] as unknown;
      const bv = b[key] as unknown;
      const cmp =
        typeof av === 'number' && typeof bv === 'number'
          ? av - bv
          : /^-?\d+(\.\d+)?$/.test(String(av)) && /^-?\d+(\.\d+)?$/.test(String(bv))
            ? Number(av) - Number(bv)
            : String(av ?? '').localeCompare(String(bv ?? ''));
      return desc ? -cmp : cmp;
    });
  }
  const start = (query.page - 1) * query.limit;
  return { data: out.slice(start, start + query.limit), page: query.page, limit: query.limit, total: out.length };
}
