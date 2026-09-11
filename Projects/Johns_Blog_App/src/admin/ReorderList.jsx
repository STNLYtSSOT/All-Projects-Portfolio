import { useState, useEffect } from 'react';
import { supabase } from '../lib/supabase';
import {
  DndContext, closestCenter, PointerSensor, useSensor, useSensors, KeyboardSensor,
} from '@dnd-kit/core';
import {
  arrayMove, SortableContext, verticalListSortingStrategy, sortableKeyboardCoordinates, useSortable,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';

function SortableRow({ article, index }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: article.id });
  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      className="flex items-center gap-4 bg-white border-2 border-black p-4 mb-3"
    >
      <button
        {...attributes}
        {...listeners}
        aria-label="Drag to reorder"
        className="touch-none cursor-grab active:cursor-grabbing text-slate-400 hover:text-black shrink-0 px-2 py-3"
      >
        <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor">
          <circle cx="9" cy="6" r="1.5" /><circle cx="15" cy="6" r="1.5" />
          <circle cx="9" cy="12" r="1.5" /><circle cx="15" cy="12" r="1.5" />
          <circle cx="9" cy="18" r="1.5" /><circle cx="15" cy="18" r="1.5" />
        </svg>
      </button>
      <span className="w-8 h-8 flex items-center justify-center bg-black text-[#EAF528] font-black text-sm shrink-0 rounded-full">
        {index + 1}
      </span>
      <span className="font-bold text-slate-900 truncate">{article.title}</span>
    </div>
  );
}

/**
 * Drag-and-drop reorderable list for one ordering surface.
 *
 * orderField: 'home_order' | 'articles_page_order' — which column gets written on drop.
 * excludeFeatured: true for the Home list, since the spotlight article is
 *   positioned separately and shouldn't also appear in the reorderable row.
 */
export default function ReorderList({ orderField, excludeFeatured, emptyMessage }) {
  const [articles, setArticles] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  useEffect(() => {
    async function fetchArticles() {
      setLoading(true);
      setError(null);

      let query = supabase
        .from('articles')
        .select('id, title, featured')
        .eq('status', 'published')
        .order(orderField, { ascending: true, nullsFirst: false })
        .order('published_at', { ascending: false });

      if (excludeFeatured) {
        query = query.eq('featured', false);
      }

      const { data, error } = await query;
      if (error) {
        setError('Could not load articles.');
      } else {
        setArticles(data || []);
      }
      setLoading(false);
    }
    fetchArticles();
  }, [orderField, excludeFeatured]);

  async function handleDragEnd(event) {
    const { active, over } = event;
    if (!over || active.id === over.id) return;

    const oldIndex = articles.findIndex(a => a.id === active.id);
    const newIndex = articles.findIndex(a => a.id === over.id);
    const reordered = arrayMove(articles, oldIndex, newIndex);
    setArticles(reordered); // optimistic — reflects the drop immediately

    setSaving(true);
    const updates = reordered.map((article, index) =>
      supabase.from('articles').update({ [orderField]: index + 1 }).eq('id', article.id)
    );
    const results = await Promise.all(updates);
    const failed = results.some(r => r.error);
    if (failed) {
      alert('Some changes could not be saved. Please refresh and try again.');
    }
    setSaving(false);
  }

  if (loading) return <div className="text-slate-500 font-medium py-8">Loading…</div>;
  if (error) return <div className="p-4 bg-red-50 border-2 border-red-300 text-red-700 font-bold">{error}</div>;
  if (articles.length === 0) {
    return <div className="p-8 text-center bg-white border-2 border-black text-slate-500 font-medium">{emptyMessage}</div>;
  }

  return (
    <div>
      {saving && (
        <p className="text-xs font-bold text-slate-400 mb-3 uppercase tracking-wide">Saving order…</p>
      )}
      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
        <SortableContext items={articles.map(a => a.id)} strategy={verticalListSortingStrategy}>
          {articles.map((article, index) => (
            <SortableRow key={article.id} article={article} index={index} />
          ))}
        </SortableContext>
      </DndContext>
    </div>
  );
}
