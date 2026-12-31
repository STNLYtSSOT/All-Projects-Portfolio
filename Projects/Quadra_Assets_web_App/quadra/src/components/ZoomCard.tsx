import { type ReactNode } from 'react';
import Icon from './Icon';

interface ZoomCardProps {
  /** Names the card for screen readers, e.g. "Net position". */
  title: string;
  onOpen: () => void;
  className?: string;
  children: ReactNode;
}

/** A card that opens its details wherever it is clicked. The button fills the card, with its icon in the corner. */
export default function ZoomCard({ title, onOpen, className = '', children }: ZoomCardProps) {
  return (
    <div className={`group relative min-w-0 rounded-2xl border border-line hover:border-indigo-500/60 bg-surface transition-colors ${className}`}>
      <button
        type="button"
        aria-label={`Show details: ${title}`}
        aria-haspopup="dialog"
        onClick={onOpen}
        className="absolute inset-0 z-10 flex items-start justify-end p-3 rounded-2xl cursor-pointer"
      >
        <span className="h-8 w-8 grid place-items-center rounded-lg text-soft group-hover:bg-raised group-hover:text-ink transition-colors">
          <Icon name="enlarge" className="w-3.5 h-3.5" />
        </span>
      </button>
      {children}
    </div>
  );
}
