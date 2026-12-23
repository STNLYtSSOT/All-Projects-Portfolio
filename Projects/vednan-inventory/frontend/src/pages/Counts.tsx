/**
 * Stock counts and adjustments. Nothing here changes stock straight away:
 * a storekeeper records what is on the shelf (or asks to write off broken or
 * expired stock), and an administrator approves it. Approval posts the movement and
 * lands in the audit log. Nobody can approve their own request. Voids asked for in
 * the registers wait here for a second administrator too.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ADJUSTMENT_TYPES, formatGHS, type Adjustment, type AdjustmentType, type ApprovalStatus, type CountStatus, type StockCount } from '@vednan/shared';
import { Check, ClipboardCheck, ClipboardList, Plus, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { ReasonDialog } from '../components/forms/ReasonDialog.tsx';
import { RequirePermission } from '../components/shell/RequireAuth.tsx';
import { VoidsTab } from '../components/VoidRequests.tsx';
import { EmptyState } from '../components/ui/EmptyState.tsx';
import { Field, Modal } from '../components/ui/form.tsx';
import { PageHeader, Pager, Panel, Segmented, TableSkeleton, useListParams } from '../components/ui/list.tsx';
import { ApprovalBadge } from '../components/ui/StatusBadge.tsx';
import { api, isApiError } from '../lib/api.ts';
import { formatDate, formatDateTime, formatInt, unitLabel } from '../lib/format.ts';
import { useCan, useSession } from '../lib/session.tsx';

export const ADJUSTMENT_LABEL: Record<AdjustmentType, string> = { adjust: 'Correction', return: 'Returned to supplier', expire: 'Expired', damage: 'Damaged' };
export const COUNT_LABEL: Record<CountStatus, string> = { draft: 'Counting', submitted: 'Waiting for approval', approved: 'Approved', rejected: 'Sent back' };
const COUNT_TONE: Record<CountStatus, string> = { draft: 'badge-info', submitted: 'badge-warning', approved: 'badge-success', rejected: 'badge-ghost' };

export function CountStatusBadge({ status }: { status: CountStatus }) {
  return <span className={`badge badge-sm badge-soft ${COUNT_TONE[status]}`}>{COUNT_LABEL[status]}</span>;
}

const signed = (n: number) => (n > 0 ? `+${formatInt(n)}` : formatInt(n));

/* ---------- Request an adjustment ---------- */

function AdjustmentDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const qc = useQueryClient();
  const [locationId, setLocationId] = useState('');
  const [productId, setProductId] = useState('');
  const [batchId, setBatchId] = useState('');
  const [type, setType] = useState<AdjustmentType>('damage');
  const [qty, setQty] = useState('');
  const [direction, setDirection] = useState<'out' | 'in'>('out');
  const [reason, setReason] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setProductId('');
    setBatchId('');
    setType('damage');
    setQty('');
    setDirection('out');
    setReason('');
    setErrors({});
    setFormError(null);
  }, [open]);

  const locations = useQuery({ queryKey: ['locations'], queryFn: () => api('listLocations') });
  useEffect(() => {
    if (!locationId && locations.data?.[0]) setLocationId(locations.data.find((l) => l.type === 'store')?.id ?? locations.data[0].id);
  }, [locations.data, locationId]);
  const products = useQuery({ queryKey: ['products', 'all-active'], queryFn: () => api('listProducts', { query: { limit: 100, sort: 'name' } }), enabled: open });
  const batches = useQuery({
    queryKey: ['product-batches', productId],
    queryFn: () => api('listProductBatches', { params: { id: productId }, query: {} }),
    enabled: !!productId,
  });
  const here = useMemo(
    () => (batches.data ?? []).map((b) => ({ ...b, here: b.byLocation.find((l) => l.locationId === locationId)?.onHand ?? 0 })).filter((b) => b.here > 0),
    [batches.data, locationId],
  );
  const product = products.data?.data.find((p) => p.id === productId);
  const batch = here.find((b) => b.id === batchId);

  const save = useMutation({
    mutationFn: () => {
      const n = Number(qty);
      return api('createAdjustment', { body: { locationId, batchId, type, qtyChange: type === 'adjust' && direction === 'in' ? n : -n, reason: reason.trim() } });
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['adjustments'] });
      onClose();
    },
    onError: (err) => setFormError(isApiError(err) ? err.message : 'Could not send the request. Please try again.'),
  });

  const submit = () => {
    const e: Record<string, string> = {};
    if (!batchId) e.batchId = 'Pick the batch';
    const n = Number(qty);
    if (!qty || !Number.isInteger(n) || n <= 0) e.qty = 'Enter a whole number above 0';
    else if (batch && (type !== 'adjust' || direction === 'out') && n > batch.here) e.qty = `Only ${formatInt(batch.here)} of this batch here`;
    if (!reason.trim()) e.reason = 'Say what happened. It is kept in the audit log.';
    setErrors(e);
    setFormError(null);
    if (Object.keys(e).length === 0) save.mutate();
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Request a stock adjustment"
      footer={
        <>
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="btn btn-neutral" disabled={save.isPending} onClick={submit}>
            {save.isPending && <span className="loading loading-spinner loading-xs" />}
            Send for approval
          </button>
        </>
      }
    >
      <div className="space-y-4">
        <p className="text-muted text-sm">Stock only changes once an administrator approves this.</p>
        {formError && <p className="alert alert-error alert-soft text-sm">{formError}</p>}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Where">
            <select className="select w-full" value={locationId} onChange={(e) => (setLocationId(e.target.value), setBatchId(''))}>
              {locations.data?.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="What happened">
            <select className="select w-full" value={type} onChange={(e) => setType(e.target.value as AdjustmentType)}>
              {ADJUSTMENT_TYPES.map((t) => (
                <option key={t} value={t}>
                  {ADJUSTMENT_LABEL[t]}
                </option>
              ))}
            </select>
          </Field>
        </div>
        <Field label="Product">
          <select className="select w-full" value={productId} onChange={(e) => (setProductId(e.target.value), setBatchId(''))}>
            <option value="">Choose a product</option>
            {products.data?.data.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </Field>
        {productId && (
          <Field label="Batch" error={errors.batchId}>
            {batches.isLoading ? (
              <span className="loading loading-dots loading-sm" />
            ) : here.length === 0 ? (
              <p className="text-muted text-sm">None of this product is at the chosen place.</p>
            ) : (
              <div className="grid gap-2">
                {here.map((b) => (
                  <label key={b.id} className={`flex cursor-pointer items-center gap-3 rounded-xl border p-3 text-sm ${batchId === b.id ? 'border-primary bg-primary/5' : 'border-base-300'}`}>
                    <input type="radio" className="radio radio-sm" name="batch" checked={batchId === b.id} onChange={() => setBatchId(b.id)} />
                    <span className="font-mono text-xs">{b.batchNo}</span>
                    <span className="text-muted text-xs">expires {formatDate(b.expiryDate)}</span>
                    <span className="ml-auto tabular-nums">
                      {formatInt(b.here)} {product ? unitLabel(product.unit, b.here) : ''}
                    </span>
                  </label>
                ))}
              </div>
            )}
          </Field>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          {type === 'adjust' && (
            <Field label="Direction">
              <select className="select w-full" value={direction} onChange={(e) => setDirection(e.target.value as 'in' | 'out')}>
                <option value="out">Fewer than recorded</option>
                <option value="in">More than recorded (found)</option>
              </select>
            </Field>
          )}
          <Field label="Quantity" error={errors.qty}>
            <input className="input w-full" inputMode="numeric" value={qty} onChange={(e) => setQty(e.target.value.replace(/\D/g, ''))} placeholder="0" />
          </Field>
        </div>
        <Field label="Reason" error={errors.reason}>
          <textarea className="textarea w-full" rows={2} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Two bottles broke when the shelf fell" />
        </Field>
      </div>
    </Modal>
  );
}

/* ---------- Adjustments tab ---------- */

function AdjustmentsTab() {
  const qc = useQueryClient();
  const { can } = useCan();
  const me = useSession().data?.user.id;
  const { values, page, set } = useListParams(['status'] as const);
  const status = (values.status ?? 'pending') as ApprovalStatus | 'all';
  const [adding, setAdding] = useState(false);
  const [rejecting, setRejecting] = useState<Adjustment | null>(null);
  const [error, setError] = useState<string | null>(null);
  const list = useQuery({
    queryKey: ['adjustments', status, page],
    queryFn: () => api('listAdjustments', { query: { status: status === 'all' ? undefined : status, page, limit: 20 } }),
  });
  const pending = useQuery({ queryKey: ['adjustments', 'pending-count'], queryFn: () => api('listAdjustments', { query: { status: 'pending', limit: 1 } }) });
  const done = () => {
    void qc.invalidateQueries({ queryKey: ['adjustments'] });
    void qc.invalidateQueries({ queryKey: ['products'] });
    void qc.invalidateQueries({ queryKey: ['alerts'] });
    void qc.invalidateQueries({ queryKey: ['dashboard'] });
  };
  const approve = useMutation({
    mutationFn: (id: string) => api('approveAdjustment', { params: { id }, body: {} }),
    onSuccess: done,
    onError: (err) => setError(isApiError(err) ? err.message : 'Could not approve.'),
  });

  const actions = (a: Adjustment) => {
    if (a.status !== 'pending' || !can('adjustments.approve')) return null;
    const own = a.createdBy === me;
    return (
      <span className="inline-flex gap-1" title={own ? 'Someone else must approve your own request' : undefined}>
        <button type="button" className="btn btn-xs btn-success btn-soft" disabled={own || approve.isPending} onClick={() => (setError(null), approve.mutate(a.id))}>
          <Check className="size-3.5" /> Approve
        </button>
        <button type="button" className="btn btn-xs btn-ghost" disabled={own} onClick={() => setRejecting(a)}>
          <X className="size-3.5" /> Reject
        </button>
      </span>
    );
  };

  return (
    <Panel
      bodyClass="p-0"
      title={
        <Segmented
          label="Status"
          value={status === 'pending' ? undefined : status}
          onChange={(v) => set({ status: v })}
          options={[
            { value: undefined, label: 'Waiting', count: pending.data?.total },
            { value: 'approved', label: 'Approved' },
            { value: 'rejected', label: 'Rejected' },
            { value: 'all', label: 'All' },
          ]}
        />
      }
      action={
        can('adjustments.request') && (
          <button type="button" className="btn btn-sm btn-neutral" onClick={() => setAdding(true)}>
            <Plus className="size-4" /> Request adjustment
          </button>
        )
      }
    >
      {error && <p className="alert alert-error alert-soft m-4 text-sm">{error}</p>}
      {list.isLoading ? (
        <TableSkeleton rows={4} />
      ) : list.isError ? (
        <div className="alert alert-error alert-soft m-4">{list.error.message}</div>
      ) : !list.data?.data.length ? (
        <div className="p-6">
          <EmptyState
            icon={ClipboardCheck}
            title={status === 'pending' ? 'Nothing waiting for approval' : 'No adjustments here'}
            text={status === 'pending' ? 'Write-offs and corrections that need an administrator will appear here.' : 'Try another filter.'}
          />
        </div>
      ) : (
        <>
          <ul className="divide-base-300 divide-y md:hidden">
            {list.data.data.map((a) => (
              <li key={a.id} className="space-y-1.5 px-4 py-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate font-medium">{a.productName}</p>
                    <p className="text-muted truncate text-xs">
                      <span className="font-mono">{a.batchNo}</span> · {a.locationName} · {ADJUSTMENT_LABEL[a.type]}
                    </p>
                  </div>
                  <p className={`font-display font-semibold tabular-nums ${a.qtyChange < 0 ? 'text-error' : 'text-success'}`}>{signed(a.qtyChange)}</p>
                </div>
                <p className="text-sm">{a.reason}</p>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-muted text-xs">
                    {a.requestedByName ?? 'Unknown'} · {formatDateTime(a.createdAt)}
                  </span>
                  {actions(a) ?? <ApprovalBadge status={a.status} />}
                </div>
              </li>
            ))}
          </ul>
          <div className="hidden overflow-x-auto md:block">
          <table className="table">
            <thead>
              <tr>
                <th>Requested</th>
                <th>Product and batch</th>
                <th>Type</th>
                <th className="text-right">Change</th>
                <th>Reason</th>
                <th>Status</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {list.data.data.map((a) => {
                return (
                  <tr key={a.id}>
                    <td className="whitespace-nowrap">
                      <div>{formatDateTime(a.createdAt)}</div>
                      <div className="text-muted text-xs">{a.requestedByName ?? 'Unknown'}</div>
                    </td>
                    <td>
                      <Link className="link-hover font-medium" to={`/app/stock/${a.productId}`}>
                        {a.productName}
                      </Link>
                      <div className="text-muted text-xs">
                        <span className="font-mono">{a.batchNo}</span> · {a.locationName}
                      </div>
                    </td>
                    <td>{ADJUSTMENT_LABEL[a.type]}</td>
                    <td className={`text-right font-medium tabular-nums ${a.qtyChange < 0 ? 'text-error' : 'text-success'}`}>{signed(a.qtyChange)}</td>
                    <td className="max-w-64">
                      <p className="line-clamp-2">{a.reason}</p>
                      {a.decisionNote && <p className="text-muted text-xs">Note: {a.decisionNote}</p>}
                    </td>
                    <td>
                      <ApprovalBadge status={a.status} />
                    </td>
                    <td className="text-right whitespace-nowrap">
                      {actions(a)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        </>
      )}
      {list.data && list.data.total > 20 && (
        <div className="border-base-300 border-t p-3">
          <Pager page={page} limit={20} total={list.data.total} onPage={(p) => set({ page: String(p) })} />
        </div>
      )}
      <AdjustmentDialog open={adding} onClose={() => setAdding(false)} />
      <ReasonDialog
        open={!!rejecting}
        onClose={() => setRejecting(null)}
        title="Reject this adjustment?"
        text={rejecting ? `${rejecting.productName}, ${signed(rejecting.qtyChange)}. Stock will not change.` : ''}
        confirm="Reject"
        onConfirm={async (note) => {
          if (!rejecting) return;
          await api('rejectAdjustment', { params: { id: rejecting.id }, body: { note } });
          done();
        }}
      />
    </Panel>
  );
}

/* ---------- Counts tab ---------- */

function StartCountDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const locations = useQuery({ queryKey: ['locations'], queryFn: () => api('listLocations') });
  const categories = useQuery({ queryKey: ['categories'], queryFn: () => api('listCategories') });
  const [locationId, setLocationId] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (open) {
      setCategoryId('');
      setNotes('');
      setError(null);
    }
  }, [open]);
  useEffect(() => {
    if (!locationId && locations.data?.[0]) setLocationId(locations.data[0].id);
  }, [locations.data, locationId]);
  const start = useMutation({
    mutationFn: () => api('createCount', { body: { locationId, categoryId: categoryId || undefined, notes: notes.trim() || null } }),
    onSuccess: (c) => {
      void qc.invalidateQueries({ queryKey: ['counts'] });
      onClose();
      navigate(`/app/counts/${c.id}`);
    },
    onError: (err) => setError(isApiError(err) ? err.message : 'Could not start the count.'),
  });
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Start a stock count"
      footer={
        <>
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="btn btn-neutral" disabled={!locationId || start.isPending} onClick={() => start.mutate()}>
            {start.isPending && <span className="loading loading-spinner loading-xs" />}
            Start counting
          </button>
        </>
      }
    >
      <div className="space-y-4">
        <p className="text-muted text-sm">This takes a snapshot of what the system expects on the shelves now. Count each batch, then submit for approval.</p>
        {error && <p className="alert alert-error alert-soft text-sm">{error}</p>}
        <Field label="Where">
          <select className="select w-full" value={locationId} onChange={(e) => setLocationId(e.target.value)}>
            {locations.data?.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Only one category" hint="Leave as all to count everything at this place.">
          <select className="select w-full" value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
            <option value="">All categories</option>
            {categories.data?.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Notes">
          <input className="input w-full" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="e.g. End of month count" />
        </Field>
      </div>
    </Modal>
  );
}

function CountsTab() {
  const { can } = useCan();
  const { values, page, set } = useListParams(['cstatus'] as const);
  const status = values.cstatus as CountStatus | undefined;
  const [starting, setStarting] = useState(false);
  const list = useQuery({ queryKey: ['counts', status, page], queryFn: () => api('listCounts', { query: { status, page, limit: 20 } }) });
  return (
    <Panel
      bodyClass="p-0"
      title={
        <Segmented
          label="Status"
          value={status}
          onChange={(v) => set({ cstatus: v })}
          options={[
            { value: undefined, label: 'All' },
            { value: 'draft', label: 'Counting' },
            { value: 'submitted', label: 'Waiting' },
            { value: 'approved', label: 'Approved' },
          ]}
        />
      }
      action={
        can('counts.record') && (
          <button type="button" className="btn btn-sm btn-neutral" onClick={() => setStarting(true)}>
            <Plus className="size-4" /> Start count
          </button>
        )
      }
    >
      {list.isLoading ? (
        <TableSkeleton rows={4} />
      ) : list.isError ? (
        <div className="alert alert-error alert-soft m-4">{list.error.message}</div>
      ) : !list.data?.data.length ? (
        <div className="p-6">
          <EmptyState
            icon={ClipboardList}
            title={status ? 'No counts here' : 'No stock counts yet'}
            text={can('counts.record') ? 'Start a count to check the shelves against the system.' : 'Counts started by the storekeeper will appear here.'}
          />
        </div>
      ) : (
        <>
          <ul className="divide-base-300 divide-y md:hidden">
            {list.data.data.map((c) => (
              <li key={c.id}>
                <Link to={`/app/counts/${c.id}`} className="flex items-center gap-3 px-4 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="font-medium">{c.locationName}</p>
                    <p className="text-muted text-xs">
                      {formatDateTime(c.createdAt)} · {c.linesCounted} of {c.lineCount} counted
                    </p>
                  </div>
                  <CountStatusBadge status={c.status} />
                </Link>
              </li>
            ))}
          </ul>
          <div className="hidden overflow-x-auto md:block">
          <table className="table">
            <thead>
              <tr>
                <th>Started</th>
                <th>Where</th>
                <th>Progress</th>
                <th className="text-right">Difference in value</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {list.data.data.map((c: StockCount) => (
                <tr key={c.id} className="hover:bg-base-200/60">
                  <td className="whitespace-nowrap">
                    <Link className="link-hover font-medium" to={`/app/counts/${c.id}`}>
                      {formatDateTime(c.createdAt)}
                    </Link>
                    {c.notes && <div className="text-muted text-xs">{c.notes}</div>}
                  </td>
                  <td>{c.locationName}</td>
                  <td>
                    <div className="flex items-center gap-2">
                      <progress className="progress progress-primary w-24" value={c.linesCounted} max={Math.max(c.lineCount, 1)} />
                      <span className="text-muted text-xs tabular-nums">
                        {c.linesCounted} of {c.lineCount}
                      </span>
                    </div>
                  </td>
                  <td className="text-right tabular-nums">{formatGHS(c.varianceValue)}</td>
                  <td>
                    <CountStatusBadge status={c.status} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        </>
      )}
      {list.data && list.data.total > 20 && (
        <div className="border-base-300 border-t p-3">
          <Pager page={page} limit={20} total={list.data.total} onPage={(p) => set({ page: String(p) })} />
        </div>
      )}
      <StartCountDialog open={starting} onClose={() => setStarting(false)} />
    </Panel>
  );
}

export function CountsPage() {
  const { canAny } = useCan();
  const { values, set } = useListParams(['tab', 'status', 'cstatus', 'vstatus'] as const);
  const seesVoids = canAny(['voids.request', 'records.void']);
  const tab = values.tab === 'counts' ? 'counts' : values.tab === 'voids' && seesVoids ? 'voids' : 'adjustments';
  const tabs = [
    { id: 'adjustments', label: 'Adjustments' },
    { id: 'counts', label: 'Stock counts' },
    ...(seesVoids ? [{ id: 'voids', label: 'Voids' }] : []),
  ];
  return (
    <RequirePermission needs={['counts.record', 'adjustments.request', 'adjustments.approve']}>
      <PageHeader title="Counts & adjustments" sub={`Write-offs${seesVoids ? ', shelf counts and voids' : ' and shelf counts'} only take effect after an administrator approves them.`} />
      <div role="tablist" className="tabs tabs-border mb-4">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            className={`tab ${tab === t.id ? 'tab-active' : ''}`}
            onClick={() => set({ tab: t.id === 'adjustments' ? undefined : t.id, status: undefined, cstatus: undefined, vstatus: undefined })}
          >
            {t.label}
          </button>
        ))}
      </div>
      {tab === 'adjustments' ? <AdjustmentsTab /> : tab === 'counts' ? <CountsTab /> : <VoidsTab />}
    </RequirePermission>
  );
}
