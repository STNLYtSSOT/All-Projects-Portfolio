/**
 * The message after a payment is deleted, with Undo. It lives in the app shell, because
 * the row or pop-up it was deleted from is gone by then.
 */
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, X } from 'lucide-react';
import { useEffect, useSyncExternalStore } from 'react';
import { api } from '../lib/api.ts';
import { refreshMoney } from '../lib/refresh.ts';

type Deleted = { paymentId: string; text: string };
let current: Deleted | null = null;
const listeners = new Set<() => void>();
const set = (d: Deleted | null) => {
  current = d;
  for (const l of listeners) l();
};
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};

export const showDeleted = (d: Deleted) => set(d);

function Toast({ d }: { d: Deleted }) {
  const qc = useQueryClient();
  const undo = useMutation({ mutationFn: () => api('restorePayment', { params: { id: d.paymentId } }), onSuccess: () => refreshMoney(qc) });
  // Long enough to read and press; a failed Undo stays until it is closed.
  useEffect(() => {
    if (undo.isPending || undo.isError) return;
    const t = setTimeout(() => set(null), undo.isSuccess ? 4_000 : 12_000);
    return () => clearTimeout(t);
  }, [undo.isPending, undo.isError, undo.isSuccess]);
  return (
    <div className="toast toast-center bottom-20 z-30 lg:bottom-4">
      <div role="status" className={`alert shadow-lg ${undo.isError ? 'alert-error' : 'bg-neutral text-neutral-content border-neutral'}`}>
        {undo.isSuccess && <CheckCircle2 className="size-5" />}
        <span className="whitespace-normal">{undo.isError ? undo.error.message : undo.isSuccess ? 'Payment restored' : `Payment deleted: ${d.text}`}</span>
        {!undo.isSuccess && !undo.isError && (
          <button type="button" className="btn btn-sm" disabled={undo.isPending} onClick={() => undo.mutate()}>
            Undo
          </button>
        )}
        <button type="button" className="btn btn-ghost btn-circle btn-xs text-inherit hover:text-base-content" onClick={() => set(null)} aria-label="Close message">
          <X className="size-3.5" />
        </button>
      </div>
    </div>
  );
}

export function UndoToast() {
  const d = useSyncExternalStore(subscribe, () => current);
  return d && <Toast key={d.paymentId} d={d} />;
}
