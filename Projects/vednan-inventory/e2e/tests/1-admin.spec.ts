/** Administrator: everything, including staff, devices and the audit log. */
import { readFile } from 'node:fs/promises';
import { day, expect, navLinks, stateFor, test } from '../helpers.ts';

test.use({ storageState: stateFor('ama') });

test('sees every screen', async ({ page }) => {
  await page.goto('/app');
  expect(await navLinks(page)).toEqual(['Dashboard', 'Stock', 'Receive stock', 'Record purchase', 'Issue stock', 'Move stock', 'Counts & adjustments', 'Registers', 'Payments & cheques', 'Suppliers', 'Reports', 'Audit log', 'Users & settings']);
});

test('sees the totals, picks the months to show, and the latest entries', async ({ page }) => {
  await page.goto('/app');
  for (const label of ['Combined expenditure', 'Purchase records', 'Cheques pending']) await expect(page.getByRole('main').getByText(label)).toBeVisible();
  for (const title of ['Recent medical purchases', 'Recent services and allowances', 'Recent general items']) await expect(page.getByRole('heading', { name: title })).toBeVisible();
  for (const gone of ['Stock value', 'Needs reordering', 'Expiring soon', 'Top up from another place', 'Recent activity']) await expect(page.getByText(gone)).toHaveCount(0);

  const year = day(0).slice(0, 4);
  await page.getByLabel('Year', { exact: true }).selectOption(year);
  const month = page.getByRole('group', { name: `Months of ${year}` }).getByRole('button', { name: new Date().toLocaleDateString('en-GB', { month: 'short' }) });
  await month.click();
  await expect(month).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Table', exact: true }).click();
  // The header and that one month.
  await expect(page.getByRole('table').filter({ hasText: 'Total' }).getByRole('row')).toHaveCount(2);
  await page.getByLabel('Year', { exact: true }).selectOption('all');
  await expect(page.getByRole('heading', { name: 'Yearly expenditure' })).toBeVisible();

  // Clicking it opens it bigger, with the same choices, and they carry back.
  await page.getByRole('cell', { name: year, exact: true }).click();
  const big = page.getByRole('dialog', { name: 'Yearly expenditure' });
  await expect(big.getByRole('cell', { name: year, exact: true })).toBeVisible();
  await big.getByRole('button', { name: 'Chart', exact: true }).click();
  await expect(big.getByRole('img', { name: /^Spend for all years/ })).toBeVisible();
  await big.getByLabel('Year', { exact: true }).selectOption(year);
  await expect(page.getByRole('dialog', { name: 'Monthly expenditure' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByLabel('Year', { exact: true })).toHaveValue(year);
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

  await page.goto('/app/stock?view=all');
  await expect(page.getByRole('dialog').getByRole('row').filter({ hasText: 'Amoxicillin' })).toContainText('400');
});

test('works through the stock pop-up and comes back to the same place', async ({ page }) => {
  await page.goto('/app/stock');
  const main = page.getByRole('main');
  for (const label of ['Stock value', 'Needs reordering', 'Expiring in 30 days or less']) await expect(main.getByText(label, { exact: true }).first()).toBeVisible();
  await main.getByRole('button', { name: /^Expiring in 30 days or less/ }).click();
  await expect(main.getByRole('radio', { name: /^Expiring soon \(90 days\)/ })).toBeChecked();

  // Clicking the short table opens the full one; the page behind stays where it was.
  await main.getByRole('heading', { name: 'All stock' }).scrollIntoViewIfNeeded();
  const before = await page.evaluate('window.scrollY');
  await main.getByRole('row').filter({ hasText: 'Amoxicillin' }).last().click();
  const popUp = page.getByRole('dialog', { name: 'All stock' });
  await expect(popUp).toBeVisible();
  await popUp.getByPlaceholder('Search name, strength or barcode').fill('para');
  await expect(popUp.locator('tbody tr')).toHaveCount(1);
  await popUp.getByRole('button', { name: 'Paracetamol' }).first().click();

  const details = page.getByRole('dialog', { name: 'Product details' });
  await expect(details.getByText('Movement history')).toBeVisible();
  // A form opened inside the pop-up closes on its own.
  await details.getByRole('button', { name: 'Edit' }).click();
  await page.keyboard.press('Escape');
  await expect(details.getByText('Movement history')).toBeVisible();
  await details.getByRole('button', { name: 'Back' }).click();
  await expect(popUp.locator('tbody tr')).toHaveCount(1);
  // Clearing the search keeps the pop-up open.
  await popUp.getByRole('button', { name: 'Clear search' }).click();
  await expect(popUp.locator('tbody tr').nth(1)).toBeVisible();
  await popUp.getByRole('button', { name: 'Close' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(await page.evaluate('window.scrollY')).toBe(before);
  expect(new URL(page.url()).search).toBe('');
});

test('the search at the top opens the stock pop-up', async ({ page }) => {
  await page.goto('/app');
  await page.getByLabel('Search products and batches').fill('para');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog', { name: 'All stock' }).locator('tbody tr')).toHaveCount(1);
  await page.goBack();
  await expect(page.getByRole('heading', { name: 'Combined expenditure' }).or(page.getByText('Combined expenditure'))).toBeVisible();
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
