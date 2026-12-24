/// <reference lib="dom" />
/** The bell's alerts on a phone: switching them on and off, what arrives while the app is closed or open, and an iPhone's extra step. */
import { devices, type BrowserContext, type Page } from '@playwright/test';
import { expect, stateFor, test } from '../helpers.ts';

/** The app as it is put online: only there does the part run that receives notifications. */
const BUILT = 'http://localhost:5181';

/** Google's servers cannot be reached from a test, so the browser's own part of subscribing is played here, with real keys. */
function pretendGoogle() {
  const KEPT = 'test-subscription';
  const bytes = (b64: string) => Uint8Array.from(atob(b64.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0)).buffer;
  const text = (b: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  type Kept = { endpoint: string; p256dh: string; auth: string; server: string };
  const asSubscription = (k: Kept) => ({ endpoint: k.endpoint, options: { applicationServerKey: bytes(k.server) }, getKey: (name: 'p256dh' | 'auth') => bytes(k[name]), unsubscribe: async () => (localStorage.removeItem(KEPT), true) });
  PushManager.prototype.getSubscription = async () => {
    const kept = localStorage.getItem(KEPT);
    return (kept ? asSubscription(JSON.parse(kept) as Kept) : null) as never;
  };
  PushManager.prototype.subscribe = async (options) => {
    const pair = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
    const kept: Kept = { endpoint: `https://fcm.googleapis.com/fcm/send/${crypto.randomUUID()}`, p256dh: text(await crypto.subtle.exportKey('raw', pair.publicKey)), auth: text(crypto.getRandomValues(new Uint8Array(16)).buffer), server: options!.applicationServerKey as string };
    localStorage.setItem(KEPT, JSON.stringify(kept));
    return asSubscription(kept) as never;
  };
}

/** The size, touch and name of a phone, in the browser the tests already run in. */
const like = (name: string) => {
  const { defaultBrowserType: _, ...phone } = devices[name]!;
  return phone;
};

const openBell = async (page: Page) => {
  await page.goto('/app');
  await page.getByRole('button', { name: /^Alerts/ }).click();
};

/** The part of the app that receives messages while it is closed (public/sw.js). */
const workerOf = (context: BrowserContext) => context.serviceWorkers().find((w) => w.url() === `${BUILT}/sw.js`)!;
type Showing = { registration: ServiceWorkerRegistration; showing: Promise<void> };

/**
 * What the server's message does when it reaches this phone. Waits until the notification is on the
 * screen: Chrome forgets one that is asked for (`shown`) in the few milliseconds it takes to appear.
 */
async function deliver(context: BrowserContext, page: Page, message: object | string) {
  const worker = workerOf(context);
  await worker.evaluate(() => {
    const sw = self as unknown as Showing;
    const show = ServiceWorkerRegistration.prototype.showNotification.bind(sw.registration);
    sw.showing = new Promise((done, fail) => {
      sw.registration.showNotification = (...args) => {
        const asked = show(...args);
        asked.then(done, fail);
        return asked;
      };
    });
  });
  const cdp = await context.newCDPSession(page);
  const found = new Promise<string>((resolve) => cdp.on('ServiceWorker.workerRegistrationUpdated', ({ registrations }) => registrations[0] && resolve(registrations[0].registrationId)));
  await cdp.send('ServiceWorker.enable');
  await cdp.send('ServiceWorker.deliverPushMessage', { origin: BUILT, registrationId: await found, data: typeof message === 'string' ? message : JSON.stringify(message) });
  await worker.evaluate(() => (self as unknown as Showing).showing);
  await cdp.detach();
}
const shown = (page: Page) =>
  page.evaluate(async () => (await (await navigator.serviceWorker.ready).getNotifications()).map((n) => ({ title: n.title, body: n.body, url: (n.data as { url: string }).url, buttons: (n as unknown as { actions: { title: string }[] }).actions.map((a) => a.title) })));

test.describe('on an Android phone', () => {
  test.use({ ...like('Pixel 7'), storageState: stateFor('ama'), baseURL: BUILT, permissions: ['notifications'] });
  test.beforeEach(({ context }) => context.addInitScript(pretendGoogle));

  test('switched on, tested, still on after a reload, and switched off', async ({ page }) => {
    await openBell(page);
    const toggle = page.getByRole('checkbox', { name: 'Get these alerts on this phone' });
    await expect(page.getByText('Get these on this phone')).toBeVisible();
    await expect(toggle).not.toBeChecked();
    await toggle.click();
    await expect(page.getByText('On for this phone')).toBeVisible();
    await page.getByRole('button', { name: 'Send a test' }).click();
    await expect(page.getByText(/^Sent\. If nothing arrives/)).toBeVisible();
    // The pressed button is gone, but the panel stays open to be read.
    await expect(page.locator('.dropdown-content:focus-within').getByText(/^Sent/)).toBeVisible();

    await openBell(page);
    await expect(toggle).toBeChecked();
    // The browser dropped its address by itself: the next visit puts it back.
    await page.evaluate(() => localStorage.removeItem('test-subscription'));
    await openBell(page);
    await expect(toggle).toBeChecked();

    await toggle.click();
    await expect(page.getByText('Get these on this phone')).toBeVisible();
    await openBell(page);
    await expect(page.getByText('Get these on this phone')).toBeVisible();
    await expect(toggle).not.toBeChecked();
  });

  test('a message shows a notification, and “View now” opens the right page without losing an entry', async ({ page, context }) => {
    await page.goto('/app');
    await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
    await deliver(context, page, { title: 'Ceftriaxone 1 g is running low', body: '2 left at the clinic, reorder at 40.', url: '/app/stock?view=low', at: Date.now() });
    await expect.poll(() => shown(page)).toEqual([{ title: 'Ceftriaxone 1 g is running low', body: '2 left at the clinic, reorder at 40.', url: '/app/stock?view=low', buttons: ['View now', 'Dismiss'] }]);

    const worker = workerOf(context);
    const press = (action: string) =>
      worker.evaluate(async (a) => {
        const sw = self as unknown as { registration: ServiceWorkerRegistration; dispatchEvent: (e: Event) => void };
        const [notification] = await sw.registration.getNotifications();
        const Event_ = (self as unknown as { NotificationEvent: new (type: string, init: object) => Event }).NotificationEvent;
        sw.dispatchEvent(new Event_('notificationclick', { notification, action: a }));
      }, action);

    await press('dismiss');
    await expect.poll(() => shown(page)).toEqual([]);
    await expect(page).toHaveURL(/\/app$/);

    const again = { title: 'Again', body: 'x', url: '/app/stock?view=low' };
    await deliver(context, page, again);
    await expect.poll(() => shown(page)).toHaveLength(1);
    await press('view');
    await expect(page).toHaveURL(/\/app\/stock\?view=low/);

    // Halfway through an entry it asks first.
    await page.goto('/app/purchases');
    await page.locator('main form input:visible').first().fill('5');
    let asked = '';
    page.once('dialog', (d) => ((asked = d.message()), void d.dismiss()));
    await deliver(context, page, again);
    await expect.poll(() => shown(page)).toHaveLength(1);
    await press('view');
    await expect.poll(() => asked).toMatch(/will be lost/);
    await expect(page).toHaveURL(/\/app\/purchases/);

    // A message that cannot be read still shows something.
    await deliver(context, page, 'not json');
    await expect.poll(async () => (await shown(page))[0]).toMatchObject({ title: 'Vednan', url: '/app' });
  });

  test('says so when the person or the phone blocks notifications', async ({ page }) => {
    await page.addInitScript(() => {
      Notification.requestPermission = async () => (localStorage.setItem('said-no', 'yes'), 'denied');
      Object.defineProperty(Notification, 'permission', { get: () => (localStorage.getItem('said-no') ? 'denied' : 'default') });
    });
    await openBell(page);
    await page.getByRole('checkbox', { name: /Get these alerts/ }).click();
    // The switch is gone, but the panel stays open to be read.
    await expect(page.locator('.dropdown-content:focus-within').getByText('Notifications are blocked on this phone')).toBeVisible();
    await openBell(page);
    await expect(page.getByText('Notifications are blocked on this phone')).toBeVisible();
    await expect(page.getByRole('checkbox', { name: /Get these alerts/ })).toHaveCount(0);
  });
});

test.describe('on an iPhone', () => {
  test.use({ ...like('iPhone 15'), storageState: stateFor('ama'), baseURL: BUILT });

  test('shows how to install the app first, as Apple wants', async ({ page }) => {
    // Safari has neither of these until the app is on the Home Screen.
    await page.addInitScript(() => {
      for (const name of ['PushManager', 'Notification']) delete (window as unknown as Record<string, unknown>)[name];
    });
    await openBell(page);
    await expect(page.getByText('Get these on this iPhone')).toBeVisible();
    await page.getByRole('button', { name: 'Show me how' }).click();
    const steps = page.getByRole('dialog', { name: 'Install app' });
    await expect(steps.getByText('Add to Home Screen')).toBeVisible();
    await expect(steps.getByText(/tap the bell and switch the notifications on/)).toBeVisible();
  });
});
