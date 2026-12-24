/**
 * Every role opens every screen it is shown, plus each record's detail page, and the
 * app never asks the API for something that fails or the role may not have.
 */
import { PEOPLE } from '../people.ts';
import { expect, navLinks, stateFor, test } from '../helpers.ts';

for (const person of PEOPLE.filter((p, i) => PEOPLE.findIndex((x) => x.role === p.role) === i)) {
  test(`${person.role} opens every screen cleanly`, async ({ browser }) => {
    const context = await browser.newContext({ storageState: stateFor(person.username) });
    const page = await context.newPage();
    const problems: string[] = [];
    page.on('pageerror', (e) => problems.push(`page error: ${e.message}`));
    page.on('response', (r) => {
      if (r.url().includes('/api/') && r.status() >= 400) problems.push(`${r.status()} ${r.request().method()} ${new URL(r.url()).pathname}`);
    });
    await page.goto('/app');
    const labels = await navLinks(page);
    const hrefs = await page.getByRole('navigation').first().getByRole('link').evaluateAll((links) => links.map((a) => a.getAttribute('href')!));
    expect(hrefs.length).toBe(labels.length);
    const details = new Set<string>();
    for (const href of hrefs) {
      await page.goto(href);
      await page.waitForLoadState('networkidle');
      await expect(page.getByText('Something went wrong')).toHaveCount(0);
      // First record of each list, e.g. a product, a supplier, an invoice, a count.
      const first = await page
        .locator('main a[href^="/app/"]')
        .evaluateAll((links) => links.map((a) => a.getAttribute('href')!).find((h) => /\/[0-9a-f-]{36}$/.test(h)));
      if (first) details.add(first);
    }
    for (const href of details) {
      await page.goto(href);
      await page.waitForLoadState('networkidle');
      await expect(page.getByText('Something went wrong')).toHaveCount(0);
    }
    expect(problems).toEqual([]);
    await context.close();
  });
}
