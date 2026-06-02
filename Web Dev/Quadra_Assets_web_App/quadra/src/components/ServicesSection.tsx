interface ServicesSectionProps {
  isDarkMode: boolean;
}

export default function ServicesSection({ isDarkMode }: ServicesSectionProps) {
  const corporateServices = [
    {
      title: 'Company Asset Management',
      desc: 'Formulate, monitor, and balance multi-tiered corporate assets and emergency liquidity structures under full audit compliance.',
      icon: '💼',
    },
    {
      title: 'Capital Investments & Portfolio Yields',
      desc: 'Track venture equity holdings, government treasury bonds, and accrual analytics pipelines for high-net-worth reserves.',
      icon: '📈',
    },
    {
      title: 'Predictive Cashflows & Liabilities',
      desc: 'Maintain real-time ledger accounting for short-term accounts payable alongside operational debt maturities.',
      icon: '🛡️',
    },
    {
      title: 'Member Dues Reconciliations',
      desc: 'Automate tracking contribution logs and outstanding balances using the platform collection efficiency metrics.',
      icon: '📊',
    },
  ];

  const sectionBg = isDarkMode ? 'bg-transparent text-white' : 'bg-slate-50 text-slate-900';
  const cardBg = isDarkMode ? 'bg-slate-950/40 border-slate-800/80 backdrop-blur-xs' : 'bg-white border-slate-200 shadow-xs';

  return (
    <section id="services" className={`w-full py-24 border-t ${isDarkMode ? 'border-slate-900' : 'border-slate-200'} ${sectionBg}`}>
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 text-left animate-fade-in">
        
        {/* Section Headline */}
        <div className="max-w-3xl mb-16">
          <span className="text-[10px] sm:text-xs font-bold uppercase tracking-widest text-cyan-400 bg-cyan-400/5 border border-cyan-500/10 px-3 py-1 rounded-full">
            Core Competencies
          </span>
          <h2 className="text-3xl sm:text-4xl font-extrabold tracking-tight mt-4">
            Institutional Asset Optimization & <span className="bg-linear-to-r from-sky-400 to-cyan-400 bg-clip-text text-transparent">Command Tools</span>
          </h2>
          <p className="text-sm text-slate-400 mt-3 max-w-xl leading-relaxed">
            Engineered specifically for expanding environments that require absolute ledger stability across all liquid wealth structures.
          </p>
        </div>

        {/* Dynamic Service Presentation Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {corporateServices.map((service, index) => (
            <div key={index} className={`p-6 rounded-2xl border transition-all duration-300 hover:scale-[1.005] group ${cardBg}`}>
              <div className="flex gap-4 items-start">
                {/* Micro-Icon Wrapper Box with Hover Glow Effect */}
                <div className="w-10 h-10 rounded-xl bg-cyan-500/5 flex items-center justify-center text-lg border border-cyan-500/10 shrink-0 group-hover:border-cyan-400/40 transition-colors">
                  {service.icon}
                </div>
                <div className="space-y-1">
                  <h3 className="text-base font-bold text-slate-100 group-hover:text-cyan-400 transition-colors">{service.title}</h3>
                  <p className="text-xs text-slate-400 leading-relaxed pt-1">{service.desc}</p>
                </div>
              </div>
            </div>
          ))}
        </div>

      </div>
    </section>
  );
}
