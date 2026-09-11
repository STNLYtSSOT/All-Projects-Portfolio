import { useState, useEffect, useCallback } from 'react';
import { supabase } from '../lib/supabase';

/**
 * Fetches the single site_settings row. Shared by the Homepage, About Page,
 * and Site Settings admin forms (each writes only its own subset of
 * columns), and by the public Home, About, and Layout (footer) pages.
 */
export function useSiteSettings() {
  const [settings, setSettings] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  const fetchSettings = useCallback(async () => {
    setLoading(true);
    setError(false);
    const { data, error } = await supabase.from('site_settings').select('*').limit(1).single();
    if (error) {
      setError(true);
    } else {
      setSettings(data);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    const timeoutId = setTimeout(fetchSettings, 0);
    return () => clearTimeout(timeoutId);
  }, [fetchSettings]);

  return { settings, loading, error, refetch: fetchSettings };
}
