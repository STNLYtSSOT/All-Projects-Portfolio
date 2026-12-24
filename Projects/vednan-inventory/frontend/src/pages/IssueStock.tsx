/**
 * Issue stock to a ward, a department or a patient. Stock for the pharmacy
 * counter is moved there instead (MoveStock.tsx), so it still counts as stock.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowUpFromLine, CheckCircle2 } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { StockLinesEditor, stockLinesMessage, useStockLines } from '../components/forms/StockLines.tsx';
import { RequirePermission } from '../components/shell/RequireAuth.tsx';
import { Field } from '../components/ui/form.tsx';
import { PageHeader, Panel } from '../components/ui/list.tsx';
import { api, isApiError } from '../lib/api.ts';
import { formatDateTime, formatInt } from '../lib/format.ts';

const SUGGESTED = ['Ward A', 'Ward B', 'Emergency room', 'Maternity', 'Laboratory', 'Outpatients'];

function IssueScreen() {
  const qc = useQueryClient();
  const [locationId, setLocationId] = useState('');
  const [issuedTo, setIssuedTo] = useState('');
  const [purpose, setPurpose] = useState('');
  const stock = useStockLines(locationId);
  const [tried, setTried] = useState(false);
  const [done, setDone] = useState<string | null>(null);

  const locations = useQuery({ queryKey: ['locations'], queryFn: () => api('listLocations') });
  const recent = useQuery({ queryKey: ['issues', 'recent'], queryFn: () => api('listIssues', { query: { limit: 6 } }) });
  useEffect(() => {
    const first = locations.data?.find((l) => l.isActive);
    if (first && !locationId) setLocationId(first.id);
  }, [locations.data, locationId]);

  const destinations = useMemo(() => {
    const seen = new Set<string>();
    for (const i of recent.data?.data ?? []) seen.add(i.issuedTo);
    for (const s of SUGGESTED) seen.add(s);
    return [...seen].slice(0, 6);
  }, [recent.data]);

  const issue = useMutation({
    mutationFn: () => api('createIssue', { body: { locationId, issuedTo: issuedTo.trim(), purpose: purpose.trim() || null, lines: stock.request.lines } }),
    onSuccess: (res) => {
      for (const k of ['issues', 'products', 'product', 'dashboard', 'alerts', 'issue-preview']) void qc.invalidateQueries({ queryKey: [k] });
      const n = res.lines.reduce((s, l) => s + l.qty, 0);
      setDone(`Issued ${formatInt(n)} units to ${res.issuedTo}.`);
      stock.reset();
      setPurpose('');
      setTried(false);
    },
  });

  const errors = {
    issuedTo: tried && !issuedTo.trim() ? 'Who is it going to?' : undefined,
    lines: tried && stock.valid.length === 0 ? 'Add at least one product and quantity' : undefined,
  };
  const submit = () => {
    setTried(true);
    setDone(null);
    if (!issuedTo.trim() || !stock.allOk || !stock.settled) return;
    issue.mutate();
  };

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader title="Issue stock" sub={
          <>
            Stock used by a ward, a department or a patient. Batches are picked earliest expiry first. Filling the pharmacy counter?{' '}
            <Link to="/app/transfer" className="link">
              Move stock
            </Link>{' '}
            instead.
          </>
        } />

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
          </Panel>

          <StockLinesEditor stock={stock} error={errors.lines} />

          {issue.isError && <div className="alert alert-error alert-soft">{isApiError(issue.error) ? issue.error.message : 'Could not issue. Please try again.'}</div>}
          <div className="border-base-300 bg-base-100/90 sticky bottom-20 z-10 flex flex-wrap items-center justify-between gap-3 rounded-2xl border p-4 shadow-lg backdrop-blur lg:bottom-4">
            <p className="text-muted text-sm">
              {stockLinesMessage(stock, 'issue')}
            </p>
            <button type="button" className="btn btn-neutral" disabled={issue.isPending || stock.hasRepeats || (stock.valid.length > 0 && (!stock.allOk || !stock.settled))} onClick={submit}>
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
