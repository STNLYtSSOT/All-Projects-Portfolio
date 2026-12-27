import { useId } from 'react';

/** The Q from the logo on its own, without the wordmark, so it stays legible when small. */
export default function BrandMark({ className = 'h-8 w-8' }: { className?: string }) {
  const id = useId();
  return (
    <svg viewBox="236 46 372 372" className={className} aria-hidden="true">
      <defs>
        <linearGradient id={`${id}ring`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#0a4fc0" />
          <stop offset="0.5" stopColor="#0b7be6" />
          <stop offset="1" stopColor="#00d2ff" />
        </linearGradient>
        <linearGradient id={`${id}tail`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#22d3ff" />
          <stop offset="1" stopColor="#7b3fd0" />
        </linearGradient>
      </defs>
      <circle cx="400" cy="210" r="137" fill="none" stroke={`url(#${id}ring)`} strokeWidth="45" />
      <path d="M380 210V310L530 410H600L450 220Z" fill={`url(#${id}tail)`} />
    </svg>
  );
}
