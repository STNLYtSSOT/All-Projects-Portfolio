
const props = {
  width: 18,
  height: 18,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.8,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  'aria-hidden': true,
};

export const SOCIAL_ICONS = {
  whatsapp: (
    <svg {...props}>
      <path d="M4 20l1.4-4.2A8 8 0 1 1 9 18.5L4 20Z" />
      <path d="M8.5 9.5c0 3.5 2.5 6 6 6 .8 0 1.2-.9.6-1.5l-1.3-1.3c-.3-.3-.7-.3-1 0l-.4.4a5 5 0 0 1-3-3l.4-.4c.3-.3.3-.7 0-1L8.5 7.4c-.6-.6-1.5-.2-1.5.6Z" />
    </svg>
  ),
  tiktok: (
    <svg {...props}>
      <path d="M13.5 3.5v11.2a3.3 3.3 0 1 1-2.3-3.15" />
      <path d="M13.5 3.5c.35 2.1 1.9 3.7 4.2 3.95" />
      <path d="M17.7 7.45v2.6c-1.55 0-3.05-.45-4.2-1.25" />
    </svg>
  ),
  linkedin: (
    <svg {...props}>
      <rect x="3" y="3" width="18" height="18" rx="3" />
      <line x1="7.5" y1="10" x2="7.5" y2="17" />
      <circle cx="7.5" cy="7" r="0.6" fill="currentColor" stroke="none" />
      <path d="M11.5 17v-4.5c0-1.4 1-2.5 2.5-2.5s2.5 1.1 2.5 2.5V17" />
      <line x1="11.5" y1="10" x2="11.5" y2="17" />
    </svg>
  ),
  x: (
    <svg {...props}>
      <line x1="5" y1="5" x2="19" y2="19" />
      <line x1="19" y1="5" x2="5" y2="19" />
    </svg>
  ),
  instagram: (
    <svg {...props}>
      <rect x="3" y="3" width="18" height="18" rx="5" />
      <circle cx="12" cy="12" r="4" />
      <circle cx="17.2" cy="6.8" r="0.6" fill="currentColor" stroke="none" />
    </svg>
  ),
};
