import { SectorScene, type Sector } from './SectorScenes';

const SERVICES: { sector: Sector; title: string; desc: string }[] = [
  {
    sector: 'agriculture',
    title: 'Strategic agricultural investments',
    desc: 'We direct capital into high-yield, sustainable agricultural projects. By diversifying across the agribusiness value chain, we build on the sector that drives Africa’s real economic growth.',
  },
  {
    sector: 'equities',
    title: 'Global equities and stock portfolios',
    desc: 'We look beyond borders to build resilient wealth. Our team tracks and participates in international equity markets, allocating to strong global corporations to shield capital against inflation and local currency volatility.',
  },
  {
    sector: 'minerals',
    title: 'Mineral resource allocations',
    desc: 'We hedge portfolios with tangible commodities. Positioned within West Africa’s prominent mining landscape, we evaluate and channel resources into certified mineral opportunities.',
  },
  {
    sector: 'markets',
    title: 'Financial market trading and management',
    desc: 'We use macroeconomic research to deploy capital into liquid financial instruments. Our technical and fundamental approach positions assets for both short and long-term market movements.',
  },
];

export default function ServicesSection() {
  return (
    <section id="services" className="py-16 sm:py-24">
      <div className="max-w-6xl mx-auto px-4 sm:px-6">
        <h2 className="text-3xl sm:text-4xl font-extrabold tracking-tight max-w-2xl text-balance">Four sectors, one portfolio</h2>
        <p className="mt-4 text-base text-soft max-w-xl leading-relaxed">
          Built for private capital that needs a stable ledger across emerging African markets and global finance.
        </p>

        <div className="mt-10 sm:mt-14 grid md:grid-cols-2 gap-5">
          {SERVICES.map(({ sector, title, desc }) => (
            <article key={sector} className="rounded-2xl overflow-hidden bg-surface border border-line sm:flex">
              <SectorScene sector={sector} className="w-full sm:w-2/5 aspect-4/3 sm:aspect-auto shrink-0" />
              <div className="p-6 min-w-0">
                <h3 className="text-lg font-bold">{title}</h3>
                <p className="mt-2 text-sm text-soft leading-relaxed">{desc}</p>
              </div>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
