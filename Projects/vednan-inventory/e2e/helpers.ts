import { test as base, expect, type Page } from '@playwright/test';
import { E2E_PASSWORD, E2E_PIN, totp } from './people.ts';

export const stateFor = (username: string) => new URL(`./.auth/${username}.json`, import.meta.url).pathname;
export const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);

/** Call the API from inside the page, with its cookies and origin, as the app does. */
export async function api<T = any>(page: Page, method: string, path: string, body?: unknown): Promise<{ status: number; json: T }> {
  return (await page.evaluate(
    async ([m, p, b]) => {
      const r = await fetch(`/api/v1${p}`, { method: m, headers: b === undefined ? {} : { 'content-type': 'application/json' }, body: b === undefined ? undefined : JSON.stringify(b) });
      return { status: r.status, json: await r.json().catch(() => null) };
    },
    [method, path, body] as const,
  )) as { status: number; json: T };
}

export async function signInWithPassword(page: Page, username: string) {
  await page.goto('/sign-in');
  await page.getByRole('tab', { name: /Password/ }).click();
  await page.fill('#username', username);
  await page.fill('#password', E2E_PASSWORD);
  await page.getByRole('button', { name: /^Sign in/ }).click();
  await page.getByLabel('6-digit authenticator code').fill(totp());
  await page.waitForURL('**/app');
}

export async function signInWithPin(page: Page, username: string) {
  await page.goto('/sign-in');
  await page.getByRole('tab', { name: 'PIN' }).click();
  await page.fill('#username', username);
  await page.getByLabel('6-digit PIN').fill(E2E_PIN);
}

/** The main navigation's links, in order. */
export async function navLinks(page: Page) {
  const nav = page.getByRole('navigation').first();
  await expect(nav.getByRole('link', { name: 'Dashboard' })).toBeVisible();
  return (await nav.getByRole('link').allTextContents()).map((t) => t.trim()).filter(Boolean);
}

/** Every test fails if the page throws an uncaught error, even when the screen looks fine. */
export const test = base.extend({
  page: async ({ page }, use) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await use(page);
    expect(errors, 'uncaught errors in the page').toEqual([]);
  },
});
export { expect };
