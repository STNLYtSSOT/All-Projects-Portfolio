/** Administrator: everything, including staff, devices and the audit log. */
import { readFile } from 'node:fs/promises';
import { day, expect, navLinks, stateFor, test } from '../helpers.ts';

test.use({ storageState: stateFor('ama') });

test('sees every screen', async ({ page }) => {
  await page.goto('/app');
  expect(await navLinks(page)).toEqual(['Dashboard', 'Stock', 'Receive stock', 'Record purchase', 'Issue stock', 'Move stock', 'Counts & adjustments', 'Registers', 'Payments & cheques', 'Suppliers', 'Reports', 'Audit log', 'Users & settings']);
  await expect(page.getByText('Pending cheques', { exact: false }).first()).toBeVisible();
});

test('receives an invoice into stock', async ({ page }) => {
  await page.goto('/app/receive');
  await page.selectOption('select[name=supplierId]', { label: 'Ernest Chemists Ltd' });
  await page.fill('input[name=invoiceNo]', 'EC-200');
  const options = await page.locator('select[name="lines.0.productId"] option').allTextContents();
  await page.selectOption('select[name="lines.0.productId"]', { index: options.findIndex((t) => t.startsWith('Amoxicillin')) });
  await page.fill('input[name="lines.0.qty"]', '250');
  await page.fill('input[name="lines.0.unitCost"]', '0.40');
  await page.fill('input[name="lines.0.batchNo"]', 'AMX-2');
  await page.fill('input[name="lines.0.expiryDate"]', day(400));
  await page.getByRole('button', { name: /Save and receive/ }).click();
  await page.waitForURL(/\/app\/registers\/[0-9a-f-]{36}/);
  await expect(page.getByText('EC-200').first()).toBeVisible();
  await expect(page.getByText('GH₵ 100.00').first()).toBeVisible();

  await page.goto('/app/stock');
  await expect(page.getByRole('row').filter({ hasText: 'Amoxicillin' })).toContainText('400');
});

test('downloads reports as Excel and PDF', async ({ page }) => {
  await page.goto('/app/reports?report=supplier-summary');
  await expect(page.getByRole('cell', { name: 'Ernest Chemists Ltd' })).toBeVisible();
  for (const [button, ext, magic] of [['Excel', 'xlsx', 'PK'], ['PDF', 'pdf', '%PDF']] as const) {
    const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: button }).click()]);
    expect(file.suggestedFilename()).toMatch(new RegExp(`^supplier-summary-\\d{4}-\\d{2}-\\d{2}\\.${ext}$`));
    expect((await readFile((await file.path())!)).subarray(0, magic.length).toString()).toBe(magic);
  }
});

test('finds the work in the audit log', async ({ page }) => {
  await page.goto('/app/audit');
  await expect(page.getByRole('button', { name: /^Received Ama Owusu · Invoice/ }).first()).toBeVisible();
  await expect(page.getByRole('button', { name: /^Exported Ama Owusu · Report/ }).first()).toBeVisible();
});
