/** Manager: sees everything and asks; administrators approve. No staff or device management. */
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

test('sees what is waiting but cannot approve it', async ({ page }) => {
  await page.goto('/app/counts?tab=counts&cstatus=submitted');
  await page.getByRole('row').filter({ hasText: 'Waiting for approval' }).getByRole('link').first().click();
  await expect(page.getByText('Waiting for approval').first()).toBeVisible();
  await expect(page.getByRole('button', { name: 'Approve and post' })).toHaveCount(0);
  const id = new URL(page.url()).pathname.split('/').pop();
  expect((await api(page, 'POST', `/counts/${id}/approve`, {})).status).toBe(403);
});
