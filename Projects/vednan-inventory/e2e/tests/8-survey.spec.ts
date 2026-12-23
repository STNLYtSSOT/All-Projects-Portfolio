/** What the client asked for in the survey: administrators approve, voids take two, stock at two places, two supplier lists. */
import { api, day, expect, stateFor, test } from '../helpers.ts';

test.describe('administrator', () => {
  test.use({ storageState: stateFor('ama') });

  test("approves the storekeeper's count", async ({ page }) => {
    await page.goto('/app');
    const before = (await api(page, 'GET', '/products?q=Amoxicillin')).json.data[0].onHand as number;
    await page.getByRole('link', { name: '1 stock count' }).click();
    await page.getByRole('row').filter({ hasText: 'Waiting for approval' }).getByRole('link').first().click();
    await page.getByRole('button', { name: 'Approve and post' }).click();
    await expect(page.getByText('Approved').first()).toBeVisible();
    expect((await api(page, 'GET', '/products?q=Amoxicillin')).json.data[0].onHand).toBe(before - 5);
  });

  test('a void waits for the second administrator', async ({ page, browser }) => {
    await page.goto('/app');
    const sup = (await api(page, 'GET', '/suppliers?kind=general')).json.data[0];
    const inv = await api(page, 'POST', '/invoices', { register: 'general', supplierId: sup.id, invoiceNo: 'AOW-1', invoiceDate: day(0), lines: [{ description: 'Printer paper', qty: 2, unitCost: '45.00' }], payments: [] });
    await page.goto(`/app/registers/${inv.json.id}`);
    await page.getByRole('button', { name: 'Void' }).click();
    await page.getByLabel('Reason').fill('Entered twice');
    await page.getByRole('button', { name: 'Send for approval' }).click();
    await expect(page.getByText('Waiting for approval: void this entry')).toBeVisible();
    await expect(page.getByText('Another administrator must decide')).toBeVisible();
    expect((await api(page, 'GET', `/invoices/${inv.json.id}`)).json.status).toBe('received');

    const second = await (await browser.newContext({ storageState: stateFor('adwoa') })).newPage();
    await second.goto('/app');
    await second.getByRole('link', { name: '1 void' }).click();
    const row = second.getByRole('listitem').filter({ hasText: 'AOW-1' });
    await expect(row).toContainText('asked by Ama Owusu');
    await row.getByRole('button', { name: 'Approve' }).click();
    await row.getByRole('button', { name: 'Yes, void it' }).click();
    await expect(second.getByText('Nothing waiting for approval')).toBeVisible();
    await second.context().close();

    await page.reload();
    await expect(page.getByText(/Voided .*Entered twice/)).toBeVisible();
  });

  test('keeps a separate minimum for the counter', async ({ page }) => {
    await page.goto('/app/stock?view=all');
    await page.getByRole('dialog', { name: 'All stock' }).getByRole('button', { name: 'Paracetamol' }).first().click();
    await page.getByRole('button', { name: 'Change the minimum at Pharmacy counter' }).click();
    await page.getByLabel('Warn at').fill('50');
    await page.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByText('Minimum 50')).toBeVisible();
    await page.goto('/app');
    await page.getByRole('button', { name: /^Alerts: / }).click();
    await expect(page.getByRole('listitem').filter({ hasText: 'at Pharmacy counter' })).toContainText('Paracetamol');
  });

  test('sees each supplier list on its own', async ({ page }) => {
    await page.goto('/app/suppliers');
    await expect(page.getByRole('row').filter({ hasText: 'Ernest Chemists Ltd' })).toBeVisible();
    await expect(page.getByText('Accra Office World')).toHaveCount(0);
    await page.getByRole('tab', { name: 'General suppliers' }).click();
    await expect(page.getByRole('row').filter({ hasText: 'Accra Office World' })).toBeVisible();
    await expect(page.getByText('Ernest Chemists Ltd')).toHaveCount(0);

    await page.goto('/app/purchases');
    const select = page.locator('select[name=supplierId]');
    await expect(select).toContainText('Ernest Chemists Ltd');
    await expect(select).not.toContainText('Accra Office World');
    await page.getByRole('radio', { name: 'General items' }).click();
    await expect(select).toContainText('Accra Office World');
    await expect(select).not.toContainText('Ernest Chemists Ltd');
  });
});

test.describe('storekeeper', () => {
  test.use({ storageState: stateFor('efua') });

  test('tops up the pharmacy counter from the alert', async ({ page }) => {
    await page.goto('/app');
    const before = (await api(page, 'GET', '/products?q=Paracetamol')).json.data[0].onHand as number;
    await page.goto('/app/stock');
    await page.getByRole('radio', { name: /^Top up from another place/ }).click();
    await page.getByRole('link', { name: /^Move Paracetamol.* to Pharmacy counter$/ }).click();
    await expect(page.getByRole('radio', { name: 'Move' })).toBeChecked();
    await expect(page.getByLabel('Product, line 1')).toContainText('Paracetamol');
    await page.getByLabel('Quantity, line 1').fill('80');
    await expect(page.getByText('1 product ready to move.')).toBeVisible();
    await page.getByRole('button', { name: 'Move stock' }).click();
    await expect(page.getByRole('status').first()).toContainText('Moved 80 units from Main store to Pharmacy counter.');

    const p = (await api(page, 'GET', '/products?q=Paracetamol')).json.data[0];
    expect(p.onHand).toBe(before);
    expect(p.byLocation.find((l: { locationName: string }) => l.locationName === 'Pharmacy counter').onHand).toBe(80);
    await page.goto('/app/stock?view=all');
    const rows = page.getByRole('dialog').locator('tbody tr');
    await page.getByLabel('Place').selectOption({ label: 'Pharmacy counter' });
    await expect(rows).toHaveCount(1);
    await expect(rows.first()).toContainText('80');
  });
});
