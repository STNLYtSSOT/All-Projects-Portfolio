/** Storekeeper: stock work, and paying for what they buy. No cheque clearing, no staff, stock reports only. */
import { api, expect, navLinks, stateFor, test } from '../helpers.ts';

test.use({ storageState: stateFor('efua') });

test('sees stock screens only', async ({ page }) => {
  await page.goto('/app');
  expect(await navLinks(page)).toEqual(['Dashboard', 'Stock', 'Receive stock', 'Record purchase', 'Issue stock', 'Move stock', 'Counts & adjustments', 'Registers', 'Suppliers', 'Reports']);
  await expect(page.getByRole('heading', { name: 'Monthly expenditure' })).toHaveCount(0);
  await page.goto('/app/audit');
  await expect(page.getByText('Not available for your role')).toBeVisible();
  await page.goto('/app/reports');
  await expect(page.getByRole('navigation', { name: 'Reports' }).getByRole('button')).toHaveCount(3);
  expect((await api(page, 'GET', '/reports/payment-summary')).status).toBe(403);
  expect((await api(page, 'GET', '/payments')).status).toBe(403);
});

test('issues stock, earliest expiry first', async ({ page }) => {
  await page.goto('/app/issue');
  await page.getByRole('button', { name: 'Ward A' }).click();
  const options = await page.locator('select[aria-label="Product, line 1"] option').allTextContents();
  await page.selectOption('select[aria-label="Product, line 1"]', { index: options.findIndex((t) => t.startsWith('Paracetamol')) });
  await page.fill('input[aria-label="Quantity, line 1"]', '120');
  // The preview shows which batches will go: the one expiring soonest first.
  await expect(page.getByText('PCM-SOON').filter({ visible: true }).first()).toBeVisible();
  await expect(page.getByText('PCM-LATE').filter({ visible: true }).first()).toBeVisible();
  await page.getByRole('button', { name: 'Issue stock' }).click();
  await expect(page.getByRole('status').first()).toContainText(/issued/i);

  const issues = await api(page, 'GET', '/issues');
  expect(issues.json.data[0].lines.map((l: { batchNo: string; qty: number }) => `${l.batchNo}:${l.qty}`)).toEqual(['PCM-SOON:100', 'PCM-LATE:20']);
});

test('counts the main store and sends it for approval', async ({ page }) => {
  await page.goto('/app/counts?tab=counts');
  await page.getByRole('button', { name: 'Start count' }).click();
  await page.getByRole('button', { name: 'Start counting' }).click();
  await page.waitForURL(/\/app\/counts\/[0-9a-f-]{36}/);
  const boxes = page.locator('input[aria-label^="Counted "]');
  await expect(boxes.first()).toBeVisible();
  for (let i = 0; i < (await boxes.count()); i++) {
    const label = (await boxes.nth(i).getAttribute('aria-label'))!;
    const expected = Number((await boxes.nth(i).locator('xpath=ancestor::tr').locator('td').nth(2).textContent())!.replace(/\D/g, ''));
    await boxes.nth(i).fill(String(label.includes('AMX-1') ? expected - 5 : expected));
  }
  await page.getByRole('button', { name: 'Save progress' }).click();
  await page.getByRole('button', { name: 'Submit for approval' }).click();
  await expect(page.getByText('Waiting').first()).toBeVisible();
  await expect(page.getByRole('button', { name: 'Approve and post' })).toHaveCount(0);
});
