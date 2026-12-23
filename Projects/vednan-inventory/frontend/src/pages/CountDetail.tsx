/**
 * One stock count. The storekeeper types what is on the shelf for each batch;
 * differences show as they type. Saving keeps progress, submitting sends it to
 * an administrator, and approval posts the differences as stock adjustments.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { formatGHS, toPesewas, type StockCountDetail } from '@vednan/shared';
import { ArrowLeft, Check, Save, Send, Undo2 } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router';
import { ReasonDialog } from '../components/forms/ReasonDialog.tsx';
import { RequirePermission } from '../components/shell/RequireAuth.tsx';
import { PageHeader, Panel, SearchField, TableSkeleton } from '../components/ui/list.tsx';
import { api, isApiError } from '../lib/api.ts';
import { formatDate, formatDateTime, formatInt } from '../lib/format.ts';
import { useCan, useSession } from '../lib/session.tsx';
import { CountStatusBadge } from './Counts.tsx';

const signed = (n: number) => (n > 0 ? `+${formatInt(n)}` : formatInt(n));

export function CountDetailPage() {
  const { id = '' } = useParams();
  const qc = useQueryClient();
  const { can } = useCan();
  const me = useSession().data?.user.id;
  const count = useQuery({ queryKey: ['counts', 'detail', id], queryFn: () => api('getCount', { params: { id } }) });
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [q, setQ] = useState<string | undefined>();
  const [onlyLeft, setOnlyLeft] = useState(false);
  const [message, setMessage] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const [sendingBack, setSendingBack] = useState(false);
  const c = count.data;

  useEffect(() => {
    if (c) setDraft(Object.fromEntries(c.lines.map((l) => [l.id, l.counted === null ? '' : String(l.counted)])));
  }, [c]);

  const editable = c?.status === 'draft' && can('counts.record');
  const changed = useMemo(
    () => (c ? c.lines.filter((l) => draft[l.id] !== undefined && draft[l.id] !== '' && Number(draft[l.id]) !== l.counted).map((l) => ({ lineId: l.id, counted: Number(draft[l.id]) })) : []),
    [c, draft],
  );
  const done = (next: StockCountDetail, text: string) => {
    qc.setQueryData(['counts', 'detail', id], next);
    void qc.invalidateQueries({ queryKey: ['counts'], predicate: (qq) => qq.queryKey[1] !== 'detail' });
    setMessage({ tone: 'success', text });
  };
  const fail = (err: unknown) => setMessage({ tone: 'error', text: isApiError(err) ? err.message : 'Something went wrong. Please try again.' });

  const save = useMutation({
    mutationFn: () => api('updateCountLines', { params: { id }, body: { lines: changed } }),
    onSuccess: (n) => done(n, 'Progress saved.'),
    onError: fail,
  });
  const submit = useMutation({
    mutationFn: async () => {
      if (changed.length) await api('updateCountLines', { params: { id }, body: { lines: changed } });
      return api('submitCount', { params: { id } });
    },
    onSuccess: (n) => done(n, 'Sent to an administrator for approval.'),
    onError: fail,
  });
  const approve = useMutation({
    mutationFn: () => api('approveCount', { params: { id }, body: {} }),
    onSuccess: (n) => {
      done(n, 'Approved. Differences are now posted to stock.');
      void qc.invalidateQueries({ queryKey: ['products'] });
      void qc.invalidateQueries({ queryKey: ['alerts'] });
      void qc.invalidateQueries({ queryKey: ['dashboard'] });
    },
    onError: fail,
  });

  if (count.isLoading) return <TableSkeleton />;
  if (!c) return <p className="text-muted">This count could not be found.</p>;

  const valueOf = (lineId: string) => {
    const v = draft[lineId];
    return v === undefined || v === '' ? null : Number(v);
  };
  const filled = c.lines.filter((l) => valueOf(l.id) !== null).length;
  const needle = q?.toLowerCase();
  const rows = c.lines.filter((l) => (!needle || `${l.productName} ${l.batchNo}`.toLowerCase().includes(needle)) && (!onlyLeft || valueOf(l.id) === null));
  const off = c.lines.filter((l) => {
    const v = valueOf(l.id);
    return v !== null && v !== l.expected;
  }).length;
  const ownCount = c.submittedBy === me;

  return (
    <RequirePermission needs={['counts.record', 'adjustments.approve']}>
      <PageHeader
        back={
          <Link to="/app/counts?tab=counts" className="btn btn-ghost btn-sm -ml-3">
            <ArrowLeft className="size-4" /> Counts
          </Link>
        }
        title={
          <span className="flex flex-wrap items-center gap-3">
            {c.locationName} count <CountStatusBadge status={c.status} />
          </span>
        }
        sub={`Started ${formatDateTime(c.createdAt)}${c.notes ? ` · ${c.notes}` : ''}`}
        actions={
          <>
            {editable && (
              // On a phone they stay in reach at the bottom while counting down the shelf.
              <div className="border-base-300 bg-base-100/90 flex flex-wrap gap-2 max-sm:fixed max-sm:inset-x-4 max-sm:bottom-20 max-sm:z-10 max-sm:flex-nowrap max-sm:rounded-2xl max-sm:border max-sm:p-2.5 max-sm:shadow-lg max-sm:backdrop-blur max-sm:*:flex-1 max-sm:*:px-2 max-sm:[&_svg]:hidden sm:contents">
                <button type="button" className="btn btn-sm" disabled={!changed.length || save.isPending} onClick={() => (setMessage(null), save.mutate())}>
                  <Save className="size-4" /> Save progress
                </button>
                <button
                  type="button"
                  className="btn btn-sm btn-neutral"
                  disabled={filled < c.lines.length || submit.isPending}
                  title={filled < c.lines.length ? 'Count every line first' : undefined}
                  onClick={() => (setMessage(null), submit.mutate())}
                >
                  <Send className="size-4" /> Submit for approval
                </button>
              </div>
            )}
            {c.status === 'submitted' && can('adjustments.approve') && (
              <>
                <button type="button" className="btn btn-sm" disabled={ownCount} onClick={() => setSendingBack(true)}>
                  <Undo2 className="size-4" /> Send back
                </button>
                <button
                  type="button"
                  className="btn btn-sm btn-success"
                  disabled={ownCount || approve.isPending}
                  title={ownCount ? 'Someone else must approve your own count' : undefined}
                  onClick={() => (setMessage(null), approve.mutate())}
                >
                  <Check className="size-4" /> Approve and post
                </button>
              </>
            )}
          </>
        }
      />
      {message && <p className={`alert alert-soft mb-4 text-sm ${message.tone === 'success' ? 'alert-success' : 'alert-error'}`}>{message.text}</p>}

      <div className="mb-4 grid grid-cols-2 gap-3 max-sm:[&>:first-child]:col-span-2 sm:grid-cols-3">
        <div className="card bg-base-100 border-base-300 border p-3.5 sm:p-4">
          <p className="text-muted text-xs">Counted</p>
          <p className="text-xl font-semibold tabular-nums sm:text-2xl">
            {filled} <span className="text-muted text-base font-normal">of {c.lines.length}</span>
          </p>
          <progress className="progress progress-primary mt-2" value={filled} max={Math.max(c.lines.length, 1)} />
        </div>
        <div className="card bg-base-100 border-base-300 border p-3.5 sm:p-4">
          <p className="text-muted text-xs">Lines that differ</p>
          <p className="text-xl font-semibold tabular-nums sm:text-2xl">{off}</p>
        </div>
        <div className="card bg-base-100 border-base-300 border p-3.5 sm:p-4">
          <p className="text-muted text-xs">Difference in value (saved lines)</p>
          <p className={`text-xl font-semibold tabular-nums sm:text-2xl ${toPesewas(c.varianceValue) < 0 ? 'text-error' : ''}`}>{formatGHS(c.varianceValue)}</p>
        </div>
      </div>

      <Panel
        bodyClass="p-0"
        title={<SearchField value={q} onChange={setQ} placeholder="Find a product or batch" />}
        action={
          editable && (
            <label className="label cursor-pointer gap-2 text-sm">
              <input type="checkbox" className="toggle toggle-sm" checked={onlyLeft} onChange={(e) => setOnlyLeft(e.target.checked)} /> Only lines left to count
            </label>
          )
        }
      >
        <div className="overflow-x-auto">
          <table className="phone-rows table">
            <thead>
              <tr>
                <th>Product</th>
                <th>Batch</th>
                <th className="text-right">Expected</th>
                <th className="w-36 text-right">On the shelf</th>
                <th className="text-right">Difference</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((l) => {
                const v = valueOf(l.id);
                const diff = v === null ? null : v - l.expected;
                return (
                  <tr key={l.id}>
                    <td className="max-sm:col-span-2">
                      <Link className="link-hover font-medium" to={`/app/stock/${l.productId}`}>
                        {l.productName}
                      </Link>
                    </td>
                    <td className="max-sm:order-1 max-sm:col-span-2">
                      <span className="font-mono text-xs">{l.batchNo}</span>
                      <div className="text-muted text-xs max-sm:ml-2 max-sm:inline">expires {formatDate(l.expiryDate)}</div>
                    </td>
                    <td className="max-sm:text-muted text-right tabular-nums max-sm:order-2 max-sm:text-xs">
                      <span className="sm:hidden">Expected </span>
                      {formatInt(l.expected)}
                    </td>
                    <td className="text-right max-sm:row-span-2 max-sm:self-center">
                      {editable ? (
                        <input
                          aria-label={`Counted ${l.productName} ${l.batchNo}`}
                          className="input input-sm w-24 text-right tabular-nums"
                          inputMode="numeric"
                          value={draft[l.id] ?? ''}
                          onChange={(e) => setDraft((d) => ({ ...d, [l.id]: e.target.value.replace(/\D/g, '') }))}
                        />
                      ) : (
                        <span className="tabular-nums">{v === null ? '–' : formatInt(v)}</span>
                      )}
                    </td>
                    <td className={`text-right font-medium tabular-nums max-sm:order-2 max-sm:col-start-3 max-sm:text-xs ${diff === null || diff === 0 ? 'text-muted' : diff < 0 ? 'text-error' : 'text-success'}`}>
                      {diff === null ? '' : diff === 0 ? 'Matches' : signed(diff)}
                    </td>
                  </tr>
                );
              })}
              {rows.length === 0 && (
                <tr>
                  <td colSpan={5} className="text-muted max-sm:col-span-3 py-10 text-center text-sm">
                    {c.lines.length === 0 ? 'There was no stock at this place when the count started.' : 'Nothing matches.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Panel>
      <ReasonDialog
        open={sendingBack}
        onClose={() => setSendingBack(false)}
        title="Send this count back?"
        text="It goes back to counting so the storekeeper can check the lines again."
        confirm="Send back"
        danger={false}
        onConfirm={async (note) => {
          const n = await api('rejectCount', { params: { id }, body: { note } });
          done(n, 'Sent back for a recount.');
        }}
      />
    </RequirePermission>
  );
}
