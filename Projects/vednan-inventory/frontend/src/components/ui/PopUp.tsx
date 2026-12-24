/**
 * A large pop-up that grows out of the block it was opened from, over a blurred
 * page. On a phone it slides up from the bottom instead. Native dialog: focus is trapped, Esc closes, the page behind is inert and
 * stays where it was. Its content scrolls inside it.
 */
import { ArrowLeft, X } from 'lucide-react';
import { useReducedMotion } from 'motion/react';
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { ease } from '../../lib/motion.ts';
import { isPhone } from '../../lib/phone.ts';
import { Modal } from './form.tsx';

interface PopUpProps {
  open: boolean;
  onClose: () => void;
  title: string;
  sub?: string;
  /** Shows a Back button before the title. */
  onBack?: () => void;
  /** The block it grows from; without one it grows from the middle of the screen. */
  from?: () => Element | null;
  /** Stays in place above the part that scrolls. */
  toolbar?: ReactNode;
  footer?: ReactNode;
  /** Changing it scrolls the content back to the top. */
  scrollKey?: string;
  /** Only as big as what is in it. */
  compact?: boolean;
  /** Asks this before closing, when `needed` says something would be lost. */
  discard?: { question: string; needed: () => boolean };
  children: ReactNode;
}

export function PopUp({ open, onClose, title, sub, onBack, from, toolbar, footer, scrollKey, compact, discard, children }: PopUpProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion();
  const [asking, setAsking] = useState(false);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (!open) {
      if (d.open) d.close();
      return;
    }
    if (d.open) return;
    const start = from?.()?.getBoundingClientRect();
    d.showModal();
    if (reduce || !box.current) return;
    if (isPhone()) {
      box.current.animate([{ transform: 'translateY(100%)' }, { transform: 'none' }], { duration: 280, easing: `cubic-bezier(${ease.join(',')})` });
      return;
    }
    // offset* ignore the dialog's own opening transition, so they give the final size.
    const el = box.current;
    const [w, h] = [el.offsetWidth, el.offsetHeight];
    const dx = start ? start.left + start.width / 2 - window.innerWidth / 2 : 0;
    const dy = start ? start.top + start.height / 2 - window.innerHeight / 2 : 0;
    const scale = start ? `scale(${Math.min(1, start.width / w)}, ${Math.min(1, start.height / h)})` : 'scale(0.9)';
    el.animate([{ transform: `translate(${dx}px, ${dy}px) ${scale}`, opacity: 0.4 }, { transform: 'none', opacity: 1 }], { duration: 320, easing: `cubic-bezier(${ease.join(',')})` });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useLayoutEffect(() => {
    if (body.current) body.current.scrollTop = 0;
  }, [scrollKey]);

  // React passes a nested dialog's close event up to this one, so only our own counts.
  const own = (e: React.SyntheticEvent) => e.target === e.currentTarget && open;
  /** Closes, or asks first. Says whether it closed. */
  const tryClose = () => {
    if (discard?.needed()) {
      setAsking(true);
      return false;
    }
    onClose();
    return true;
  };

  return (
    <dialog
      ref={ref}
      className="modal modal-bottom sm:modal-middle open:backdrop-blur-md"
      onCancel={(e) => {
        if (!own(e)) return;
        e.preventDefault();
        tryClose();
      }}
      onClose={(e) => {
        // A browser may close it without asking, on a second Esc. Then it comes back with the question.
        if (own(e) && !tryClose()) ref.current?.showModal();
      }}
      aria-label={title}
    >
      <div ref={box} className={`modal-box bg-base-100 flex w-full flex-col overflow-hidden p-0 sm:w-11/12 ${compact ? 'max-h-[calc(100dvh-3rem)] sm:max-h-[calc(100dvh-2rem)] sm:max-w-2xl' : 'h-[calc(100dvh-3rem)] max-h-none sm:h-[86dvh] sm:max-w-6xl'}`}>
        <header className="border-base-300 flex shrink-0 items-center gap-3 border-b px-4 py-3 sm:px-6">
          {onBack && (
            <button type="button" className="btn btn-sm" onClick={onBack}>
              <ArrowLeft className="size-4" /> Back
            </button>
          )}
          <div className="min-w-0 flex-1">
            <h3 className="truncate text-lg font-semibold">{title}</h3>
            {sub && <p className="text-muted truncate text-xs">{sub}</p>}
          </div>
          <button type="button" className="btn btn-ghost btn-circle btn-sm" onClick={tryClose} aria-label="Close">
            <X className="size-4" />
          </button>
        </header>
        {toolbar && <div className="border-base-300 shrink-0 border-b px-4 py-3 sm:px-6">{toolbar}</div>}
        <div ref={body} data-scroll className="min-h-0 flex-1 overflow-auto overscroll-contain">
          {children}
        </div>
        {footer && <footer className="border-base-300 shrink-0 border-t px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-6">{footer}</footer>}
      </div>
      <form
        method="dialog"
        className="modal-backdrop"
        onSubmit={(e) => {
          e.preventDefault();
          tryClose();
        }}
      >
        <button type="submit" tabIndex={-1} aria-hidden>
          close
        </button>
      </form>
      {discard && (
        <Modal
          open={asking}
          onClose={() => setAsking(false)}
          title={discard.question}
          footer={
            <>
              <button type="button" className="btn btn-ghost" onClick={() => setAsking(false)}>
                Keep editing
              </button>
              <button
                type="button"
                className="btn btn-error"
                onClick={() => {
                  setAsking(false);
                  onClose();
                }}
              >
                Discard
              </button>
            </>
          }
        >
          <p>What you’ve typed will be lost.</p>
        </Modal>
      )}
    </dialog>
  );
}
