import { supabase } from '../supabaseClient';

// Set when a member turns notifications off here, so signing in again does
// not quietly turn them back on.
const OFF_KEY = 'quadra_push_off';

export type PushState = 'unsupported' | 'blocked' | 'off' | 'on';

export const isPushSupported = () =>
  'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

async function currentSubscription(): Promise<PushSubscription | null> {
  if (!isPushSupported()) return null;
  const registration = await navigator.serviceWorker.getRegistration('/');
  return (await registration?.pushManager.getSubscription()) ?? null;
}

export async function getPushState(): Promise<PushState> {
  if (!isPushSupported()) return 'unsupported';
  if (Notification.permission === 'denied') return 'blocked';
  const subscription = await currentSubscription();
  if (!subscription) return 'off';
  const { data } = await supabase.from('push_subscriptions').select('id').eq('endpoint', subscription.endpoint).maybeSingle();
  return data ? 'on' : 'off';
}

function decodeKey(value: string): Uint8Array<ArrayBuffer> {
  const raw = atob(value.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(value.length / 4) * 4, '='));
  return Uint8Array.from(raw, c => c.charCodeAt(0));
}

const sameKey = (current: ArrayBuffer | null, wanted: Uint8Array) => {
  if (!current) return false;
  const bytes = new Uint8Array(current);
  return bytes.length === wanted.length && bytes.every((b, i) => b === wanted[i]);
};

async function subscribe(): Promise<void> {
  const { data, error } = await supabase.functions.invoke('deliver-notification', { method: 'GET' });
  if (error || !data?.publicKey) throw new Error('The notification service could not be reached.');
  const applicationServerKey = decodeKey(data.publicKey);

  await navigator.serviceWorker.register('/sw.js');
  const registration = await navigator.serviceWorker.ready;
  let subscription = await registration.pushManager.getSubscription();
  if (subscription && !sameKey(subscription.options.applicationServerKey, applicationServerKey)) {
    await subscription.unsubscribe();
    subscription = null;
  }
  subscription ??= await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey });

  const { endpoint, keys } = subscription.toJSON();
  const { error: saveError } = await supabase.rpc('save_push_subscription', {
    p_endpoint: endpoint, p_p256dh: keys?.p256dh, p_auth: keys?.auth,
  });
  if (saveError) throw saveError;
}

/** Asks for permission if needed. Must run from a tap or click. */
export async function turnPushOn(): Promise<PushState> {
  if (!isPushSupported()) return 'unsupported';
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') return permission === 'denied' ? 'blocked' : 'off';
  await subscribe();
  localStorage.removeItem(OFF_KEY);
  return 'on';
}

/** After sign-in: switches this device on when the browser already allows it. */
export async function renewPush(): Promise<void> {
  try {
    if (!isPushSupported() || Notification.permission !== 'granted' || localStorage.getItem(OFF_KEY)) return;
    await subscribe();
  } catch (err) {
    console.error('Notifications could not be renewed (non-fatal):', err);
  }
}

/** Used on sign-out, so the next person on this device does not get these alerts. */
export async function stopPushOnThisDevice(): Promise<void> {
  try {
    const subscription = await currentSubscription();
    if (!subscription) return;
    await supabase.from('push_subscriptions').delete().eq('endpoint', subscription.endpoint);
    await subscription.unsubscribe();
  } catch (err) {
    console.error('Notifications could not be stopped (non-fatal):', err);
  }
}

export async function turnPushOff(): Promise<void> {
  localStorage.setItem(OFF_KEY, 'true');
  await stopPushOnThisDevice();
}

/** Goes with ending other sessions: a lost phone must stop getting alerts too. */
export async function stopPushOnOtherDevices(): Promise<void> {
  try {
    const { data: { session } } = await supabase.auth.getSession();
    if (!session) return;
    const subscription = await currentSubscription();
    let query = supabase.from('push_subscriptions').delete().eq('user_id', session.user.id);
    if (subscription) query = query.neq('endpoint', subscription.endpoint);
    const { error } = await query;
    if (error) throw error;
  } catch (err) {
    console.error('Notifications on other devices could not be stopped (non-fatal):', err);
  }
}

export async function sendTestNotification(): Promise<void> {
  const { error } = await supabase.rpc('send_test_notification');
  if (error) throw error;
}
