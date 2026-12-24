/**
 * Choosing what leaves a place, for issuing and for moving stock: product and
 * quantity lines, with the server's own plan of which batches will go (earliest
 * expiry first), so what you see is exactly what will be taken off the shelf.
 */
import { useQuery } from '@tanstack/react-query';
import type { IssuePreviewLine, ProductListItem } from '@vednan/shared';
import { AlertTriangle, CheckCircle2, Plus, Trash2, XCircle } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useMemo, useState } from 'react';
import { api } from '../../lib/api.ts';
import { formatDate, formatInt, unitLabel } from '../../lib/format.ts';
import { allProducts } from '../../lib/lists.ts';
import { ease } from '../../lib/motion.ts';
import { Field } from '../ui/form.tsx';
import { ExpiryBadge } from '../ui/StatusBadge.tsx';

type Line = { key: number; productId: string; qty: string };
let nextKey = 1;
const blank = (productId = ''): Line => ({ key: nextKey++, productId, qty: '' });

function useDebounced<T>(value: T, ms: number) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

export function useStockLines(locationId: string, firstProductId?: string) {
  const [lines, setLines] = useState<Line[]>(() => [blank(firstProductId)]);
  // What this place holds, so the list never offers stock that is somewhere else.
  const products = useQuery({
    queryKey: ['products', 'picker', locationId],
    queryFn: () => allProducts({ active: 'true', locationId }),
    enabled: !!locationId,
  });
  const valid = lines.filter((l) => products.data?.data.some((p) => p.id === l.productId) && Number(l.qty) > 0 && Number.isInteger(Number(l.qty)));
  const request = useMemo(() => ({ locationId, lines: valid.map((l) => ({ productId: l.productId, qty: Number(l.qty) })) }), [locationId, JSON.stringify(valid)]); // eslint-disable-line react-hooks/exhaustive-deps
  const debounced = useDebounced(request, 300);
  const preview = useQuery({
    queryKey: ['issue-preview', debounced],
    queryFn: () => api('previewIssue', { body: debounced }),
    enabled: Boolean(debounced.locationId && debounced.lines.length),
    placeholderData: (prev) => prev,
  });
  // The plan on screen belongs to what is typed now, not to a moment ago.
  const settled = debounced === request && !preview.isFetching;
  const planFor = (productId: string) => preview.data?.lines.find((p) => p.productId === productId);
  const allOk = !!preview.data && valid.length > 0 && valid.every((l) => planFor(l.productId)?.ok);
  const repeats = (l: Line, i: number) => !!l.productId && lines.findIndex((x) => x.productId === l.productId) !== i;
  return {
    lines,
    setLines,
    products: products.data?.data ?? [],
    valid,
    request,
    planFor,
    plan: preview.data?.lines ?? [],
    settled,
    allOk,
    repeats,
    hasRepeats: lines.some(repeats),
    reset: () => setLines([blank()]),
  };
}
export type StockLines = ReturnType<typeof useStockLines>;

function Allocation({ plan, product }: { plan: IssuePreviewLine | undefined; product: ProductListItem | undefined }) {
  if (!plan || !product) return null;
  const unit = (n: number) => unitLabel(product.unit, n);
  return (
    <div className={`mt-3 rounded-xl border p-3 text-sm ${plan.ok ? 'border-base-300 bg-base-200/50' : 'border-error/40 bg-error/5'}`}>
      <p className="flex items-center gap-2 font-medium">
        {plan.ok ? <CheckCircle2 className="text-success size-4" /> : <XCircle className="text-error size-4" />}
        {plan.ok ? `Taken from ${plan.allocations.length === 1 ? '1 batch' : `${plan.allocations.length} batches`}` : `Only ${formatInt(plan.available)} ${unit(plan.available)} available here`}
      </p>
      {plan.allocations.length > 0 && (
        <ul className="mt-2 space-y-1">
          {plan.allocations.map((a) => (
            <li key={a.batchId} className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span className="font-mono text-xs">{a.batchNo}</span>
              <span className="text-muted text-xs">expires {formatDate(a.expiryDate)}</span>
              {a.expiryStatus !== 'ok' && <ExpiryBadge status={a.expiryStatus} />}
              <span className="ml-auto tabular-nums">
                {formatInt(a.qty)} {unit(a.qty)}
              </span>
            </li>
          ))}
        </ul>
      )}
      {plan.warning && (
        <p className="text-warning-content bg-warning/20 mt-2 flex items-center gap-2 rounded-lg px-2 py-1 text-xs">
          <AlertTriangle className="size-3.5" /> {plan.warning}
        </p>
      )}
    </div>
  );
}

export function StockLinesEditor({ stock, error }: { stock: StockLines; error?: string }) {
  const { lines, setLines, products, planFor, repeats } = stock;
  const change = (key: number, patch: Partial<Line>) => setLines((ls) => ls.map((x) => (x.key === key ? { ...x, ...patch } : x)));
  return (
    <section>
      <div className="mb-3 flex items-end justify-between">
        <h3 className="text-[15px] font-semibold">What</h3>
        {error && <span className="text-error text-sm">{error}</span>}
      </div>
      <ul className="space-y-3">
        <AnimatePresence initial={false}>
          {lines.map((l, i) => {
            const product = products.find((p) => p.id === l.productId);
            return (
              <motion.li key={l.key} layout initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, height: 0 }} transition={{ duration: 0.2, ease }} className="border-base-300 bg-base-100 rounded-2xl border p-3 sm:p-4">
                <div className="grid grid-cols-[minmax(0,1fr)_5.5rem_auto] items-end gap-3 max-sm:gap-x-2 sm:grid-cols-[1fr_8rem_auto]">
                  <Field label="Product" error={repeats(l, i) ? 'Already on another line' : undefined}>
                    <select className="select w-full" value={product ? l.productId : ''} onChange={(e) => change(l.key, { productId: e.target.value })} aria-label={`Product, line ${i + 1}`}>
                      <option value="">Choose…</option>
                      {products.map((p) => (
                        <option key={p.id} value={p.id} disabled={p.onHand <= 0}>
                          {[p.name, p.strength].filter(Boolean).join(' ')} · {formatInt(p.onHand)} {unitLabel(p.unit, p.onHand)}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field label={product ? `Qty (${unitLabel(product.unit)})` : 'Qty'}>
                    <input className="input w-full tabular-nums" type="number" min={1} inputMode="numeric" value={l.qty} onChange={(e) => change(l.key, { qty: e.target.value })} aria-label={`Quantity, line ${i + 1}`} />
                  </Field>
                  {lines.length > 1 && (
                    <button type="button" className="btn btn-ghost btn-square text-muted" onClick={() => setLines((ls) => ls.filter((x) => x.key !== l.key))} aria-label={`Remove line ${i + 1}`}>
                      <Trash2 className="size-4" />
                    </button>
                  )}
                </div>
                {l.productId && Number(l.qty) > 0 && <Allocation plan={planFor(l.productId)} product={product} />}
              </motion.li>
            );
          })}
        </AnimatePresence>
      </ul>
      <button type="button" className="btn btn-ghost btn-sm mt-3" onClick={() => setLines((ls) => [...ls, blank()])}>
        <Plus className="size-4" /> Add another product
      </button>
    </section>
  );
}

/** Whether the lines can go, in words, for the bar at the bottom. */
export function stockLinesMessage(stock: StockLines, verb: 'issue' | 'move') {
  if (stock.valid.length === 0) return `Choose what to ${verb}.`;
  if (!stock.settled) return 'Checking stock…';
  if (stock.allOk) return `${stock.valid.length} ${stock.valid.length === 1 ? 'product' : 'products'} ready to ${verb}.`;
  return 'Not enough stock for every line.';
}
