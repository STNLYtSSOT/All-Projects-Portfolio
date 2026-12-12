/**
 * Issue stock to a ward, the OPD pharmacy or a patient. As you type, the
 * server's own plan shows which batches will be used (earliest expiry first),
 * so what you see is exactly what will be taken off the shelf.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { IssuePreviewLine, ProductListItem } from '@vednan/shared';
import { AlertTriangle, ArrowUpFromLine, CheckCircle2, Plus, Trash2, XCircle } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { RequirePermission } from '../components/shell/RequireAuth.tsx';
import { Field } from '../components/ui/form.tsx';
import { PageHeader, Panel } from '../components/ui/list.tsx';
import { ExpiryBadge } from '../components/ui/StatusBadge.tsx';
import { api, isApiError } from '../lib/api.ts';
import { formatDate, formatDateTime, formatInt, unitLabel } from '../lib/format.ts';
import { ease } from '../lib/motion.ts';

type Line = { key: number; productId: string; qty: string };
let nextKey = 1;
const blank = (): Line => ({ key: nextKey++, productId: '', qty: '' });

const SUGGESTED = ['OPD pharmacy', 'Ward A', 'Ward B', 'Emergency room', 'Maternity', 'Laboratory'];

function useDebounced<T>(value: T, ms: number) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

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

function IssueScreen() {
  const qc = useQueryClient();
  const [locationId, setLocationId] = useState('');
  const [issuedTo, setIssuedTo] = useState('');
  const [purpose, setPurpose] = useState('');
  const [lines, setLines] = useState<Line[]>([blank()]);
  const [tried, setTried] = useState(false);
  const [done, setDone] = useState<string | null>(null);

  const locations = useQuery({ queryKey: ['locations'], queryFn: () => api('listLocations') });
  const products = useQuery({ queryKey: ['products', 'picker'], queryFn: () => api('listProducts', { query: { limit: 100, active: 'true' } }) });
  const recent = useQuery({ queryKey: ['issues', 'recent'], queryFn: () => api('listIssues', { query: { limit: 6 } }) });
  useEffect(() => {
    const first = locations.data?.find((l) => l.isActive);
    if (first && !locationId) setLocationId(first.id);
  }, [locations.data, locationId]);

  const valid = lines.filter((l) => l.productId && Number(l.qty) > 0 && Number.isInteger(Number(l.qty)));
  const request = useMemo(() => ({ locationId, lines: valid.map((l) => ({ productId: l.productId, qty: Number(l.qty) })) }), [locationId, JSON.stringify(valid)]); // eslint-disable-line react-hooks/exhaustive-deps
  const debounced = useDebounced(request, 300);
  const preview = useQuery({
    queryKey: ['issue-preview', debounced],
    queryFn: () => api('previewIssue', { body: debounced }),
    enabled: Boolean(debounced.locationId && debounced.lines.length),
    placeholderData: (prev) => prev,
  });
  const planFor = (productId: string) => preview.data?.lines.find((p) => p.productId === productId);

  const destinations = useMemo(() => {
    const seen = new Set<string>();
    for (const i of recent.data?.data ?? []) seen.add(i.issuedTo);
    for (const s of SUGGESTED) seen.add(s);
    return [...seen].slice(0, 6);
  }, [recent.data]);

  const issue = useMutation({
    mutationFn: () => api('createIssue', { body: { locationId, issuedTo: issuedTo.trim(), purpose: purpose.trim() || null, lines: request.lines } }),
    onSuccess: (res) => {
      for (const k of ['issues', 'products', 'product', 'dashboard', 'issue-preview']) void qc.invalidateQueries({ queryKey: [k] });
      const n = res.lines.reduce((s, l) => s + l.qty, 0);
      setDone(`Issued ${formatInt(n)} units to ${res.issuedTo}.`);
      setLines([blank()]);
      setPurpose('');
      setTried(false);
    },
  });

  const products_ = products.data?.data ?? [];
  const allOk = preview.data && valid.length > 0 && valid.every((l) => planFor(l.productId)?.ok);
  const errors = {
    issuedTo: tried && !issuedTo.trim() ? 'Who is it going to?' : undefined,
    lines: tried && valid.length === 0 ? 'Add at least one product and quantity' : undefined,
  };
  const submit = () => {
    setTried(true);
    setDone(null);
    if (!issuedTo.trim() || valid.length === 0 || !allOk) return;
    issue.mutate();
  };
  const dupes = new Set(lines.filter((l, i) => l.productId && lines.findIndex((x) => x.productId === l.productId) !== i).map((l) => l.productId));

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader title="Issue stock" sub="Send stock to a ward, the pharmacy counter or a patient. Batches are picked earliest expiry first." />

      <AnimatePresence>
        {done && (
          <motion.div role="status" initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="alert alert-success alert-soft mb-6">
            <CheckCircle2 className="size-5" /> {done}
          </motion.div>
        )}
      </AnimatePresence>

      <div className="grid gap-6 lg:grid-cols-5">
        <div className="space-y-6 lg:col-span-3">
          <Panel title="Where to">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="From">
                <select className="select w-full" value={locationId} onChange={(e) => setLocationId(e.target.value)}>
                  {locations.data
                    ?.filter((l) => l.isActive)
                    .map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.name}
                      </option>
                    ))}
                </select>
              </Field>
              <Field label="Issued to" error={errors.issuedTo}>
                <input className="input w-full" value={issuedTo} onChange={(e) => setIssuedTo(e.target.value)} placeholder="Ward, counter or patient no." maxLength={120} />
              </Field>
              <div className="flex flex-wrap gap-1.5 sm:col-span-2">
                {destinations.map((d) => (
                  <button key={d} type="button" className={`badge badge-md cursor-pointer ${issuedTo === d ? 'badge-neutral' : 'badge-outline'}`} onClick={() => setIssuedTo(d)}>
                    {d}
                  </button>
                ))}
              </div>
              <Field label="Purpose" className="sm:col-span-2">
                <input className="input w-full" value={purpose} onChange={(e) => setPurpose(e.target.value)} placeholder="Optional, e.g. weekly top-up" maxLength={300} />
              </Field>
            </div>
          </Panel>

          <section>
            <div className="mb-3 flex items-end justify-between">
              <h3 className="text-[15px] font-semibold">What</h3>
              {errors.lines && <span className="text-error text-sm">{errors.lines}</span>}
            </div>
            <ul className="space-y-3">
              <AnimatePresence initial={false}>
                {lines.map((l, i) => {
                  const product = products_.find((p) => p.id === l.productId);
                  return (
                    <motion.li key={l.key} layout initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, height: 0 }} transition={{ duration: 0.2, ease }} className="border-base-300 bg-base-100 rounded-2xl border p-4">
                      <div className="grid gap-3 sm:grid-cols-[1fr_8rem_auto] sm:items-end">
                        <Field label="Product" error={dupes.has(l.productId) && lines.findIndex((x) => x.productId === l.productId) !== i ? 'Already on another line' : undefined}>
                          <select className="select w-full" value={l.productId} onChange={(e) => setLines((ls) => ls.map((x) => (x.key === l.key ? { ...x, productId: e.target.value } : x)))} aria-label={`Product, line ${i + 1}`}>
                            <option value="">Choose…</option>
                            {products_.map((p) => (
                              <option key={p.id} value={p.id} disabled={p.onHand <= 0}>
                                {[p.name, p.strength].filter(Boolean).join(' ')} · {formatInt(p.onHand)} {unitLabel(p.unit, p.onHand)}
                              </option>
                            ))}
                          </select>
                        </Field>
                        <Field label={product ? `Qty (${unitLabel(product.unit)})` : 'Qty'}>
                          <input className="input w-full tabular-nums" type="number" min={1} inputMode="numeric" value={l.qty} onChange={(e) => setLines((ls) => ls.map((x) => (x.key === l.key ? { ...x, qty: e.target.value } : x)))} aria-label={`Quantity, line ${i + 1}`} />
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

          {issue.isError && <div className="alert alert-error alert-soft">{isApiError(issue.error) ? issue.error.message : 'Could not issue. Please try again.'}</div>}
          <div className="border-base-300 bg-base-100/90 sticky bottom-20 z-10 flex flex-wrap items-center justify-between gap-3 rounded-2xl border p-4 shadow-lg backdrop-blur lg:bottom-4">
            <p className="text-muted text-sm">
              {valid.length === 0
                ? 'Choose what to issue.'
                : preview.isFetching
                  ? 'Checking stock…'
                  : allOk
                    ? `${valid.length} ${valid.length === 1 ? 'product' : 'products'} ready to issue.`
                    : 'Not enough stock for every line.'}
            </p>
            <button type="button" className="btn btn-neutral" disabled={issue.isPending || dupes.size > 0 || (valid.length > 0 && !allOk)} onClick={submit}>
              {issue.isPending ? <span className="loading loading-spinner loading-xs" /> : <ArrowUpFromLine className="size-4" />}
              Issue stock
            </button>
          </div>
        </div>

        <Panel title="Recent issues" className="h-fit lg:col-span-2" bodyClass="px-5 py-2">
          {recent.isPending ? (
            <div className="skeleton my-3 h-40 rounded-xl" />
          ) : !recent.data?.data.length ? (
            <p className="text-muted py-6 text-sm">Nothing issued yet.</p>
          ) : (
            <ul className="divide-base-300 divide-y">
              {recent.data.data.map((i) => (
                <li key={i.id} className="py-3">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="font-medium">{i.issuedTo}</span>
                    <span className="text-muted text-xs whitespace-nowrap">{formatDateTime(i.issuedAt)}</span>
                  </div>
                  <ul className="text-muted mt-0.5 text-sm">
                    {i.lines.slice(0, 3).map((l) => (
                      <li key={l.id} className="flex justify-between gap-2">
                        <Link to={`/app/stock/${l.productId}`} className="truncate hover:underline">
                          {l.productName} <span className="font-mono text-xs">{l.batchNo}</span>
                        </Link>
                        <span className="tabular-nums">{formatInt(l.qty)}</span>
                      </li>
                    ))}
                    {i.lines.length > 3 && <li className="text-xs">and {i.lines.length - 3} more</li>}
                  </ul>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
    </div>
  );
}

export function IssueStockPage() {
  return (
    <RequirePermission needs={['stock.move']}>
      <IssueScreen />
    </RequirePermission>
  );
}
