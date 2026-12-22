/**
 * Voids waiting for a second administrator: the list on Counts & adjustments, and
 * the notice on an entry someone has asked to void.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { formatGHS, type ApprovalStatus, type VoidRequest } from '@vednan/shared';
import { Ban, Check, Hourglass, X } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { api, isApiError } from '../lib/api.ts';
import { formatDateTime, METHOD_LABEL, REGISTER_LABEL } from '../lib/format.ts';
import { useCan, useSession } from '../lib/session.tsx';
import { ReasonDialog } from './forms/ReasonDialog.tsx';
import { EmptyState } from './ui/EmptyState.tsx';
import { Pager, Panel, Segmented, TableSkeleton, useListParams } from './ui/list.tsx';
import { ApprovalBadge } from './ui/StatusBadge.tsx';

const AFFECTED = ['void-requests', 'invoice', 'invoices', 'products', 'product', 'dashboard', 'alerts', 'suppliers', 'supplier', 'payments', 'cheques'];

/** "Payment of GH₵ 200.00 (Cheque) to Ernest Chemists" */
export function describeVoid(v: VoidRequest) {
  const who = v.supplierName ?? REGISTER_LABEL[v.register];
  return v.kind === 'payment' ? `${v.method ? METHOD_LABEL[v.method] : ''} payment of ${formatGHS(v.amount)} to ${who}`.trim() : `${who}, ${formatGHS(v.amount)}`;
}

function Decision({ v }: { v: VoidRequest }) {
  const qc = useQueryClient();
  const { can } = useCan();
  const me = useSession().data?.user.id;
  const [asking, setAsking] = useState<'approve' | 'reject' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const done = () => {
    for (const k of AFFECTED) void qc.invalidateQueries({ queryKey: [k] });
  };
  const approve = useMutation({
    mutationFn: () => api('approveVoidRequest', { params: { id: v.id }, body: {} }),
    onSuccess: () => (setAsking(null), done()),
    onError: (err) => (setAsking(null), setError(isApiError(err) ? err.message : 'Could not approve. Please try again.')),
  });
  if (v.status !== 'pending' || !can('records.void')) return null;
  if (v.createdBy === me) return <p className="text-muted text-xs">Another administrator must decide</p>;
  return (
    <div>
      <span className="inline-flex gap-1">
        {asking === 'approve' ? (
          <>
            <button type="button" className="btn btn-xs btn-error" disabled={approve.isPending} onClick={() => approve.mutate()}>
              {approve.isPending ? <span className="loading loading-spinner loading-xs" /> : <Ban className="size-3.5" />} Yes, void it
            </button>
            <button type="button" className="btn btn-xs btn-ghost" onClick={() => setAsking(null)}>
              Cancel
            </button>
          </>
        ) : (
          <>
            <button type="button" className="btn btn-xs btn-success btn-soft" onClick={() => (setError(null), setAsking('approve'))}>
              <Check className="size-3.5" /> Approve
            </button>
            <button type="button" className="btn btn-xs btn-ghost" onClick={() => (setError(null), setAsking('reject'))}>
              <X className="size-3.5" /> Reject
            </button>
          </>
        )}
      </span>
      {error && (
        <p role="alert" className="text-error mt-1 max-w-64 text-xs">
          {error}
        </p>
      )}
      <ReasonDialog
        open={asking === 'reject'}
        onClose={() => setAsking(null)}
        title="Keep this record?"
        text={`${describeVoid(v)}. It stays as it is.`}
        confirm="Reject the void"
        danger={false}
        onConfirm={async (note) => {
          await api('rejectVoidRequest', { params: { id: v.id }, body: { note } });
          done();
        }}
      />
    </div>
  );
}

export function VoidsTab() {
  const { values, page, set } = useListParams(['vstatus'] as const);
  const status = (values.vstatus ?? 'pending') as ApprovalStatus | 'all';
  const list = useQuery({ queryKey: ['void-requests', status, page], queryFn: () => api('listVoidRequests', { query: { status: status === 'all' ? undefined : status, page, limit: 20 } }) });
  const pending = useQuery({ queryKey: ['void-requests', 'pending-count'], queryFn: () => api('listVoidRequests', { query: { status: 'pending', limit: 1 } }) });
  return (
    <Panel
      bodyClass="p-0"
      title={
        <Segmented
          label="Status"
          value={status === 'pending' ? undefined : status}
          onChange={(v) => set({ vstatus: v })}
          options={[
            { value: undefined, label: 'Waiting', count: pending.data?.total },
            { value: 'approved', label: 'Approved' },
            { value: 'rejected', label: 'Rejected' },
            { value: 'all', label: 'All' },
          ]}
        />
      }
    >
      {list.isLoading ? (
        <TableSkeleton rows={4} />
      ) : list.isError ? (
        <div className="alert alert-error alert-soft m-4">{list.error.message}</div>
      ) : !list.data?.data.length ? (
        <div className="p-6">
          <EmptyState
            icon={Ban}
            title={status === 'pending' ? 'Nothing waiting for approval' : 'No voids here'}
            text={status === 'pending' ? 'Open an entry in the registers and choose Void to ask for one.' : 'Try another filter.'}
          />
        </div>
      ) : (
        <ul className="divide-base-300 divide-y">
          {list.data.data.map((v) => (
            <li key={v.id} className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3 px-5 py-4">
              <div className="min-w-60 flex-1">
                <p className="flex flex-wrap items-center gap-2">
                  <Link to={`/app/registers/${v.invoiceId}`} className="font-medium hover:underline">
                    {describeVoid(v)}
                  </Link>
                  <ApprovalBadge status={v.status} />
                </p>
                <p className="mt-1 text-sm">{v.reason}</p>
                <p className="text-muted mt-1 text-xs">
                  {v.kind === 'payment' ? 'One payment' : `${REGISTER_LABEL[v.register]} entry`}
                  {v.invoiceNo && (
                    <>
                      {' '}
                      · <span className="font-mono">{v.invoiceNo}</span>
                    </>
                  )}{' '}
                  · asked by {v.requestedByName ?? 'Unknown'}, {formatDateTime(v.createdAt)}
                  {v.decidedAt && ` · ${v.status} by ${v.decidedByName ?? 'Unknown'}, ${formatDateTime(v.decidedAt)}`}
                </p>
                {v.decisionNote && <p className="text-muted text-xs">Note: {v.decisionNote}</p>}
              </div>
              <Decision v={v} />
            </li>
          ))}
        </ul>
      )}
      {list.data && list.data.total > 20 && (
        <div className="border-base-300 border-t p-3">
          <Pager page={page} limit={20} total={list.data.total} onPage={(p) => set({ page: String(p) })} />
        </div>
      )}
    </Panel>
  );
}

/** Voids still waiting on one entry. */
export function usePendingVoids(invoiceId: string) {
  const { canAny } = useCan();
  const q = useQuery({
    queryKey: ['void-requests', 'invoice', invoiceId],
    queryFn: () => api('listVoidRequests', { query: { invoiceId, status: 'pending', limit: 50 } }),
    enabled: canAny(['voids.request', 'records.void']),
  });
  return q.data?.data ?? [];
}

export function PendingVoidNotice({ requests }: { requests: VoidRequest[] }) {
  if (!requests.length) return null;
  return (
    <div className="border-warning/50 bg-warning/10 mb-6 rounded-2xl border px-5 py-1">
      <ul className="divide-warning/30 divide-y">
        {requests.map((v) => (
          <li key={v.id} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 py-3">
            <div className="flex min-w-60 flex-1 gap-3">
              <Hourglass className="mt-0.5 size-5 shrink-0" strokeWidth={1.6} />
              <div>
                <p className="font-medium">{v.kind === 'payment' ? `Waiting for approval: void the ${describeVoid(v)}` : 'Waiting for approval: void this entry'}</p>
                <p className="text-muted text-sm">
                  “{v.reason}” {v.requestedByName ?? 'Unknown'}, {formatDateTime(v.createdAt)}. It still counts until then.
                </p>
              </div>
            </div>
            <Decision v={v} />
          </li>
        ))}
      </ul>
    </div>
  );
}
