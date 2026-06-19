import { useState, useEffect } from 'react';

// ─── Weather condition helper ────────────────────────────────────────────────
function getCondition(code) {
  if (code === 0)          return 'Clear skies';
  if (code <= 2)           return 'Partly cloudy';
  if (code === 3)          return 'Overcast';
  if (code <= 49)          return 'Foggy';
  if (code <= 59)          return 'Light drizzle';
  if (code <= 67)          return 'Rain showers';
  if (code <= 77)          return 'Snow';
  if (code <= 82)          return 'Heavy showers';
  return 'Thunderstorm';
}

// ─── Value card data ─────────────────────────────────────────────────────────
const VALUES = [
  {
    title: 'Principled Advocacy',
    body:  'True leadership is measured by milestones achieved, not just promises made. Advocacy must be rooted in the basic needs of the people.',
    icon: (
      <svg width="36" height="36" viewBox="0 0 36 36" fill="none"
           stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
        <circle cx="18" cy="18" r="14" />
        {/* Quarter-fill slice — matches the pie-segment icon in reference */}
        <path d="M18 4 L18 18 L4 18" />
      </svg>
    ),
  },
  {
    title: 'Sustainable Growth',
    body:  'Examining the shifts in supply chains and local economies to secure the future of farming and yield resilience in Ghana.',
    icon: (
      <svg width="36" height="36" viewBox="0 0 36 36" fill="none"
           stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
        <circle cx="18" cy="18" r="14" />
        <ellipse cx="18" cy="18" rx="7" ry="14" />
        <line x1="4" y1="18" x2="32" y2="18" />
      </svg>
    ),
  },
  {
    title: 'Market Clarity',
    body:  'Breaking down complex economic shifts and emerging market trends to provide clear, unvarnished insights for the African narrative.',
    icon: (
      <svg width="36" height="36" viewBox="0 0 36 36" fill="none"
           stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
        {/* Arrow-in-circle — top-right diagonal arrow */}
        <circle cx="18" cy="18" r="14" />
        <path d="M13 23 L23 13 M18 13 L23 13 L23 18" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    ),
  },
  {
    title: 'Collective Action',
    body:  'Navigating high-pressure environments requires resilient strategy and a deep belief in the power of mobilizing for a common cause.',
    icon: (
      <svg width="36" height="36" viewBox="0 0 36 36" fill="none"
           stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
        <rect x="5"  y="5"  width="16" height="16" rx="2" />
        <rect x="15" y="15" width="16" height="16" rx="2" />
      </svg>
    ),
  },
];

// ─── Component ───────────────────────────────────────────────────────────────
export default function About() {
  const [weather, setWeather] = useState({
    temp:      '--°C',
    condition: 'Loading...',
    ready:     false,
  });

  useEffect(() => {
    fetch(
      'https://api.open-meteo.com/v1/forecast?latitude=5.6037&longitude=-0.1870&current_weather=true'
    )
      .then(r => r.json())
      .then(data => {
        const temp = Math.round(data.current_weather.temperature);
        setWeather({
          temp:      `${temp}°C`,
          condition: getCondition(data.current_weather.weathercode),
          ready:     true,
        });
      })
      .catch(() =>
        setWeather({ temp: '28°C', condition: 'Partly cloudy', ready: true })
      );
  }, []);

  return (
    // Changed from stark white to a very soft icy blue tint
    <div className="w-full bg-[#f6fafe]">

      {/* ══════════════════════════════════════════════════════════
          SECTION 1 — HERO
          Left: sky-blue panel + Vertical Forecast card
          Right: soft blue panel + hook quote
      ══════════════════════════════════════════════════════════ */}
      <section className="grid grid-cols-1 lg:grid-cols-2 min-h-screen">

        {/* ── Left: Blue atmosphere ── */}
        <div
          className="relative flex items-center justify-center
                     px-10 py-20 lg:py-28 min-h-[55vh] lg:min-h-screen"
          style={{ background: 'linear-gradient(160deg, #b6d9f5 0%, #cce7fc 100%)' }}
        >
          {/* Vertical Forecast card matching the first screenshot */}
          <div
            className="w-full max-w-sm bg-white/95 backdrop-blur-sm rounded-3xl p-6 relative overflow-hidden"
            style={{ boxShadow: '0 12px 40px rgba(0,0,0,0.08)' }}
          >
            {/* Top Row */}
            <div className="flex items-center gap-3 mb-5">
              <span
                className="text-black text-[11px] font-extrabold px-3 py-1 rounded-full uppercase tracking-wide"
                style={{ backgroundColor: '#EAF528' }}
              >
                Forecast
              </span>
              <span className="text-slate-500 text-sm font-medium">Accra, GH</span>
            </div>

            {/* Large Image Area */}
            <div className="relative w-full aspect-4/3 rounded-2xl overflow-hidden mb-6 bg-gray-100">
              <img
                src="https://images.unsplash.com/photo-1558618666-fcd25c85cd64?q=80&w=600&auto=format&fit=crop"
                alt="Accra Skyline"
                className="w-full h-full object-cover"
              />
              {/* Gradient overlay for text readability */}
              <div className="absolute inset-0 bg-linear-to-t from-black/70 via-black/10 to-transparent"></div>
              <div className="absolute bottom-4 left-4 right-4">
                <span className="text-white text-sm font-medium drop-shadow-md">
                  Current conditions in Accra
                </span>
              </div>
            </div>

            {/* Bottom Info */}
            <h3 className="text-6xl font-black text-slate-900 tracking-tighter mb-3 leading-none">
              {weather.ready ? weather.temp : '--°C'}
            </h3>
            <p className="text-slate-600 text-sm leading-relaxed">
              Real-time climate overview shaping our local environment.
            </p>
          </div>
        </div>

        {/* ── Right: Hook quote ── */}
        <div className="flex items-center px-10 lg:px-16 py-20">
          <blockquote
            className="text-4xl md:text-5xl font-black text-slate-900
                       leading-[1.1] tracking-tight"
          >
            "A passionate youth leader who shares his opinions on matters
            of public concern."
          </blockquote>
        </div>

      </section>

      {/* ══════════════════════════════════════════════════════════
          SECTION 2 — MY VALUES
          Centered heading + 4 styled cards
      ══════════════════════════════════════════════════════════ */}
      {/* Divider softened to match the blue theme */}
      <section className="border-t border-[#d3e5f5] py-24 px-6 md:px-10">
        <div className="max-w-7xl mx-auto">

          <h2 className="text-4xl md:text-5xl font-bold text-slate-900
                         text-center tracking-tight mb-16">
            My values
          </h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {VALUES.map((v, i) => (
              // Cards tinted slightly deeper blue with a soft border to match the aesthetic
              <div key={i} className="rounded-2xl p-7 border border-[#dceaf7]"
                   style={{ backgroundColor: '#eef5fc' }}>
                <div className="text-slate-700 mb-5">{v.icon}</div>
                <h3 className="text-base font-bold text-slate-900 mb-3 leading-tight">
                  {v.title}
                </h3>
                <p className="text-slate-600 text-sm leading-relaxed">{v.body}</p>
              </div>
            ))}
          </div>

        </div>
      </section>

      {/* ══════════════════════════════════════════════════════════
          SECTION 3 — MY STORY
          Left: Figma portrait placeholder (full bleed)
          Right: label + name + bio
      ══════════════════════════════════════════════════════════ */}
      <section className="border-t border-[#d3e5f5] grid grid-cols-1 lg:grid-cols-2">

        {/* ── Left: Figma placeholder ── */}
        <div
          className="relative min-h-120 lg:min-h-170 flex items-center justify-center"
          style={{ backgroundColor: '#C2D8EE' }}
        >
          {/* Dashed boundary — remove once Figma export is ready */}
          <div
            className="absolute inset-6 rounded-2xl flex flex-col
                       items-center justify-center text-center px-8"
            style={{ border: '2px dashed rgba(96,165,250,0.55)' }}
          >
            {/* Image icon */}
            <div
              className="w-12 h-12 rounded-full flex items-center justify-center mb-4"
              style={{ backgroundColor: 'rgba(147,197,253,0.5)' }}
            >
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none"
                   stroke="#3b82f6" strokeWidth="1.5" aria-hidden="true">
                <rect x="3" y="3" width="18" height="18" rx="2" />
                <circle cx="8.5" cy="8.5" r="1.5" />
                <path d="M21 15 L16 10 L5 21" strokeLinejoin="round" />
              </svg>
            </div>

            <p className="text-blue-500 font-semibold text-xs uppercase tracking-widest mb-2">
              Figma Design Placeholder
            </p>
            <p className="text-xs leading-relaxed max-w-60"
               style={{ color: 'rgba(96,165,250,0.85)' }}>
              Your blue / duotone portrait with decorative circle overlays goes
              here. Export from Figma and swap&nbsp;this&nbsp;out.
            </p>
          </div>
        </div>

        {/* ── Right: Narrative ── */}
        <div className="flex flex-col justify-center px-10 lg:px-16 py-20">

          <span className="text-xs font-semibold text-slate-500
                           uppercase tracking-widest mb-5 block">
            My story
          </span>

          <h2
            className="font-black text-slate-900 tracking-tight mb-10 leading-none"
            style={{ fontSize: 'clamp(3rem, 6vw, 5.5rem)' }}
          >
            John Newman
          </h2>

          <div className="space-y-5 text-slate-700 leading-relaxed text-base lg:text-lg
                          max-w-prose">
            <p>
              I am an avid reader on politics, leadership, and diplomacy. My
              journey into public service and leadership began on the hallowed
              grounds of the Kwame Nkrumah University of Science and Technology
              (KNUST), where a burning desire for change led me to serve as the
              43rd SCISA President.
            </p>
            <p>
              During my tenure, I learned that true leadership is measured by
              milestones achieved, not just promises made. From advocating for
              student welfare to navigating the high-pressure environment of
              campus politics, I witnessed firsthand the power of collective
              action and resilient strategy.
            </p>
            <p>
              Today, this platform serves as a continuation of that advocacy.
              Whether I am analyzing the nuances of global diplomacy, breaking
              down complex financial markets, or exploring the future of
              agriculture in Ghana, my goal remains the same: to provide
              critical, unvarnished insights that shape the narrative of our
              generation.
            </p>
          </div>

        </div>

      </section>

    </div>
  );
}