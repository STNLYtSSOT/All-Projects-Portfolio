import { useEffect, useRef } from 'react';
import { HUMAN_CHECK_SITE_KEY, loadTurnstile, type HumanCheckState, type Turnstile } from '../lib/humanCheck';

const LOAD_TIMEOUT_MS = 10000;

interface HumanCheckProps {
  isDarkMode: boolean;
  /** Must be stable (a useState setter), or the check restarts on every render. */
  onChange: (state: HumanCheckState) => void;
}

/**
 * The "are you human?" box. Each answer works once, so give this component a
 * new `key` after every request that used one.
 */
export default function HumanCheck({ isDarkMode, onChange }: HumanCheckProps) {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!HUMAN_CHECK_SITE_KEY) return;
    let cancelled = false;
    let turnstile: Turnstile | undefined;
    let widgetId: string | undefined;

    onChange({ status: 'waiting' });
    const fail = () => { if (!cancelled) onChange({ status: 'failed' }); };
    const loadTimer = window.setTimeout(fail, LOAD_TIMEOUT_MS);

    loadTurnstile().then((loaded) => {
      window.clearTimeout(loadTimer);
      if (cancelled || !containerRef.current) return;
      turnstile = loaded;
      onChange({ status: 'waiting' });
      widgetId = loaded.render(containerRef.current, {
        sitekey: HUMAN_CHECK_SITE_KEY,
        theme: isDarkMode ? 'dark' : 'light',
        size: 'flexible',
        callback: (token) => { if (!cancelled) onChange({ status: 'passed', token }); },
        'expired-callback': () => { if (!cancelled) onChange({ status: 'waiting' }); },
        'error-callback': () => { fail(); return true; },
      });
    }).catch((err: unknown) => {
      window.clearTimeout(loadTimer);
      console.error('Human check failed to load:', err);
      fail();
    });

    return () => {
      cancelled = true;
      window.clearTimeout(loadTimer);
      if (widgetId) turnstile?.remove(widgetId);
    };
  }, [isDarkMode, onChange]);

  if (!HUMAN_CHECK_SITE_KEY) return null;
  return <div ref={containerRef} className="min-h-[65px]" />;
}
