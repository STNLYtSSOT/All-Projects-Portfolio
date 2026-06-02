interface TeamSectionProps {
  isDarkMode: boolean;
}

export default function TeamSection({ isDarkMode }: TeamSectionProps) {
  const leaders = [
    { name: 'John Acquah Newman', role: 'Global Stocks Lead', img: '/team-john.jpg' },
    { name: 'Ankomah Godwin Kwaku', role: 'Forex Investor Lead', img: '/team-godwin.jpg' },
    { name: 'Festus Asaya', role: 'Rare Resource Lead', img: '/team-festus.jpg' },
    { name: 'Amo Kofi', role: 'Global Risk Assurance Lead', img: '/team-amo.jpg' },
    { name: 'Osei Steven Stanley', role: 'Logistics and Market Lead', img: '/team-steven.jpg' },
  ];

  const sectionBg = isDarkMode ? 'bg-transparent text-white' : 'bg-slate-50 text-slate-900';
  const cardBg = isDarkMode ? 'bg-slate-950/40 border-slate-800/80 backdrop-blur-xs' : 'bg-white border-slate-200 shadow-xs';

  return (
    <section id="team" className={`w-full py-24 border-t ${isDarkMode ? 'border-slate-900' : 'border-slate-200'} ${sectionBg}`}>
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 text-left animate-fade-in">
        
        {/* Section Typography Header */}
        <div className="max-w-3xl mb-16">
          <span className="text-[10px] sm:text-xs font-bold uppercase tracking-widest text-cyan-400 bg-cyan-400/5 border border-cyan-500/10 px-3 py-1 rounded-full">
            Expert Leadership
          </span>
          <h2 className="text-3xl sm:text-4xl font-extrabold tracking-tight mt-4">
            Meet the Minds Driving <span className="bg-linear-to-r from-sky-400 to-cyan-400 bg-clip-text text-transparent">Quadra Assets</span>
          </h2>
          <p className="text-sm text-slate-400 mt-3 max-w-xl leading-relaxed">
            A specialized coalition of institutional market leaders managing global equities, liquidity reserves, and comprehensive risk parameters.
          </p>
        </div>

        {/* Responsive Team Grid Layout */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {leaders.map((member, index) => (
            <div key={index} className={`p-4 rounded-2xl border flex items-center gap-4 transition-all duration-300 hover:scale-[1.01] group ${cardBg}`}>
              
              {/* Profile Image Column Panel */}
              <div className="w-20 h-20 rounded-xl overflow-hidden bg-slate-800 border border-slate-800/80 shrink-0 relative shadow-md">
                <img 
                  src={member.img} 
                  alt={member.name} 
                  className="w-full h-full object-cover object-center group-hover:scale-105 transition-transform duration-300"
                />
              </div>

              {/* Bio Description Column Panel */}
              <div className="min-w-0">
                <h3 className="text-sm font-bold text-slate-100 group-hover:text-cyan-400 transition-colors truncate">
                  {member.name}
                </h3>
                <p className="text-[11px] font-semibold text-cyan-400/80 mt-0.5 tracking-wide">
                  {member.role}
                </p>
                <p className="text-[10px] text-slate-500 mt-1">Quadra Advisory Board</p>
              </div>

            </div>
          ))}
        </div>

      </div>
    </section>
  );
}
