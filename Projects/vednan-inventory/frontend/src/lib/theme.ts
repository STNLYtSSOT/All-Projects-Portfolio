import { useCallback, useEffect, useState } from 'react';

export type ThemeName = 'vednan' | 'vednan-dark';
const KEY = 'vednan-theme';

/** The phone's status bar takes the page's own colour (base-100 in styles/index.css). */
function apply(theme: ThemeName) {
  document.documentElement.setAttribute('data-theme', theme);
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'vednan' ? '#f8f6f3' : '#1c1916');
}

function initial(): ThemeName {
  const saved = localStorage.getItem(KEY);
  if (saved === 'vednan' || saved === 'vednan-dark') return saved;
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'vednan-dark' : 'vednan';
}

/**
 * The public pages (landing, sign-in, first-time setup) are light only. This forces the
 * light theme while such a page is open and puts the person's own choice back on leaving.
 */
export function useLightOnly() {
  useEffect(() => {
    apply('vednan');
    return () => apply(initial());
  }, []);
}

/** Light/dark switch, remembered on this device. */
export function useTheme() {
  const [theme, setTheme] = useState<ThemeName>(initial);
  useEffect(() => {
    apply(theme);
    localStorage.setItem(KEY, theme);
  }, [theme]);
  const toggle = useCallback(() => setTheme((t) => (t === 'vednan' ? 'vednan-dark' : 'vednan')), []);
  return { theme, toggle, isDark: theme === 'vednan-dark' };
}
