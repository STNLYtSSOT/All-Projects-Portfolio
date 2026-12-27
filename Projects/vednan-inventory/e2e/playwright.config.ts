/**
 * Browser tests of the real app: the production web build's code (no mocks) against
 * the real API on a fresh database. One sign-in per role, reused by that role's tests.
 *
 *   npm run e2e                       (first time: npx playwright install chromium)
 */
import { defineConfig, devices } from '@playwright/test';

const API_PORT = 3100;
const WEB_PORT = 5180;
/** The built app, as it is put online: only there does the service worker run. */
const BUILT_PORT = 5181;
const WEB = `http://localhost:${WEB_PORT}`;

export default defineConfig({
  testDir: './tests',
  // The roles share one database and one clinic, like real staff on a real day.
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  timeout: 45_000,
  expect: { timeout: 8_000 },
  use: {
    baseURL: WEB,
    trace: 'off',
    locale: 'en-GB',
    timezoneId: 'Africa/Accra',
    // The whole browser: the smaller one Playwright takes by itself has no notifications.
    ...(process.env.PW_CHROMIUM ? { launchOptions: { executablePath: process.env.PW_CHROMIUM } } : { channel: 'chromium' }),
  },
  projects: [
    { name: 'sign-in', testMatch: /sign-in\.setup\.ts/ },
    { name: 'roles', dependencies: ['sign-in'], use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 1000 } } },
  ],
  webServer: [
    {
      command: 'npx tsx server.ts',
      url: `http://127.0.0.1:${API_PORT}/health`,
      env: { E2E_API_PORT: String(API_PORT), E2E_WEB_ORIGIN: `${WEB},http://localhost:${BUILT_PORT}` },
      reuseExistingServer: false,
      timeout: 60_000,
    },
    {
      command: `npx vite --port ${WEB_PORT} --strictPort`,
      cwd: '../frontend',
      url: WEB,
      env: { API_PROXY: `http://127.0.0.1:${API_PORT}`, VITE_USE_MOCKS: 'false' },
      reuseExistingServer: false,
      timeout: 60_000,
    },
    {
      command: `npx vite build --outDir ../e2e/.data-web/dist --emptyOutDir && npx vite preview --outDir ../e2e/.data-web/dist --port ${BUILT_PORT} --strictPort`,
      cwd: '../frontend',
      url: `http://localhost:${BUILT_PORT}`,
      env: { API_PROXY: `http://127.0.0.1:${API_PORT}`, VITE_USE_MOCKS: 'false' },
      reuseExistingServer: false,
      timeout: 120_000,
    },
  ],
});
