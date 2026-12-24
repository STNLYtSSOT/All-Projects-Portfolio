/**
 * Move stock from one place to another, usually from the main store to the
 * pharmacy counter. It stays clinic stock: only where it is changes.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeftRight, ArrowRight, CheckCircle2, MapPin } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { StockLinesEditor, stockLinesMessage, useStockLines } from '../components/forms/StockLines.tsx';
import { RequirePermission } from '../components/shell/RequireAuth.tsx';
import { EmptyState } from '../components/ui/EmptyState.tsx';
import { Field } from '../components/ui/form.tsx';
import { PageHeader, Panel } from '../components/ui/list.tsx';
import { api, isApiError } from '../lib/api.ts';
import { formatDateTime, formatInt } from '../lib/format.ts';
import { useCan } from '../lib/session.tsx';

function MoveScreen() {
  const qc = useQueryClient();
  const { can } = useCan();
  const [sp] = useSearchParams();
  const [fromId, setFromId] = useState('');
  const [toId, setToId] = useState('');
  const [notes, setNotes] = useState('');
  const [tried, setTried] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const stock = useStockLines(fromId, sp.get('product') ?? undefined);

  const locations = useQuery({ queryKey: ['locations'], queryFn: () => api('listLocations') });
  const places = (locations.data ?? []).filter((l) => l.isActive);
  const recent = useQuery({ queryKey: ['transfers', 'recent'], queryFn: () => api('listTransfers', { query: { limit: 6 } }) });

  // Start as main store to pharmacy counter, unless an alert's link says otherwise.
  useEffect(() => {
    if (!locations.data || fromId) return;
    const open = locations.data.filter((l) => l.isActive);
    const to = open.find((l) => l.id === sp.get('to')) ?? open.find((l) => l.type === 'pharmacy') ?? open[1];
    const from = open.find((l) => l.id === sp.get('from') && l.id !== to?.id) ?? open.find((l) => l.type === 'store' && l.id !== to?.id) ?? open.find((l) => l.id !== to?.id);
    setFromId(from?.id ?? '');
    setToId(to?.id ?? '');
  }, [locations.data, fromId, sp]);

  const move = useMutation({
    mutationFn: () =>
      api('createTransfer', {
        body: { fromLocationId: fromId, toLocationId: toId, notes: notes.trim() || null, lines: stock.plan.flatMap((p) => p.allocations.map((a) => ({ batchId: a.batchId, qty: a.qty }))) },
      }),
    onSuccess: (t) => {
      for (const k of ['transfers', 'products', 'product', 'product-batches', 'dashboard', 'alerts', 'issue-preview']) void qc.invalidateQueries({ queryKey: [k] });
      setDone(`Moved ${formatInt(t.lines.reduce((n, l) => n + l.qty, 0))} units from ${t.fromLocationName} to ${t.toLocationName}.`);
      stock.reset();
      setNotes('');
      setTried(false);
    },
  });

  const same = fromId === toId;
  const submit = () => {
    setTried(true);
    setDone(null);
    if (same || !stock.allOk || !stock.settled) return;
    move.mutate();
  };
  const swap = () => {
    setFromId(toId);
    setToId(fromId);
  };
  const options = places.map((l) => (
    <option key={l.id} value={l.id}>
      {l.name}
    </option>
  ));

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader title="Move stock" sub="Top up the pharmacy counter from the main store, or send stock back. Batches are picked earliest expiry first." />

      <AnimatePresence>
        {done && (
          <motion.div role="status" initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="alert alert-success alert-soft mb-6">
            <CheckCircle2 className="size-5" /> {done}
          </motion.div>
        )}
      </AnimatePresence>

      {locations.data && places.length < 2 ? (
        <Panel>
          <EmptyState
            icon={MapPin}
            title="Only one place so far"
            text={can('catalogue.manage') ? 'Add the pharmacy counter as a second place, then stock can be moved to it.' : 'Ask an administrator to add the pharmacy counter as a second place.'}
            action={
              can('catalogue.manage') && (
                <Link to="/app/settings?tab=lists" className="btn btn-sm btn-neutral">
                  Add a place
                </Link>
              )
            }
          />
        </Panel>
      ) : (
        <div className="grid gap-6 lg:grid-cols-5">
          <div className="space-y-6 lg:col-span-3">
            <Panel title="Where">
              <div className="grid gap-4 sm:grid-cols-[1fr_auto_1fr] sm:items-end">
                <Field label="From">
                  <select className="select w-full" value={fromId} onChange={(e) => setFromId(e.target.value)}>
                    {options}
                  </select>
                </Field>
                <button type="button" className="btn btn-ghost btn-square justify-self-center" onClick={swap} aria-label="Swap the two places">
                  <ArrowLeftRight className="size-4 rotate-90 sm:rotate-0" />
                </button>
                <Field label="To" error={same && fromId ? 'Choose a different place' : undefined}>
                  <select className="select w-full" value={toId} onChange={(e) => setToId(e.target.value)}>
                    {options}
                  </select>
                </Field>
                <Field label="Note" className="sm:col-span-3">
                  <input className="input w-full" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Optional, e.g. weekly top-up" maxLength={300} />
                </Field>
              </div>
            </Panel>

            <StockLinesEditor stock={stock} error={tried && stock.valid.length === 0 ? 'Add at least one product and quantity' : undefined} />

            {move.isError && <div className="alert alert-error alert-soft">{isApiError(move.error) ? move.error.message : 'Could not move it. Please try again.'}</div>}
            <div className="border-base-300 bg-base-100/90 sticky bottom-20 z-10 flex flex-wrap items-center justify-between gap-3 rounded-2xl border p-4 shadow-lg backdrop-blur lg:bottom-4">
              <p className="text-muted text-sm">{stockLinesMessage(stock, 'move')}</p>
              <button type="button" className="btn btn-neutral" disabled={move.isPending || same || stock.hasRepeats || (stock.valid.length > 0 && (!stock.allOk || !stock.settled))} onClick={submit}>
                {move.isPending ? <span className="loading loading-spinner loading-xs" /> : <ArrowLeftRight className="size-4" />}
                Move stock
              </button>
            </div>
          </div>

          <Panel title="Recent moves" className="h-fit lg:col-span-2" bodyClass="px-5 py-2">
            {recent.isPending ? (
              <div className="skeleton my-3 h-40 rounded-xl" />
            ) : !recent.data?.data.length ? (
              <p className="text-muted py-6 text-sm">Nothing moved yet.</p>
            ) : (
              <ul className="divide-base-300 divide-y">
                {recent.data.data.map((t) => (
                  <li key={t.id} className="py-3">
                    <p className="flex flex-wrap items-center gap-x-1.5 font-medium">
                      {t.fromLocationName} <ArrowRight className="text-muted size-3.5" aria-label="to" /> {t.toLocationName}
                    </p>
                    <p className="text-muted text-xs">{[formatDateTime(t.createdAt), t.createdByName, t.notes].filter(Boolean).join(' · ')}</p>
                    <ul className="text-muted mt-1 text-sm">
                      {t.lines.slice(0, 4).map((l) => (
                        <li key={l.batchId} className="flex justify-between gap-2">
                          <Link to={`/app/stock/${l.productId}`} className="truncate hover:underline">
                            {l.productName} <span className="font-mono text-xs">{l.batchNo}</span>
                          </Link>
                          <span className="tabular-nums">{formatInt(l.qty)}</span>
                        </li>
                      ))}
                      {t.lines.length > 4 && <li className="text-xs">and {t.lines.length - 4} more</li>}
                    </ul>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>
      )}
    </div>
  );
}

export function MoveStockPage() {
  return (
    <RequirePermission needs={['stock.move']}>
      <MoveScreen />
    </RequirePermission>
  );
}
