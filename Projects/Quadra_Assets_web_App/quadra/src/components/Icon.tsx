const PATHS = {
  person: 'M12 12a4 4 0 100-8 4 4 0 000 8zM4 21c0-4 4-6 8-6s8 2 8 6',
  building: 'M5 21V4h10v17M15 9h4v12M3 21h18M8 8h4M8 12h4M8 16h4',
  mail: 'M3 6h18v12H3zM3 7l9 7 9-7',
  phone: 'M5 4h4l2 5-2.5 1.5a11 11 0 005 5L15 13l5 2v4a1 1 0 01-1 1A15 15 0 014 5a1 1 0 011-1z',
  pin: 'M12 21c5-5.5 7-8.5 7-11a7 7 0 10-14 0c0 2.5 2 5.5 7 11zM12 12.5a2.5 2.5 0 100-5 2.5 2.5 0 000 5z',
  globe: 'M12 21a9 9 0 100-18 9 9 0 000 18zM3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18',
  document: 'M6 3h8l4 4v14H6zM9 11h6M9 15h6',
  card: 'M3 7h18v11H3zM3 11h18M7 15h3',
  undo: 'M9 8L5 12l4 4M5 12h9a5 5 0 010 8h-2',
  trend: 'M4 17l5-6 4 3 7-8M15 6h5v5',
  trash: 'M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14M10 11v6M14 11v6',
  bars: 'M5 20V11M12 20V4M19 20v-6',
  remove: 'M10 12a4 4 0 100-8 4 4 0 000 8zM3 21c0-4 3-6 7-6M15 16l5 5M20 16l-5 5',
  message: 'M4 5h16v11H9l-5 4z',
  table: 'M4 5h16v14H4zM4 10h16M10 5v14',
  enlarge: 'M14 4h6v6M20 4l-6.5 6.5M10 20H4v-6M4 20l6.5-6.5',
  close: 'M6 6l12 12M18 6L6 18',
  up: 'M7 17L17 7M9 7h8v8',
  down: 'M7 7l10 10M17 9v8H9',
  lock: 'M6 11h12v10H6zM8 11V8a4 4 0 018 0v3M12 15v2',
  install: 'M12 4v11M8 11l4 4 4-4M5 20h14',
  bell: 'M6 16V11a6 6 0 0112 0v5l2 2H4zM10 21h4',
};

export type IconName = keyof typeof PATHS;

export default function Icon({ name, className = 'w-4 h-4' }: { name: IconName; className?: string }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={PATHS[name]} />
    </svg>
  );
}
