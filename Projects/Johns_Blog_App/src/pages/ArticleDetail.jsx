import { useState, useEffect } from 'react';
import { useParams, Link } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { useArticleBySlug } from '../hooks/useArticleBySlug';
import ArticleHero from '../components/ArticleHero';
import ArticleContent from '../components/ArticleContent';
import ReadingProgressBar from '../components/ReadingProgressBar';
import Reveal from '../components/Reveal';

export default function ArticleDetail() {
  const { slug } = useParams();
  const { article, loading, notFound, error } = useArticleBySlug(slug);
  const [more, setMore] = useState([]);

  // Basic per-article SEO: page title + meta description, reset on unmount
  useEffect(() => {
    if (article) {
      document.title = `${article.title} — John Newman's Blog`;
      const metaDesc = document.querySelector('meta[name="description"]');
      if (metaDesc && article.excerpt) metaDesc.setAttribute('content', article.excerpt);
    }
    return () => { document.title = "John Newman's Blog"; };
  }, [article]);

  // "More from the journal" — same manual ordering used on the Articles page,
  // so this stays consistent with however John has arranged things there.
  useEffect(() => {
    if (!article) return;
    let cancelled = false;

    async function fetchMore() {
      const { data } = await supabase
        .from('articles')
        .select('id, slug, title, cover_image_url, categories(name)')
        .eq('status', 'published')
        .neq('id', article.id)
        .order('articles_page_order', { ascending: true, nullsFirst: false })
        .order('published_at', { ascending: false })
        .limit(2);

      if (!cancelled) setMore(data || []);
    }
    fetchMore();
    return () => { cancelled = true; };
  }, [article]);

  if (loading) return <div className="min-h-screen pt-32 px-8 text-center font-bold">Loading...</div>;

  if (error) {
    return (
      <div className="min-h-screen pt-32 px-8 text-center">
        <p className="font-bold text-slate-900 mb-2">We couldn't load this article.</p>
        <p className="text-slate-500 text-sm mb-4">Please try again in a moment.</p>
        <Link to="/articles" className="text-blue-600 underline font-bold">Back to articles</Link>
      </div>
    );
  }

  if (notFound) {
    return (
      <div className="min-h-screen pt-32 px-8 text-center">
        <p className="font-bold text-slate-900 mb-2">Article not found.</p>
        <Link to="/articles" className="text-blue-600 underline font-bold">Go back</Link>
      </div>
    );
  }

  return (
    <div className="w-full flex flex-col min-h-screen bg-white">
      <ReadingProgressBar />

      <ArticleHero article={article} />
      <ArticleContent article={article} hideHeader />

      {/* MORE FROM THE JOURNAL — plain full-page navigation, not the modal;
          this is a "keep reading" affordance from within an article itself,
          not a browsing-grid click, so it doesn't carry backgroundLocation state. */}
      {more.length > 0 && (
        <div
          className="border-t-2 border-black bg-cover bg-center py-16 px-4 md:px-8"
          style={{ backgroundImage: "url('/Gradient background flipped.png')" }}
        >
          <div className="max-w-4xl mx-auto">
            <Reveal>
              <h3 className="text-2xl md:text-3xl font-black tracking-tight text-slate-900 mb-8">
                More from the journal
              </h3>
            </Reveal>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-8">
              {more.map((a, i) => (
                <Reveal key={a.id} delay={i * 0.08}>
                  <Link to={`/articles/${a.slug}`} className="group block">
                    {a.cover_image_url && (
                      <div className="aspect-4/3 w-full mb-4 overflow-hidden rounded-md bg-gray-100">
                        <img
                          src={a.cover_image_url}
                          alt={a.title}
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-700 ease-out"
                        />
                      </div>
                    )}
                    <span className="text-xs font-bold uppercase tracking-widest text-slate-500">
                      {a.categories?.name}
                    </span>
                    <h4 className="text-xl font-bold mt-2 group-hover:text-blue-600 transition-colors tracking-tight text-slate-900 leading-snug">
                      {a.title}
                    </h4>
                  </Link>
                </Reveal>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
