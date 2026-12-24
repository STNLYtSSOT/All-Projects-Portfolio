/** Row menu for a payment: clear or bounce a pending cheque, or void a payment made in error. */
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { formatGHS, type PaymentListItem } from '@vednan/shared';
import { Ban, CheckCircle2, MoreHorizontal, Undo2 } from 'lucide-react';
import { useState } from 'react';
import { api } from '../../lib/api.ts';
import { todayIso } from '../../lib/format.ts';
import { useCan } from '../../lib/session.tsx';
import { Field, Modal } from '../ui/form.tsx';
import { ReasonDialog } from './ReasonDialog.tsx';

function invalidate(qc: ReturnType<typeof useQueryClient>) {
  for (const k of ['invoice', 'invoices', 'payments', 'cheques', 'dashboard', 'suppliers', 'supplier']) void qc.invalidateQueries({ queryKey: [k] });
}

export function PaymentActions({ payment: p }: { payment: PaymentListItem }) {
  const qc = useQueryClient();
  const { can } = useCan();
  const [dialog, setDialog] = useState<'clear' | 'bounce' | 'void' | null>(null);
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
    (p.status === 'pending' || p.status === 'cleared') && can('records.void') && { key: 'void' as const, label: 'Void payment', icon: Ban },
  ].filter(Boolean) as { key: 'clear' | 'bounce' | 'void'; label: string; icon: typeof Ban }[];
  if (!items.length) return null;

  const what = `${formatGHS(p.amount)}${p.chequeNo ? `, cheque ${p.chequeNo}` : ''}${p.supplierName ? ` to ${p.supplierName}` : ''}`;
  return (
    <>
      <div className="dropdown dropdown-end">
        <button type="button" tabIndex={0} className="btn btn-ghost btn-sm btn-circle" aria-label="Payment actions">
          <MoreHorizontal className="size-4" />
        </button>
        <ul tabIndex={0} className="dropdown-content menu bg-base-100 border-base-300 rounded-box z-20 w-48 border p-1 shadow-lg">
          {items.map((it) => (
            <li key={it.key}>
              <button
                type="button"
                className={it.key === 'clear' ? '' : 'text-error'}
                onClick={() => {
                  (document.activeElement as HTMLElement | null)?.blur();
                  setDialog(it.key);
                }}
              >
                <it.icon className="size-4" /> {it.label}
              </button>
            </li>
          ))}
        </ul>
      </div>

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
          <input className="input w-full" type="date" value={clearedOn} max={todayIso()} min={p.paidOn} onChange={(e) => setClearedOn(e.target.value)} />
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
        onClose={() => setDialog(null)}
        title="Void this payment?"
        text={`${what}. Use this only for a payment recorded by mistake.`}
        confirm="Void payment"
        onConfirm={async (reason) => {
          await api('voidPayment', { params: { id: p.id }, body: { reason } });
          invalidate(qc);
        }}
      />
    </>
  );
}
