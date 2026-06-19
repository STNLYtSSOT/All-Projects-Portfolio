import { Link } from 'react-router-dom';

export default function Articles() {
  return (
    <div className="w-full bg-white pb-24 pt-24">
      
      {/* 1. STAMP / CONCERT TICKET HEADER (Replaces the old text header) */}
      <section className="w-full px-4 md:px-8 pb-12 pt-8 border-b-2 border-black flex justify-center">
        
        {/* 
          FIGMA GRAPHIC PLACEHOLDER 
          When your design is ready, replace this entire <div className="relative w-full..."> block with your <svg>.
        */}
        <div className="relative w-full max-w-7xl bg-[#56A3FF] aspect-2/1 md:aspect-2.5/1 flex items-center justify-center overflow-hidden">
          
          {/* Simulated Stamp/Perforated Edges (Uses white circles to 'bite' into the blue) */}
          <div className="absolute top-0 left-0 w-full h-6 bg-[radial-gradient(circle,white_8px,transparent_8px)] bg-size-[28px_28px] -mt-2.5"></div>
          <div className="absolute bottom-0 left-0 w-full h-6 bg-[radial-gradient(circle,white_8px,transparent_8px)] bg-size-[28px_28px] -mb-2.5"></div>

          {/* Simulated Fine Inner Rectangular Border */}
          <div className="absolute inset-8 md:inset-12 border border-black/80 pointer-events-none"></div>

          {/* Simulated Text Elements (Positioned where your wavy diamond will be) */}
          <span className="absolute top-12 md:top-16 font-serif text-sm md:text-xl text-black tracking-widest z-10">politics</span>
          <span className="absolute bottom-12 md:bottom-16 font-serif text-sm md:text-xl text-black tracking-widest z-10">finance</span>
          <span className="absolute left-12 md:left-24 font-serif text-sm md:text-xl text-black tracking-widest z-10">agriculture</span>
          <span className="absolute right-12 md:right-24 font-serif text-sm md:text-xl text-black tracking-widest z-10">leadership</span>
          
          {/* Main Title */}
          <h1 className="text-6xl md:text-8xl lg:text-9xl font-black text-black text-center tracking-tighter leading-none z-20">
            John<br/>Articles
          </h1>

          {/* The 'R' trademark circle detail */}
          <div className="absolute bottom-16 md:bottom-20 font-serif text-lg md:text-xl border-[1.5px] border-black rounded-full w-8 h-8 flex items-center justify-center z-20">
            R
          </div>
        </div>
      </section>

      <div className="max-w-7xl mx-auto px-8 pt-12">
        
        {/* 2. CATEGORY FILTERS (Dynamic Placeholders) */}
        {/* FUTURE DB TASK: These buttons will update the React state to filter the mapped array */}
        <div className="flex gap-4 overflow-x-auto pb-8 mb-12 scrollbar-hide border-b border-black/10">
          <button className="px-6 py-2 bg-black text-[#EAF528] font-bold rounded-full whitespace-nowrap hover:scale-105 transition-transform">
            All Publications
          </button>
          <button className="px-6 py-2 bg-gray-100 text-slate-700 font-bold rounded-full whitespace-nowrap hover:bg-gray-200 transition-colors border border-gray-200">
            Student Politics
          </button>
          <button className="px-6 py-2 bg-gray-100 text-slate-700 font-bold rounded-full whitespace-nowrap hover:bg-gray-200 transition-colors border border-gray-200">
            Finance & Markets
          </button>
          <button className="px-6 py-2 bg-gray-100 text-slate-700 font-bold rounded-full whitespace-nowrap hover:bg-gray-200 transition-colors border border-gray-200">
            Agriculture
          </button>
          <button className="px-6 py-2 bg-gray-100 text-slate-700 font-bold rounded-full whitespace-nowrap hover:bg-gray-200 transition-colors border border-gray-200">
            Global News
          </button>
        </div>

        {/* 3. ASYMMETRICAL EDITORIAL GRID */}
        {/* FUTURE DB TASK: Replace everything inside this grid with a dynamic .map() function */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-y-16 gap-x-8">

          {/* LATEST / FEATURED ARTICLE (Spans 8 columns on desktop for a magazine look) */}
          <article className="md:col-span-8 group">
            <Link to="/articles/memoir-student-leader" className="block">
              <div className="aspect-video w-full bg-gray-100 mb-6 overflow-hidden rounded-sm border border-gray-200">
                <div className="w-full h-full flex items-center justify-center text-gray-400 group-hover:scale-105 transition-transform duration-700 ease-out">
                  [ Insert Canva/Figma Asset: KNUST Memoir Cover ]
                </div>
              </div>
              <div className="flex items-center gap-3 text-xs font-bold uppercase tracking-widest text-slate-500 mb-4">
                <span className="text-black border border-black px-3 py-1 bg-[#EAF528]">Student Politics</span>
                <span>June 5, 2024</span>
              </div>
              <h2 className="text-4xl md:text-5xl font-black mb-4 group-hover:text-blue-600 transition-colors tracking-tight text-slate-900 leading-none">
                A Memoir of a Student Leader: Reflections on Promises Made
              </h2>
              <p className="text-lg text-slate-600 line-clamp-3 leading-relaxed max-w-2xl">
                On the hallowed grounds of KNUST treaded a young man with a burning desire for change. Two years on, the memories of June 5, 2024, linger on—a reflection on the journey to becoming the 43rd SCISA President, fighting for the basic needs of students, and delivering on promises.
              </p>
            </Link>
          </article>

          {/* SECONDARY ARTICLE (Spans 4 columns - sits next to the featured one) */}
          <article className="md:col-span-4 group flex flex-col justify-center border-t-2 md:border-t-0 md:border-l-2 border-black pt-8 md:pt-0 md:pl-8">
            <Link to="/articles/ghana-agriculture-future" className="block">
              <div className="flex items-center gap-3 text-xs font-bold uppercase tracking-widest text-slate-500 mb-4">
                <span className="text-black border border-gray-200 px-2 py-1 rounded-full bg-gray-50">Agriculture</span>
              </div>
              <h3 className="text-3xl font-bold mb-4 group-hover:text-blue-600 transition-colors tracking-tight text-slate-900 leading-snug">
                { '{ Dynamic: Yields, Policy, and the Future of Farming in Ghana }' }
              </h3>
              <p className="text-slate-600 mb-6 leading-relaxed">
                { '{ Dynamic: An analysis of recent agricultural shifts, supply chain resilience, and what it means for local economies across the region. }' }
              </p>
              <div className="aspect-4/3 w-full bg-[#C5E0F6] overflow-hidden rounded-sm">
                 <div className="w-full h-full flex items-center justify-center text-slate-800 font-medium group-hover:scale-105 transition-transform duration-700 ease-out">
                   [ Graphic ]
                 </div>
              </div>
            </Link>
          </article>

          {/* DIVIDER LINE */}
          <div className="col-span-full h-px bg-black/20 my-4"></div>

          {/* STANDARD GRID ROW (3 Columns) */}
          
          {/* Article 3 */}
          <article className="md:col-span-4 group">
            <Link to="/articles/finance-ipo" className="block">
              <div className="aspect-square w-full bg-gray-100 mb-6 overflow-hidden rounded-sm">
                <div className="w-full h-full flex items-center justify-center text-gray-400 group-hover:scale-105 transition-transform duration-700 ease-out">
                  [ Graphic ]
                </div>
              </div>
              <div className="flex items-center gap-3 text-xs font-bold uppercase tracking-widest text-slate-500 mb-3">
                <span className="text-black border border-gray-200 px-2 py-1 rounded-full bg-gray-50">Finance</span>
              </div>
              <h4 className="text-2xl font-bold mb-3 group-hover:text-blue-600 transition-colors tracking-tight text-slate-900 leading-snug">
                { '{ Dynamic: Deciphering the Latest African Tech IPOs }' }
              </h4>
              <p className="text-slate-600 line-clamp-2 leading-relaxed">
                { '{ Dynamic: Evaluating market performance, investor sentiment, and long-term viability in emerging markets. }' }
              </p>
            </Link>
          </article>

          {/* Article 4 */}
          <article className="md:col-span-4 group">
            <Link to="/articles/global-news-update" className="block">
              <div className="aspect-square w-full bg-gray-100 mb-6 overflow-hidden rounded-sm">
                <div className="w-full h-full flex items-center justify-center text-gray-400 group-hover:scale-105 transition-transform duration-700 ease-out">
                  [ Graphic ]
                </div>
              </div>
              <div className="flex items-center gap-3 text-xs font-bold uppercase tracking-widest text-slate-500 mb-3">
                <span className="text-black border border-gray-200 px-2 py-1 rounded-full bg-gray-50">Global News</span>
              </div>
              <h4 className="text-2xl font-bold mb-3 group-hover:text-blue-600 transition-colors tracking-tight text-slate-900 leading-snug">
                { '{ Dynamic: Shifting Geopolitics and Trade Agreements }' }
              </h4>
              <p className="text-slate-600 line-clamp-2 leading-relaxed">
                { '{ Dynamic: How recent global policy changes are actively rippling through West African markets. }' }
              </p>
            </Link>
          </article>

          {/* Article 5 */}
          <article className="md:col-span-4 group">
            <Link to="/articles/student-leadership-lessons" className="block">
              <div className="aspect-square w-full bg-gray-100 mb-6 overflow-hidden rounded-sm">
                <div className="w-full h-full flex items-center justify-center text-gray-400 group-hover:scale-105 transition-transform duration-700 ease-out">
                  [ Graphic ]
                </div>
              </div>
              <div className="flex items-center gap-3 text-xs font-bold uppercase tracking-widest text-slate-500 mb-3">
                <span className="text-black border border-gray-200 px-2 py-1 rounded-full bg-gray-50">Student Politics</span>
              </div>
              <h4 className="text-2xl font-bold mb-3 group-hover:text-blue-600 transition-colors tracking-tight text-slate-900 leading-snug">
                { '{ Dynamic: The Anatomy of a Campus Campaign }' }
              </h4>
              <p className="text-slate-600 line-clamp-2 leading-relaxed">
                { '{ Dynamic: Strategy, resistance, and the mobilization of the student body under pressure. }' }
              </p>
            </Link>
          </article>

        </div>
      </div>
    </div>
  );
}