/**
 * The four business lines, drawn once and used twice: together inside the Q
 * at the top of the public page, and one by one beside each service.
 * Every scene fills a 200 x 200 box.
 */
export type Sector = 'agriculture' | 'equities' | 'minerals' | 'markets';

function Maize({ x, y, scale }: { x: number; y: number; scale: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${scale})`}>
      <path d="M0 0C-2-30 2-60 0-92" stroke="#1d5a33" strokeWidth="5" fill="none" />
      <path d="M0-22C-22-30-32-50-34-66C-18-60-4-46 0-30Z" fill="#2c7d45" />
      <path d="M0-34C22-42 32-60 36-78C18-72 4-58 0-44Z" fill="#45a35f" />
      <path d="M0-58C-16-64-24-80-26-94C-12-88-2-76 0-66Z" fill="#45a35f" />
      <path d="M5-40C16-46 17-66 10-78C2-70 0-52 5-40Z" fill="#ffc93c" />
      <path d="M5-40C10-48 12-64 10-78C2-70 0-52 5-40Z" fill="#ffdd7d" />
      <path d="M0-90L-7-108M0-90V-112M0-90L7-108" stroke="#e0b455" strokeWidth="3" />
    </g>
  );
}

function Agriculture() {
  return (
    <>
      <path fill="#a9ddf5" d="M0 0H200V200H0Z" />
      <circle cx="128" cy="62" r="24" fill="#ffd666" />
      <path d="M0 104C50 76 110 82 200 100V200H0Z" fill="#8fcf88" />
      <path d="M0 122C70 100 130 108 200 116V200H0Z" fill="#4fa564" />
      <path d="M120 111L-40 200H-6ZM124 111L30 200H62ZM128 111L98 200H128ZM132 111L164 200H196ZM136 112L230 200H266Z" fill="#2f7f49" />
      <Maize x={150} y={204} scale={0.95} />
      <Maize x={92} y={206} scale={0.78} />
      <Maize x={186} y={208} scale={0.7} />
    </>
  );
}

function Equities() {
  const towers = [[4, 96, 34], [42, 62, 30], [76, 112, 28], [108, 80, 34], [146, 124, 26], [176, 100, 28]];
  return (
    <>
      <path fill="#0c56b8" d="M0 0H200V200H0Z" />
      <circle cx="54" cy="70" r="90" fill="#1a6ed6" />
      {towers.map(([x, y, w]) => (
        <g key={x}>
          <path d={`M${x} ${y}h${w}V200h-${w}Z`} fill="#0a3f92" />
          <path d={`M${x} ${y}h${w * 0.45}V200h-${w * 0.45}Z`} fill="#4b9bff" />
          <path d={`M${x + 5} ${y + 12}h${w - 10}M${x + 5} ${y + 28}h${w - 10}M${x + 5} ${y + 44}h${w - 10}M${x + 5} ${y + 60}h${w - 10}`} stroke="#bfe4ff" strokeWidth="4" strokeDasharray="5 4" />
        </g>
      ))}
      <path d="M-5 150L36 122L66 134L104 78L134 92L205 20" fill="none" stroke="#fff" strokeWidth="8" strokeLinejoin="round" />
    </>
  );
}

function Gem({ x, y, scale }: { x: number; y: number; scale: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${scale})`}>
      <path d="M-30-14L-16-32H16L30-14L0 34Z" fill="#ffc22e" />
      <path d="M-30-14L-16-32L-10-14Z" fill="#ffe59a" />
      <path d="M-16-32H16L10-14H-10Z" fill="#ffd45e" />
      <path d="M10-14H30L0 34Z" fill="#d98a0b" />
      <path d="M-10-14H10L0 34Z" fill="#ffb514" />
    </g>
  );
}

function Minerals() {
  return (
    <>
      <path fill="#d9985f" d="M0 0H200V200H0Z" />
      <path d="M0 34C60 18 130 52 200 30V200H0Z" fill="#b8713f" />
      <path d="M0 78C70 96 120 58 200 80V200H0Z" fill="#8c4f2c" />
      <path d="M0 132C60 112 140 150 200 126V200H0Z" fill="#5f331f" />
      <path d="M0 176C80 164 130 186 200 170V200H0Z" fill="#3e2015" />
      <Gem x={124} y={78} scale={1.25} />
      <Gem x={62} y={112} scale={0.75} />
      <Gem x={172} y={140} scale={0.6} />
      <Gem x={104} y={160} scale={0.5} />
    </>
  );
}

function Markets() {
  const candles = [[18, 104, 46], [46, 84, 40], [74, 96, 34], [102, 58, 52], [130, 44, 36], [158, 54, 30], [186, 22, 44]];
  return (
    <>
      <path fill="#33208a" d="M0 0H200V200H0Z" />
      <path d="M0 40H200M0 80H200M0 120H200M0 160H200" stroke="#5a45bd" strokeWidth="2" />
      {candles.map(([x, y, h], i) => (
        <g key={x} fill={i % 3 === 2 ? '#b79cff' : '#22d3ff'}>
          <path d={`M${x - 1.5} ${y - 14}h3v${h + 28}h-3Z`} />
          <path d={`M${x - 8} ${y}h16v${h}h-16Z`} />
        </g>
      ))}
    </>
  );
}

const SCENES = { agriculture: Agriculture, equities: Equities, minerals: Minerals, markets: Markets };

export function SectorScene({ sector, className }: { sector: Sector; className?: string }) {
  const Scene = SCENES[sector];
  return (
    <svg viewBox="0 0 200 200" preserveAspectRatio="xMidYMid slice" className={className} aria-hidden="true">
      <Scene />
    </svg>
  );
}

/** The logo's Q as a window onto all four business lines. */
export function SectorRing({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 560 560" className={className} role="img" aria-label="The Quadra Q, with a maize field, a city skyline, gold in the ground and a price chart inside it">
      <defs>
        <clipPath id="ring-window"><circle cx="270" cy="270" r="206" /></clipPath>
        <linearGradient id="ring-stroke" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#0b62d6" />
          <stop offset="0.55" stopColor="#0b8cf0" />
          <stop offset="1" stopColor="#22d3ff" />
        </linearGradient>
        <linearGradient id="ring-tail" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#22d3ff" />
          <stop offset="1" stopColor="#7b3fd0" />
        </linearGradient>
      </defs>
      <g clipPath="url(#ring-window)">
        <svg x="60" y="60" width="206" height="206" viewBox="0 0 200 200"><Agriculture /></svg>
        <svg x="274" y="60" width="206" height="206" viewBox="0 0 200 200"><Equities /></svg>
        <svg x="60" y="274" width="206" height="206" viewBox="0 0 200 200"><Minerals /></svg>
        <svg x="274" y="274" width="206" height="206" viewBox="0 0 200 200"><Markets /></svg>
      </g>
      <circle cx="270" cy="270" r="228" fill="none" stroke="url(#ring-stroke)" strokeWidth="44" />
      <path d="M330 372V442L472 548H556L392 372Z" fill="#07163f" opacity="0.35" transform="translate(-8 10)" />
      <path d="M330 362V438L472 544H556L388 362Z" fill="url(#ring-tail)" />
    </svg>
  );
}
