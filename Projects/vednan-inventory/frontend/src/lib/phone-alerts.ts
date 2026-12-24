/**
 * The bell's alerts as notifications on this phone or computer, also when the app is closed.
 * The browser asks once whether Vednan may show them and hands out an address, which the server
 * keeps; public/sw.js shows what arrives there.
 */
import { api } from './api.ts';
import { isApple, isInstalled } from './install.ts';

export type PhoneAlerts =
  /** An iPhone or iPad allows it only once the app is on the Home Screen. */
  | { state: 'install-first' }
  /** The person, or their phone's settings, said no. Only they can change that, outside the app. */
  | { state: 'blocked' }
  | { state: 'unsupported' }
  | { state: 'off' | 'on'; publicKey: string };

/** Remembers that it was switched on here, because a browser sometimes drops its address by itself. */
const WANTED = 'vednan-phone-alerts';
const wanted = {
  get: () => {
    try {
      return localStorage.getItem(WANTED) === 'on';
    } catch {
      return false;
    }
  },
  set: (on: boolean) => {
    try {
      if (on) localStorage.setItem(WANTED, 'on');
      else localStorage.removeItem(WANTED);
    } catch {
      /* nothing to keep it in */
    }
  },
};

type Nav = Pick<Navigator, 'userAgent' | 'maxTouchPoints'>;
/** What to call this device in a sentence. */
export function deviceName(nav: Nav = navigator): 'iPhone' | 'iPad' | 'phone' | 'computer' {
  if (isApple(nav)) return /iPhone|iPod/.test(nav.userAgent) ? 'iPhone' : 'iPad';
  return /Android|Mobile/.test(nav.userAgent) ? 'phone' : 'computer';
}

/** How the server knows this browser: the SHA-256 of its address, in hex. */
export async function phoneId(endpoint: string) {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(endpoint));
  return Array.from(new Uint8Array(hash), (b) => b.toString(16).padStart(2, '0')).join('');
}

function base64url(bytes: ArrayBuffer | null) {
  return btoa(String.fromCharCode(...new Uint8Array(bytes ?? []))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** The part of the app that runs while it is closed. On a first visit it may still be starting; some private windows never start it. */
async function registration(): Promise<ServiceWorkerRegistration | null> {
  if (!('serviceWorker' in navigator)) return null;
  return Promise.race([navigator.serviceWorker.ready, new Promise<null>((r) => setTimeout(r, 5_000, null))]);
}

/** Gives the browser's address to the server, asking the browser for a new one if it has none that fits the key. */
async function register(reg: ServiceWorkerRegistration, publicKey: string) {
  let sub = await reg.pushManager.getSubscription();
  if (sub && base64url(sub.options.applicationServerKey) !== publicKey) {
    await sub.unsubscribe();
    sub = null;
  }
  sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: publicKey });
  await api('turnOnPhoneAlerts', { body: { endpoint: sub.endpoint, keys: { p256dh: base64url(sub.getKey('p256dh')), auth: base64url(sub.getKey('auth')) } } });
}

/** How it stands on this phone now. If it was switched on here and got lost, it is put back quietly. */
export async function readPhoneAlerts(): Promise<PhoneAlerts> {
  if (!('PushManager' in window) || !('Notification' in window)) return { state: isApple() && !isInstalled() ? 'install-first' : 'unsupported' };
  const reg = await registration();
  if (!reg) return { state: 'unsupported' };
  if (Notification.permission === 'denied') return { state: 'blocked' };
  const sub = await reg.pushManager.getSubscription();
  const { publicKey, on } = await api('phoneAlerts', { query: sub ? { phone: await phoneId(sub.endpoint) } : {} });
  if (Notification.permission !== 'granted') return { state: 'off', publicKey };
  if (sub && on && base64url(sub.options.applicationServerKey) === publicKey) return { state: 'on', publicKey };
  if (!wanted.get()) return { state: 'off', publicKey };
  try {
    await register(reg, publicKey);
    return { state: 'on', publicKey };
  } catch {
    return { state: 'off', publicKey };
  }
}

/** `asked` is the browser's question, which a phone only shows when it is asked straight from a tap. */
export async function turnOnPhoneAlerts(publicKey: string, asked: Promise<NotificationPermission>): Promise<PhoneAlerts> {
  const answer = await asked;
  if (answer !== 'granted') return answer === 'denied' ? { state: 'blocked' } : { state: 'off', publicKey };
  const reg = await registration();
  if (!reg) return { state: 'unsupported' };
  try {
    await register(reg, publicKey);
  } catch (err) {
    // The browser's own errors are in technical English.
    if (err instanceof DOMException) throw new Error('The browser could not switch it on. Check the internet connection and try again.');
    throw err;
  }
  wanted.set(true);
  return { state: 'on', publicKey };
}

export async function turnOffPhoneAlerts(publicKey: string): Promise<PhoneAlerts> {
  const sub = await (await registration())?.pushManager.getSubscription();
  if (sub) {
    await api('turnOffPhoneAlerts', { body: { phone: await phoneId(sub.endpoint) } });
    await sub.unsubscribe();
  }
  wanted.set(false);
  return { state: 'off', publicKey };
}

export async function sendTestAlert() {
  const sub = await (await registration())?.pushManager.getSubscription();
  if (!sub) throw new Error('This phone stopped taking notifications. Switch it off and on again.');
  await api('testPhoneAlerts', { body: { phone: await phoneId(sub.endpoint) } });
}

/**
 * "View now" while the app is already open: sw.js brings its window to the front and says which
 * page to show. Someone may be halfway through an entry there, so then the app asks first.
 */
export function listenForNotifications(goTo: (page: string) => void) {
  if (!('serviceWorker' in navigator)) return;
  let typedOn: string | null = null;
  window.addEventListener('input', (e) => {
    if ((e.target as Element | null)?.closest('form:not([role=search])')) typedOn = location.pathname;
  });
  navigator.serviceWorker.addEventListener('message', (e: MessageEvent<{ type?: string; page?: string } | null>) => {
    if (e.data?.type !== 'open-page' || !e.data.page?.startsWith('/')) return;
    if (typedOn === location.pathname && !window.confirm('Leave this page to see the alert? Anything you typed here and did not save will be lost.')) return;
    typedOn = null;
    goTo(e.data.page);
  });
}
