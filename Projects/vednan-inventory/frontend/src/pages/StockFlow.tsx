/**
 * Stock leaving a place. Issue: a ward, a department or a patient uses it, so it stops
 * being clinic stock. Move: it goes to another place, usually the pharmacy counter, and
 * still counts. One form shows at a time; the products and the place they come from are
 * shared, so switching sides keeps them.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeftRight, ArrowRight, ArrowUpFromLine, CheckCircle2, MapPin } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router';
import { StockLinesEditor, stockLinesMessage, useStockLines } from '../components/forms/StockLines.tsx';
import { RequirePermission } from '../components/shell/RequireAuth.tsx';
import { EmptyState } from '../components/ui/EmptyState.tsx';
import { Field } from '../components/ui/form.tsx';
import { PageHeader, Panel, Segmented } from '../components/ui/list.tsx';
import { api, isApiError } from '../lib/api.ts';
import { formatDateTime, formatInt } from '../lib/format.ts';
import { useCan } from '../lib/session.tsx';

type Side = 'issue' | 'move';
const SUGGESTED = ['Ward A', 'Ward B', 'Emergency room', 'Maternity', 'Laboratory', 'Outpatients'];
const ABOUT: Record<Side, string> = {
  issue: 'Used by a ward, department or patient. It leaves your stock.',
  move: 'Sent from one place to another. It’s still your stock.',
};

const useIssues = () => useQuery({ queryKey: ['issues', 'recent'], queryFn: () => api('listIssues', { query: { limit: 6 } }) });

function StockFlowScreen() {
  const qc = useQueryClient();
  const { can } = useCan();
  const [sp, setSp] = useSearchParams();
  const side: Side = sp.get('do') === 'move' ? 'move' : 'issue';
  const moving = side === 'move';

  const [fromId, setFromId] = useState('');
  const [toId, setToId] = useState('');
  const [notes, setNotes] = useState('');
  const [issuedTo, setIssuedTo] = useState('');
  const [purpose, setPurpose] = useState('');
  const [tried, setTried] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const stock = useStockLines(fromId, sp.get('product') ?? undefined);

  const locations = useQuery({ queryKey: ['locations'], queryFn: () => api('listLocations') });
  const places = (locations.data ?? []).filter((l) => l.isActive);
  const issues = useIssues();

  // Start as main store to pharmacy counter, unless an alert's link says otherwise.
  useEffect(() => {
    if (!locations.data || fromId) return;
    const open = locations.data.filter((l) => l.isActive);
    const to = open.find((l) => l.id === sp.get('to')) ?? open.find((l) => l.type === 'pharmacy') ?? open[1];
    const from = open.find((l) => l.id === sp.get('from') && l.id !== to?.id) ?? open.find((l) => l.type === 'store' && l.id !== to?.id) ?? open.find((l) => l.id !== to?.id) ?? open[0];
    setFromId(from?.id ?? '');
    setToId(to?.id ?? '');
  }, [locations.data, fromId, sp]);

  const destinations = useMemo(() => [...new Set([...(issues.data?.data ?? []).map((i) => i.issuedTo), ...SUGGESTED])].slice(0, 6), [issues.data]);

  const saved = (message: string) => {
    for (const k of ['issues', 'transfers', 'products', 'product', 'product-batches', 'dashboard', 'alerts', 'issue-preview']) void qc.invalidateQueries({ queryKey: [k] });
    setDone(message);
    stock.reset();
    setTried(false);
  };
  const units = (lines: { qty: number }[]) => formatInt(lines.reduce((n, l) => n + l.qty, 0));
  const issue = useMutation({
    mutationFn: () => api('createIssue', { body: { locationId: fromId, issuedTo: issuedTo.trim(), purpose: purpose.trim() || null, lines: stock.request.lines } }),
    onSuccess: (r) => {
      saved(`Issued ${units(r.lines)} units to ${r.issuedTo}.`);
      setPurpose('');
    },
  });
  const move = useMutation({
    mutationFn: () =>
      api('createTransfer', {
        body: { fromLocationId: fromId, toLocationId: toId, notes: notes.trim() || null, lines: stock.plan.flatMap((p) => p.allocations.map((a) => ({ batchId: a.batchId, qty: a.qty }))) },
      }),
    onSuccess: (t) => {
      saved(`Moved ${units(t.lines)} units from ${t.fromLocationName} to ${t.toLocationName}.`);
      setNotes('');
    },
  });
  const act = moving ? move : issue;
  const busy = issue.isPending || move.isPending;

  const change = (next: Side) => {
    setSp(next === 'move' ? { do: 'move' } : {}, { replace: true });
    setTried(false);
    setDone(null);
    issue.reset();
    move.reset();
    // Issuing may have been from the counter; a move cannot end where it starts.
    if (next === 'move' && fromId === toId) setToId(places.find((l) => l.id !== fromId)?.id ?? '');
  };

  const samePlace = moving && fromId === toId;
  const nobody = !moving && !issuedTo.trim();
  const submit = () => {
    setTried(true);
    setDone(null);
    if (samePlace || nobody || !stock.allOk || !stock.settled) return;
    act.mutate();
  };

  const placeSelect = (label: string, value: string, set: (id: string) => void, error?: string) => (
    <Field label={label} error={error}>
      <select className="select w-full" value={value} onChange={(e) => set(e.target.value)}>
        {places.map((l) => (
          <option key={l.id} value={l.id}>
            {l.name}
          </option>
        ))}
      </select>
    </Field>
  );

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader title="Stock Flow" sub="Send stock out, earliest expiry first." />

      <div className="mb-4 sm:mb-6">
        <Segmented<Side>
          label="Issue or move"
          value={side}
          onChange={(s) => s && s !== side && !busy && change(s)}
          options={[
            { value: 'issue', label: 'Issue' },
            { value: 'move', label: 'Move' },
          ]}
        />
        <p className="text-muted mt-2 text-sm">{ABOUT[side]}</p>
      </div>

      <AnimatePresence>
        {done && (
          <motion.div role="status" initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="alert alert-success alert-soft mb-6">
            <CheckCircle2 className="size-5" /> {done}
          </motion.div>
        )}
      </AnimatePresence>

      {moving && locations.data && places.length < 2 ? (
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
        <div className="grid gap-4 sm:gap-6 lg:grid-cols-5">
          <div className="space-y-4 sm:space-y-6 lg:col-span-3">
            <Panel title="Where">
              {moving ? (
                <div className="grid gap-4 sm:grid-cols-[1fr_auto_1fr] sm:items-end">
                  {placeSelect('From', fromId, setFromId)}
                  <button
                    type="button"
                    className="btn btn-ghost btn-square justify-self-center"
                    onClick={() => {
                      setFromId(toId);
                      setToId(fromId);
                    }}
                    aria-label="Swap the two places"
                  >
                    <ArrowLeftRight className="size-4 rotate-90 sm:rotate-0" />
                  </button>
                  {placeSelect('To', toId, setToId, samePlace && fromId ? 'Choose a different place' : undefined)}
                  <Field label="Note" className="sm:col-span-3">
                    <input className="input w-full" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Optional, e.g. weekly top-up" maxLength={300} />
                  </Field>
                </div>
              ) : (
                <div className="grid gap-4 sm:grid-cols-2">
                  {placeSelect('From', fromId, setFromId)}
                  <Field label="Issued to" error={tried && nobody ? 'Who is it going to?' : undefined}>
                    <input className="input w-full" value={issuedTo} onChange={(e) => setIssuedTo(e.target.value)} placeholder="Ward, department or patient no." maxLength={120} />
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
              )}
            </Panel>

            <StockLinesEditor stock={stock} error={tried && stock.valid.length === 0 ? 'Add at least one product and quantity' : undefined} />

            {act.isError && <div className="alert alert-error alert-soft">{isApiError(act.error) ? act.error.message : `Could not ${side} it. Please try again.`}</div>}
            <div className="border-base-300 bg-base-100/90 sticky bottom-20 z-10 flex items-center justify-between gap-3 rounded-2xl border py-2.5 pr-2.5 pl-4 shadow-lg sm:flex-wrap sm:p-4 backdrop-blur lg:bottom-4">
              <p className="text-muted text-sm">{stockLinesMessage(stock, side)}</p>
              <button type="button" className="btn btn-neutral shrink-0" disabled={busy || samePlace || stock.hasRepeats || (stock.valid.length > 0 && (!stock.allOk || !stock.settled))} onClick={submit}>
                {busy ? <span className="loading loading-spinner loading-xs" /> : moving ? <ArrowLeftRight className="size-4" /> : <ArrowUpFromLine className="size-4" />}
                {moving ? 'Move stock' : 'Issue stock'}
              </button>
            </div>
          </div>

          {moving ? <RecentMoves /> : <RecentIssues />}
        </div>
      )}
    </div>
  );
}

type RecentLine = { key: string; productId: string; productName: string; batchNo: string; qty: number };

/** One past issue or move: a heading, when, and its first few products. */
function RecentEntry({ title, when, lines }: { title: ReactNode; when: string; lines: RecentLine[] }) {
  return (
    <li className="py-3">
      <p className="flex flex-wrap items-center gap-x-1.5 font-medium">{title}</p>
      <p className="text-muted text-xs">{when}</p>
      <ul className="text-muted mt-1 text-sm">
        {lines.slice(0, 4).map((l) => (
          <li key={l.key} className="flex justify-between gap-2">
            <Link to={`/app/stock/${l.productId}`} className="truncate hover:underline">
              {l.productName} <span className="font-mono text-xs">{l.batchNo}</span>
            </Link>
            <span className="tabular-nums">{formatInt(l.qty)}</span>
          </li>
        ))}
        {lines.length > 4 && <li className="text-xs">and {lines.length - 4} more</li>}
      </ul>
    </li>
  );
}

function RecentPanel({ title, loading, empty, children }: { title: string; loading: boolean; /** Shown when there are none. */ empty: string | false; children: ReactNode }) {
  return (
    <Panel title={title} className="h-fit lg:col-span-2" bodyClass="px-4 py-2 sm:px-5">
      {loading ? <div className="skeleton my-3 h-40 rounded-xl" /> : empty ? <p className="text-muted py-6 text-sm">{empty}</p> : <ul className="divide-base-300 divide-y">{children}</ul>}
    </Panel>
  );
}

function RecentIssues() {
  const { data, isPending } = useIssues();
  return (
    <RecentPanel title="Recent issues" loading={isPending} empty={!data?.data.length && 'Nothing issued yet.'}>
      {data?.data.map((i) => (
        <RecentEntry key={i.id} title={i.issuedTo} when={formatDateTime(i.issuedAt)} lines={i.lines.map((l) => ({ ...l, key: l.id }))} />
      ))}
    </RecentPanel>
  );
}

function RecentMoves() {
  const { data, isPending } = useQuery({ queryKey: ['transfers', 'recent'], queryFn: () => api('listTransfers', { query: { limit: 6 } }) });
  return (
    <RecentPanel title="Recent moves" loading={isPending} empty={!data?.data.length && 'Nothing moved yet.'}>
      {data?.data.map((t) => (
        <RecentEntry
          key={t.id}
          title={
            <>
              {t.fromLocationName} <ArrowRight className="text-muted size-3.5" aria-label="to" /> {t.toLocationName}
            </>
          }
          when={[formatDateTime(t.createdAt), t.createdByName, t.notes].filter(Boolean).join(' · ')}
          lines={t.lines.map((l) => ({ ...l, key: l.batchId }))}
        />
      ))}
    </RecentPanel>
  );
}

export function StockFlowPage() {
  return (
    <RequirePermission needs={['stock.move']}>
      <StockFlowScreen />
    </RequirePermission>
  );
}
