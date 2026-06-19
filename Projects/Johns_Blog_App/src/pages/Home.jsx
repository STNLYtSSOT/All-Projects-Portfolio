import { Link } from 'react-router-dom';

export default function Home() {
  return (
        <div className="w-full flex flex-col">
      
      {/* 1. THE HERO SECTION (Yellow Background Stops Here) */}
      {/* Added pt-32 so the text sits below the glassy navbar */}
      <section className="w-full bg-[#EAF528] px-4 md:px-8 pt-32 pb-20">
        <div className="max-w-7xl mx-auto">

          {/* ── Figma design placeholder: graphic/texture block ──
              Drop your Figma export here (image block sits above the headline,
              same way the textured artwork sits above the wordmark in the
              reference). Swap this entire div for an <img> once ready. */}
          <div
            className="relative w-full aspect-16/7 md:aspect-21/8 mb-12 md:mb-16
                       rounded-md overflow-hidden flex items-center justify-center"
            style={{ border: '2px dashed rgba(15,23,42,0.35)' }}
          >
            <div className="flex flex-col items-center text-center px-6">
              <div
                className="w-12 h-12 rounded-full flex items-center justify-center mb-4"
                style={{ backgroundColor: 'rgba(15,23,42,0.08)' }}
              >
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none"
                     stroke="rgba(15,23,42,0.6)" strokeWidth="1.5" aria-hidden="true">
                  <rect x="3" y="3" width="18" height="18" rx="2" />
                  <circle cx="8.5" cy="8.5" r="1.5" />
                  <path d="M21 15 L16 10 L5 21" strokeLinejoin="round" />
                </svg>
              </div>
              <p className="text-slate-900/70 font-bold text-xs uppercase tracking-widest mb-2">
                Figma Design Placeholder
              </p>
              <p className="text-slate-900/50 text-xs leading-relaxed max-w-65">
                Drop your hero graphic / texture artwork here — export from Figma
                and swap&nbsp;this&nbsp;block out.
              </p>
            </div>
          </div>
          
          {/* Reduced, cleaner typography */}
          <h1 className="text-6xl md:text-[6vw] leading-[1.05] font-black tracking-tighter text-slate-900 max-w-5xl">
            Perspectives on<br/>
            leadership, markets,<br/>
            and the African<br/>
            narrative.
          </h1>

          {/* Subtitle with a subtle left border instead of heavy lines */}
          <div className="mt-10 md:mt-12 max-w-3xl border-l-[3px] border-slate-900 pl-6 py-1">
            <p className="text-lg md:text-2xl font-medium text-slate-800 leading-snug">
              Critical insights spanning global finance, agriculture in Ghana, and frontline politics by John Newman.
            </p>
          </div>

        </div>
      </section>

      {/* Main Content Wrapper for the Grid elements */}
      <div className="max-w-7xl mx-auto px-8 -mt-12 relative z-10">
        
        {/* 2. THE SPOTLIGHT (Featured Article Placeholder) */}
        {/* FUTURE DB TASK: Fetch the most recent or 'is_featured' article from Supabase here */}
        <section className="mb-24 md:mb-32">
          <Link to="/articles/memoir-student-leader" className="group block bg-white p-6 md:p-8 shadow-sm border border-gray-100 rounded-lg">
            {/* Cover Image Container */}
            <div className="relative aspect-video md:aspect-21/9 w-full overflow-hidden bg-gray-100 mb-8 rounded-md">
              <div className="absolute inset-0 flex items-center justify-center text-gray-400 group-hover:scale-105 transition-transform duration-700 ease-out">
                 [ Dynamic Featured Image Placeholder: e.g., KNUST Campus ]
              </div>
            </div>
            
            {/* Metadata: Tags & Read Time */}
            <div className="flex items-center gap-4 text-xs font-bold uppercase tracking-widest text-slate-500 mb-4">
              <span className="text-black border border-gray-200 px-3 py-1 rounded-full bg-gray-50">Student Politics</span>
              <span>8 min read</span>
            </div>
            
            {/* Title & Excerpt derived from the memoir */}
            <h2 className="text-3xl md:text-5xl font-extrabold mb-4 group-hover:text-blue-600 transition-colors tracking-tight text-slate-900">
              {/* PLACEHOLDER TITLE */}
              A Memoir of a Student Leader: Reflections on Promises Made
            </h2>
            <p className="text-lg text-slate-600 max-w-3xl leading-relaxed">
              {/* PLACEHOLDER EXCERPT */}
              On the hallowed grounds of KNUST treaded a young man with a burning desire for change. Two years on, the memories of June 5, 2024, linger on—a reflection on the journey to becoming the 43rd SCISA President.
            </p>
          </Link>
        </section>

        {/* 3. RECENT HIGHLIGHTS GRID */}
        <section className="mb-24">
          <div className="relative flex items-end justify-between border-b-2 border-black pb-4 mb-10">

            {/* ── Decorative diamond badge ──
                Mirrors the rotated diamond mark from the reference site, recast
                with this site's own categories. Purely decorative, sits behind
                the heading row, hidden below lg to avoid crowding on mobile. */}
            <div
              className="hidden lg:block absolute -left-10 -top-20 w-64 pointer-events-none select-none"
              aria-hidden="true"
            >
              <svg viewBox="0 0 200 150" className="w-full h-auto" fill="none">
                {/* Diamond outline */}
                <polygon
                  points="100,10 190,75 100,140 10,75"
                  stroke="#60a5fa"
                  strokeWidth="1.3"
                  strokeLinejoin="round"
                />

                {/* Corner label: top-left edge */}
                <text x="50" y="48" transform="rotate(-18 50 48)"
                      fontSize="9" fontWeight="600" letterSpacing="0.5"
                      fill="#60a5fa" textAnchor="middle"
                      style={{ fontFamily: 'inherit' }}>
                  Politics
                </text>

                {/* Corner label: top-right edge */}
                <text x="150" y="48" transform="rotate(18 150 48)"
                      fontSize="9" fontWeight="600" letterSpacing="0.5"
                      fill="#60a5fa" textAnchor="middle"
                      style={{ fontFamily: 'inherit' }}>
                  Leadership
                </text>

                {/* Corner label: bottom-left edge */}
                <text x="48" y="110" transform="rotate(18 48 110)"
                      fontSize="9" fontWeight="600" letterSpacing="0.5"
                      fill="#60a5fa" textAnchor="middle"
                      style={{ fontFamily: 'inherit' }}>
                  Agriculture
                </text>

                {/* Corner label: bottom-right edge, paired with the ® mark */}
                <text x="138" y="113" transform="rotate(-18 138 113)"
                      fontSize="9" fontWeight="600" letterSpacing="0.5"
                      fill="#60a5fa" textAnchor="middle"
                      style={{ fontFamily: 'inherit' }}>
                  Finance
                </text>
                <circle cx="168" cy="122" r="7.5" stroke="#60a5fa" strokeWidth="1" />
                <text x="168" y="125" fontSize="7" fill="#60a5fa" textAnchor="middle"
                      style={{ fontFamily: 'inherit' }}>
                  R
                </text>

                {/* Center brand mark */}
                <text x="100" y="70" transform="rotate(-8 100 70)"
                      fontSize="15" fontStyle="italic" fontWeight="700"
                      fill="#3b82f6" textAnchor="middle"
                      style={{ fontFamily: 'Georgia, serif' }}>
                  John
                </text>
                <text x="100" y="90" transform="rotate(-8 100 90)"
                      fontSize="15" fontStyle="italic" fontWeight="700"
                      fill="#3b82f6" textAnchor="middle"
                      style={{ fontFamily: 'Georgia, serif' }}>
                  Article
                </text>
              </svg>
            </div>

            <h3 className="relative z-10 text-3xl font-black tracking-tight text-slate-900">From the journal</h3>
            <Link to="/articles" className="relative z-10 text-sm font-bold uppercase tracking-wider hover:text-blue-600 transition-colors flex items-center gap-1">
              View all →
            </Link>
          </div>

          {/* 2-Column Grid for other niches */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-x-12 gap-y-16">
            
            {/* Article 1: Finance & Markets Placeholder */}
            {/* FUTURE DB TASK: Map through the next 2-4 recent articles here */}
            <Link to="/articles/finance-placeholder" className="group block">
              <div className="aspect-4/3 w-full bg-gray-100 mb-6 overflow-hidden rounded-md">
                 <div className="w-full h-full flex items-center justify-center text-gray-400 group-hover:scale-105 transition-transform duration-700 ease-out">
                   [ Dynamic Graphic: Market Charts / IPO Analysis ]
                 </div>
              </div>
              <div className="flex items-center gap-3 text-xs font-bold uppercase tracking-widest text-slate-500 mb-3">
                <span className="text-black border border-gray-200 px-2 py-1 rounded-full bg-gray-50">Finance & Markets</span>
                <span>[ Dynamic Read Time ]</span>
              </div>
              <h4 className="text-2xl font-bold mb-3 group-hover:text-blue-600 transition-colors tracking-tight text-slate-900 leading-snug">
                { '{ Dynamic Title: Recent IPOs and Market Shifts }' }
              </h4>
              <p className="text-slate-600 line-clamp-2 leading-relaxed">
                { '{ Dynamic Excerpt: Analyzing company financial performances, emerging stock trends, and what it means for the modern investor... }' }
              </p>
            </Link>

            {/* Article 2: Agriculture & News Placeholder */}
            <Link to="/articles/agric-placeholder" className="group block">
              <div className="aspect-[4/3] w-full bg-gray-100 mb-6 overflow-hidden rounded-md">
                 <div className="w-full h-full flex items-center justify-center text-gray-400 group-hover:scale-105 transition-transform duration-700 ease-out">
                   [ Dynamic Graphic: Ghanaian Agriculture / Global News ]
                 </div>
              </div>
              <div className="flex items-center gap-3 text-xs font-bold uppercase tracking-widest text-slate-500 mb-3">
                <span className="text-black border border-gray-200 px-2 py-1 rounded-full bg-gray-50">Ghana & West Africa</span>
                <span>[ Dynamic Read Time ]</span>
              </div>
              <h4 className="text-2xl font-bold mb-3 group-hover:text-blue-600 transition-colors tracking-tight text-slate-900 leading-snug">
                { '{ Dynamic Title: The Future of Agriculture in Ghana }' }
              </h4>
              <p className="text-slate-600 line-clamp-2 leading-relaxed">
                { '{ Dynamic Excerpt: Critical developments shaping policy, agricultural innovation, and economic impact across the continent... }' }
              </p>
            </Link>

          </div>
        </section>
      </div>
    </div>
  );
}
