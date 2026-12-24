/** Viewer: reads everything a clinic owner might check; changes nothing. */
import { api, expect, navLinks, signInWithPin, stateFor, test } from '../helpers.ts';

test.use({ storageState: stateFor('akosua') });

test('reads but cannot change anything', async ({ page }) => {
  await page.goto('/app');
  expect(await navLinks(page)).toEqual(['Dashboard', 'Stock', 'Registers', 'Payments & cheques', 'Suppliers', 'Reports']);
  await page.goto('/app/stock');
  await expect(page.getByRole('row').filter({ hasText: 'Paracetamol' }).last()).toBeVisible();
  await expect(page.getByRole('button', { name: 'Add product' })).toHaveCount(0);
  await page.goto('/app/payments');
  await expect(page.getByRole('button', { name: 'Payment actions' })).toHaveCount(0);
  expect((await api(page, 'POST', '/banks', { name: 'Not allowed' })).status).toBe(403);
});

test('signs in on the approved browser and signs out', async ({ browser }) => {
  // A separate sign-in, so the shared session for the other tests stays open.
  const context = await browser.newContext({ storageState: stateFor('akosua') });
  await context.clearCookies({ name: 'vd_session' });
  const page = await context.newPage();
  await signInWithPin(page, 'akosua');
  await page.waitForURL('**/app');
  await page.getByRole('button', { name: /Akosua Darko/ }).click();
  await page.getByRole('menuitem', { name: /Sign out/ }).or(page.getByRole('button', { name: /Sign out/ })).first().click();
  await page.waitForURL(/\/sign-in|\/$/);
  expect((await api(page, 'GET', '/auth/me')).status).toBe(401);
});

test('an unused screen signs itself out, one in use does not', async ({ browser }) => {
  const context = await browser.newContext({ storageState: stateFor('akosua') });
  await context.clearCookies({ name: 'vd_session' });
  const page = await context.newPage();
  await page.clock.install();
  await signInWithPin(page, 'akosua');
  await page.waitForURL('**/app');
  await page.goto('/app/stock');
  const { idleMinutes } = (await api(page, 'GET', '/auth/me')).json;
  const row = page.getByRole('row').filter({ hasText: 'Paracetamol' }).last();
  await expect(row).toBeVisible();

  await page.clock.fastForward((idleMinutes - 1) * 60_000);
  await page.keyboard.press('Shift');
  await page.clock.fastForward((idleMinutes - 1) * 60_000);
  await expect(row).toBeVisible();

  await page.clock.fastForward(2 * 60_000);
  await page.waitForURL('**/sign-in');
  await expect(page.getByRole('status')).toContainText(`nobody used the app for ${idleMinutes} minutes`);
  await expect(row).toHaveCount(0);
  // Not only the screen: the session itself has ended.
  await expect.poll(async () => (await api(page, 'GET', '/auth/me')).status).toBe(401);
  await context.close();
});
