/**
 * Original painted-style landscape for the hero band and sign-in screen:
 * layered savanna hills at dusk with a low sun, in the Vednan sand palette.
 * Drawn in SVG (no photo licences, crisp at any size, tiny).
 */
export function Landscape({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 1600 700" preserveAspectRatio="xMidYMid slice" className={className} role="img" aria-label="Painted landscape of hills at dusk">
      <defs>
        <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#efe3d2" />
          <stop offset="0.55" stopColor="#f3d9bd" />
          <stop offset="1" stopColor="#e9c3a0" />
        </linearGradient>
        <radialGradient id="sun" cx="0.68" cy="0.42" r="0.35">
          <stop offset="0" stopColor="#fff4e2" stopOpacity="0.95" />
          <stop offset="0.25" stopColor="#f8dcb8" stopOpacity="0.7" />
          <stop offset="1" stopColor="#f3d9bd" stopOpacity="0" />
        </radialGradient>
        <filter id="paint" x="-5%" y="-5%" width="110%" height="110%">
          <feTurbulence type="fractalNoise" baseFrequency="0.012 0.035" numOctaves="3" seed="7" result="n" />
          <feDisplacementMap in="SourceGraphic" in2="n" scale="18" />
        </filter>
        <filter id="grain">
          <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="3" />
          <feColorMatrix values="0 0 0 0 0.16  0 0 0 0 0.14  0 0 0 0 0.12  0 0 0 0.07 0" />
        </filter>
      </defs>
      <rect width="1600" height="700" fill="url(#sky)" />
      <rect width="1600" height="700" fill="url(#sun)" />
      <circle cx="1090" cy="300" r="46" fill="#fbead2" opacity="0.9" />
      <g filter="url(#paint)">
        <path d="M0 380 C 180 330 320 350 470 325 S 760 290 900 330 1180 300 1340 320 1530 300 1600 310 V700 H0Z" fill="#dcc0a0" opacity="0.75" />
        <path d="M0 430 C 140 400 300 410 430 385 S 700 360 860 395 1100 360 1260 385 1500 370 1600 380 V700 H0Z" fill="#c8a582" opacity="0.85" />
        <path d="M0 500 C 200 455 360 470 520 450 S 830 420 980 455 1260 430 1420 450 1560 440 1600 445 V700 H0Z" fill="#a9825f" />
        <path d="M0 570 C 220 530 420 545 600 525 S 940 505 1120 535 1400 515 1600 525 V700 H0Z" fill="#8a6547" />
        <path d="M0 640 C 260 610 480 625 700 605 S 1100 590 1300 612 1520 600 1600 606 V700 H0Z" fill="#5f4532" />
      </g>
      {/* Acacia silhouettes */}
      <g fill="#4a3526" opacity="0.85">
        <path d="M300 520 l4 -46 h4 l3 46z" />
        <ellipse cx="306" cy="470" rx="46" ry="9" />
        <ellipse cx="292" cy="464" rx="26" ry="6" />
        <path d="M1240 515 l3 -36 h3 l3 36z" />
        <ellipse cx="1245" cy="476" rx="34" ry="7" />
      </g>
      <rect width="1600" height="700" filter="url(#grain)" />
    </svg>
  );
}
