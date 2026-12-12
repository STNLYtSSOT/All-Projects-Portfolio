/** The Vednan mark: a dark rounded tile with a serif "V" and a small cross notch. */
export function LogoMark({ className = 'size-8' }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden="true">
      <rect width="32" height="32" rx="8" className="fill-neutral" />
      <path d="M9 9.5h3.2L16 20.4l3.8-10.9H23L17.6 24h-3.2z" className="fill-neutral-content" />
      <path d="M23.5 6.5h2v2h2v2h-2v2h-2v-2h-2v-2h2z" className="fill-primary" />
    </svg>
  );
}

export function Logo({ compact = false }: { compact?: boolean }) {
  return (
    <span className="flex items-center gap-2.5">
      <LogoMark />
      {!compact && (
        <span className="font-display leading-none">
          <span className="block text-[15px] font-semibold tracking-tight">Vednan</span>
          <span className="text-muted block font-mono text-[9.5px] tracking-[0.18em] uppercase">Medical Centre</span>
        </span>
      )}
    </span>
  );
}
