/**
 * A large pop-up that grows out of the block it was opened from, over a blurred
 * page. Native dialog: focus is trapped, Esc closes, the page behind is inert and
 * stays where it was. Its content scrolls inside it.
 */
import { ArrowLeft, X } from 'lucide-react';
import { useReducedMotion } from 'motion/react';
import { useEffect, useLayoutEffect, useRef, type ReactNode } from 'react';
import { ease } from '../../lib/motion.ts';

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
  children: ReactNode;
}

export function PopUp({ open, onClose, title, sub, onBack, from, toolbar, footer, scrollKey, children }: PopUpProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion();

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
  const own = (e: React.SyntheticEvent) => e.target === e.currentTarget && open && onClose();

  return (
    <dialog ref={ref} className="modal modal-middle open:backdrop-blur-md" onClose={own} aria-label={title}>
      <div ref={box} className="modal-box bg-base-100 flex h-[calc(100dvh-2rem)] max-h-none w-[calc(100vw-1.5rem)] max-w-6xl flex-col overflow-hidden p-0 sm:h-[86dvh] sm:w-11/12">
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
          <button type="button" className="btn btn-ghost btn-circle btn-sm" onClick={onClose} aria-label="Close">
            <X className="size-4" />
          </button>
        </header>
        {toolbar && <div className="border-base-300 shrink-0 border-b px-4 py-3 sm:px-6">{toolbar}</div>}
        <div ref={body} className="min-h-0 flex-1 overflow-auto overscroll-contain">
          {children}
        </div>
        {footer && <footer className="border-base-300 shrink-0 border-t px-4 pb-3 sm:px-6">{footer}</footer>}
      </div>
      <form method="dialog" className="modal-backdrop">
        <button type="submit" tabIndex={-1} aria-hidden>
          close
        </button>
      </form>
    </dialog>
  );
}
