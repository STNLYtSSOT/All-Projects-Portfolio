interface TestimonialProps {
  isDarkMode: boolean;
}

export default function TestimonialsSection({ isDarkMode }: TestimonialProps) {
  const reviews = [
    {
      quote: "As a corporate professional in Accra, I always worried about local currency depreciation. Quadra Assets balanced my exposure perfectly. Their strategic division between global stocks and physical agricultural assets gave my personal portfolio the exact hedge I needed. They represent the energetic, sharp financial minds Ghana needs right now.",
      author: "Dr. Kwabena Amponsah",
      role: "Senior Corporate Consultant",
      company: "State Alpha Labs",
      avatar: "KA"
    },
    {
      quote: "What sets the Quadra team apart is their deep understanding of local commodity structures. Their strategic market analysis into mineral resources and agriculture guided our trade logistics firm through a volatile economic quarter. These five founders operate with a level of precision and diligence that rivals long-standing international firms.",
      author: "Abena Mensah.",
      role: "Managing Director of Logistics",
      company: "Apex Tech Ventures",
      avatar: "AM"
    },
    {
      quote: "I was hesitant about handing capital to younger managers until I saw their Advanced Wealth Portfolio framework. Their execution in global financial markets is calculated, risk-mitigated, and highly transparent. They don't just invest; they explain the macro-analysis driving every single trade. Quadra Assets is growing something special here.",
      author: "Emmanuel Okyere",
      role: "Real Estate Investor",
      company: "Private Firm",
      avatar: "EO"
    }
  ];

  const sectionBg = isDarkMode ? 'bg-transparent text-white' : 'bg-white text-slate-900';
  const cardBg = isDarkMode ? 'bg-slate-950/40 border-slate-800/80 backdrop-blur-xs' : 'bg-slate-50 border-slate-200 shadow-xs';

  return (
    <section id="testimonials" className={`w-full py-24 border-t ${isDarkMode ? 'border-slate-900' : 'border-slate-100'} ${sectionBg}`}>
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 text-left animate-fade-in">
        
        {/* Section Header */}
        <div className="max-w-3xl mb-16">
          <span className="text-[10px] sm:text-xs font-bold uppercase tracking-widest text-cyan-400 bg-cyan-400/5 border border-cyan-500/10 px-3 py-1 rounded-full">
            Client Success
          </span>
          <h2 className="text-3xl sm:text-4xl font-extrabold tracking-tight mt-4">
            Trusted by High - <span className="bg-linear-to-r from-sky-400 to-cyan-400 bg-clip-text text-transparent">Conviction Asset Allocators</span>
          </h2>
          <p className="text-sm text-slate-400 mt-3 max-w-xl leading-relaxed">
            Discover how discriminating asset allocators leverage Quadra Assets to reinforce portfolio resilience across decentralized agricultural and liquid wealth structures.
          </p>
        </div>

        {/* Testimonials Layout Card Grid */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {reviews.map((item, index) => (
            <div key={index} className={`p-6 rounded-2xl border flex flex-col justify-between transition-all duration-300 hover:scale-[1.005] ${cardBg}`}>
              
              {/* Star Indicator & Quote Block */}
              <div>
                <div className="flex text-cyan-400 text-xs gap-0.5 mb-4">★★★★★</div>
                <p className="text-xs text-slate-300 leading-relaxed italic">"{item.quote}"</p>
              </div>

              {/* User Bio Footer */}
              <div className="flex items-center gap-3 pt-6 mt-6 border-t border-slate-800/40">
                <div className="w-8 h-8 rounded-full bg-linear-to-tr from-sky-500 to-indigo-500 flex items-center justify-center text-xs font-bold text-white shrink-0">
                  {item.avatar}
                </div>
                <div className="min-w-0">
                  <h4 className="text-xs font-bold text-slate-100 truncate">{item.author}</h4>
                  <p className="text-[10px] text-slate-500 truncate">{item.role} • <span className="text-slate-400">{item.company}</span></p>
                </div>
              </div>

            </div>
          ))}
        </div>

      </div>
    </section>
  );
}
