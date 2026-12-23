/** Demo build only: the mock API keeps your changes in this tab until you reset them. */
export const IS_DEMO = import.meta.env.VITE_USE_MOCKS === 'true';
export const DEMO_JOURNAL_KEY = 'vednan-mock-journal-2';

/** Throw away every change made in this tab and start again from the sample data. Keeps you signed in. */
export function resetDemoData() {
  sessionStorage.removeItem(DEMO_JOURNAL_KEY);
  window.location.assign('/app');
}
