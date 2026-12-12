/**
 * Starts the mock API in the browser. Enabled when VITE_USE_MOCKS=true (the default
 * in .env.development until the real API exists on day 8).
 */
import { setupWorker } from 'msw/browser';
import { handlerList } from './handlers.ts';
import { mockOptions } from './route.ts';

export async function startMockApi() {
  mockOptions.latencyMs = 250; // feels like a real network, so loading states get exercised
  const worker = setupWorker(...handlerList);
  await worker.start({
    serviceWorker: { url: `${import.meta.env.BASE_URL}mockServiceWorker.js` },
    onUnhandledFrame: 'bypass',
  });
  return worker;
}
