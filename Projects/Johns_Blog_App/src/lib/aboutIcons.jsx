

const strokeProps = {
  width: 36,
  height: 36,
  viewBox: '0 0 36 36',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.5,
  'aria-hidden': true,
};

export const ABOUT_ICONS = {
  advocacy: (
    <svg {...strokeProps}>
      <circle cx="18" cy="18" r="14" />
      <path d="M18 4 L18 18 L4 18" />
    </svg>
  ),
  growth: (
    <svg {...strokeProps}>
      <circle cx="18" cy="18" r="14" />
      <ellipse cx="18" cy="18" rx="7" ry="14" />
      <line x1="4" y1="18" x2="32" y2="18" />
    </svg>
  ),
  clarity: (
    <svg {...strokeProps}>
      <circle cx="18" cy="18" r="14" />
      <path d="M13 23 L23 13 M18 13 L23 13 L23 18" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  ),
  collective: (
    <svg {...strokeProps}>
      <rect x="5" y="5" width="16" height="16" rx="2" />
      <rect x="15" y="15" width="16" height="16" rx="2" />
    </svg>
  ),
  shield: (
    <svg {...strokeProps}>
      <path d="M18 4 L30 9 V17 C30 25 25 30 18 33 C11 30 6 25 6 17 V9 Z" strokeLinejoin="round" />
      <path d="M12 18 L16 22 L24 13" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  ),
  compass: (
    <svg {...strokeProps}>
      <circle cx="18" cy="18" r="14" />
      <path d="M23 13 L20 20 L13 23 L16 16 Z" strokeLinejoin="round" />
    </svg>
  ),
  handshake: (
    <svg {...strokeProps}>
      <path d="M5 17 L12 10 L17 14 L20 11 L31 19" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M9 21 L14 26 C15.5 27.5 18 27 18 25" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M14 26 L19 21" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  ),
  lightbulb: (
    <svg {...strokeProps}>
      <path d="M18 5 a9 9 0 0 1 5 16.5 V25 H13 V21.5 A9 9 0 0 1 18 5 Z" strokeLinejoin="round" />
      <line x1="14" y1="30" x2="22" y2="30" strokeLinecap="round" />
      <line x1="15" y1="25" x2="21" y2="25" strokeLinecap="round" />
    </svg>
  ),
  flag: (
    <svg {...strokeProps}>
      <line x1="8" y1="4" x2="8" y2="32" strokeLinecap="round" />
      <path d="M8 6 L28 6 L23 12 L28 18 L8 18 Z" strokeLinejoin="round" />
    </svg>
  ),
};

export const ABOUT_ICON_OPTIONS = [
  { key: 'advocacy', label: 'Target' },
  { key: 'growth', label: 'Globe' },
  { key: 'clarity', label: 'Trend' },
  { key: 'collective', label: 'Overlap' },
  { key: 'shield', label: 'Shield' },
  { key: 'compass', label: 'Compass' },
  { key: 'handshake', label: 'Handshake' },
  { key: 'lightbulb', label: 'Idea' },
  { key: 'flag', label: 'Flag' },
];
