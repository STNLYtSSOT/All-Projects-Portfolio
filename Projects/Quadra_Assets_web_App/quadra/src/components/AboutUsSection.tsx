import { useEffect, useState } from 'react';
import { supabase } from '../supabaseClient';
import { formatCurrency, isUsingFallbackRates, refreshRates, useExchangeRates, RATES_ATTRIBUTION_URL } from '../lib/currency';

interface AboutUsProps {
  isDarkMode: boolean;
}

export default function AboutUsSection({ isDarkMode }: AboutUsProps) {
  // Live total from the company's own records. The database hands signed-out
  // visitors this one number, in cedis, and it is shown in US dollars. Until
  // it loads, or if it can't, no figure is shown. With no real exchange rate
  // it is shown in cedis rather than converted at a made-up one.
  useExchangeRates();
  const [totalAssetsGhs, setTotalAssetsGhs] = useState<number | null>(null);
  useEffect(() => {
    let cancelled = false;
    // Wait for the rate too, so the figure doesn't change currency on screen.
    Promise.all([supabase.rpc('get_public_total_assets'), refreshRates()]).then(([{ data, error }]) => {
      const total = Number(data);
      if (error) console.error('Total assets could not be loaded:', error);
      else if (!cancelled && total > 0) setTotalAssetsGhs(total);
    });
    return () => { cancelled = true; };
  }, []);

  const pillars = [
    { title: 'Dual-Horizon Vision', val: '01', desc: 'We uniquely combine hands-on local market intelligence in Ghana with an active, unyielding pulse on global financial shifts.' },
    { title: 'Venture Capital Velocity', val: '02', desc: 'Driving predictive interest curves and high-yield asset class generation with minimal downside risk exposure.' },
    { title: 'Aggressive Agility', val: '03', desc: 'Being young, disciplined professionals gives us the edge to adapt rapidly to changing market structures, capture early-stage alpha, and avoid the rigid bureaucracy of legacy institutions.' }
  ];

  const cardBg = isDarkMode
    ? 'bg-slate-950/40 border-slate-800/80 backdrop-blur-xs'
    : 'bg-slate-50 border-slate-200 shadow-xs';

  return (
    <section
      id="about"
      className={`w-full py-28 border-t relative overflow-hidden ${isDarkMode ? 'border-slate-900 text-white' : 'border-slate-100 text-slate-900'}`}
    >
      {/* Background Micro Decorative Glow */}
      <div className="absolute right-0 bottom-0 w-80 h-80 bg-[radial-gradient(circle_at_center,rgba(6,182,212,0.06)_0%,transparent_70%)] pointer-events-none" />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 relative z-10 animate-fade-in text-left">
        {/* Split Grid Layout: Core Description vs Pillar List */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-start">

          {/* Left Column: Visual Brand Statement */}
          <div className="lg:col-span-5 space-y-6">
            <span className="text-[10px] sm:text-xs font-bold uppercase tracking-widest text-cyan-400 bg-cyan-400/5 border border-cyan-500/10 px-3 py-1 rounded-full">
              Our Blueprint
            </span>
            <h2 className="text-3xl sm:text-4xl font-extrabold tracking-tight leading-tight pt-2">
              The Architecture Behind{' '}
              <span className="bg-linear-to-r from-sky-400 to-cyan-400 bg-clip-text text-transparent">
                Institutional Wealth
              </span>
            </h2>
            <p className={`text-xs sm:text-sm leading-relaxed ${isDarkMode ? 'text-slate-400' : 'text-slate-600'}`}>
              Quadra Assets is a forward-thinking organizational body founded by five dynamic
              university graduates united by a singular, ambitious mission: to revolutionize
              asset acquisition across Africa. Born from a shared vision during our academic
              years, we combined our collective expertise in financial analysis, economics,
              and resource management to form a structured, modern corporation designed to
              scale. We refuse to stay safe in traditional silos. Instead, we bridge the gap
              between local physical sectors—like agriculture and West African mineral
              resources—and elite digital financial strategies, including global stocks and
              advanced market portfolios
            </p>
            {totalAssetsGhs !== null && (
              <div className="pt-4">
                <p className={`text-2xl font-black ${isDarkMode ? 'text-slate-100' : 'text-slate-900'}`}>{formatCurrency(totalAssetsGhs, isUsingFallbackRates() ? 'GHS' : 'USD', { minimumFractionDigits: 0, maximumFractionDigits: 0 })}</p>
                <p className={`text-[10px] font-semibold uppercase tracking-wider ${isDarkMode ? 'text-slate-500' : 'text-slate-400'}`}>Total Assets</p>
                {!isUsingFallbackRates() && (
                  <p className={`text-[10px] pt-1 ${isDarkMode ? 'text-slate-500' : 'text-slate-400'}`}>
                    Rates by <a href={RATES_ATTRIBUTION_URL} target="_blank" rel="noopener noreferrer" className="underline">Exchange Rate API</a>
                  </p>
                )}
              </div>
            )}
          </div>

          {/* Right Column: Interactive Philosophy Cards Stack */}
          <div className="lg:col-span-7 space-y-4">
            {pillars.map((item, idx) => (
              <div
                key={idx}
                className={`p-5 rounded-2xl border flex gap-5 items-start transition-all duration-300 hover:translate-x-1 group ${cardBg}`}
              >
                {/* Index Pin */}
                <div className="text-xs font-black font-mono px-2.5 py-1 rounded-lg bg-cyan-500/5 text-cyan-400 border border-cyan-500/10 group-hover:border-cyan-400/40 transition-colors">
                  {item.val}
                </div>

                {/* Card Content */}
                <div className="space-y-1">
                  <h3 className={`text-sm font-bold group-hover:text-cyan-400 transition-colors ${isDarkMode ? 'text-slate-100' : 'text-slate-800'}`}>
                    {item.title}
                  </h3>
                  <p className={`text-[11px] sm:text-xs leading-relaxed pt-0.5 ${isDarkMode ? 'text-slate-400' : 'text-slate-500'}`}>
                    {item.desc}
                  </p>
                </div>
              </div>
            ))}
          </div>

        </div>

        {/* Footer Trademark */}
        <div className={`mt-24 pt-8 border-t text-center text-[11px] font-medium ${isDarkMode ? 'border-slate-800/40 text-slate-600' : 'border-slate-200 text-slate-400'}`}>
          &copy; {new Date().getFullYear()} Quadra Assets. All operational matrices cryptographically sealed.
        </div>

      </div>
    </section>
  );
}
