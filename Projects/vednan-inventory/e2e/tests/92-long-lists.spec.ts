/** Runs last, because it fills the clinic: drop-downs must hold every medicine and supplier, not the first hundred. */
import { api, day, expect, stateFor, test } from '../helpers.ts';

test.use({ storageState: stateFor('ama') });

test('offers the last medicine and supplier of a long list, in every form', async ({ page }) => {
  await page.goto('/app');
  const { json: cats } = await api<{ id: string; kind: string }[]>(page, 'GET', '/categories');
  const { json: places } = await api<{ id: string; type: string }[]>(page, 'GET', '/locations');
  const categoryId = cats.find((c) => c.kind === 'medication')!.id;
  const add = async (path: string, body: object) => {
    const r = await api<{ id: string }>(page, 'POST', path, body);
    expect(r.status, JSON.stringify(r.json)).toBe(201);
    return r.json.id;
  };
  const names = [...Array.from({ length: 105 }, (_, n) => `Long list ${n}`), 'Zzz the last one'];
  for (let i = 0; i < names.length; i += 15) {
    const some = names.slice(i, i + 15);
    const products = await Promise.all(some.map((name) => add('/products', { name, form: 'tablet', unit: 'tablet', categoryId, reorderLevel: 0 })));
    const [supplierId] = await Promise.all(some.map((name) => add('/suppliers', { name, kind: 'medical' })));
    await add('/invoices', {
      register: 'medication',
      supplierId,
      invoiceDate: day(0),
      receiveIntoLocationId: places.find((l) => l.type === 'store')!.id,
      lines: products.map((productId, n) => ({ productId, description: some[n], qty: 10, unitCost: '1.00', batchNo: 'LONG', expiryDate: day(700) })),
    });
  }

  const last = page.getByRole('option', { name: /Zzz the last one/ });
  await page.goto('/app/purchases');
  await expect(last).toHaveCount(2); // the medicine and the supplier
  await page.goto('/app/stock-flow');
  await expect(last).toHaveCount(1);
  await page.goto('/app/counts');
  await page.getByRole('button', { name: 'Request adjustment' }).click();
  await expect(last).toHaveCount(1);
});
