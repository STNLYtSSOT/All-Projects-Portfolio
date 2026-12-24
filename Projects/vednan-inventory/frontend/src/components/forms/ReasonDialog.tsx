/** Confirm an action that needs a written reason (delete, bounce, reject). The reason goes into the audit log. */
import { useEffect, useState, type ReactNode } from 'react';
import { isApiError } from '../../lib/api.ts';
import { Field, Modal } from '../ui/form.tsx';

export function ReasonDialog({
  open,
  onClose,
  title,
  text,
  confirm,
  danger = true,
  careful = false,
  example = 'Entered twice',
  onConfirm,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  text: ReactNode;
  confirm: string;
  danger?: boolean;
  /** For deleting: Cancel is the main button, the other one sits apart and stays off until there is a reason. */
  careful?: boolean;
  /** A likely reason, shown in the empty box. */
  example?: string;
  onConfirm: (reason: string) => Promise<unknown>;
}) {
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (open) {
      setReason('');
      setError(null);
    }
  }, [open]);
  const submit = async () => {
    if (!reason.trim()) return setError('Write a short reason. It is kept in the audit log.');
    setBusy(true);
    try {
      await onConfirm(reason.trim());
      onClose();
    } catch (err) {
      setError(isApiError(err) ? err.message : 'Something went wrong. Please try again.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      blur
      footer={
        <>
          <button type="button" className={`btn ${careful ? 'btn-neutral order-last' : 'btn-ghost'}`} onClick={onClose}>
            Cancel
          </button>
          <button type="button" className={`btn ${careful ? 'btn-error btn-soft mr-auto' : danger ? 'btn-error' : 'btn-neutral'}`} disabled={busy || (careful && !reason.trim())} onClick={() => void submit()}>
            {busy && <span className="loading loading-spinner loading-xs" />}
            {confirm}
          </button>
        </>
      }
    >
      <div className="text-muted text-sm">{text}</div>
      <Field label="Reason" error={error ?? undefined} className="mt-4">
        <textarea className="textarea w-full" rows={careful ? 2 : 3} placeholder={careful ? `Such as “${example}”` : undefined} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} autoFocus />
      </Field>
    </Modal>
  );
}
