import { useState, useEffect } from 'react';
import { supabase } from '../lib/supabase';

/**
 * Fetches a single published article by slug. Shared by the full-page
 * ArticleDetail view and the in-app ArticleModal, so both surfaces stay
 * in sync on loading/error/not-found behavior by construction.
 */
export function useArticleBySlug(slug) {
  const [article, setArticle] = useState(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [error, setError] = useState(false);

  useEffect(() => {
    if (!slug) return;
    let cancelled = false;

    async function fetchArticle() {
      setLoading(true);
      setNotFound(false);
      setError(false);
      setArticle(null);

      const { data, error } = await supabase
        .from('articles')
        .select('*, categories(name)')
        .eq('slug', slug)
        .eq('status', 'published')
        .maybeSingle();

      if (cancelled) return;

      if (error) {
        setError(true);
      } else if (!data) {
        setNotFound(true);
      } else {
        setArticle(data);
      }
      setLoading(false);
    }

    fetchArticle();
    return () => { cancelled = true; };
  }, [slug]);

  return { article, loading, notFound, error };
}
