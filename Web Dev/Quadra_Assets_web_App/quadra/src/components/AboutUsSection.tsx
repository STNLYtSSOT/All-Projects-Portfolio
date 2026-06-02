interface AboutUsProps {
  isDarkMode: boolean;
}

export default function AboutUsSection({ isDarkMode }: AboutUsProps) {
  const pillars = [
    { title: 'Absolute Equilibrium', val: '01', desc: 'Maintaining an ironclad mathematical balance across total corporate assets, liabilities, and retained capital pools.' },
    { title: 'Venture Capital Velocity', val: '02', desc: 'Driving predictive interest curves and high-yield asset class generation with minimal downside risk exposure.' },
    { title: 'Transparent Compliance', val: '03', desc: 'Deploying real-time dues collection indices and auditable accounting logs for total stakeholder verification.' }
  ];

  const sectionBg = isDarkMode ? 'bg-[#030712] text-white' : 'bg-white text-slate-900';
  const cardBg = isDarkMode ? 'bg-slate-950/40 border-slate-800/80 backdrop-blur-xs' : 'bg-slate-50 border-slate-200 shadow-xs';

  return (
    <section id="about" className={`w-full py-28 border-t relative overflow-hidden ${isDarkMode ? 'border-slate-900' : 'border-slate-100'} ${sectionBg}`}>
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
              The Architecture Behind <span className="bg-linear-to-r from-sky-400 to-cyan-400 bg-clip-text text-transparent">Institutional Wealth</span>
            </h2>
            <p className="text-xs sm:text-sm text-slate-400 leading-relaxed">
              Quadra Assets was forged as a specialized financial operating system designed to eliminate fragmentation in private wealth circles. We construct centralized dashboard mechanics that combine real-time ledger accounting with sovereign data security.
            </p>
            <div className="pt-4 flex items-center gap-6">
              <div><p className="text-2xl font-black text-slate-100">$2.1M+</p><p className="text-[10px] text-slate-500 font-semibold uppercase tracking-wider">Assets Controlled</p></div>
              <div className="w-px h-8 bg-slate-800" />
              <div><p className="text-2xl font-black text-slate-100">95%+</p><p className="text-[10px] text-slate-500 font-semibold uppercase tracking-wider">Dues Compliance</p></div>
            </div>
          </div>

          {/* Right Column: Interactive Philosophy Cards Stack */}
          <div className="lg:col-span-7 space-y-4">
            {pillars.map((item, idx) => (
              <div 
                key={idx} 
                className={`p-5 rounded-2xl border flex gap-5 items-start transition-all duration-300 hover:translate-x-1 group ${cardBg}`}
              >
                {/* Micro-Indexed Index Value Pin */}
                <div className="text-xs font-black font-mono px-2.5 py-1 rounded-lg bg-cyan-500/5 text-cyan-400 border border-cyan-500/10 group-hover:border-cyan-400/40 transition-colors">
                  {item.val}
                </div>
                
                {/* Summary Parameters Details */}
                <div className="space-y-1">
                  <h3 className="text-sm font-bold text-slate-100 group-hover:text-cyan-400 transition-colors">
                    {item.title}
                  </h3>
                  <p className="text-[11px] sm:text-xs text-slate-400 leading-relaxed pt-0.5">
                    {item.desc}
                  </p>
                </div>
              </div>
            ))}
          </div>

        </div>

        {/* Global Footer Trademark Tag */}
        <div className="mt-24 pt-8 border-t border-slate-800/40 text-center text-[11px] text-slate-600 font-medium">
          &copy; {new Date().getFullYear()} Quadra Assets. All computational frameworks fully encrypted.
        </div>

      </div>
    </section>
  );
}
