/** Form pieces: a labelled field with its error, and a modal sheet built on <dialog>. */
import { X } from 'lucide-react';
import { useEffect, useRef, type ReactNode } from 'react';
import { isApiError } from '../../lib/api.ts';

export function Field({ label, error, hint, children, className = '' }: { label: string; error?: string; hint?: string; children: ReactNode; className?: string }) {
  return (
    <label className={`fieldset py-0 ${className}`}>
      <span className="fieldset-legend pb-1 text-[13px] font-medium">{label}</span>
      {children}
      {error ? (
        <span className="text-error text-xs" role="alert">
          {error}
        </span>
      ) : (
        hint && <span className="text-muted text-xs">{hint}</span>
      )}
    </label>
  );
}

/** Native dialog: focus is trapped, Esc closes, the page behind is inert. */
export function Modal({ open, onClose, title, children, footer, wide, blur }: { /** Blur the page behind it. */ blur?: boolean; open: boolean; onClose: () => void; title: string; children: ReactNode; footer?: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog ref={ref} aria-label={title} className={`modal modal-bottom sm:modal-middle ${blur ? 'open:backdrop-blur-md' : ''}`} onClose={onClose} onCancel={onClose}>
      <div className={`modal-box bg-base-100 p-0 ${wide ? 'sm:max-w-2xl' : 'sm:max-w-lg'}`}>
        <header className="border-base-300 flex items-center justify-between border-b px-4 py-3 sm:px-6 sm:py-4">
          <h3 className="text-lg font-semibold">{title}</h3>
          <button type="button" className="btn btn-ghost btn-circle btn-sm" onClick={onClose} aria-label="Close">
            <X className="size-4" />
          </button>
        </header>
        <div className="max-h-[70dvh] overflow-y-auto overscroll-contain px-4 py-4 sm:px-6 sm:py-5">{children}</div>
        {footer && <footer className="border-base-300 flex justify-end gap-2 border-t px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] max-sm:[&>.btn]:flex-1 sm:px-6 sm:py-4">{footer}</footer>}
      </div>
      <form method="dialog" className="modal-backdrop">
        <button type="submit" onClick={onClose}>
          close
        </button>
      </form>
    </dialog>
  );
}

/** Copy field errors from an API validation error onto a react-hook-form form. */
export function applyServerErrors(err: unknown, setError: (name: never, e: { message: string }) => void): string | null {
  if (!isApiError(err)) return 'Something went wrong. Please try again.';
  for (const [k, msgs] of Object.entries(err.fields)) if (msgs[0]) setError(k as never, { message: msgs[0] });
  return err.message;
}
