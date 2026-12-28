import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import ReorderList from './ReorderList';
import ConfirmDialog from './ConfirmDialog';
import { clearBackup, missingForPublish } from './editor/articleDraft';
import { cleanUpImages } from './editor/imageCleanup';
import { clearOtherSpotlights } from './editor/saveArticle';

const MODES = [
  { key: 'manage', label: 'Manage' },
  { key: 'home', label: 'Homepage Order' },
  { key: 'articles', label: 'Articles Page Order' },
];

export default function ArticlesManager() {
  const [mode, setMode] = useState('manage');
  const [articles, setArticles] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [busyId, setBusyId] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [cleaned, setCleaned] = useState(null);

  async function tidyImages(deletedArticle) {
    const { removed, bytes } = await cleanUpImages(supabase, { deletedArticle });
    if (!removed) return;
    const size = bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`;
    setCleaned(`${removed} unused ${removed === 1 ? 'image' : 'images'} deleted from storage, freeing ${size}.`);
  }

  // Images that were replaced, taken out of an article or never used.
  useEffect(() => {
    const timer = setTimeout(() => { tidyImages(); }, 0);
    return () => clearTimeout(timer);
  }, []);

  async function fetchArticles() {
    setLoading(true);
    setError(null);
    const { data, error } = await supabase
      .from('articles')
      .select('*, categories(name)')
      .order('created_at', { ascending: false });

    if (error) {
      setError('Could not load articles. Please refresh.');
    } else {
      setArticles(data || []);
    }
    setLoading(false);
  }

  useEffect(() => {
    if (mode !== 'manage') return undefined;

    const timer = setTimeout(() => { fetchArticles(); }, 0);
    return () => clearTimeout(timer);
  }, [mode]);

  // A refused update comes back as "0 rows" rather than an error, so the row is
  // read back. updated_at tells an open editor that the article has changed.
  async function updateArticle(article, changes) {
    const { data, error } = await supabase
      .from('articles')
      .update({ ...changes, updated_at: new Date().toISOString() })
      .eq('id', article.id)
      .select('*, categories(name)');
    if (error || !data?.length) return null;

    const [saved] = data;
    const takesSpotlight = saved.status === 'published' && saved.featured;
    if (takesSpotlight) await clearOtherSpotlights(supabase, saved.id);
    setArticles(prev => prev.map(a => {
      if (a.id === saved.id) return saved;
      return takesSpotlight ? { ...a, featured: false } : a;
    }));
    return saved;
  }

  async function toggleStatus(article) {
    const publishing = article.status !== 'published';
    const missing = publishing ? missingForPublish(article) : [];
    if (missing.length) {
      alert(`Before publishing "${article.title}", open it and add ${new Intl.ListFormat('en').format(missing)}.`);
      return;
    }
    setBusyId(article.id);
    const saved = await updateArticle(article, {
      status: publishing ? 'published' : 'draft',
      published_at: article.published_at || (publishing ? new Date().toISOString() : null),
    });
    if (!saved) alert('Could not update status. Please try again, or sign in again.');
    setBusyId(null);
  }

  async function toggleFeatured(article) {
    setBusyId(article.id);
    const saved = await updateArticle(article, { featured: !article.featured });
    if (!saved) alert('Could not update the spotlight article. Please try again, or sign in again.');
    setBusyId(null);
  }

  function handleDelete(article) {
    setDeleteTarget(article);
  }

  async function confirmDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    setBusyId(deleteTarget.id);
    const { data, error } = await supabase.from('articles').delete().eq('id', deleteTarget.id).select();
    if (error || !data?.length) {
      alert('Could not delete this article. Please try again, or sign in again.');
    } else {
      clearBackup(deleteTarget.id);
      tidyImages(data[0]);
      setArticles(prev => prev.filter(a => a.id !== deleteTarget.id));
    }
    setBusyId(null);
    setDeleting(false);
    setDeleteTarget(null);
  }

  const StatusPill = ({ article }) => (
    <button
      onClick={() => toggleStatus(article)}
      disabled={busyId === article.id}
      className={`text-xs font-bold px-2 py-1 uppercase tracking-wide border transition-colors disabled:opacity-50 ${
        article.status === 'published'
          ? 'bg-green-100 border-green-300 text-green-800 hover:bg-green-200'
          : 'bg-gray-100 border-gray-300 text-gray-700 hover:bg-gray-200'
      }`}
    >
      {article.status}
    </button>
  );

  const FeaturedPill = ({ article }) => (
    <button
      onClick={() => toggleFeatured(article)}
      disabled={busyId === article.id}
      className={`text-xs font-bold px-2 py-1 uppercase tracking-wide border disabled:opacity-50 ${
        article.featured
          ? 'bg-[#EAF528] border-black text-black'
          : 'bg-white border-gray-300 text-gray-500 hover:border-black'
      }`}
    >
      {article.featured ? '★ Spotlight' : 'Set spotlight'}
    </button>
  );

  return (
    <div className="max-w-6xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:justify-between sm:items-end gap-4 mb-6">
        <h1 className="text-3xl sm:text-4xl font-black text-slate-900 tracking-tight">Articles</h1>
        <Link
          to="/admin/editor"
          className="bg-[#EAF528] text-black border-2 border-black px-6 py-3 font-bold text-center hover:bg-black hover:text-[#EAF528] transition-colors shadow-[4px_4px_0px_0px_rgba(0,0,0,1)]"
        >
          + New Article
        </Link>
      </div>

      {cleaned && (
        <div role="status" className="flex items-start justify-between gap-4 mb-6 p-4 bg-green-50 border-2 border-green-700 text-sm font-bold text-green-900">
          <span>{cleaned}</span>
          <button type="button" className="underline shrink-0" onClick={() => setCleaned(null)}>Close</button>
        </div>
      )}

      {/* MODE TABS */}
      <div className="flex gap-2 mb-8 border-b-2 border-black overflow-x-auto">
        {MODES.map(m => (
          <button
            key={m.key}
            onClick={() => setMode(m.key)}
            className={`px-4 py-2 font-bold text-sm whitespace-nowrap border-b-4 -mb-0.5 transition-colors ${
              mode === m.key
                ? 'border-[#EAF528] bg-black text-[#EAF528]'
                : 'border-transparent text-slate-500 hover:text-black'
            }`}
          >
            {m.label}
          </button>
        ))}
      </div>

      {mode === 'home' && (
        <>
          <p className="text-sm text-slate-500 font-medium mb-4">
            Drag to set the order articles appear in "From the journal" on the homepage.
            The spotlight article is positioned separately and isn't listed here.
          </p>
          <ReorderList
            orderField="home_order"
            excludeFeatured
            emptyMessage="No published articles yet (besides the spotlight, if one's set)."
          />
        </>
      )}

      {mode === 'articles' && (
        <>
          <p className="text-sm text-slate-500 font-medium mb-4">
            Drag to set the order articles appear in on the Articles page.
          </p>
          <ReorderList
            orderField="articles_page_order"
            excludeFeatured={false}
            emptyMessage="No published articles yet."
          />
        </>
      )}

      {mode === 'manage' && (
        loading ? (
          <div className="text-lg font-bold text-slate-800">Loading articles…</div>
        ) : error ? (
          <div className="p-6 bg-red-50 border-2 border-red-300 text-red-700 font-bold">{error}</div>
        ) : articles.length === 0 ? (
          <div className="p-12 text-center bg-white border-2 border-black">
            <p className="text-slate-600 font-medium">No articles yet. Write your first one.</p>
          </div>
        ) : (
          <>
            {/* MOBILE: card list */}
            <div className="md:hidden space-y-4">
              {articles.map(article => (
                <div key={article.id} className="bg-white border-2 border-black p-4">
                  <p className="font-bold text-slate-900 mb-1 leading-snug">{article.title}</p>
                  <p className="text-xs text-slate-500 mb-3">{article.categories?.name || '—'}</p>
                  <div className="flex flex-wrap gap-2 mb-4">
                    <StatusPill article={article} />
                    <FeaturedPill article={article} />
                  </div>
                  <div className="flex items-center justify-between text-sm border-t border-gray-200 pt-3">
                    <span className="text-slate-400">
                      {article.published_at ? new Date(article.published_at).toLocaleDateString() : '—'}
                    </span>
                    <div className="flex gap-4">
                      <Link to={`/admin/editor/${article.id}`} className="font-bold text-blue-600">Edit</Link>
                      <button
                        onClick={() => handleDelete(article)}
                        disabled={busyId === article.id}
                        className="font-bold text-red-600 disabled:opacity-50"
                      >
                        Delete
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            {/* DESKTOP: table */}
            <div className="hidden md:block bg-white border-2 border-black overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-gray-100 border-b-2 border-black">
                    <th className="p-4 font-bold uppercase tracking-widest text-xs">Title</th>
                    <th className="p-4 font-bold uppercase tracking-widest text-xs">Category</th>
                    <th className="p-4 font-bold uppercase tracking-widest text-xs">Status</th>
                    <th className="p-4 font-bold uppercase tracking-widest text-xs">Featured</th>
                    <th className="p-4 font-bold uppercase tracking-widest text-xs">Date</th>
                    <th className="p-4 font-bold uppercase tracking-widest text-xs text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {articles.map(article => (
                    <tr key={article.id} className="border-b border-gray-200 hover:bg-gray-50">
                      <td className="p-4 font-bold text-slate-900 max-w-xs truncate">{article.title}</td>
                      <td className="p-4 text-sm text-slate-600">{article.categories?.name || '—'}</td>
                      <td className="p-4"><StatusPill article={article} /></td>
                      <td className="p-4"><FeaturedPill article={article} /></td>
                      <td className="p-4 text-sm text-slate-600">
                        {article.published_at ? new Date(article.published_at).toLocaleDateString() : '—'}
                      </td>
                      <td className="p-4 text-right whitespace-nowrap">
                        <Link to={`/admin/editor/${article.id}`} className="text-sm font-bold text-blue-600 hover:underline mr-4">
                          Edit
                        </Link>
                        <button
                          onClick={() => handleDelete(article)}
                          disabled={busyId === article.id}
                          className="text-sm font-bold text-red-600 hover:underline disabled:opacity-50"
                        >
                          Delete
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )
      )}

      <ConfirmDialog
        open={!!deleteTarget}
        title="Delete article?"
        message={`Delete "${deleteTarget?.title}"? Its images are deleted too, unless they are used elsewhere on the site. This can't be undone.`}
        confirmLabel="Delete"
        danger
        loading={deleting}
        onConfirm={confirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
