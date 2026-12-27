interface TeamSectionProps {
  isDarkMode: boolean;
}

export default function TeamSection({ isDarkMode }: TeamSectionProps) {
  const leaders = [
    { name: 'John Acquah Newman', role: 'Chief of Global Equities & Liquid Market Architecture', img: '/team-john.jpeg' },
    { name: 'Ankomah Godwin Kwaku', role: 'Principal of Capital Market Optimization & Algorithmic Yield Structures', img: '/team-godwin.png' },
    { name: 'Festus Asaaya', role: 'Director of Mineral Asset Strategy & Sovereign Commodity Portfolios', img: '/team-festus.png' },
    { name: 'Amo Kofi Manu Asare', role: 'Business and Ground Operations Lead', img: '/team-amo.png' },
    { name: 'Osei Steven Stanley', role: 'Lead Analyst of Macro-Economic Systems & Cross-Border Frameworks', img: '/team-steven.png' },
  ];

  const cardBg = isDarkMode
    ? 'bg-slate-950/50 border-slate-800/80 backdrop-blur-sm'
    : 'bg-white/80 border-slate-200 shadow-md backdrop-blur-sm';

  return (
    <section
      id="team"
      className={`w-full py-24 border-t ${isDarkMode ? 'border-slate-900 text-white' : 'border-slate-200 text-slate-900'}`}
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 text-left animate-fade-in">

        {/* Section Header */}
        <div className="max-w-3xl mb-16">
          <span className="text-[10px] sm:text-xs font-bold uppercase tracking-widest text-cyan-400 bg-cyan-400/5 border border-cyan-500/10 px-3 py-1 rounded-full">
            Expert Leadership
          </span>
          <h2 className="text-3xl sm:text-4xl font-extrabold tracking-tight mt-4">
            Meet the Minds Driving{' '}
            <span className="bg-linear-to-r from-sky-400 to-cyan-400 bg-clip-text text-transparent">
              Quadra Assets
            </span>
          </h2>
          <p className={`text-sm mt-3 max-w-xl leading-relaxed ${isDarkMode ? 'text-slate-400' : 'text-slate-500'}`}>
            An elite syndicate of multi-asset allocators commanding global equities, physical resource reserves, and comprehensive risk parameters.
          </p>
        </div>

        {/* Portrait-style Team Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-6">
          {leaders.map((member, index) => (
            <div
              key={index}
              className={`rounded-2xl border overflow-hidden transition-all duration-300 hover:scale-[1.02] hover:shadow-xl group ${cardBg}`}
            >
              {/* Large Portrait Image */}
              <div className="w-full aspect-3/4 overflow-hidden relative">
                <img
                  src={member.img}
                  alt={member.name}
                  className="w-full h-full object-cover object-top group-hover:scale-105 transition-transform duration-500"
                />
                {/* Subtle gradient overlay at bottom of image */}
                <div className={`absolute inset-0 bg-linear-to-t ${isDarkMode ? 'from-slate-950/70 via-transparent to-transparent' : 'from-white/60 via-transparent to-transparent'}`} />
              </div>

              {/* Name & Role below image */}
              <div className="p-4 space-y-1">
                <h3 className={`text-sm font-bold group-hover:text-cyan-400 transition-colors ${isDarkMode ? 'text-slate-100' : 'text-slate-800'}`}>
                  {member.name}
                </h3>
                <p className="text-[11px] font-semibold text-cyan-400/90 leading-snug">
                  {member.role}
                </p>
                <p className={`text-[10px] pt-1 ${isDarkMode ? 'text-slate-500' : 'text-slate-400'}`}>
                  Quadra Advisory Board
                </p>
              </div>
            </div>
          ))}
        </div>

      </div>
    </section>
  );
}
