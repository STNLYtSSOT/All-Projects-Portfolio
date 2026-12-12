/** Confirm an action that needs a written reason (void, bounce, reject). The reason goes into the audit log. */
import { useEffect, useState } from 'react';
import { isApiError } from '../../lib/api.ts';
import { Field, Modal } from '../ui/form.tsx';

export function ReasonDialog({
  open,
  onClose,
  title,
  text,
  confirm,
  danger = true,
  onConfirm,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  text: string;
  confirm: string;
  danger?: boolean;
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
      footer={
        <>
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className={`btn ${danger ? 'btn-error' : 'btn-neutral'}`} disabled={busy} onClick={() => void submit()}>
            {busy && <span className="loading loading-spinner loading-xs" />}
            {confirm}
          </button>
        </>
      }
    >
      <p className="text-muted text-sm">{text}</p>
      <Field label="Reason" error={error ?? undefined} className="mt-4">
        <textarea className="textarea w-full" rows={3} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} autoFocus />
      </Field>
    </Modal>
  );
}
