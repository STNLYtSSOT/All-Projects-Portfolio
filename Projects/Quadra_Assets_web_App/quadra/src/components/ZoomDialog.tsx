import { useEffect, useRef, type ReactNode } from 'react';
import Icon from './Icon';

interface ZoomDialogProps {
  title: string;
  /** Small button beside the close button that leaves for the full page. */
  link?: { label: string; onClick: () => void };
  onClose: () => void;
  children: ReactNode;
}

/** The enlarged view of a card or chart. A native dialog keeps focus inside and closes with Escape. */
export default function ZoomDialog({ title, link, onClose, children }: ZoomDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    if (!dialogRef.current?.open) dialogRef.current?.showModal();
  }, []);

  return (
    <dialog
      ref={dialogRef}
      aria-label={title}
      onClose={onClose}
      onClick={event => { if (event.target === event.currentTarget) dialogRef.current?.close(); }}
      className="m-auto w-[min(72rem,calc(100vw-2rem))] max-w-none max-h-[calc(100dvh-2rem)] rounded-2xl border border-line bg-surface text-ink text-left backdrop:bg-black/70 backdrop:backdrop-blur-sm"
    >
      <div className="sticky top-0 z-20 flex items-center justify-between gap-3 px-5 sm:px-6 py-3 border-b border-line bg-surface">
        <h3 className="min-w-0 text-base font-bold">{title}</h3>
        <div className="flex items-center gap-2 shrink-0">
          {link && (
            <button type="button" onClick={link.onClick} className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-2xs font-bold text-white transition-colors cursor-pointer">
              {link.label}
            </button>
          )}
          <button type="button" aria-label="Close" onClick={() => dialogRef.current?.close()} className="h-9 w-9 grid place-items-center rounded-lg text-soft hover:bg-raised hover:text-ink transition-colors cursor-pointer">
            <Icon name="close" className="w-4 h-4" />
          </button>
        </div>
      </div>
      <div className="px-5 sm:px-6 py-5">{children}</div>
    </dialog>
  );
}
