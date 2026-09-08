import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '../lib/supabase';

export default function Home() {
  const [featured, setFeatured] = useState(null);
  const [recent, setRecent] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function fetchHomeData() {
      // 1. Fetch the featured article
      const { data: featuredData } = await supabase
        .from('articles')
        .select('*, categories(name)')
        .eq('status', 'published')
        .eq('featured', true)
        .order('published_at', { ascending: false })
        .limit(1)
        .single();

      // 2. Fetch the 2 most recent articles (excluding the featured one)
      const { data: recentData } = await supabase
        .from('articles')
        .select('*, categories(name)')
        .eq('status', 'published')
        .neq('id', featuredData?.id || '00000000-0000-0000-0000-000000000000')
        .order('published_at', { ascending: false })
        .limit(2);

      setFeatured(featuredData);
      setRecent(recentData || []);
      setLoading(false);
    }

    fetchHomeData();
  }, []);

  if (loading) return <div className="min-h-screen pt-32 px-8 text-center font-bold text-slate-900">Loading Journal...</div>;

  return (
    <div className="w-full flex flex-col">
      {/* 1. THE HERO SECTION */}
      <section 
        className="w-full bg-top bg-no-repeat px-4 md:px-8"
        style={{ backgroundImage: "url('/Footer.png')", backgroundSize: '100% auto', backgroundColor: '#FFF546' }}
      >
        <div className="max-w-7xl mx-auto relative z-10 pt-[30vw] pb-1 md:pb-24">
          <h1 className="text-[10vw] sm:text-[5vw] md:text-[5vw] lg:text-[4.5vw] leading-[1.05] font-black tracking-tighter text-slate-900 max-w-5xl">
            Perspectives on<br/>leadership, markets,<br/>and the African<br/>narrative.
          </h1>
          <div className="mt-6 md:mt-10 max-w-3xl border-l-[3px] border-slate-900 pl-4 md:pl-6 py-1">
            <p className="text-base md:text-xl lg:text-2xl font-medium text-slate-800 leading-snug">
              Critical insights spanning global finance, agriculture in Ghana, and frontline politics by John Newman.
            </p>
          </div>
        </div>
      </section>

      {/* 2. MAIN CONTENT WRAPPER */}
      <div className="w-full bg-cover bg-center" style={{ backgroundImage: "url('/Gradient background flipped.png')" }}>
        <div className="max-w-7xl mx-auto px-4 md:px-8 pt-16 pb-24 relative z-10">
          
          {/* THE SPOTLIGHT */}
          {featured && (
            <section className="mb-24 md:mb-32">
              <Link to={`/articles/${featured.slug}`} className="group block bg-white/95 backdrop-blur-md p-6 md:p-8 shadow-sm border border-white/50 rounded-lg">
                {featured.cover_image_url && (
                  <div className="relative aspect-video md:aspect-21/9 w-full overflow-hidden bg-gray-100 mb-8 rounded-md">
                    <img 
                      src={featured.cover_image_url} 
                      alt={featured.title} 
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-700 ease-out"
                    />
                  </div>
                )}
                <div className="flex items-center gap-4 text-xs font-bold uppercase tracking-widest text-slate-500 mb-4">
                  <span className="text-black border border-gray-200 px-3 py-1 rounded-full bg-white">{featured.categories?.name}</span>
                  <span>{featured.read_time}</span>
                </div>
                <h2 className="text-3xl md:text-5xl font-extrabold mb-4 group-hover:text-blue-600 transition-colors tracking-tight text-slate-900">
                  {featured.title}
                </h2>
                <p className="text-lg text-slate-600 max-w-3xl leading-relaxed">
                  {featured.excerpt}
                </p>
              </Link>
            </section>
          )}

          {/* 3. RECENT HIGHLIGHTS GRID */}
          {recent.length > 0 && (
            <section className="mb-24">
              <div className="relative flex items-end justify-between border-b-2 border-black pb-4 mb-16 pl-24 md:pl-32">
                <img src="/Sticker.svg" alt="John Article Branding" className="absolute left-0 -bottom-6 md:-bottom-9 w-44 md:w-60 rotate-[-20deg] z-20 drop-shadow-xl pointer-events-none" />
                <h3 className="relative z-10 text-3xl md:text-4xl font-black tracking-tight text-slate-900">From the journal</h3>
                <Link to="/articles" className="relative z-10 text-sm font-bold uppercase tracking-wider hover:text-blue-600 transition-colors flex items-center gap-1">
                  View all →
                </Link>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-x-12 gap-y-16">
                {recent.map(article => (
                  <Link key={article.id} to={`/articles/${article.slug}`} className="group block">
                    {article.cover_image_url && (
                      <div className="aspect-4/3 w-full bg-white/50 mb-6 overflow-hidden rounded-md border border-white/40 backdrop-blur-sm">
                        <img src={article.cover_image_url} alt={article.title} className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-700 ease-out" />
                      </div>
                    )}
                    <div className="flex items-center gap-3 text-xs font-bold uppercase tracking-widest text-slate-500 mb-3">
                      <span className="text-black border border-gray-200 px-2 py-1 rounded-full bg-white/90">{article.categories?.name}</span>
                      <span>{article.read_time}</span>
                    </div>
                    <h4 className="text-2xl font-bold mb-3 group-hover:text-blue-600 transition-colors tracking-tight text-slate-900 leading-snug">
                      {article.title}
                    </h4>
                    <p className="text-slate-700 line-clamp-2 leading-relaxed">
                      {article.excerpt}
                    </p>
                  </Link>
                ))}
              </div>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}