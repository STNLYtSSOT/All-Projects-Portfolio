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
    <div className="w-full bg-[#f6fafe]">

      {/* ══════════════════════════════════════════════════════════
          SECTION 1 — HERO
          Left: blue_Gradient background panel + Vertical Forecast card
          Right: soft blue panel + hook quote
      ══════════════════════════════════════════════════════════ */}
      <section className="grid grid-cols-1 lg:grid-cols-2 min-h-screen">

        {/* ── Left: Blue atmosphere (Replaced CSS with Background Image) ── */}
        <div
          className="relative flex items-center justify-center px-10 py-20 lg:py-28 min-h-[55vh] lg:min-h-screen bg-cover bg-center"
          style={{ backgroundImage: "url('/blue_Gradient background.png')" }}
        >
          {/* Vertical Forecast card */}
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
          Now wrapped entirely in Values section.png
      ══════════════════════════════════════════════════════════ */}
      <section 
        className="border-t border-[#d3e5f5] py-24 px-6 md:px-10 bg-cover bg-center"
        style={{ backgroundImage: "url('/Values section.png')" }}
      >
        <div className="max-w-7xl mx-auto">

          <h2 className="text-4xl md:text-5xl font-bold text-slate-900
                         text-center tracking-tight mb-16">
            My values
          </h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {VALUES.map((v, i) => (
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
          Left: Portrait sitting on Gradient background.png + SVG Frame
          Right: label + name + bio
      ══════════════════════════════════════════════════════════ */}
      <section className="border-t border-[#d3e5f5] grid grid-cols-1 lg:grid-cols-2">

        {/* ── Left: Portrait Container ── */}
        <div
          className="relative min-h-120 lg:min-h-170 flex items-center justify-center p-8 lg:p-16 bg-cover bg-center"
          style={{ backgroundImage: "url('/Gradient background.png')" }}
        >
          {/* By wrapping both images in this relative div, the SVG anchors to the portrait instead of the screen edge */}
          <div className="relative inline-block">
            {/* === SVG FRAME OVERLAY === */}
            <img 
              src="/Frame 2.svg" 
              alt="Decorative Frame Overlay" 
              className="absolute -top-16 -left-16 md:-top-20 md:-left-24 w-60 md:w-80 rotate-[-15deg] z-20 pointer-events-none drop-shadow-md max-w-none"
            />

            {/* ── Actual Portrait ── */}
            <img 
              src="/John_Newman.jpeg" 
              alt="John Newman Portrait" 
              className="relative z-10 w-full max-w-sm lg:max-w-md rounded-2xl shadow-2xl object-cover"
            />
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