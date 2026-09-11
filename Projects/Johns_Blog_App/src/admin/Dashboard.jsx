import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '../lib/supabase';

export default function Dashboard() {
  const [stats, setStats] = useState({ published: 0, drafts: 0, subscribers: 0 });
  const [recent, setRecent] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    async function fetchData() {
      const [pubRes, draftRes, subRes, recentRes] = await Promise.all([
        supabase.from('articles').select('*', { count: 'exact', head: true }).eq('status', 'published'),
        supabase.from('articles').select('*', { count: 'exact', head: true }).eq('status', 'draft'),
        supabase.from('subscribers').select('*', { count: 'exact', head: true }).eq('status', 'active'),
        supabase.from('articles').select('id, title, status, updated_at').order('updated_at', { ascending: false }).limit(5),
      ]);

      if (pubRes.error || draftRes.error || subRes.error || recentRes.error) {
        setError('Could not load workspace data. Please refresh.');
      } else {
        setStats({
          published: pubRes.count || 0,
          drafts: draftRes.count || 0,
          subscribers: subRes.count || 0,
        });
        setRecent(recentRes.data || []);
      }
      setLoading(false);
    }
    fetchData();
  }, []);

  if (loading) {
    return <div className="text-lg font-bold text-slate-800">Fetching workspace metrics...</div>;
  }

  if (error) {
    return <div className="p-6 bg-red-50 border-2 border-red-300 text-red-700 font-bold">{error}</div>;
  }

  return (
    <div className="max-w-5xl mx-auto">
      <h1 className="text-4xl font-black text-slate-900 mb-8 tracking-tight">Overview</h1>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-12">
        {/* Hero stat — published count gets the visual weight, not equal billing with everything else */}
        <div className="md:col-span-2 bg-white p-6 sm:p-8 border-2 border-black shadow-[6px_6px_0px_0px_rgba(0,0,0,1)] flex flex-col justify-between">
          <h3 className="text-sm font-bold uppercase tracking-widest text-slate-500 mb-2">Published Articles</h3>
          <p className="text-5xl sm:text-6xl md:text-7xl font-black text-slate-900 leading-none mb-4">{stats.published}</p>
          <p className="text-slate-500 text-sm font-medium">
            {stats.drafts} draft{stats.drafts === 1 ? '' : 's'} waiting to go live
          </p>
        </div>

        <div className="bg-black p-6 sm:p-8 border-2 border-[#EAF528] shadow-[6px_6px_0px_0px_rgba(234,245,40,1)] text-white flex flex-col justify-between">
          <h3 className="text-sm font-bold uppercase tracking-widest text-gray-400 mb-2">Subscribers</h3>
          <p className="text-5xl md:text-6xl font-black text-[#EAF528] leading-none">{stats.subscribers}</p>
        </div>
      </div>

      <div className="flex flex-wrap gap-4 mb-12">
        <Link to="/admin/editor" className="bg-[#EAF528] text-black border-2 border-black px-6 py-3 font-bold hover:bg-black hover:text-[#EAF528] transition-colors shadow-[4px_4px_0px_0px_rgba(0,0,0,1)]">
          + Write New Article
        </Link>
        <Link to="/admin/articles" className="bg-white text-black border-2 border-black px-6 py-3 font-bold hover:bg-gray-100 transition-colors shadow-[4px_4px_0px_0px_rgba(0,0,0,1)]">
          Manage Articles
        </Link>
        <Link to="/admin/subscribers" className="bg-white text-black border-2 border-black px-6 py-3 font-bold hover:bg-gray-100 transition-colors shadow-[4px_4px_0px_0px_rgba(0,0,0,1)]">
          Manage Newsletter
        </Link>
      </div>

      <h2 className="text-xl font-black text-slate-900 mb-4 uppercase tracking-wide">Recent Activity</h2>
      {recent.length === 0 ? (
        <div className="p-8 bg-white border-2 border-black text-slate-500 font-medium">
          Nothing here yet — your first article will show up once you write it.
        </div>
      ) : (
        <div className="bg-white border-2 border-black divide-y divide-gray-200">
          {recent.map(article => (
            <Link
              key={article.id}
              to={`/admin/editor/${article.id}`}
              className="flex items-center justify-between p-4 hover:bg-gray-50 transition-colors"
            >
              <span className="font-bold text-slate-900 truncate mr-4">{article.title}</span>
              <div className="flex items-center gap-4 shrink-0">
                <span className={`text-xs font-bold px-2 py-1 uppercase tracking-wide border ${
                  article.status === 'published'
                    ? 'bg-green-100 border-green-300 text-green-800'
                    : 'bg-gray-100 border-gray-300 text-gray-700'
                }`}>
                  {article.status}
                </span>
                <span className="text-xs text-slate-400 font-medium">
                  {new Date(article.updated_at).toLocaleDateString()}
                </span>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
