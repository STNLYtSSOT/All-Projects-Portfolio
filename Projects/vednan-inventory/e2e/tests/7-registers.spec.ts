/** The register work: a quick purchase, correcting entries, and the register files. */
import { readFile } from 'node:fs/promises';
import { api, expect, stateFor, test } from '../helpers.ts';

test.describe('accounts', () => {
  test.use({ storageState: stateFor('yaw') });

  test('records a purchase with its payment, then corrects both', async ({ page }) => {
    await page.goto('/app/purchases');
    await page.selectOption('select[name=supplierId]', { label: 'Ernest Chemists Ltd' });
    await page.fill('input[name=amount]', '750.00');
    await page.getByRole('radio', { name: 'Cash' }).click();
    await page.getByRole('button', { name: 'Save to register' }).click();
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

  test('saves a general item without a supplier', async ({ page }) => {
    await page.goto('/app/registers?register=general');
    const popUp = page.getByRole('dialog', { name: 'New entry' });
    await page.getByRole('button', { name: 'New entry' }).click();
    await expect(popUp.getByLabel('Supplier (optional)')).toHaveValue('');
    await popUp.locator('input[name="lines.0.description"]').fill('Electricity');
    await popUp.locator('input[name="lines.0.unitCost"]').fill('2500.00');
    await popUp.getByRole('radio', { name: 'Cash' }).click();
    await popUp.getByRole('button', { name: 'Save to register' }).click();
    await expect(popUp).toBeHidden();
    await expect(page.getByRole('status').filter({ hasText: 'Saved Electricity' })).toContainText('2,500.00');
    const row = page.locator('tbody tr').filter({ hasText: 'Electricity' });
    await expect(row).toContainText('No supplier');
    await row.click();
    await page.getByRole('link', { name: 'Edit' }).click();
    await page.fill('input[name=notes]', 'December bill');
    await page.getByRole('button', { name: 'Save changes' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Changes saved' })).toBeVisible();
  });

  test('adds an entry in a pop-up over the register', async ({ page }) => {
    await page.goto('/app/registers?register=general');
    const popUp = page.getByRole('dialog', { name: 'New entry' });
    const ask = page.getByRole('dialog', { name: 'Discard this entry?' });
    await page.getByRole('button', { name: 'New entry' }).click();
    await expect(popUp).toBeVisible();
    // It is already on this register, so there is no type to choose.
    await expect(popUp.getByRole('radiogroup', { name: 'Type' })).toHaveCount(0);
    // Nothing typed: it just closes.
    await page.keyboard.press('Escape');
    await expect(popUp).toBeHidden();

    await page.getByRole('button', { name: 'New entry' }).click();
    await popUp.locator('input[name="lines.0.description"]').fill('Printer paper');
    await popUp.locator('input[name="lines.0.unitCost"]').fill('47.10');
    // Esc (twice, which browsers let through), the blurred page and the cross all ask first.
    await page.keyboard.press('Escape');
    await expect(ask).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(ask).toBeHidden();
    await expect(popUp).toBeVisible();
    await page.mouse.click(4, 300);
    await ask.getByRole('button', { name: 'Keep editing' }).click();
    await expect(popUp.locator('input[name="lines.0.description"]')).toHaveValue('Printer paper');
    await popUp.locator('select[name=supplierId]').selectOption({ label: 'Accra Office World' });
    await popUp.getByRole('radio', { name: 'Not paid yet' }).click();
    await expect(popUp.getByRole('radio', { name: 'Part payment' })).toHaveCount(0);
    await popUp.getByRole('radio', { name: 'MoMo' }).click();
    await expect(popUp.getByRole('radio', { name: 'Full payment' })).toBeChecked();
    await popUp.getByRole('radio', { name: 'Part payment' }).click();
    // The MoMo reference is optional, so it is left empty here.
    await expect(popUp.locator('input[name="payment.momoRef"]')).toHaveValue('');
    await popUp.getByLabel('Amount paid now (GH₵)').fill('47.10');
    await popUp.getByRole('button', { name: 'Save to register' }).click();
    await expect(popUp.getByText('This is not less than the total.')).toBeVisible();
    await popUp.getByLabel('Amount paid now (GH₵)').fill('17.10');
    await expect(popUp.getByText('Still to pay: GH₵ 30.00')).toBeVisible();
    await popUp.getByRole('button', { name: 'Save to register' }).click();
    await expect(popUp).toBeHidden();
    await expect(page).toHaveURL(/\/app\/registers\?register=general$/);
    await expect(page.getByRole('status').filter({ hasText: 'Saved Accra Office World' })).toContainText('47.10');
    await expect(page.locator('tbody tr').filter({ hasText: 'Printer paper' })).toHaveCount(1);
    await expect(page.locator('tbody tr').filter({ hasText: 'Printer paper' })).toContainText('GH₵ 30.00 to pay');
    await expect(page.locator('tbody tr').filter({ hasText: 'Printer paper' })).toContainText('Part paid');

    await page.getByRole('button', { name: 'New entry' }).click();
    await expect(popUp.locator('input[name="lines.0.description"]')).toHaveValue('');
    await popUp.locator('input[name="lines.0.description"]').fill('Mistake');
    await popUp.getByRole('button', { name: 'Close', exact: true }).first().click();
    await ask.getByRole('button', { name: 'Discard' }).click();
    await expect(popUp).toBeHidden();
  });

  test('takes a general item by its total or its unit cost', async ({ page }) => {
    await page.goto('/app/registers?register=general');
    const popUp = page.getByRole('dialog', { name: 'New entry' });
    await page.getByRole('button', { name: 'New entry' }).click();
    await popUp.locator('select[name=supplierId]').selectOption({ label: 'Accra Office World' });
    await popUp.locator('input[name="lines.0.description"]').fill('Gloves by the box');
    const qty = popUp.locator('input[name="lines.0.qty"]');
    const unit = popUp.locator('input[name="lines.0.unitCost"]');
    const total = popUp.locator('input[name="lines.0.lineTotal"]');
    await qty.fill('12');
    await unit.pressSequentially('2.50');
    await expect(total).toHaveValue('30.00');
    await total.fill('');
    await total.pressSequentially('100');
    await expect(unit).toHaveValue('8.33');
    await qty.fill('6');
    await expect(unit).toHaveValue('16.67');
    await expect(total).toHaveValue('100');
    await popUp.getByRole('radio', { name: 'Cash' }).click();
    await popUp.getByRole('button', { name: 'Save to register' }).click();
    await expect(popUp).toBeHidden();

    // Saved exactly, and it opens again the way it was entered.
    await page.getByRole('status').getByRole('link', { name: 'Open it' }).click();
    await expect(page.locator('tfoot')).toContainText('100.00');
    await page.goto(`${page.url()}/edit`);
    await expect(page.locator('input[name="lines.0.lineTotal"]')).toHaveValue('100.00');
    await page.locator('input[name="lines.0.unitCost"]').fill('17');
    await expect(page.locator('input[name="lines.0.lineTotal"]')).toHaveValue('102.00');
    await page.getByRole('button', { name: 'Save changes' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Changes saved' })).toBeVisible();
    await expect(page.locator('tfoot')).toContainText('102.00');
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
    // The total is what the invoice says, so a corrected quantity leaves it alone.
    await expect(page.getByText('GH₵ 100.00').first()).toBeVisible();
    expect((await api(page, 'GET', '/products?q=Amoxicillin')).json.data[0].onHand).toBe(before + 10);
  });
});

test.describe('administrator', () => {
  test.use({ storageState: stateFor('ama') });

  test('sees the old and new values in the audit log', async ({ page }) => {
    await page.goto('/app/audit?action=update');
    await page.getByRole('button', { name: /^Yaw Mensah changed the GH₵ 780.00 purchase from/ }).first().click();
    const total = page.getByRole('dialog', { name: 'What happened' }).locator('dl > div').filter({ hasText: /^Total/ });
    await expect(total).toContainText('750.00');
    await expect(total).toContainText('780.00');
  });
});
