import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '../lib/supabase';

export default function Dashboard() {
  const [stats, setStats] = useState({ published: 0, drafts: 0, subscribers: 0 });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function fetchStats() {
      // Fetch published count
      const { count: pubCount } = await supabase
        .from('articles')
        .select('*', { count: 'exact', head: true })
        .eq('status', 'published');

      // Fetch draft count
      const { count: draftCount } = await supabase
        .from('articles')
        .select('*', { count: 'exact', head: true })
        .eq('status', 'draft');

      // Fetch active subscribers
      const { count: subCount } = await supabase
        .from('subscribers')
        .select('*', { count: 'exact', head: true })
        .eq('status', 'active');

      setStats({
        published: pubCount || 0,
        drafts: draftCount || 0,
        subscribers: subCount || 0
      });
      setLoading(false);
    }

    fetchStats();
  }, []);

  if (loading) {
    return <div className="text-lg font-bold text-slate-800">Fetching workspace metrics...</div>;
  }

  return (
    <div className="max-w-5xl mx-auto">
      <h1 className="text-4xl font-black text-slate-900 mb-8 tracking-tight">Workspace Overview</h1>
      
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-12">
        {/* Stat Cards */}
        <div className="bg-white p-6 border-2 border-black shadow-[4px_4px_0px_0px_rgba(0,0,0,1)]">
          <h3 className="text-sm font-bold uppercase tracking-widest text-slate-500 mb-2">Published</h3>
          <p className="text-5xl font-black text-slate-900">{stats.published}</p>
        </div>
        <div className="bg-white p-6 border-2 border-black shadow-[4px_4px_0px_0px_rgba(0,0,0,1)]">
          <h3 className="text-sm font-bold uppercase tracking-widest text-slate-500 mb-2">Drafts</h3>
          <p className="text-5xl font-black text-slate-900">{stats.drafts}</p>
        </div>
        <div className="bg-black p-6 border-2 border-[#EAF528] shadow-[4px_4px_0px_0px_rgba(234,245,40,1)] text-white">
          <h3 className="text-sm font-bold uppercase tracking-widest text-gray-400 mb-2">Subscribers</h3>
          <p className="text-5xl font-black text-[#EAF528]">{stats.subscribers}</p>
        </div>
      </div>

      <div className="flex gap-4">
        <Link to="/admin/editor" className="bg-[#EAF528] text-black border-2 border-black px-6 py-3 font-bold hover:bg-black hover:text-[#EAF528] transition-colors shadow-[4px_4px_0px_0px_rgba(0,0,0,1)]">
          + Write New Article
        </Link>
        <Link to="/admin/subscribers" className="bg-white text-black border-2 border-black px-6 py-3 font-bold hover:bg-gray-100 transition-colors shadow-[4px_4px_0px_0px_rgba(0,0,0,1)]">
          Manage Newsletter
        </Link>
      </div>
    </div>
  );
}