import { useState, useEffect } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { motion } from 'framer-motion';
import Reveal from '../components/Reveal';

export default function Articles() {
  const location = useLocation();
  const [articles, setArticles] = useState([]);
  const [categories, setCategories] = useState([]);
  const [activeFilter, setActiveFilter] = useState('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  useEffect(() => {
    async function fetchInventory() {
      const [catsRes, artsRes] = await Promise.all([
        supabase.from('categories').select('*').order('display_order'),
        supabase
          .from('articles')
          .select('*, categories(name)')
          .eq('status', 'published')
          .order('articles_page_order', { ascending: true, nullsFirst: false })
          .order('published_at', { ascending: false })
      ]);

      if (catsRes.error || artsRes.error) {
        setError(true);
      } else {
        setCategories(catsRes.data || []);
        setArticles(artsRes.data || []);
      }
      setLoading(false);
    }
    fetchInventory();
  }, []);

  const displayedArticles = activeFilter === 'all'
    ? articles
    : articles.filter(a => a.category_id === activeFilter);

  // Layout Slicing to maintain the asymmetrical grid
  const firstArticle = displayedArticles[0];
  const secondArticle = displayedArticles[1];
  const restArticles = displayedArticles.slice(2);

  if (loading) return <div className="min-h-screen pt-32 px-8 text-center font-bold text-slate-900">Loading Inventory...</div>;

  if (error) {
    return (
      <div className="min-h-screen pt-32 px-8 text-center">
        <p className="font-bold text-slate-900 mb-2">We couldn't load the articles right now.</p>
        <p className="text-slate-500 text-sm">Please refresh the page, or check back shortly.</p>
      </div>
    );
  }

  return (
    <div className="w-full flex flex-col">

      {/* 1. HERO SECTION */}
      <div className="w-full bg-white pt-24">
        <section className="w-full px-4 md:px-8 pb-12 pt-8 border-b-2 border-black flex justify-center">
          <div className="relative w-full max-w-7xl flex items-center justify-center">
            <img src="/Frame1_banner.png" alt="John Articles Banner" className="w-full h-auto object-contain drop-shadow-sm" />
          </div>
        </section>
      </div>

      {/* 2. MAIN CONTENT WRAPPER */}
      <div className="w-full bg-cover bg-center pb-24 min-h-screen" style={{ backgroundImage: "url('/Gradient background.png')" }}>
        <div className="max-w-7xl mx-auto px-4 md:px-8 pt-12">

          {/* CATEGORY FILTERS */}
          <div className="flex gap-4 overflow-x-auto pb-8 mb-12 scrollbar-hide border-b border-black/10">
            <button
              onClick={() => setActiveFilter('all')}
              className="relative px-6 py-2 font-bold rounded-full whitespace-nowrap transition-colors z-10"
            >
              {activeFilter === 'all' && (
                <motion.div layoutId="activePill" className="absolute inset-0 bg-black rounded-full -z-10" />
              )}
              <span className={activeFilter === 'all' ? 'text-[#EAF528]' : 'text-slate-700'}>All Publications</span>
            </button>

            {categories.map(cat => (
              <button
                key={cat.id}
                onClick={() => setActiveFilter(cat.id)}
                className="relative px-6 py-2 font-bold rounded-full whitespace-nowrap transition-colors z-10 border border-transparent"
              >
                {activeFilter === cat.id && (
                  <motion.div layoutId="activePill" className="absolute inset-0 bg-black rounded-full -z-10" />
                )}
                <span className={activeFilter === cat.id ? 'text-[#EAF528]' : 'text-slate-700 hover:text-black'}>
                  {cat.name}
                </span>
              </button>
            ))}
          </div>

          {/* 3. ASYMMETRICAL EDITORIAL GRID */}
          {displayedArticles.length === 0 ? (
            <div className="text-xl font-bold text-slate-500 py-12">No articles found in this category yet.</div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-12 gap-y-16 gap-x-8">

              {/* LATEST ARTICLE (Spans 8 cols) */}
              {firstArticle && (
                <Reveal className="md:col-span-8">
                  <article className="group">
                    <Link to={`/articles/${firstArticle.slug}`} state={{ backgroundLocation: location }} className="block">
                      {firstArticle.cover_image_url && (
                        <div className="aspect-video w-full bg-gray-100 mb-6 overflow-hidden rounded-sm border border-gray-200">
                          <img src={firstArticle.cover_image_url} alt={firstArticle.title} className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-700 ease-out" />
                        </div>
                      )}
                      <div className="flex items-center gap-3 text-xs font-bold uppercase tracking-widest text-slate-500 mb-4">
                        <span className="text-black border border-black px-3 py-1 bg-[#EAF528]">{firstArticle.categories?.name}</span>
                        <span>{new Date(firstArticle.published_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}</span>
                      </div>
                      <h2 className="text-4xl md:text-5xl font-black mb-4 group-hover:text-blue-600 transition-colors tracking-tight text-slate-900 leading-none">
                        {firstArticle.title}
                      </h2>
                      <p className="text-lg text-slate-600 line-clamp-3 leading-relaxed max-w-2xl">
                        {firstArticle.excerpt}
                      </p>
                    </Link>
                  </article>
                </Reveal>
              )}

              {/* SECONDARY ARTICLE (Spans 4 cols) */}
              {secondArticle && (
                <Reveal className="md:col-span-4" delay={0.1}>
                  <article className="group flex flex-col justify-center border-t-2 md:border-t-0 md:border-l-2 border-black pt-8 md:pt-0 md:pl-8 h-full">
                    <Link to={`/articles/${secondArticle.slug}`} state={{ backgroundLocation: location }} className="block">
                      <div className="flex items-center gap-3 text-xs font-bold uppercase tracking-widest text-slate-500 mb-4">
                        <span className="text-black border border-gray-200 px-2 py-1 rounded-full bg-white/50">{secondArticle.categories?.name}</span>
                      </div>
                      <h3 className="text-3xl font-bold mb-4 group-hover:text-blue-600 transition-colors tracking-tight text-slate-900 leading-snug">
                        {secondArticle.title}
                      </h3>
                      <p className="text-slate-600 mb-6 leading-relaxed">
                        {secondArticle.excerpt}
                      </p>
                      {secondArticle.cover_image_url && (
                        <div className="aspect-4/3 w-full overflow-hidden rounded-sm border border-black/10">
                           <img src={secondArticle.cover_image_url} alt={secondArticle.title} className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-700 ease-out" />
                        </div>
                      )}
                    </Link>
                  </article>
                </Reveal>
              )}

              {/* DIVIDER LINE */}
              {restArticles.length > 0 && (
                <div className="col-span-full h-px bg-black/20 my-4"></div>
              )}

              {/* STANDARD GRID ROW (3 Columns) */}
              {restArticles.map((article, i) => (
                <Reveal key={article.id} className="md:col-span-4" delay={(i % 3) * 0.08}>
                  <article className="group">
                    <Link to={`/articles/${article.slug}`} state={{ backgroundLocation: location }} className="block">
                      {article.cover_image_url && (
                        <div className="aspect-square w-full bg-gray-100 mb-6 overflow-hidden rounded-sm border border-black/10">
                          <img src={article.cover_image_url} alt={article.title} className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-700 ease-out" />
                        </div>
                      )}
                      <div className="flex items-center gap-3 text-xs font-bold uppercase tracking-widest text-slate-500 mb-3">
                        <span className="text-black border border-gray-200 px-2 py-1 rounded-full bg-white/50">{article.categories?.name}</span>
                      </div>
                      <h4 className="text-2xl font-bold mb-3 group-hover:text-blue-600 transition-colors tracking-tight text-slate-900 leading-snug">
                        {article.title}
                      </h4>
                      <p className="text-slate-600 line-clamp-2 leading-relaxed">
                        {article.excerpt}
                      </p>
                    </Link>
                  </article>
                </Reveal>
              ))}

            </div>
          )}
        </div>
      </div>
    </div>
  );
}
