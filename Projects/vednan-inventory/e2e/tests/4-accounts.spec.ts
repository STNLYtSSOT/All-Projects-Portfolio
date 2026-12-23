/** Accounts: purchases as amounts, payments and cheques; no stock movements. */
import { api, expect, navLinks, stateFor, test } from '../helpers.ts';

test.use({ storageState: stateFor('yaw') });

test('sees money screens, not stock movements', async ({ page }) => {
  await page.goto('/app');
  expect(await navLinks(page)).toEqual(['Dashboard', 'Stock', 'Purchases', 'Registers', 'Payments & cheques', 'Suppliers', 'Reports']);
  await expect(page.getByRole('heading', { name: 'Monthly expenditure' })).toBeVisible();
  // Accounts records general items, services and amount-only medication, but receives no stock.
  await page.goto('/app/purchases?register=service');
  await expect(page.getByRole('heading', { name: 'What was paid for' })).toBeVisible();
  await page.getByRole('radio', { name: 'Medication' }).click();
  await expect(page.getByText('This won’t change your stock.')).toBeVisible();
  await expect(page.getByRole('radio', { name: 'Add to stock' })).toHaveCount(0);
  expect((await api(page, 'POST', '/issues', { locationId: '00000000-0000-4000-8000-000000000000', issuedTo: 'Ward A', lines: [] })).status).toBe(403);
});

test('clears a cheque', async ({ page }) => {
  await page.goto('/app/payments');
  const row = page.getByRole('row').filter({ hasText: '004512' });
  await row.getByRole('button', { name: 'Payment actions' }).click();
  await page.getByRole('button', { name: 'Mark cleared' }).click();
  await page.locator('dialog[open]').getByRole('button', { name: 'Mark cleared' }).click();
  await expect(page.getByRole('row').filter({ hasText: '004512' })).toHaveCount(0);
  const cleared = await api(page, 'GET', '/cheques?status=cleared');
  expect(cleared.json.data.map((c: { chequeNo: string }) => c.chequeNo)).toContain('004512');
});
