const LEADERS = [
  {
    name: 'John Acquah Newman', role: 'Chief of Global Equities & Liquid Market Architecture', img: '/team-john.webp',
    quote: 'As a corporate entity we use real-world resources to completely unify our physical commodity and stock portfolios.',
  },
  {
    name: 'Ankomah Godwin Kwaku', role: 'Principal of Capital Market Optimization & Algorithmic Yield Structures', img: '/team-godwin.webp',
    quote: 'Our team completely synchronized our global stock equity yields.',
  },
  {
    name: 'Festus Asaaya', role: 'Director of Mineral Asset Strategy & Sovereign Commodity Portfolios', img: '/team-festus.webp',
    quote: 'We are highly driven to possess the best mineral assets to help grow generational wealth.',
  },
  {
    name: 'Amo Kofi Manu Asare', role: 'Business and Ground Operations Lead', img: '/team-amo.webp',
    quote: 'We at Quadra transform seasonal harvest capital frameworks.',
  },
  { name: 'Osei Steven Stanley', role: 'Lead Analyst of Macro-Economic Systems & Cross-Border Frameworks', img: '/team-steven.webp' },
];

export default function TeamSection() {
  return (
    <section id="team" className="py-16 sm:py-24 bg-surface border-y border-line">
      <div className="max-w-6xl mx-auto px-4 sm:px-6">
        <h2 className="text-3xl sm:text-4xl font-extrabold tracking-tight max-w-2xl text-balance">The five people behind Quadra</h2>
        <p className="mt-4 text-base text-soft max-w-xl leading-relaxed">
          Between us we cover global equities, physical resources, ground operations and risk.
        </p>

        <div className="mt-10 sm:mt-14 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-x-5 gap-y-10">
          {LEADERS.map(({ name, role, img, quote }) => (
            <figure key={name} className="min-w-0">
              <img src={img} alt={name} loading="lazy" className="w-full aspect-4/5 object-cover object-top rounded-2xl bg-raised" />
              <figcaption className="mt-4">
                <h3 className="text-base font-bold leading-snug">{name}</h3>
                <p className="mt-1 text-xs text-sky-400 font-medium">{role}</p>
                {quote && <p className="mt-3 text-sm text-soft leading-relaxed">“{quote}”</p>}
              </figcaption>
            </figure>
          ))}
        </div>
      </div>
    </section>
  );
}
