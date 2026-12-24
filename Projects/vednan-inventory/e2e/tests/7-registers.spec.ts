/** The register work: a quick purchase, correcting entries, and the register files. */
import { readFile } from 'node:fs/promises';
import { api, expect, stateFor, test } from '../helpers.ts';

test.describe('accounts', () => {
  test.use({ storageState: stateFor('yaw') });

  test('records a purchase with its payment, then corrects both', async ({ page }) => {
    await page.goto('/app/purchase');
    await page.selectOption('select[name=supplierId]', { label: 'Ernest Chemists Ltd' });
    await page.fill('input[name=amount]', '750.00');
    await page.getByRole('radio', { name: 'Cash' }).click();
    // The payment follows the amount until someone types over it.
    await expect(page.locator('input[name="payment.amount"]')).toHaveValue('750.00');
    await page.getByRole('button', { name: 'Save and add another' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Saved Ernest Chemists Ltd' })).toContainText('750.00');
    await expect(page.locator('input[name=amount]')).toHaveValue('');
    await page.getByRole('link', { name: 'Open it' }).click();
    await page.waitForURL(/\/app\/registers\/[0-9a-f-]{36}$/);

    await page.getByRole('link', { name: 'Edit' }).click();
    await page.fill('input[name="lines.0.unitCost"]', '780.00');
    await expect(page.locator('input[name="payments.0.amount"]')).toHaveValue('780.00');
    await page.getByRole('radio', { name: 'Cheque' }).click();
    await page.getByRole('button', { name: 'Save changes' }).click();
    await expect(page.getByText('Choose the bank')).toBeVisible();
    await page.selectOption('select[name="payments.0.bankId"]', { index: 1 });
    await page.fill('input[name="payments.0.chequeNo"]', '770155');
    await page.getByRole('button', { name: 'Save changes' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Changes saved' })).toBeVisible();
    await expect(page.getByRole('cell', { name: '770155' })).toBeVisible();

    await page.goto('/app/registers');
    await page.getByPlaceholder(/Search supplier/).fill('770155');
    await expect(page.locator('tbody tr')).toHaveCount(1);
    const row = page.locator('tbody tr').first();
    for (const text of ['Ernest Chemists Ltd', '780.00', 'Cheque', '770155', 'Pending', 'Yaw Mensah']) await expect(row).toContainText(text);
  });

  test('downloads the registers as PDF and Excel', async ({ page }) => {
    await page.goto('/app/registers');
    for (const [name, ext, magic] of [['PDF', 'pdf', '%PDF'], ['Excel', 'xlsx', 'PK']] as const) {
      const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: `Export registers as ${name}` }).click()]);
      expect(file.suggestedFilename()).toMatch(new RegExp(`^purchase-register-\\d{4}-\\d{2}-\\d{2}\\.${ext}$`));
      expect((await readFile((await file.path())!)).subarray(0, magic.length).toString()).toBe(magic);
    }
  });
});

test.describe('storekeeper', () => {
  test.use({ storageState: stateFor('efua') });

  test('corrects a received quantity and the stock follows', async ({ page }) => {
    await page.goto('/app');
    const list = await api(page, 'GET', '/invoices?q=EC-200');
    await page.goto(`/app/registers/${list.json.data[0].id}/edit`);
    const before = (await api(page, 'GET', '/products?q=Amoxicillin')).json.data[0].onHand as number;
    await expect(page.locator('input[name="lines.0.batchNo"]')).toHaveValue('AMX-2');
    await expect(page.locator('select[name="lines.0.productId"]')).not.toHaveValue('');
    await page.fill('input[name="lines.0.qty"]', '260');
    await page.getByRole('button', { name: 'Save changes' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Changes saved' })).toBeVisible();
    await expect(page.getByText('GH₵ 104.00').first()).toBeVisible();
    expect((await api(page, 'GET', '/products?q=Amoxicillin')).json.data[0].onHand).toBe(before + 10);
  });
});

test.describe('administrator', () => {
  test.use({ storageState: stateFor('ama') });

  test('sees the old and new values in the audit log', async ({ page }) => {
    await page.goto('/app/audit?action=update');
    await page.getByRole('button', { name: /^Changed Yaw Mensah · Invoice/ }).first().click();
    const total = page.getByRole('row').filter({ hasText: /^Total/ });
    await expect(total).toContainText('750.00');
    await expect(total).toContainText('780.00');
  });
});
