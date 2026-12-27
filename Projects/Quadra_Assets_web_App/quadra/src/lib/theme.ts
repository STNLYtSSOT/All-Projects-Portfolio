/**
 * Shared Tailwind class strings for dark/light mode. Every view file
 * previously redefined these identically (containerBg, inputStyle/
 * inputBgStyle, badgeBg, itemBg) — centralized here so a design tweak
 * only needs to happen once.
 */

export const getContainerBg = (isDarkMode: boolean) =>
  isDarkMode ? 'bg-surface border-slate-800' : 'bg-white border-slate-200';

export const getInnerBg = (isDarkMode: boolean) =>
  isDarkMode ? 'bg-raised' : 'bg-slate-50';

export const getBadgeBg = (isDarkMode: boolean) =>
  isDarkMode ? 'bg-raised text-slate-300 border-slate-800' : 'bg-slate-100 text-slate-700 border-slate-200';

export const getInputStyle = (isDarkMode: boolean) =>
  `w-full px-4 py-2.5 rounded-xl text-sm border focus:outline-hidden focus:border-indigo-500 transition-colors ${
    isDarkMode ? 'bg-raised border-slate-800 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
  }`;

export const getCompactInputStyle = (isDarkMode: boolean) =>
  `px-3 py-2 text-xs rounded-xl border focus:outline-hidden ${
    isDarkMode ? 'bg-raised text-white border-slate-800' : 'bg-slate-50 text-slate-900 border-slate-300'
  }`;

export const getModalOverlayBg = (isDarkMode: boolean) =>
  isDarkMode ? 'bg-black/60 backdrop-blur-xs' : 'bg-slate-900/40 backdrop-blur-xs';

export const getModalBoxBg = (isDarkMode: boolean) =>
  isDarkMode ? 'bg-surface border-slate-800 text-white' : 'bg-white border-slate-200 text-slate-900';

// ---------------------------------------------------------------------
// Theme persistence. Previously DashboardLayout.tsx and Home.tsx each
// held their own independent `useState(true)` for isDarkMode with no
// storage backing — the theme silently reset to dark on every reload.
// Both now initialize from and write to the same localStorage key.
// ---------------------------------------------------------------------
const THEME_STORAGE_KEY = 'quadra_theme_preference';

export function getStoredTheme(): boolean {
  if (typeof window === 'undefined') return true;
  const stored = window.localStorage.getItem(THEME_STORAGE_KEY);
  if (stored === null) return true; // default: dark mode
  return stored === 'dark';
}

/** Switches the colour values in index.css, scrollbars and native controls. */
export function applyTheme(isDark: boolean): void {
  document.documentElement.dataset.theme = isDark ? 'dark' : 'light';
  document.documentElement.style.colorScheme = isDark ? 'dark' : 'light';
}

export function setStoredTheme(isDark: boolean): void {
  if (typeof window === 'undefined') return;
  applyTheme(isDark);
  window.localStorage.setItem(THEME_STORAGE_KEY, isDark ? 'dark' : 'light');
}
