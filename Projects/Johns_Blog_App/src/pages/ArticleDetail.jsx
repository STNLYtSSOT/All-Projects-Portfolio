import { useState, useEffect } from 'react';
import { useParams, Link } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import ReactMarkdown from 'react-markdown';

export default function ArticleDetail() {
  const { slug } = useParams();
  const [article, setArticle] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function fetchArticle() {
      // Joins the categories table to grab the actual category name
      const { data, error } = await supabase
        .from('articles')
        .select(`*, categories(name)`)
        .eq('slug', slug)
        .eq('status', 'published')
        .single();

      if (error) {
        console.error("Error fetching article:", error);
      } else {
        setArticle(data);
      }
      setLoading(false);
    }

    fetchArticle();
  }, [slug]);

  if (loading) return <div className="min-h-screen pt-32 px-8 text-center font-bold">Loading...</div>;
  if (!article) return <div className="min-h-screen pt-32 px-8 text-center font-bold">Article not found. <Link to="/articles" className="text-blue-600 underline">Go back</Link></div>;

  return (
    <div className="w-full flex flex-col pt-24 min-h-screen bg-white">
      <div className="max-w-4xl mx-auto px-4 md:px-8 py-12 w-full">
        
        <div className="flex items-center gap-4 text-xs font-bold uppercase tracking-widest text-slate-500 mb-6">
          <span className="text-black border border-gray-200 px-3 py-1 rounded-full bg-gray-50">
            {article.categories?.name}
          </span>
          <span>
            {new Date(article.published_at).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' })}
          </span>
          <span>•</span>
          <span>{article.read_time}</span>
        </div>

        <h1 className="text-4xl sm:text-5xl md:text-6xl font-black text-slate-900 tracking-tight leading-[1.1] mb-12">
          {article.title}
        </h1>

        {article.cover_image_url && (
          <div className="w-full aspect-video mb-12 bg-gray-100 rounded-sm overflow-hidden">
            <img src={article.cover_image_url} alt={article.title} className="w-full h-full object-cover" />
          </div>
        )}

        {/* Markdown renderer: */}
        <div className="prose prose-lg md:prose-xl max-w-none font-serif text-slate-800 leading-relaxed marker:text-black prose-a:text-blue-600 prose-headings:font-black prose-headings:text-slate-900 prose-img:rounded-md border-t-2 border-black/10 pt-12">
          <ReactMarkdown>{article.body}</ReactMarkdown>
        </div>

      </div>
    </div>
  );
}