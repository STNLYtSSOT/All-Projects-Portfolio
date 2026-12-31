/** Administrator: everything, including staff, devices and the audit log. */
import { readFile } from 'node:fs/promises';
import { api, day, expect, navLinks, stateFor, test } from '../helpers.ts';

test.use({ storageState: stateFor('ama') });

test('sees every screen', async ({ page }) => {
  await page.goto('/app');
  expect(await navLinks(page)).toEqual(['Dashboard', 'Stock', 'Purchases', 'Stock Flow', 'Counts & adjustments', 'Registers', 'Payments & cheques', 'Suppliers', 'Reports', 'Audit log', 'Users & settings']);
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
  await page.goto('/app/purchases');
  await page.selectOption('select[name=supplierId]', { label: 'Ernest Chemists Ltd' });
  await page.fill('input[name=invoiceNo]', 'EC-200');
  const options = await page.locator('select[name="lines.0.productId"] option').allTextContents();
  await page.selectOption('select[name="lines.0.productId"]', { index: options.findIndex((t) => t.startsWith('Amoxicillin')) });
  await page.fill('input[name="lines.0.qty"]', '250');
  await expect(page.getByLabel(/Unit cost/)).toHaveCount(0);
  await page.fill('input[name="lines.0.lineTotal"]', '100.00');
  await page.fill('input[name="lines.0.batchNo"]', 'AMX-2');
  await page.fill('input[name="lines.0.expiryDate"]', day(400));
  // One line shows one total; the line totals come with a second line and go with it.
  const main = page.getByRole('main');
  await expect(main.getByText('Total amount')).toHaveCount(1);
  await page.getByRole('button', { name: 'Add another line' }).click();
  for (const label of ['Line 1 total (GH₵)', 'Line 2 total (GH₵)', 'Total amount']) await expect(main.getByText(label, { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Remove line 2' }).click();
  await expect(main.getByText('Line 1 total')).toHaveCount(0);
  // It will not save until someone says how it was paid.
  await page.getByRole('button', { name: /Save and receive/ }).click();
  await expect(page.getByText('Choose how it was paid, or Not paid yet')).toBeVisible();
  await page.getByRole('radio', { name: 'Not paid yet' }).click();
  await page.getByRole('button', { name: /Save and receive/ }).click();
  await page.waitForURL(/\/app\/registers\/[0-9a-f-]{36}/);
  await expect(page.getByText('No payments yet.')).toBeVisible();
  await expect(page.getByText('EC-200').first()).toBeVisible();
  await expect(page.getByRole('columnheader', { name: 'Unit cost' })).toHaveCount(0);
  await expect(page.getByText('GH₵ 100.00').first()).toBeVisible();

  await page.goto('/app/stock?view=all');
  await expect(page.getByRole('dialog').getByRole('row').filter({ hasText: 'Amoxicillin' })).toContainText('400');
});

test('pays a service with a post-dated cheque, by its total alone', async ({ page }) => {
  await page.goto('/app/purchases?register=service');
  for (const gone of ['lines.0.qty', 'supplierId']) await expect(page.locator(`[name="${gone}"]`)).toHaveCount(0);
  await page.getByLabel('Description / Service type').fill('Generator repair');
  await page.getByRole('button', { name: 'Add another line' }).click();
  await page.getByRole('button', { name: 'Remove line 2' }).click();
  await page.getByLabel('Total amount (GH₵)').fill('320.00');
  await page.getByRole('radio', { name: 'Cheque' }).click();
  await page.selectOption('select[name="payment.bankId"]', { index: 1 });
  await page.fill('input[name="payment.chequeNo"]', '880231');
  await page.getByLabel('Post-dated cheque').check();
  await page.fill('input[name="payment.chequeDate"]', day(0));
  await page.getByRole('button', { name: 'Save to register' }).click();
  await expect(page.getByText('A post-dated cheque is dated after the invoice')).toBeVisible();
  await page.fill('input[name="payment.chequeDate"]', day(20));
  await page.getByRole('button', { name: 'Save to register' }).click();
  await page.waitForURL(/\/app\/registers\/[0-9a-f-]{36}/);
  await expect(page.getByRole('columnheader', { name: 'Unit cost' })).toHaveCount(0);
  const { data } = (await api(page, 'GET', '/cheques?status=pending')).json;
  const cheque = data.find((c: { chequeNo: string }) => c.chequeNo === '880231');
  expect(cheque).toMatchObject({ amount: '320.00', paidOn: day(0), chequeDate: day(20) });
  // The bank cannot clear it before its date.
  expect((await api(page, 'POST', `/payments/${cheque.id}/clear`, { clearedOn: day(0) })).status).toBe(400);
  await page.goto('/app/payments');
  await expect(page.getByRole('row').filter({ hasText: '880231' })).toContainText('Post-dated');
  // The same service again asks first; a different one on the same day does not need to.
  await page.goto('/app/purchases?register=service');
  await page.fill('input[name="lines.0.description"]', 'generator  repair');
  await page.getByLabel('Total amount (GH₵)').fill('320');
  await page.getByRole('radio', { name: 'Not paid yet' }).click();
  await page.getByRole('button', { name: 'Save to register' }).click();
  const same = page.getByRole('dialog', { name: 'Already saved?' });
  await expect(same).toContainText('Generator repair, GH₵ 320.00');
  await same.getByRole('button', { name: 'Go back' }).click();
  await page.goto('/app/registers?register=service');
  await expect(page.getByRole('columnheader', { name: 'Description / Service type' })).toBeVisible();
  await expect(page.getByRole('columnheader', { name: 'Paid to' })).toHaveCount(0);
  await page.goto('/app/suppliers');
  await expect(page.getByRole('tab')).toHaveText(['Medication suppliers', 'General suppliers']);
});

test('records medication as an amount only, and warns about saving it twice', async ({ page }) => {
  // The old Receive stock address still works.
  await page.goto('/app/receive');
  await expect(page).toHaveURL(/\/app\/purchases$/);
  await expect(page.getByRole('radio', { name: 'Add to stock' })).toBeChecked();
  await page.fill('input[name="lines.0.batchNo"]', 'KEEP-1');
  await page.getByRole('radio', { name: 'Amount only' }).click();
  await expect(page.getByText('This won’t change your stock.')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Receiving' })).toHaveCount(0);
  // Everything is in the one Invoice box.
  for (const gone of ['Items', 'Payment']) await expect(page.getByRole('main').getByRole('heading', { name: gone, exact: true })).toHaveCount(0);
  await expect(page.locator('input[name="lines.0.batchNo"]')).toHaveCount(0);
  // What was typed is still there on the way back.
  await page.getByRole('radio', { name: 'Add to stock' }).click();
  await expect(page.locator('input[name="lines.0.batchNo"]')).toHaveValue('KEEP-1');

  const record = async () => {
    await page.goto('/app/purchase');
    await expect(page.getByRole('radio', { name: 'Amount only' })).toBeChecked();
    await page.selectOption('select[name=supplierId]', { label: 'Ernest Chemists Ltd' });
    await page.getByRole('radio', { name: 'Cash' }).click();
    await page.getByRole('button', { name: 'Save to register' }).click();
    await expect(page.getByRole('alert')).toBeVisible();
    await page.fill('input[name=amount]', '61.30');
    await page.getByRole('button', { name: 'Save to register' }).click();
  };
  await record();
  await page.waitForURL(/\/app\/registers\/[0-9a-f-]{36}/);
  await record();
  const warning = page.getByRole('dialog', { name: 'Already saved?' });
  await expect(warning).toContainText('GH₵ 61.30');
  await warning.getByRole('button', { name: 'Go back' }).click();
  await expect(page.locator('input[name=amount]')).toHaveValue('61.30');
  const count = async () => (await api(page, 'GET', `/invoices?from=${day(0)}&to=${day(0)}&limit=100`)).json.data.filter((i: { total: string }) => i.total === '61.30').length;
  expect(await count()).toBe(1);
  await page.getByRole('button', { name: 'Save to register' }).click();
  await warning.getByRole('button', { name: 'Save anyway' }).click();
  await page.waitForURL(/\/app\/registers\/[0-9a-f-]{36}/);
  expect(await count()).toBe(2);

  // Save and add another asks the same question, then starts a blank one on the same day.
  await page.goto('/app/purchase');
  await page.selectOption('select[name=supplierId]', { label: 'Ernest Chemists Ltd' });
  await page.fill('input[name=invoiceDate]', day(-1));
  await page.fill('input[name=amount]', '61.30');
  await page.getByRole('radio', { name: 'Cash' }).click();
  await page.getByRole('button', { name: 'Save and add another' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Saved Ernest Chemists Ltd' })).toContainText('61.30');
  await expect(page.locator('input[name=amount]')).toHaveValue('');
  await expect(page.locator('select[name=supplierId]')).toHaveValue('');
  await expect(page.locator('input[name=invoiceDate]')).toHaveValue(day(-1));
  await expect(page.getByRole('radio', { name: 'Amount only' })).toBeChecked();
  await expect(page.getByRole('radio', { name: 'Cash' })).not.toBeChecked();
  await page.selectOption('select[name=supplierId]', { label: 'Ernest Chemists Ltd' });
  await page.fill('input[name=amount]', '61.30');
  await page.getByRole('radio', { name: 'Not paid yet' }).click();
  await page.getByRole('button', { name: 'Save and add another' }).click();
  await warning.getByRole('button', { name: 'Save anyway' }).click();
  await expect(warning).toHaveCount(0);
  await expect(page.locator('input[name=amount]')).toHaveValue('');
});

test('saves one entry after another on every form', async ({ page }) => {
  const again = page.getByRole('button', { name: 'Save and add another' });
  const saved = page.getByRole('status').filter({ hasText: 'Saved' });

  // In the pop-up on a register, which stays open. No supplier, so the item names it.
  await page.goto('/app/registers?register=general');
  await page.getByRole('button', { name: 'New entry' }).first().click();
  const popUp = page.getByRole('dialog', { name: 'New entry' });
  for (const [item, cost] of [['Mops', '47.10'], ['Buckets', '48.20']] as const) {
    await popUp.locator('[name="lines.0.description"]').fill(item);
    await popUp.getByLabel('Unit cost (GH₵)').fill(cost);
    await popUp.getByRole('radio', { name: 'Cash' }).click();
    await again.click();
    await expect(saved).toContainText(`Saved ${item}, GH₵ ${cost}`);
    await expect(popUp.locator('[name="lines.0.description"]')).toHaveValue('');
    await expect(popUp.getByLabel('Unit cost (GH₵)')).toHaveValue('');
    await expect(popUp.getByRole('radio', { name: 'Cash' })).not.toBeChecked();
  }

  await page.goto('/app/purchases?register=service');
  await page.fill('input[name=invoiceDate]', day(-1));
  await page.getByLabel('Description / Service type').fill('Window cleaning');
  await page.getByLabel('Total amount (GH₵)').fill('58.20');
  await page.getByRole('radio', { name: 'Not paid yet' }).click();
  await again.click();
  await expect(saved).toContainText('Saved Window cleaning, GH₵ 58.20');
  await expect(page.getByRole('radio', { name: 'Services & allowances' })).toBeChecked();
  await expect(page.getByLabel('Description / Service type')).toHaveValue('');
  await expect(page.locator('input[name=invoiceDate]')).toHaveValue(day(-1));

  // Medication for stock stays on Add to stock, and still waiting if that was chosen.
  await page.goto('/app/purchases');
  await page.selectOption('select[name=supplierId]', { label: 'Ernest Chemists Ltd' });
  await page.selectOption('select[name="lines.0.productId"]', { index: 1 });
  await page.fill('input[name="lines.0.qty"]', '5');
  await page.fill('input[name="lines.0.lineTotal"]', '12.40');
  await page.fill('input[name="lines.0.batchNo"]', 'AGAIN-1');
  await page.fill('input[name="lines.0.expiryDate"]', day(400));
  await page.getByRole('radio', { name: 'Not paid yet' }).click();
  await page.locator('input[name=receiveNow]').uncheck();
  await again.click();
  await expect(saved).toContainText('Saved Ernest Chemists Ltd, GH₵ 12.40');
  await expect(page.getByRole('radio', { name: 'Add to stock' })).toBeChecked();
  await expect(page.locator('input[name="lines.0.batchNo"]')).toHaveValue('');
  await expect(page.locator('input[name=receiveNow]')).not.toBeChecked();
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

test('reports on dates chosen from the calendar button', async ({ page }) => {
  await page.goto('/app/reports?report=supplier-summary');
  await expect(page.getByRole('radio', { name: 'Custom' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Choose dates' }).click();
  const popUp = page.getByRole('dialog', { name: 'Choose dates' });
  const show = popUp.getByRole('button', { name: 'Show report' });

  // Typed, and an end before the start is not accepted.
  await popUp.getByLabel('From').fill('2025-03-10');
  await popUp.getByLabel('To', { exact: true }).fill('2025-03-02');
  await expect(popUp.getByRole('alert')).toHaveText('This is before the From date.');
  await expect(show).toBeDisabled();

  // Picked on the calendar, last day first.
  await expect(popUp.getByText('March 2025')).toBeVisible();
  await popUp.getByRole('button', { name: 'Next month' }).click();
  await popUp.getByRole('button', { name: '20 Apr 2025', exact: true }).click();
  await expect(show).toBeDisabled();
  await popUp.getByRole('button', { name: 'Previous month' }).click();
  await popUp.getByRole('button', { name: '5 Mar 2025', exact: true }).click();
  await expect(popUp.getByLabel('From')).toHaveValue('2025-03-05');
  await expect(popUp.getByLabel('To', { exact: true })).toHaveValue('2025-04-20');
  await show.click();
  await expect(popUp).toBeHidden();
  await expect(page.getByRole('button', { name: 'Change dates: 5 Mar 2025 to 20 Apr 2025' })).toBeVisible();
  await expect(page.getByText('Nothing in this period.')).toBeVisible();

  // Another period replaces it.
  await page.getByRole('radio', { name: 'This year' }).click();
  await expect(page.getByRole('button', { name: 'Choose dates' })).toBeVisible();
  await expect(page).toHaveURL(/reports\?report=supplier-summary$/);
});

test('finds the work in the audit log', async ({ page }) => {
  await page.goto('/app/audit');
  await expect(page.getByRole('button', { name: /^Ama Owusu received the GH₵ [\d,.]+ purchase from .+ into stock/ }).first()).toBeVisible();
  await page.getByRole('button', { name: /^Ama Owusu downloaded the Supplier summary report as PDF/ }).first().click();
  const popUp = page.getByRole('dialog', { name: 'What happened' });
  await expect(popUp).toContainText('Dates covered');
  await expect(popUp).toContainText('Network address');
  await page.mouse.click(4, 300);
  await expect(popUp).toBeHidden();
});

test('adds a staff member, resets their password, and removes and gives back their access', async ({ page, browser }) => {
  await page.goto('/app/settings');
  await expect(page.getByRole('tab', { name: 'Devices' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Add staff' }).click();
  const add = page.getByRole('dialog', { name: 'Add a staff member' });
  await expect(add.getByRole('radio')).toHaveCount(0);
  await add.getByLabel('Full name').fill('Esi Addo');
  await add.getByLabel('Username').fill('esi');
  await add.getByLabel('Email').fill('esi@example.com');
  await add.getByLabel('First password').fill('short');
  await add.getByRole('button', { name: 'Add staff' }).click();
  await expect(add.getByText('At least 12 characters', { exact: true })).toBeVisible();
  await add.getByLabel('First password').fill('first words to use');
  await add.getByRole('button', { name: 'Add staff' }).click();
  await expect(add).toBeHidden();

  // Reset it, then sign in as them: they must choose their own.
  const row = page.getByRole('row').filter({ hasText: 'Esi Addo' });
  const edit = page.getByRole('dialog', { name: 'Edit Esi Addo' });
  await row.getByRole('button', { name: 'Edit' }).click();
  await edit.getByRole('button', { name: 'Reset password' }).click();
  const reset = page.getByRole('dialog', { name: 'Reset Esi Addo’s password' });
  await reset.getByLabel('New password').fill('second words to use');
  await reset.getByRole('button', { name: 'Reset password' }).click();
  await page.getByRole('dialog', { name: 'Password reset' }).getByRole('button', { name: 'Done' }).click();
  const esi = await (await browser.newContext({ storageState: { cookies: [], origins: [] } })).newPage();
  const signIn = async (password: string) => {
    await esi.goto('/sign-in');
    await esi.getByRole('tab', { name: /Password/ }).click();
    await esi.fill('#username', 'esi');
    await esi.fill('#password', password);
    await esi.getByRole('button', { name: /^Sign in/ }).click();
  };
  await signIn('second words to use');
  await esi.getByLabel('Old password').fill('second words to use');
  await esi.getByLabel(/^New password/).fill('my very own words');
  await esi.getByLabel('Confirm new password').fill('my very own words');
  await esi.getByRole('button', { name: 'Save and continue' }).click();
  await expect(esi.getByRole('heading', { name: 'Turn on two-step sign-in' })).toBeVisible();

  // Remove access needs a reason and works straight away.
  await edit.getByRole('button', { name: 'Remove access' }).click();
  const remove = page.getByRole('dialog', { name: 'Remove Esi Addo’s access?' });
  await expect(remove.getByRole('button', { name: 'Remove access' })).toBeDisabled();
  await remove.getByLabel('Reason').fill('Left the clinic');
  await remove.getByRole('button', { name: 'Remove access' }).click();
  await expect(edit).toBeHidden();
  await expect(row).toContainText('No access');
  await signIn('my very own words');
  await expect(esi.getByText('Your access has been removed. Ask an administrator.')).toBeVisible();
  await row.getByRole('button', { name: 'Edit' }).click();
  await edit.getByRole('button', { name: 'Give access back' }).click();
  await expect(row).not.toContainText('No access');

  await page.goto('/app/audit');
  await page.getByRole('button', { name: /^Ama Owusu removed Esi Addo’s access/ }).click();
  await expect(page.getByRole('dialog', { name: 'What happened' })).toContainText('Left the clinic');
});

test('chooses what the dashboard calls them, and nothing else changes', async ({ page }) => {
  const greet = async (words: string) => {
    await page.goto('/app/settings');
    await page.getByRole('row').filter({ hasText: 'Ama Owusu' }).getByRole('button', { name: 'Edit' }).click();
    const edit = page.getByRole('dialog', { name: 'Edit Ama Owusu' });
    await edit.getByLabel('Dashboard greeting').fill(words);
    await edit.getByRole('button', { name: 'Save' }).click();
    await expect(edit).toBeHidden();
    await expect(page.getByRole('row').filter({ hasText: 'Ama Owusu' })).toBeVisible();
    await page.getByRole('link', { name: 'Dashboard' }).first().click();
  };
  await greet('NY');
  await expect(page.getByRole('heading', { name: /^Good (morning|afternoon|evening), NY$/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /Ama Owusu/ }).first()).toBeVisible();
  await page.goto('/app/audit');
  await page.getByRole('button', { name: /^Ama Owusu .*their own account/ }).first().click();
  await expect(page.getByRole('dialog', { name: 'What happened' })).toContainText('Dashboard greeting');
  await greet('');
  await expect(page.getByRole('heading', { name: /^Good (morning|afternoon|evening), Ama$/ })).toBeVisible();
});

test('changes their own password with the old one, and cannot remove their own access', async ({ page }) => {
  await page.goto('/app/settings');
  await page.getByRole('row').filter({ hasText: 'Ama Owusu' }).getByRole('button', { name: 'Edit' }).click();
  const edit = page.getByRole('dialog', { name: 'Edit Ama Owusu' });
  await expect(edit.getByRole('button', { name: 'Remove access' })).toHaveCount(0);
  await edit.getByRole('button', { name: 'Change password' }).click();
  const change = page.getByRole('dialog', { name: 'Change your password' });
  await change.getByLabel('Old password').fill('not my password');
  await change.getByLabel(/^New password/).fill('some other words');
  await change.getByLabel('Confirm new password').fill('some other word');
  await change.getByRole('button', { name: 'Change password' }).click();
  await expect(change.getByText('The two new passwords do not match')).toBeVisible();
  await change.getByLabel('Confirm new password').fill('some other words');
  await change.getByRole('button', { name: 'Change password' }).click();
  await expect(change.getByText('This is not your old password')).toBeVisible();
});
