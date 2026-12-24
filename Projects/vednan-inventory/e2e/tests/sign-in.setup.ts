/**
 * Signs in every role once (real passwords, authenticator codes and PINs), approves the
 * PIN staff's browsers the way an administrator would, and sets up a small catalogue.
 */
import { expect, test as setup } from '@playwright/test';
import { api, day, signInWithPassword, signInWithPin, stateFor } from '../helpers.ts';

setup('every role signs in', async ({ browser }) => {
  const admin = await (await browser.newContext()).newPage();
  await signInWithPassword(admin, 'ama');
  await expect(admin.getByRole('heading', { name: /Good (morning|afternoon|evening), Ama/ })).toBeVisible();
  await admin.context().storageState({ path: stateFor('ama') });

  for (const username of ['adwoa', 'kwame']) {
    const page = await (await browser.newContext()).newPage();
    await signInWithPassword(page, username);
    await page.context().storageState({ path: stateFor(username) });
  }

  for (const username of ['efua', 'yaw', 'akosua']) {
    const page = await (await browser.newContext()).newPage();
    await signInWithPin(page, username);
    await expect(page.getByText('PIN sign-in is only allowed on approved devices')).toBeVisible();

    if (username === 'efua') {
      // The administrator approves it on the Devices screen.
      await admin.goto('/app/settings?tab=devices');
      const row = admin.getByRole('listitem').filter({ hasText: 'Efua Boateng' }).filter({ hasText: 'Waiting for approval' });
      await row.getByRole('button', { name: 'Approve' }).click();
      await expect(admin.getByRole('listitem').filter({ hasText: 'Efua Boateng' }).getByText('Approved')).toBeVisible();
    } else {
      const devices = await api(admin, 'GET', `/devices?q=${username}`);
      const waiting = devices.json.data.find((d: { approved: boolean }) => !d.approved);
      expect((await api(admin, 'POST', `/devices/${waiting.id}/approve`)).status).toBe(200);
    }
    await signInWithPin(page, username);
    await page.waitForURL('**/app');
    await page.context().storageState({ path: stateFor(username) });
  }

  // A small catalogue: two medicines in stock, one supplier and a cheque not yet cleared.
  const cat = await api(admin, 'POST', '/categories', { name: 'Analgesics', kind: 'medication' });
  const para = await api(admin, 'POST', '/products', { name: 'Paracetamol', strength: '500 mg', form: 'tablet', unit: 'tablet', categoryId: cat.json.id, reorderLevel: 100, reorderQty: 500 });
  const amox = await api(admin, 'POST', '/products', { name: 'Amoxicillin', strength: '250 mg', form: 'capsule', unit: 'capsule', categoryId: cat.json.id, reorderLevel: 200, reorderQty: 400 });
  const sup = await api(admin, 'POST', '/suppliers', { name: 'Ernest Chemists Ltd', kind: 'medical' });
  const bank = await api(admin, 'POST', '/banks', { name: 'GCB Bank' });
  const store = (await api(admin, 'GET', '/locations')).json.find((l: { name: string }) => l.name === 'Main store');
  await api(admin, 'POST', '/locations', { name: 'Ward A', type: 'ward' });
  await api(admin, 'POST', '/locations', { name: 'Pharmacy counter', type: 'pharmacy' });
  await api(admin, 'POST', '/suppliers', { name: 'Accra Office World', kind: 'general' });
  const inv = await api(admin, 'POST', '/invoices', {
    register: 'medication',
    supplierId: sup.json.id,
    invoiceNo: 'EC-100',
    invoiceDate: day(-2),
    receiveIntoLocationId: store.id,
    lines: [
      { productId: para.json.id, description: 'Paracetamol 500 mg', qty: 600, unitCost: '0.10', batchNo: 'PCM-LATE', expiryDate: day(500) },
      { productId: para.json.id, description: 'Paracetamol 500 mg', qty: 100, unitCost: '0.10', batchNo: 'PCM-SOON', expiryDate: day(25) },
      { productId: amox.json.id, description: 'Amoxicillin 250 mg', qty: 150, unitCost: '0.40', batchNo: 'AMX-1', expiryDate: day(300) },
    ],
    payments: [{ method: 'cheque', amount: '60.00', paidOn: day(-2), bankId: bank.json.id, chequeNo: '004512' }],
  });
  expect(inv.status, JSON.stringify(inv.json)).toBe(201);
});
