/// <reference lib="dom" />
/** The app on a phone, and installed as an app: nothing is cut off, every feature is in reach, and no records stay on the device. */
import { expect, stateFor, test } from '../helpers.ts';

const BUILT = 'http://localhost:5181';

test.describe('at phone size', () => {
  test.use({ storageState: stateFor('ama'), viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true });

  test('no tab is wider than the screen', async ({ page }) => {
    await page.goto('/app');
    await page.getByRole('navigation', { name: 'Quick' }).getByText('More').click();
    // The menu slides in, and its links only count once it is showing.
    const menu = page.getByRole('navigation', { name: 'Main' });
    await expect(menu.getByRole('link', { name: 'Dashboard' })).toBeVisible();
    const hrefs = await menu.getByRole('link').evaluateAll((links) => links.map((a) => a.getAttribute('href')!));
    expect(hrefs.length).toBeGreaterThan(9);
    for (const href of hrefs) {
      await page.goto(href);
      await page.waitForLoadState('networkidle');
      expect([href, await page.evaluate(() => document.documentElement.scrollWidth)]).toEqual([href, 360]);
    }
  });

  test('filters, search, choosing a report and a new entry are all in reach', async ({ page }) => {
    await page.goto('/app/registers');
    await expect(page.getByLabel('Status')).toBeHidden();
    await page.getByRole('button', { name: 'Filters' }).click();
    await page.getByLabel('Status').selectOption({ label: 'Deleted' });
    await expect(page.getByRole('button', { name: 'Filters (1)' })).toBeVisible();

    await page.getByRole('button', { name: 'New entry' }).click();
    const entry = page.getByRole('dialog', { name: 'New entry' });
    const box = (await entry.locator('.modal-box').first().boundingBox())!;
    expect([box.x, box.width]).toEqual([0, 360]);
    await entry.getByRole('button', { name: 'Close' }).first().click();

    await page.goto('/app/reports');
    await page.getByLabel('Report', { exact: true }).selectOption({ label: 'Supplier summary' });
    await expect(page).toHaveURL(/report=supplier-summary/);

    await page.getByRole('button', { name: 'Search', exact: true }).click();
    await page.getByRole('searchbox', { name: 'Search products and batches' }).fill('zzz');
    await page.keyboard.press('Enter');
    await expect(page.getByRole('dialog', { name: 'All stock' }).getByText('Nothing matches')).toBeVisible();
  });
});

test('installed, it keeps its own files but none of the clinic’s records', async ({ browser }) => {
  const context = await browser.newContext({ storageState: stateFor('ama'), baseURL: BUILT });
  const page = await context.newPage();
  await page.goto('/app');
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
  // Loaded again, so that everything now passes the service worker.
  for (const path of ['/app', '/app/registers', '/app/suppliers', '/app/stock', '/app/settings']) {
    await page.goto(path);
    await page.waitForLoadState('networkidle');
  }
  expect(await page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
  const kept = await page.evaluate(async () => (await Promise.all((await caches.keys()).map(async (n) => (await (await caches.open(n)).keys()).map((r) => new URL(r.url).pathname)))).flat());
  expect(kept.filter((p) => p.startsWith('/assets/')).length).toBeGreaterThan(5);
  expect(kept.filter((p) => !/^\/(assets|icons|images)\/|^\/offline\.html$/.test(p))).toEqual([]);

  await context.setOffline(true);
  await page.goto('/app/registers');
  await expect(page.getByRole('heading', { name: 'No internet' })).toBeVisible();
  await context.setOffline(false);
  await page.getByRole('link', { name: 'Try again' }).click();
  await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible();
  await context.close();
});
