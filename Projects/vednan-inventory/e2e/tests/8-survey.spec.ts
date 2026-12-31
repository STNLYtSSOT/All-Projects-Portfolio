/** What the client asked for in the survey: administrators approve, deleting can be undone, stock at two places, two supplier lists. */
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

  test('deletes and restores a payment without leaving Payments & cheques', async ({ page }) => {
    await page.goto('/app');
    const sup = (await api(page, 'GET', '/suppliers?kind=general')).json.data[0];
    const inv = await api(page, 'POST', '/invoices', { register: 'general', supplierId: sup.id, invoiceNo: 'AOW-1', invoiceDate: day(0), lines: [{ description: 'Printer paper', qty: 2, unitCost: '45.00' }], payments: [{ amount: '40.00', method: 'momo', paidOn: day(0), momoRef: 'MM-DEL' }] });
    expect(inv.status).toBe(201);
    await page.goto('/app/payments?view=all&q=MM-DEL');
    const row = page.getByRole('row').filter({ hasText: 'MM-DEL' });
    const popUp = page.getByRole('dialog', { name: 'Payment details' });
    await row.click();
    await expect(popUp).toContainText('Still to pay');
    await expect(popUp.getByRole('link', { name: 'Open in Registers' })).toHaveAttribute('href', `/app/registers/${inv.json.id}`);
    // Click the blurred page: back on the same list.
    await page.mouse.click(4, 300);
    await expect(popUp).toBeHidden();
    await expect(page).toHaveURL(/\/app\/payments\?view=all&q=MM-DEL$/);

    // Edit in place, and be asked before losing a change.
    await row.click();
    await popUp.getByRole('button', { name: 'Edit' }).click();
    const edit = page.getByRole('dialog', { name: 'Edit payment' });
    await edit.getByLabel('Amount (GH₵)').fill('95');
    await page.mouse.click(4, 300);
    await page.getByRole('dialog', { name: 'Discard your changes?' }).getByRole('button', { name: 'Keep editing' }).click();
    await edit.getByRole('button', { name: 'Save changes' }).click();
    await expect(edit.getByRole('alert')).toContainText('more than the total');
    await edit.getByLabel('Amount (GH₵)').fill('50');
    await edit.getByRole('button', { name: 'Save changes' }).click();
    await expect(popUp).toContainText('Changes saved.');
    await expect(popUp).toContainText('GH₵ 40.00');

    // Delete needs a reason, and can be undone.
    await popUp.getByRole('button', { name: 'Delete payment' }).click();
    const ask = page.getByRole('dialog', { name: 'Delete this payment?' });
    await expect(ask).toContainText('MoMo payment of GH₵ 50.00');
    await expect(ask.getByRole('button', { name: 'Delete' })).toBeDisabled();
    await ask.getByLabel('Reason').fill('Entered twice');
    await ask.getByRole('button', { name: 'Delete' }).click();
    await expect(popUp).toBeHidden();
    await expect(row).toHaveCount(0);
    expect((await api(page, 'GET', `/invoices/${inv.json.id}`)).json.balance).toBe('90.00');
    await page.getByRole('button', { name: 'Undo' }).click();
    await expect(page.getByText('Payment restored')).toBeVisible();
    await expect(row).toHaveCount(1);

    // Later, from the Deleted filter.
    await row.getByRole('button', { name: 'Payment actions' }).click();
    await page.getByRole('button', { name: 'Delete payment' }).click();
    await ask.getByLabel('Reason').fill('Wrong supplier');
    await ask.getByRole('button', { name: 'Delete' }).click();
    await expect(row).toHaveCount(0);
    await page.getByRole('radio', { name: 'Deleted' }).click();
    await expect(row).toContainText('Wrong supplier');
    await row.getByRole('button', { name: /^Restore/ }).click();
    await expect(row).toHaveCount(0);
    await page.getByRole('radio', { name: 'All' }).click();
    await expect(row).toContainText('50.00');
  });

  test('lists what is still to pay under Unpaid, and pays it there', async ({ page }) => {
    await page.goto('/app');
    const sup = (await api(page, 'GET', '/suppliers?kind=general')).json.data[0];
    const inv = await api(page, 'POST', '/invoices', { register: 'general', supplierId: sup.id, invoiceNo: 'OWE-1', invoiceDate: day(0), lines: [{ description: 'Mop heads', qty: 1, unitCost: '80.00' }] });
    expect(inv.status).toBe(201);
    await page.goto('/app/payments');
    await page.getByRole('radio', { name: 'Unpaid' }).click();
    const row = page.getByRole('row').filter({ hasText: 'OWE-1' });
    await expect(row).toContainText('Unpaid');
    const dialog = page.getByRole('dialog', { name: 'Record a payment' });
    const pay = async (amount?: string) => {
      await row.getByRole('button', { name: 'Record payment' }).click();
      await dialog.getByRole('radio', { name: 'Cash' }).click();
      if (amount) await dialog.getByLabel('Amount (GH₵)').fill(amount);
      await dialog.getByRole('button', { name: 'Record payment' }).click();
      await expect(dialog).toBeHidden();
    };
    await pay('30');
    await expect(row).toContainText('Part paid');
    await expect(row).toContainText('GH₵ 30.00 of GH₵ 80.00 paid');
    await pay();
    await expect(row).toHaveCount(0);
    expect((await api(page, 'GET', `/invoices/${inv.json.id}`)).json.balance).toBe('0.00');
    // The same list from All payments.
    await page.getByRole('tab', { name: 'All payments' }).click();
    await page.getByRole('radio', { name: 'Unpaid' }).click();
    await expect(page.getByRole('columnheader', { name: 'Still to pay' })).toBeVisible();
  });

  test('editing a cheque keeps its bank', async ({ page }) => {
    await page.goto('/app');
    const sup = (await api(page, 'GET', '/suppliers?kind=general')).json.data[0];
    const bank = (await api(page, 'GET', '/banks')).json[0];
    const inv = await api(page, 'POST', '/invoices', { register: 'general', supplierId: sup.id, invoiceNo: 'AOW-2', invoiceDate: day(0), lines: [{ description: 'Toner', qty: 1, unitCost: '60.00' }], payments: [{ amount: '60.00', method: 'cheque', paidOn: day(0), bankId: bank.id, chequeNo: '880012' }] });
    expect(inv.status).toBe(201);
    await page.goto('/app/payments?q=880012');
    await page.getByRole('row').filter({ hasText: '880012' }).click();
    await page.getByRole('dialog', { name: 'Payment details' }).getByRole('button', { name: 'Edit' }).click();
    const edit = page.getByRole('dialog', { name: 'Edit payment' });
    await expect(edit.locator('select[name="payment.bankId"]')).toHaveValue(bank.id);
    await edit.getByLabel('Cheque number').fill('880013');
    await edit.getByRole('button', { name: 'Save changes' }).click();
    await expect(page.getByRole('dialog', { name: 'Payment details' })).toContainText('Changes saved.');
    expect((await api(page, 'GET', `/invoices/${inv.json.id}`)).json.payments[0]).toMatchObject({ bankId: bank.id, chequeNo: '880013', status: 'pending' });
    expect((await api(page, 'POST', `/invoices/${inv.json.id}/delete`, { reason: 'Test' })).status).toBe(200);
  });

  test('deletes a whole entry with its payment, and restores it', async ({ page }) => {
    await page.goto('/app/registers?register=general&q=AOW-1');
    const row = page.getByRole('row').filter({ hasText: 'AOW-1' });
    await row.click();
    await page.getByRole('button', { name: 'Delete', exact: true }).click();
    const ask = page.getByRole('dialog', { name: 'Delete this entry?' });
    await expect(ask).toContainText('MoMo payment of GH₵ 50.00');
    await ask.getByLabel('Reason').fill('Entered twice');
    await ask.getByRole('button', { name: 'Delete' }).click();
    await expect(page.getByText(/^Deleted .*Entered twice$/)).toBeVisible();

    await page.goto('/app/registers?register=general&q=AOW-1');
    await expect(page.getByText('Nothing matches')).toBeVisible();
    await page.getByLabel('Status').selectOption({ label: 'Deleted' });
    await row.click();
    await page.getByRole('button', { name: 'Restore' }).click();
    await expect(page.getByText('Restored with its payments.')).toBeVisible();
    await expect(page.getByText('Part paid').first()).toBeVisible();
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
