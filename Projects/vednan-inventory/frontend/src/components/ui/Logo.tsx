import full from '../../assets/vednan-logo.png';
import mark from '../../assets/vednan-mark.png';

/**
 * The clinic's own logo mark (blue and red VH with a caduceus). The artwork has a white
 * background, so it always sits on a small white tile, which reads well on the sand
 * palette and in dark mode. Original and large versions are in design/logo/.
 */
export function LogoMark({ className = 'size-10' }: { className?: string }) {
  return (
    <span className={`ring-base-content/10 inline-grid shrink-0 place-items-center overflow-hidden rounded-[22%] bg-white p-[3%] ring-1 ${className}`}>
      <img src={mark} alt="" className="size-full object-contain" draggable={false} />
    </span>
  );
}

export function Logo({ compact = false }: { compact?: boolean }) {
  return (
    <span className="flex items-center gap-2.5" aria-label="Vednan Medical Centre">
      <LogoMark />
      {!compact && (
        <span className="font-display leading-none" aria-hidden="true">
          <span className="block text-[15px] font-semibold tracking-tight">Vednan</span>
          <span className="text-muted block font-mono text-[9.5px] tracking-[0.18em] uppercase">Medical Centre</span>
        </span>
      )}
    </span>
  );
}

/** The full logo with the clinic's name, on a white card: for the sign-in page. */
export function LogoFull({ className = 'h-28' }: { className?: string }) {
  return (
    <span className={`ring-base-content/10 inline-block rounded-2xl bg-white p-3 shadow-sm ring-1 ${className}`}>
      <img src={full} alt="Vednan Medical Centre" className="h-full w-auto" draggable={false} />
    </span>
  );
}
