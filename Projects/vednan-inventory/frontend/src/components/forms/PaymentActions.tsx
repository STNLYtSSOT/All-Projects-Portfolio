/** Row menu for a payment: clear or bounce a pending cheque, or ask for a payment made in error to be voided. */
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { formatGHS, type PaymentListItem } from '@vednan/shared';
import { Ban, CheckCircle2, MoreHorizontal, Undo2 } from 'lucide-react';
import type React from 'react';
import { useId, useState } from 'react';
import { api } from '../../lib/api.ts';
import { todayIso } from '../../lib/format.ts';
import { useCan } from '../../lib/session.tsx';
import { Field, Modal } from '../ui/form.tsx';
import { ReasonDialog } from './ReasonDialog.tsx';

function invalidate(qc: ReturnType<typeof useQueryClient>) {
  for (const k of ['invoice', 'invoices', 'payments', 'cheques', 'dashboard', 'suppliers', 'supplier']) void qc.invalidateQueries({ queryKey: [k] });
}

export function PaymentActions({ payment: p, voidAsked }: { payment: PaymentListItem; /** Someone has already asked to void it. */ voidAsked?: boolean }) {
  const qc = useQueryClient();
  const { can } = useCan();
  const [dialog, setDialog] = useState<'clear' | 'bounce' | 'void' | 'sent' | null>(null);
  const uid = useId().replace(/:/g, '');
  const [clearedOn, setClearedOn] = useState(todayIso());
  const clear = useMutation({
    mutationFn: () => api('clearCheque', { params: { id: p.id }, body: { clearedOn } }),
    onSuccess: () => {
      invalidate(qc);
      setDialog(null);
    },
  });

  const pendingCheque = p.method === 'cheque' && p.status === 'pending';
  const items = [
    pendingCheque && can('cheques.clear') && { key: 'clear' as const, label: 'Mark cleared', icon: CheckCircle2 },
    pendingCheque && can('cheques.clear') && { key: 'bounce' as const, label: 'Mark bounced', icon: Undo2 },
    (p.status === 'pending' || p.status === 'cleared') && can('voids.request') && !voidAsked && { key: 'void' as const, label: 'Void payment', icon: Ban },
  ].filter(Boolean) as { key: 'clear' | 'bounce' | 'void'; label: string; icon: typeof Ban }[];
  if (!items.length && dialog !== 'sent') return null;

  const what = `${formatGHS(p.amount)}${p.chequeNo ? `, cheque ${p.chequeNo}` : ''}${p.supplierName ? ` to ${p.supplierName}` : ''}`;
  return (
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

      <Modal
        open={dialog === 'clear'}
        onClose={() => setDialog(null)}
        title="Mark cheque cleared"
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
          invalidate(qc);
        }}
      />
      <ReasonDialog
        open={dialog === 'void'}
        onClose={() => setDialog((x) => (x === 'sent' ? x : null))}
        title="Ask to void this payment?"
        text={`${what}. Use this only for a payment recorded by mistake. Another administrator must approve.`}
        confirm="Send for approval"
        onConfirm={async (reason) => {
          await api('requestPaymentVoid', { params: { id: p.id }, body: { reason } });
          void qc.invalidateQueries({ queryKey: ['void-requests'] });
          setDialog('sent');
        }}
      />
      <Modal
        open={dialog === 'sent'}
        onClose={() => setDialog(null)}
        title="Sent for approval"
        footer={
          <button type="button" className="btn btn-neutral" onClick={() => setDialog(null)}>
            Done
          </button>
        }
      >
        <p className="text-muted text-sm">{what}. The payment still counts until another administrator approves the void under Counts & adjustments.</p>
      </Modal>
    </>
  );
}
