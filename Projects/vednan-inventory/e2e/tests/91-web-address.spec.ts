/** The reminder to renew the web address: shows by date, and only a new date takes it away. */
import { api, day, expect, stateFor, test } from '../helpers.ts';

const YEARS_AHEAD = day(400);

test.describe('administrator', () => {
  test.use({ storageState: stateFor('ama') });

  test('sees the reminder, then enters the new date', async ({ page }) => {
    await page.goto('/app/settings?tab=clinic');
    const notice = page.getByRole('region', { name: 'Web address renewal' });
    await expect(page.getByText('Reminders start on')).toBeVisible();
    await expect(notice).toHaveCount(0);

    // 30 days left: on the dashboard only.
    await page.getByRole('button', { name: 'Change date' }).click();
    await page.getByLabel('New expiry date').fill(day(30));
    await page.getByRole('button', { name: 'Save new date' }).click();
    await expect(page.getByRole('status')).toContainText('Saved.');
    await expect(notice).toHaveCount(0);
    await page.getByRole('link', { name: 'Dashboard' }).first().click();
    await expect(notice).toContainText('30 days left');

    // 10 days left: on every page.
    expect((await api(page, 'PATCH', '/settings', { webAddressExpiresOn: day(10) })).status).toBe(200);
    await page.goto('/app/stock');
    await expect(notice).toContainText('Renew the web address now: 10 days left');
    await page.goto('/app');
    await expect(notice).toHaveCount(1);

    // An earlier date is not a renewal.
    await notice.getByRole('button', { name: 'I’ve renewed it' }).click();
    const popUp = page.getByRole('dialog', { name: 'Web address renewed' });
    await popUp.getByRole('button', { name: 'Save new date' }).click();
    await expect(popUp.getByRole('alert')).toContainText('Enter the date');
    await popUp.getByLabel('New expiry date').fill(day(9));
    await popUp.getByRole('button', { name: 'Save new date' }).click();
    await expect(popUp.getByRole('alert')).toContainText('later than the current');
    await popUp.getByLabel('New expiry date').fill(YEARS_AHEAD);
    await popUp.getByRole('button', { name: 'Save new date' }).click();
    await expect(popUp).toBeHidden();
    await expect(notice).toHaveCount(0);
    await expect(page.getByRole('status')).toContainText('The next reminder is on');
  });
});

test.describe('someone who is not an administrator', () => {
  test.use({ storageState: stateFor('kwame') });

  test('does not see it', async ({ page }) => {
    await page.goto('/app');
    await page.route('**/api/v1/settings', async (r) => r.fulfill({ json: { ...(await (await r.fetch()).json()), webAddressExpiresOn: day(5) } }));
    await page.reload();
    await expect(page.getByRole('heading', { name: /Good / })).toBeVisible();
    await expect(page.getByRole('region', { name: 'Web address renewal' })).toHaveCount(0);
  });
});
