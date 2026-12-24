/** Manager: approves what others record; no staff or device management. */
import { api, expect, navLinks, stateFor, test } from '../helpers.ts';

test.use({ storageState: stateFor('kwame') });

test('sees all daily work but not staff and devices', async ({ page }) => {
  await page.goto('/app');
  expect(await navLinks(page)).toContain('Audit log');
  await page.goto('/app/settings');
  await expect(page.getByRole('tab', { name: 'Staff' })).toHaveCount(0);
  await expect(page.getByRole('tab', { name: 'Devices' })).toHaveCount(0);
  expect((await api(page, 'POST', '/users', { name: 'Kofi', username: 'kofi', role: 'viewer' })).status).toBe(403);
  expect((await api(page, 'GET', '/devices')).status).toBe(403);
});

test("approves the storekeeper's count", async ({ page }) => {
  await page.goto('/app');
  const before = (await api(page, 'GET', '/products?q=Amoxicillin')).json.data[0].onHand as number;
  await page.goto('/app/counts?tab=counts&cstatus=submitted');
  await page.getByRole('row').filter({ hasText: 'Waiting for approval' }).getByRole('link').first().click();
  await page.getByRole('button', { name: 'Approve and post' }).click();
  await expect(page.getByText('Approved').first()).toBeVisible();
  const after = (await api(page, 'GET', '/products?q=Amoxicillin')).json.data[0].onHand as number;
  expect(after).toBe(before - 5);
});
