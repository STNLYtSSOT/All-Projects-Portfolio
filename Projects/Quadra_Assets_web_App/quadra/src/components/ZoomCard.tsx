import { type ReactNode } from 'react';
import Icon from './Icon';

interface ZoomButtonProps {
  /** Names the card for screen readers, e.g. "Net position". */
  title: string;
  onOpen: () => void;
}

/** Makes a whole card clickable. The card needs "group relative"; anything else to click inside it needs "relative z-20". */
export function ZoomButton({ title, onOpen }: ZoomButtonProps) {
  return (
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
  );
}

interface ZoomCardProps extends ZoomButtonProps {
  className?: string;
  children: ReactNode;
}

/** A card that opens its details wherever it is clicked. */
export default function ZoomCard({ title, onOpen, className = '', children }: ZoomCardProps) {
  return (
    <div className={`group relative min-w-0 rounded-2xl border border-line hover:border-indigo-500/60 bg-surface transition-colors ${className}`}>
      <ZoomButton title={title} onOpen={onOpen} />
      {children}
    </div>
  );
}
