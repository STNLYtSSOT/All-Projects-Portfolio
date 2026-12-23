/**
 * What can be done to a payment: clear or bounce a pending cheque, delete one recorded by
 * mistake, or restore a deleted one. A menu on a row, or buttons in the payment's pop-up.
 */
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { formatGHS, type PaymentListItem } from '@vednan/shared';
import { CheckCircle2, MoreHorizontal, RotateCcw, Trash2, Undo2 } from 'lucide-react';
import type React from 'react';
import { useId, useState } from 'react';
import { api } from '../../lib/api.ts';
import { METHOD_LABEL, todayIso } from '../../lib/format.ts';
import { refreshMoney } from '../../lib/refresh.ts';
import { useCan } from '../../lib/session.tsx';
import { Field, Modal } from '../ui/form.tsx';
import { showDeleted } from '../UndoToast.tsx';
import { ReasonDialog } from './ReasonDialog.tsx';

type Action = 'clear' | 'bounce' | 'delete';

/** "MoMo payment of GH₵ 200.00 to Ernest Chemists" */
export const describePayment = (p: PaymentListItem) => `${METHOD_LABEL[p.method]}${p.chequeNo ? ` ${p.chequeNo}` : ' payment'} of ${formatGHS(p.amount)}${p.supplierName ? ` to ${p.supplierName}` : ''}`;

function RestoreButton({ payment: p }: { payment: PaymentListItem }) {
  const qc = useQueryClient();
  const restore = useMutation({ mutationFn: () => api('restorePayment', { params: { id: p.id } }), onSuccess: () => refreshMoney(qc) });
  return (
    <span className="inline-flex flex-col items-end gap-1">
      <button type="button" className="btn btn-sm" disabled={restore.isPending} onClick={() => restore.mutate()} aria-label={`Restore ${describePayment(p)}`}>
        {restore.isPending ? <span className="loading loading-spinner loading-xs" /> : <RotateCcw className="size-4" />} Restore
      </button>
      {restore.isError && (
        <span role="alert" className="text-error max-w-56 text-left text-xs whitespace-normal">
          {restore.error.message}
        </span>
      )}
    </span>
  );
}

export function PaymentActions({ payment: p, buttons, onDeleted }: { payment: PaymentListItem; /** Show them side by side instead of in a menu. */ buttons?: boolean; onDeleted?: () => void }) {
  const qc = useQueryClient();
  const { can } = useCan();
  const [dialog, setDialog] = useState<Action | null>(null);
  const uid = useId().replace(/:/g, '');
  const [clearedOn, setClearedOn] = useState(todayIso());
  const clear = useMutation({
    mutationFn: () => api('clearCheque', { params: { id: p.id }, body: { clearedOn } }),
    onSuccess: () => {
      refreshMoney(qc);
      setDialog(null);
    },
  });

  if (p.status === 'voided') return can('records.delete') ? <RestoreButton payment={p} /> : null;

  const pendingCheque = p.method === 'cheque' && p.status === 'pending' && can('cheques.clear');
  const items: { key: Action; label: string; icon: typeof Trash2 }[] = [
    ...(pendingCheque ? [{ key: 'clear' as const, label: 'Mark cleared', icon: CheckCircle2 }, { key: 'bounce' as const, label: 'Mark bounced', icon: Undo2 }] : []),
    ...(p.status !== 'bounced' && can('records.delete') ? [{ key: 'delete' as const, label: 'Delete payment', icon: Trash2 }] : []),
  ];
  if (!items.length) return null;

  const what = describePayment(p);
  return (
    <>
      {buttons ? (
        items.map((it) => (
          <button key={it.key} type="button" className={`btn btn-sm ${it.key === 'delete' ? 'btn-ghost text-error' : ''}`} onClick={() => setDialog(it.key)}>
            <it.icon className="size-4" /> {it.label}
          </button>
        ))
      ) : (
        <>
          {/* Popover menu: sits in the top layer, so table scroll areas cannot clip it. */}
          <button type="button" className="btn btn-ghost btn-sm btn-circle" aria-label="Payment actions" popoverTarget={`pm-${uid}`} style={{ anchorName: `--pm-${uid}` } as React.CSSProperties}>
            <MoreHorizontal className="size-4" />
          </button>
          <ul popover="auto" id={`pm-${uid}`} className="dropdown dropdown-end menu bg-base-100 border-base-300 rounded-box w-48 border p-1 shadow-lg" style={{ positionAnchor: `--pm-${uid}` } as React.CSSProperties}>
            {items.map((it) => (
              <li key={it.key}>
                <button
                  type="button"
                  className={it.key === 'clear' ? '' : 'text-error'}
                  onClick={() => {
                    document.getElementById(`pm-${uid}`)?.hidePopover();
                    setDialog(it.key);
                  }}
                >
                  <it.icon className="size-4" /> {it.label}
                </button>
              </li>
            ))}
          </ul>
        </>
      )}

      <Modal
        open={dialog === 'clear'}
        onClose={() => setDialog(null)}
        title="Mark cheque cleared"
        blur
        footer={
          <>
            <button type="button" className="btn btn-ghost" onClick={() => setDialog(null)}>
              Cancel
            </button>
            <button type="button" className="btn btn-neutral" disabled={clear.isPending} onClick={() => clear.mutate()}>
              {clear.isPending && <span className="loading loading-spinner loading-xs" />}
              Mark cleared
            </button>
          </>
        }
      >
        <p className="text-muted text-sm">{what}</p>
        {clear.isError && <div className="alert alert-error alert-soft mt-3">{clear.error.message}</div>}
        <Field label="Cleared on" className="mt-4 max-w-xs">
          <input className="input w-full" type="date" value={clearedOn} max={todayIso()} min={p.chequeDate && p.chequeDate > p.paidOn ? p.chequeDate : p.paidOn} onChange={(e) => setClearedOn(e.target.value)} />
        </Field>
      </Modal>
      <ReasonDialog
        open={dialog === 'bounce'}
        onClose={() => setDialog(null)}
        title="Mark cheque bounced?"
        text={`${what}. The amount goes back onto what is owed.`}
        confirm="Mark bounced"
        onConfirm={async (reason) => {
          await api('bounceCheque', { params: { id: p.id }, body: { reason } });
          refreshMoney(qc);
        }}
      />
      <ReasonDialog
        open={dialog === 'delete'}
        onClose={() => setDialog(null)}
        title="Delete this payment?"
        careful
        text={
          <>
            <p className="text-base-content font-medium">{what}</p>
            <p className="mt-1">The entry will owe this {formatGHS(p.amount)} again. You can restore the payment later.</p>
          </>
        }
        confirm="Delete"
        onConfirm={async (reason) => {
          await api('deletePayment', { params: { id: p.id }, body: { reason } });
          showDeleted({ paymentId: p.id, text: what });
          refreshMoney(qc);
          onDeleted?.();
        }}
      />
    </>
  );
}
