import { useState, useEffect } from 'react';
import ReactMarkdown from 'react-markdown';
import { supabase } from '../lib/supabase';
import { useSiteSettings } from '../hooks/useSiteSettings';
import { ABOUT_ICONS } from '../lib/aboutIcons';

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

// ─── Component ───────────────────────────────────────────────────────────────
export default function About() {
  const { settings, loading: settingsLoading, error: settingsError } = useSiteSettings();
  const [values, setValues] = useState([]);
  const [valuesLoading, setValuesLoading] = useState(true);
  const [weather, setWeather] = useState({
    temp:      '--°C',
    condition: 'Loading...',
    ready:     false,
  });

  useEffect(() => {
    async function fetchValues() {
      setValuesLoading(true);
      const { data } = await supabase.from('about_values').select('*').order('display_order');
      setValues(data || []);
      setValuesLoading(false);
    }
    fetchValues();
  }, []);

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

  if (settingsLoading || valuesLoading) {
    return <div className="min-h-screen pt-32 px-8 text-center font-bold text-slate-900">Loading...</div>;
  }

  if (settingsError) {
    return (
      <div className="min-h-screen pt-32 px-8 text-center">
        <p className="font-bold text-slate-900 mb-2">We couldn't load this page right now.</p>
        <p className="text-slate-500 text-sm">Please refresh, or check back shortly.</p>
      </div>
    );
  }

  return (
    <div className="w-full bg-[#f6fafe] overflow-x-hidden">

      {/* ══════════════════════════════════════════════════════════
          SECTION 1 — MY STORY
      ══════════════════════════════════════════════════════════ */}
      <section className="grid grid-cols-1 lg:grid-cols-2 pt-16 lg:pt-0 relative z-10">

        {/* ── Left: Portrait Container ── */}
        <div
          className="relative min-h-120 lg:min-h-screen flex items-center justify-center p-8 lg:p-16 bg-cover bg-center"
          style={{ backgroundImage: "url('/Gradient background.png')" }}
        >
          <div className="relative inline-block mt-12 lg:mt-0">
            {settings.about_portrait_url && (
              <img
                src={settings.about_portrait_url}
                alt={`${settings.about_story_name} Portrait`}
                className="relative z-10 w-full max-w-sm lg:max-w-md rounded-2xl shadow-2xl object-cover"
              />
            )}
          </div>
        </div>

        {/* ── Right: Narrative ── */}
        <div className="flex flex-col justify-center px-10 lg:px-16 py-20 lg:py-32">

          <span className="text-xs font-semibold text-slate-500 uppercase tracking-widest mb-5 block">
            My story
          </span>

          <h2
            className="font-black text-slate-900 tracking-tight mb-10 leading-none"
            style={{ fontSize: 'clamp(3rem, 6vw, 5.5rem)' }}
          >
            {settings.about_story_name}
          </h2>

          <div className="prose prose-slate max-w-prose text-slate-700 leading-relaxed text-base lg:text-lg space-y-5">
            <ReactMarkdown>{settings.about_story_body}</ReactMarkdown>
          </div>

        </div>

      </section>

      {/* ══════════════════════════════════════════════════════════
          SECTION 2 — MY VALUES
      ══════════════════════════════════════════════════════════ */}
      <section
        className="relative border-t border-[#d3e5f5] py-24 px-6 md:px-10 bg-cover bg-center z-20"
        style={{ backgroundImage: "url('/Values section.png')" }}
      >
        <img
          src="/Frame 2.svg"
          alt="Decorative Frame Overlay"
          className="absolute -top-12 md:-top-16 -left-10 md:-left-2 w-56 md:w-80 rotate-[-15deg] z-10 pointer-events-none drop-shadow-sm max-w-none opacity-80"
        />

        <div className="relative z-20 max-w-7xl mx-auto">

          <h2 className="text-4xl md:text-5xl font-bold text-slate-900 text-center tracking-tight mb-16">
            My values
          </h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {values.map((v) => (
              <div key={v.id} className="rounded-2xl p-7 border border-[#dceaf7]" style={{ backgroundColor: '#eef5fc' }}>
                <div className="text-slate-700 mb-5">{ABOUT_ICONS[v.icon_key]}</div>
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
          SECTION 3 — FORECAST & QUOTE
      ══════════════════════════════════════════════════════════ */}
      <section className="border-t border-[#d3e5f5] grid grid-cols-1 lg:grid-cols-2 min-h-[80vh] relative z-10">

        {/* ── Left: Blue atmosphere ── */}
        <div
          className="relative flex items-center justify-center px-10 py-20 lg:py-28 min-h-[55vh] bg-cover bg-center"
          style={{ backgroundImage: "url('/blue_Gradient background.png')" }}
        >
          <div
            className="w-full max-w-sm bg-white/95 backdrop-blur-sm rounded-3xl p-6 relative overflow-hidden"
            style={{ boxShadow: '0 12px 40px rgba(0,0,0,0.08)' }}
          >
            <div className="flex items-center gap-3 mb-5">
              <span
                className="text-black text-[11px] font-extrabold px-3 py-1 rounded-full uppercase tracking-wide"
                style={{ backgroundColor: '#EAF528' }}
              >
                Forecast
              </span>
              <span className="text-slate-500 text-sm font-medium">Accra, GH</span>
            </div>

            <div className="relative w-full aspect-4/3 rounded-2xl overflow-hidden mb-6 bg-gray-100">
              <img
                src="https://images.unsplash.com/photo-1558618666-fcd25c85cd64?q=80&w=600&auto=format&fit=crop"
                alt="Accra Skyline"
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-0 bg-linear-to-t from-black/70 via-black/10 to-transparent"></div>
              <div className="absolute bottom-4 left-4 right-4">
                <span className="text-white text-sm font-medium drop-shadow-md">
                  Current conditions in Accra
                </span>
              </div>
            </div>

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
            className="text-4xl md:text-5xl font-black text-slate-900 leading-[1.1] tracking-tight"
          >
            "{settings.about_quote}"
          </blockquote>
        </div>

      </section>

    </div>
  );
}
