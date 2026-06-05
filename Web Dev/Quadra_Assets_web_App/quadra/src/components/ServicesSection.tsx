interface ServicesSectionProps {
  isDarkMode: boolean;
}

export default function ServicesSection({ isDarkMode }: ServicesSectionProps) {
  const corporateServices = [
    {
      title: 'Strategic Agricultural Investments',
      desc: 'We actively direct capital into high-yield, sustainable agricultural projects. By diversifying across multiple facets of the agribusiness value chain, we capitalize on the foundational sector driving Africans real economic growth.',
      icon: '🌾',
    },
    {
      title: 'Global Equities & Stock Portfolios',
      desc: 'We look beyond borders to build resilient wealth. Our team actively tracks and participates in international equity markets, allocating assets into strong global corporations to shield your capital against inflation and local currency volatility (pp. 1-2).',
      icon: '📈',
    },
    {
      title: 'Mineral Resource Allocations',
      desc: 'We hedge portfolios using timeless tangible commodities. Positioned safely within West Africa’s prominent mining landscape, we systematically evaluate and channel resources into secure, certified rare mineral resource value opportunities.',
      icon: '💎',
    },
    {
      title: 'Financial Market Trading & Management',
      desc: 'We leverage rigorous macroeconomic research to deploy capital into liquid financial market instruments. Our technical and fundamental approach ensures optimized asset positioning to capture short and long-term market efficiencies (p. 1).',
      icon: '📊',
    },
  ];

  const sectionBg = isDarkMode ? 'bg-transparent text-white' : 'bg-transparent text-slate-900';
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
              Cross-Market Portfolio Command & <span className="bg-linear-to-r from-sky-400 to-cyan-400 bg-clip-text text-transparent">Strategic Analytics Frameworks</span>
          </h2>
          <p className="text-sm text-slate-400 mt-3 max-w-xl leading-relaxed">
            Engineered specifically for sovereign and private capital requiring absolute ledger stability across emerging African markets and global financial frameworks.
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
                  <h3 className={`text-base font-bold group-hover:text-cyan-400 transition-colors ${isDarkMode ? 'text-slate-100' : 'text-slate-800'}`}>{service.title}</h3>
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
