/** One register entry: lines, payments, and the actions its state allows. */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { formatGHS, multiplyMoney, SERVICE_DESCRIPTION_LABEL, toPesewas } from '@vednan/shared';
import { ArrowLeft, CheckCircle2, PackageCheck, PencilLine, RotateCcw, Trash2, Wallet } from 'lucide-react';
import { useState } from 'react';
import { Link, useLocation, useParams } from 'react-router';
import { describePayment, PaymentActions } from '../components/forms/PaymentActions.tsx';
import { ReasonDialog } from '../components/forms/ReasonDialog.tsx';
import { RecordPaymentModal } from '../components/forms/RecordPayment.tsx';
import { RequirePermission } from '../components/shell/RequireAuth.tsx';
import { Field, Modal } from '../components/ui/form.tsx';
import { PageHeader, Panel, TableSkeleton } from '../components/ui/list.tsx';
import { InvoiceStatusBadge, PaymentStateBadge, PaymentStatusBadge } from '../components/ui/StatusBadge.tsx';
import { api, isApiError } from '../lib/api.ts';
import { formatDate, formatDateTime, formatInt, METHOD_LABEL, REGISTER_LABEL } from '../lib/format.ts';
import { refreshEntries } from '../lib/refresh.ts';
import { useCan } from '../lib/session.tsx';

function ReceiveDialog({ open, onClose, invoiceId }: { open: boolean; onClose: () => void; invoiceId: string }) {
  const qc = useQueryClient();
  const locations = useQuery({ queryKey: ['locations'], queryFn: () => api('listLocations'), enabled: open });
  const [loc, setLoc] = useState('');
  const chosen = loc || locations.data?.find((l) => l.isActive)?.id || '';
  const receive = useMutation({
    mutationFn: () => api('receiveInvoice', { params: { id: invoiceId }, body: { locationId: chosen } }),
    onSuccess: () => {
      refreshEntries(qc);
      onClose();
    },
  });
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Receive into stock"
      footer={
        <>
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="btn btn-neutral" disabled={!chosen || receive.isPending} onClick={() => receive.mutate()}>
            {receive.isPending && <span className="loading loading-spinner loading-xs" />}
            Receive
          </button>
        </>
      }
    >
      <p className="text-muted text-sm">Each line becomes a batch on the shelf. You can still correct it later, as long as the stock has not been issued.</p>
      {receive.isError && <div className="alert alert-error alert-soft mt-3">{receive.error.message}</div>}
      <Field label="Into" className="mt-4">
        <select className="select w-full" value={chosen} onChange={(e) => setLoc(e.target.value)}>
          {locations.data
            ?.filter((l) => l.isActive)
            .map((l) => (
              <option key={l.id} value={l.id}>
                {l.name}
              </option>
            ))}
        </select>
      </Field>
    </Modal>
  );
}

function InvoiceScreen({ id }: { id: string }) {
  const qc = useQueryClient();
  const { can, canRecord } = useCan();
  const location = useLocation();
  const { created, edited } = (location.state as { created?: boolean; edited?: boolean } | null) ?? {};
  const [dialog, setDialog] = useState<'receive' | 'delete' | 'pay' | null>(null);
  const restore = useMutation({ mutationFn: () => api('restoreInvoice', { params: { id } }), onSuccess: () => refreshEntries(qc) });
  const inv = useQuery({ queryKey: ['invoice', id], queryFn: () => api('getInvoice', { params: { id } }) });

  const back = (
    <Link to={inv.data ? `/app/registers${inv.data.register === 'medication' ? '' : `?register=${inv.data.register}`}` : '/app/registers'} className="text-muted hover:text-base-content mb-2 inline-flex items-center gap-1 text-sm">
      <ArrowLeft className="size-4" /> Registers
    </Link>
  );
  if (inv.isError)
    return (
      <div className="mx-auto max-w-5xl">
        {back}
        <div className="alert alert-error alert-soft mt-4">{isApiError(inv.error, 'NOT_FOUND') ? 'This entry does not exist.' : inv.error.message}</div>
      </div>
    );
  const d = inv.data;
  if (!d)
    return (
      <div className="mx-auto max-w-5xl space-y-4">
        {back}
        <div className="skeleton h-10 w-80" />
        <TableSkeleton rows={4} />
      </div>
    );

  const owing = toPesewas(d.balance) > 0 && d.status !== 'voided';
  const canReceive = d.status === 'draft' && can('invoices.receive');
  const canPay = owing && can('payments.record');
  const service = d.register === 'service';
  /** Only general items are priced by the unit; medication and services by their total. */
  const general = d.register === 'general';
  const unitCost = (l: { unitCost: string }) => formatGHS(multiplyMoney(l.unitCost, 1));
  const holdsStock = d.register === 'medication' && d.lines.some((l) => l.productId);
  const canEdit = d.status !== 'voided' && canRecord(d.register) && (!holdsStock || can('invoices.receive'));
  const deleted = d.status === 'voided';
  const canDelete = can('records.delete');
  const stockLines = holdsStock && d.status === 'received' ? d.lines : [];
  const live = d.payments.filter((p) => p.status === 'pending' || p.status === 'cleared');
  // Deleted payments are under Payments & cheques. Those of a deleted entry went with it, so they still show.
  const payments = deleted ? d.payments : d.payments.filter((p) => p.status !== 'voided');

  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader
        back={back}
        title={
          <span className="flex flex-wrap items-baseline gap-x-3">
            {d.supplierName ?? REGISTER_LABEL[d.register]}
            {d.invoiceNo && <span className="text-muted font-mono text-lg font-normal">{d.invoiceNo}</span>}
          </span>
        }
        sub={
          <span className="flex flex-wrap items-center gap-2">
            {REGISTER_LABEL[d.register]} · {formatDate(d.invoiceDate)}
            {d.enteredByName && ` · entered by ${d.enteredByName}`}
            {d.status !== 'received' && <InvoiceStatusBadge status={d.status} />}
            {d.status !== 'voided' && <PaymentStateBadge state={d.paymentState} />}
          </span>
        }
        actions={
          <>
            {canReceive && (
              <button type="button" className="btn btn-neutral btn-sm" onClick={() => setDialog('receive')}>
                <PackageCheck className="size-4" /> Receive into stock
              </button>
            )}
            {canPay && (
              <button type="button" className={`btn btn-sm ${canReceive ? '' : 'btn-neutral'}`} onClick={() => setDialog('pay')}>
                <Wallet className="size-4" /> Record payment
              </button>
            )}
            {canEdit && (
              <Link to={`/app/registers/${d.id}/edit`} className="btn btn-sm">
                <PencilLine className="size-4" /> Edit
              </Link>
            )}
            {canDelete && !deleted && (
              <button type="button" className="btn btn-ghost btn-sm text-error" onClick={() => setDialog('delete')}>
                <Trash2 className="size-4" /> Delete
              </button>
            )}
          </>
        }
      />

      {created && !deleted && (
        <div role="status" className="alert alert-success alert-soft mb-6">
          <CheckCircle2 className="size-5" />
          {d.status === 'received' && holdsStock ? 'Saved and received. The batches are now in stock.' : d.status === 'draft' ? 'Saved. Receive it when the delivery arrives.' : 'Saved to the register.'}
        </div>
      )}
      {edited && !deleted && (
        <div role="status" className="alert alert-success alert-soft mb-6">
          <CheckCircle2 className="size-5" /> Changes saved. The audit log keeps the entry as it was before.
        </div>
      )}
      {deleted && (
        <div role="status" className="alert alert-soft mb-6">
          <Trash2 className="size-5" />
          <div>
            <p>
              Deleted {d.voidedAt ? formatDateTime(d.voidedAt) : ''}: {d.voidReason}
            </p>
            {restore.isError && (
              <p role="alert" className="text-error text-sm">
                {restore.error.message}
              </p>
            )}
          </div>
          {canDelete && (
            <button type="button" className="btn btn-sm" disabled={restore.isPending} onClick={() => restore.mutate()}>
              {restore.isPending ? <span className="loading loading-spinner loading-xs" /> : <RotateCcw className="size-4" />} Restore
            </button>
          )}
        </div>
      )}
      {!deleted && restore.isSuccess && (
        <div role="status" className="alert alert-success alert-soft mb-6">
          <CheckCircle2 className="size-5" /> Restored{live.length > 0 && ' with its payments'}{holdsStock && d.status === 'received' && '. Its stock is back too'}.
        </div>
      )}

      <div className="mb-4 grid grid-cols-2 gap-3 max-sm:[&>:first-child]:col-span-2 sm:mb-6 sm:grid-cols-3">
        {[
          { label: 'Total', value: formatGHS(d.total) },
          { label: 'Paid', value: formatGHS(d.amountPaid) },
          { label: 'Still to pay', value: formatGHS(d.balance), strong: owing },
        ].map((s) => (
          <div key={s.label} className={`rounded-2xl border p-3.5 sm:p-4 ${s.strong ? 'border-warning/50 bg-warning/10' : 'border-base-300 bg-base-200/60'}`}>
            <p className="text-muted font-mono text-[10.5px] tracking-wider uppercase">{s.label}</p>
            <p className="font-display mt-1 text-lg font-semibold whitespace-nowrap tabular-nums sm:text-xl sm:whitespace-normal">{s.value}</p>
          </div>
        ))}
      </div>

      <Panel title="Lines" bodyClass="p-0" action={d.receivedAt && <span className="text-muted text-xs">Received {formatDateTime(d.receivedAt)}</span>}>
        <div className="overflow-x-auto">
          <table className="phone-rows table">
            <thead>
              <tr>
                <th>{service ? SERVICE_DESCRIPTION_LABEL : 'Item'}</th>
                {holdsStock && <th>Batch</th>}
                {!service && <th className="text-right">Qty</th>}
                {general && <th className="text-right">Unit cost</th>}
                <th className="text-right">Total</th>
              </tr>
            </thead>
            <tbody className="tabular-nums">
              {d.lines.map((l) => (
                <tr key={l.id}>
                  <td className="max-sm:col-span-2">
                    {l.productId ? (
                      <Link to={`/app/stock/${l.productId}`} className="font-medium hover:underline">
                        {l.description}
                      </Link>
                    ) : (
                      l.description
                    )}
                  </td>
                  {holdsStock && (
                    <td className="max-sm:order-1 max-sm:col-span-2">
                      <span className="font-mono text-sm max-sm:text-xs">{l.batchNo ?? '—'}</span>
                      <span className="text-muted block text-xs max-sm:ml-2 max-sm:inline">{l.expiryDate ? `Expires ${formatDate(l.expiryDate)}` : ''}</span>
                    </td>
                  )}
                  {!service && (
                    <td className="max-sm:text-muted text-right max-sm:order-1 max-sm:col-start-3 max-sm:text-xs">
                      {!general && <span className="sm:hidden">Qty </span>}
                      {formatInt(l.qty)}
                      {general && <span className="sm:hidden"> × {unitCost(l)}</span>}
                    </td>
                  )}
                  {general && <td className="text-right max-sm:hidden">{unitCost(l)}</td>}
                  <td className="text-right font-medium">{formatGHS(l.lineTotal)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td colSpan={service ? 1 : holdsStock || general ? 3 : 2} className="max-sm:col-span-2">Total</td>
                <td className="text-right tabular-nums">{formatGHS(d.total)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
        {d.notes && <p className="border-base-300 text-muted border-t px-4 py-3 text-sm sm:px-5">Notes: {d.notes}</p>}
      </Panel>

      <Panel title="Payments" className="mt-4 sm:mt-6" bodyClass="p-0">
        {payments.length === 0 ? (
          <p className="text-muted p-5 text-sm">No payments yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="phone-rows table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Method</th>
                  <th>Reference</th>
                  <th className="text-right">Amount</th>
                  <th>Status</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {payments.map((p) => (
                  <tr key={p.id} className={`max-sm:!grid-cols-[auto_minmax(0,1fr)_auto_auto] ${p.status === 'voided' || p.status === 'bounced' ? 'text-muted' : ''}`}>
                    <td className="max-sm:text-muted whitespace-nowrap tabular-nums max-sm:order-1 max-sm:text-xs">{formatDate(p.paidOn)}</td>
                    <td className="max-sm:col-span-2">
                      {METHOD_LABEL[p.method]}
                      {p.bankName && <span className="text-muted block text-xs max-sm:ml-2 max-sm:inline">{p.bankName}</span>}
                    </td>
                    <td className="font-mono text-xs max-sm:order-1">{p.chequeNo ?? p.momoRef ?? p.transferRef ?? '—'}</td>
                    <td className="text-right tabular-nums max-sm:font-medium">{formatGHS(p.amount)}</td>
                    <td className="max-sm:order-1 max-sm:text-right">
                      <PaymentStatusBadge status={p.status} />
                      {p.clearedOn && <span className="text-muted block text-xs">on {formatDate(p.clearedOn)}</span>}
                    </td>
                    <td className="text-right max-sm:col-start-4 max-sm:row-span-2 max-sm:row-start-1 max-sm:-mr-2 max-sm:self-center">
                      {!deleted && <PaymentActions payment={p} />}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      <ReceiveDialog open={dialog === 'receive'} onClose={() => setDialog(null)} invoiceId={d.id} />
      <RecordPaymentModal open={dialog === 'pay'} onClose={() => setDialog(null)} invoice={d} />
      <ReasonDialog
        open={dialog === 'delete'}
        onClose={() => setDialog(null)}
        title="Delete this entry?"
        careful
        text={
          <>
            <p className="text-base-content font-medium">
              {d.supplierName ?? d.lines[0]?.description ?? REGISTER_LABEL[d.register]}, {formatGHS(d.total)}, {formatDate(d.invoiceDate)}
            </p>
            {(live.length > 0 || stockLines.length > 0) && (
              <>
                <p className="mt-3">These go with it:</p>
                <ul className="mt-1 list-disc space-y-1 pl-5">
                  {live.map((p) => (
                    <li key={p.id}>{describePayment(p)}</li>
                  ))}
                  {stockLines.map((l) => (
                    <li key={l.id}>
                      {formatInt(l.qty)} × {l.productName ?? l.description} from stock, batch {l.batchNo}
                    </li>
                  ))}
                </ul>
              </>
            )}
            <p className="mt-3">You can restore it later.</p>
          </>
        }
        confirm="Delete"
        onConfirm={async (reason) => {
          await api('deleteInvoice', { params: { id: d.id }, body: { reason } });
          restore.reset();
          refreshEntries(qc);
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
      />
    </div>
  );
}

export function InvoiceDetailPage() {
  const { id = '' } = useParams();
  return (
    <RequirePermission needs={['invoices.view']}>
      <InvoiceScreen key={id} id={id} />
    </RequirePermission>
  );
}
