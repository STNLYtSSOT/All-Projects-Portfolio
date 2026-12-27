const PILLARS = [
  { title: 'Dual-horizon vision', desc: 'We combine hands-on local market intelligence in Ghana with a constant pulse on global financial shifts.' },
  { title: 'Venture capital velocity', desc: 'We drive predictive interest curves and high-yield asset generation while keeping downside exposure low.' },
  { title: 'Aggressive agility', desc: 'Being young, disciplined professionals lets us adapt quickly to changing markets, act on opportunities early and avoid the bureaucracy of legacy institutions.' },
];

export default function AboutUsSection() {
  return (
    <section id="about" className="py-16 sm:py-24">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 grid lg:grid-cols-2 gap-12 lg:gap-20">
        <div>
          <h2 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-balance">Founded by five graduates with one ambition</h2>
          <p className="mt-5 text-base text-soft leading-relaxed">
            Quadra Assets set out to change how assets are acquired across Africa. From a vision we shared at
            university, we combined our expertise in financial analysis, economics and resource management into a
            structured, modern corporation designed to scale.
          </p>
          <p className="mt-4 text-base text-soft leading-relaxed">
            We bridge local physical sectors, such as agriculture and West African mineral resources, with digital
            financial strategies, including global stocks and advanced market portfolios.
          </p>
          <dl className="mt-10 flex flex-wrap gap-x-12 gap-y-6">
            <div className="flex flex-col-reverse">
              <dt className="text-sm text-soft">Assets controlled</dt>
              <dd className="font-display text-4xl font-extrabold tracking-tight">$2.1M+</dd>
            </div>
            <div className="flex flex-col-reverse">
              <dt className="text-sm text-soft">Compliance assurance</dt>
              <dd className="font-display text-4xl font-extrabold tracking-tight">95%+</dd>
            </div>
          </dl>
        </div>

        <div className="divide-y divide-line border-y border-line self-start">
          {PILLARS.map(({ title, desc }) => (
            <div key={title} className="py-7">
              <h3 className="text-xl font-bold">{title}</h3>
              <p className="mt-2 text-base text-soft leading-relaxed">{desc}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
