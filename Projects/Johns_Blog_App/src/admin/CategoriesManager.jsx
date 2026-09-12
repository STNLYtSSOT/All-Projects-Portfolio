import { useState, useEffect } from 'react';
import { supabase } from '../lib/supabase';
import ConfirmDialog from './ConfirmDialog';

export default function CategoriesManager() {
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [newName, setNewName] = useState('');
  const [saving, setSaving] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [editingName, setEditingName] = useState('');
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  async function fetchCategories() {
    setLoading(true);
    setError(null);
    const { data, error } = await supabase.from('categories').select('*').order('display_order');
    if (error) setError('Could not load categories.');
    else setCategories(data || []);
    setLoading(false);
  }

  useEffect(() => {
    const timeoutId = setTimeout(fetchCategories, 0);
    return () => clearTimeout(timeoutId);
  }, []);

  const generateSlug = (text) => text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)+/g, '');

  async function handleAdd(e) {
    e.preventDefault();
    if (!newName.trim()) return;
    setSaving(true);
    const maxOrder = categories.reduce((m, c) => Math.max(m, c.display_order || 0), 0);
    const { error } = await supabase.from('categories').insert([{
      name: newName.trim(),
      slug: generateSlug(newName),
      display_order: maxOrder + 1,
    }]);
    if (error) {
      alert(error.code === '23505' ? 'A category with that name already exists.' : 'Could not add category.');
    } else {
      setNewName('');
      fetchCategories();
    }
    setSaving(false);
  }

  function startEdit(cat) {
    setEditingId(cat.id);
    setEditingName(cat.name);
  }

  async function saveEdit(cat) {
    if (!editingName.trim()) return;
    setSaving(true);
    const { error } = await supabase.from('categories').update({
      name: editingName.trim(),
      slug: generateSlug(editingName),
    }).eq('id', cat.id);
    if (error) {
      alert('Could not rename category.');
    } else {
      setEditingId(null);
      fetchCategories();
    }
    setSaving(false);
  }

  async function handleDelete(cat) {
    setSaving(true);
    const { count } = await supabase
      .from('articles')
      .select('*', { count: 'exact', head: true })
      .eq('category_id', cat.id);

    setSaving(false);

    if (count > 0) {
      alert(`Can't delete "${cat.name}" — ${count} article${count === 1 ? '' : 's'} still use${count === 1 ? 's' : ''} it. Move ${count === 1 ? 'it' : 'them'} to a different category first.`);
      return;
    }

    setDeleteTarget(cat);
  }

  async function confirmDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    const { error } = await supabase.from('categories').delete().eq('id', deleteTarget.id);
    if (error) alert('Could not delete category.');
    else await fetchCategories();
    setDeleting(false);
    setDeleteTarget(null);
  }

  async function moveCategory(cat, direction) {
    const idx = categories.findIndex(c => c.id === cat.id);
    const swapIdx = direction === 'up' ? idx - 1 : idx + 1;
    if (swapIdx < 0 || swapIdx >= categories.length) return;
    const swapWith = categories[swapIdx];

    setSaving(true);
    await Promise.all([
      supabase.from('categories').update({ display_order: swapWith.display_order }).eq('id', cat.id),
      supabase.from('categories').update({ display_order: cat.display_order }).eq('id', swapWith.id),
    ]);
    await fetchCategories();
    setSaving(false);
  }

  if (loading) return <div className="text-lg font-bold text-slate-800">Loading categories…</div>;
  if (error) return <div className="p-6 bg-red-50 border-2 border-red-300 text-red-700 font-bold">{error}</div>;

  return (
    <div className="max-w-2xl mx-auto">
      <h1 className="text-3xl sm:text-4xl font-black text-slate-900 mb-2 tracking-tight">Categories</h1>
      <p className="text-slate-500 font-medium mb-8">
        These appear as filter pills on the Articles page and as the category dropdown when writing.
      </p>

      <form onSubmit={handleAdd} className="flex gap-3 mb-8">
        <input
          type="text"
          value={newName}
          onChange={(e) => setNewName(e.target.value)}
          placeholder="New category name"
          className="flex-1 px-4 py-3 bg-white border-2 border-black focus:outline-none focus:ring-2 focus:ring-[#EAF528]"
        />
        <button
          type="submit"
          disabled={saving}
          className="bg-[#EAF528] text-black border-2 border-black px-6 font-bold hover:bg-black hover:text-[#EAF528] transition-colors disabled:opacity-50"
        >
          Add
        </button>
      </form>

      <div className="bg-white border-2 border-black divide-y divide-gray-200">
        {categories.length === 0 ? (
          <div className="p-8 text-center text-slate-500 font-medium">No categories yet.</div>
        ) : categories.map((cat, i) => (
          <div key={cat.id} className="flex items-center gap-3 p-4">
            <div className="flex flex-col shrink-0">
              <button onClick={() => moveCategory(cat, 'up')} disabled={i === 0 || saving} className="text-slate-400 hover:text-black disabled:opacity-20 leading-none">▲</button>
              <button onClick={() => moveCategory(cat, 'down')} disabled={i === categories.length - 1 || saving} className="text-slate-400 hover:text-black disabled:opacity-20 leading-none">▼</button>
            </div>

            {editingId === cat.id ? (
              <input
                type="text"
                value={editingName}
                onChange={(e) => setEditingName(e.target.value)}
                className="flex-1 px-3 py-1.5 border-2 border-black focus:outline-none"
                autoFocus
              />
            ) : (
              <span className="flex-1 font-bold text-slate-900">{cat.name}</span>
            )}

            {editingId === cat.id ? (
              <button onClick={() => saveEdit(cat)} disabled={saving} className="text-sm font-bold text-green-700 hover:underline">Save</button>
            ) : (
              <button onClick={() => startEdit(cat)} className="text-sm font-bold text-blue-600 hover:underline">Rename</button>
            )}
            <button onClick={() => handleDelete(cat)} disabled={saving} className="text-sm font-bold text-red-600 hover:underline disabled:opacity-50">Delete</button>
          </div>
        ))}
      </div>

      <ConfirmDialog
        open={!!deleteTarget}
        title="Delete category?"
        message={`Delete "${deleteTarget?.name}"? This can't be undone.`}
        confirmLabel="Delete"
        danger
        loading={deleting}
        onConfirm={confirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
