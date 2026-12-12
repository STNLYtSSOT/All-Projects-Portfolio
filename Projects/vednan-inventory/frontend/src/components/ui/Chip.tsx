import type { ReactNode } from 'react';

/** Uppercase monospace label: hero badge, step chips, section eyebrows. */
export function Chip({ children, tone = 'outline' }: { children: ReactNode; tone?: 'outline' | 'solid' | 'soft' }) {
  const styles = {
    outline: 'border border-base-content/20 bg-base-100/60',
    solid: 'bg-neutral text-neutral-content',
    soft: 'bg-secondary text-secondary-content',
  }[tone];
  return <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-mono text-[11px] tracking-[0.14em] uppercase ${styles}`}>{children}</span>;
}

export function Eyebrow({ children }: { children: ReactNode }) {
  return <p className="text-accent font-mono text-[11px] tracking-[0.2em] uppercase">{children}</p>;
}
