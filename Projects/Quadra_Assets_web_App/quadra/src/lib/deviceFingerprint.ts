import { supabase } from '../supabaseClient';

const DEVICE_ID_STORAGE_KEY = 'quadra_device_id';

/**
 * Fingerprint = hash of (user-agent + a random ID persisted in
 * localStorage). Imperfect — clearing browser storage resets it — but
 * reasonable without a paid fingerprinting service. Combined with IP
 * (checked independently, see checkAndRecordDevice below) per the
 * agreed "check both" requirement.
 */
export async function getDeviceFingerprint(): Promise<string> {
  let deviceId = window.localStorage.getItem(DEVICE_ID_STORAGE_KEY);
  if (!deviceId) {
    deviceId = crypto.randomUUID();
    window.localStorage.setItem(DEVICE_ID_STORAGE_KEY, deviceId);
  }

  const raw = `${navigator.userAgent}::${deviceId}`;
  const encoded = new TextEncoder().encode(raw);
  const hashBuffer = await crypto.subtle.digest('SHA-256', encoded);
  return Array.from(new Uint8Array(hashBuffer)).map(b => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Public IP lookup via a free third-party service. This is a new
 * external network dependency the app didn't have before — if ipify is
 * unreachable, this fails gracefully (returns null) rather than
 * blocking login; the fingerprint check alone still applies.
 */
export async function getPublicIpAddress(): Promise<string | null> {
  try {
    const res = await fetch('https://api.ipify.org?format=json');
    if (!res.ok) return null;
    const data = await res.json();
    return data.ip || null;
  } catch (err) {
    console.error('IP lookup failed (non-fatal):', err);
    return null;
  }
}

/**
 * Best-effort human-readable label from the user agent string, purely
 * for display in the Active Devices list (e.g. "Chrome on Windows").
 */
export function getBrowserLabel(): string {
  const ua = navigator.userAgent;

  let browser = 'Unknown Browser';
  if (ua.includes('Edg/')) browser = 'Edge';
  else if (ua.includes('Chrome/') && !ua.includes('Chromium')) browser = 'Chrome';
  else if (ua.includes('Firefox/')) browser = 'Firefox';
  else if (ua.includes('Safari/') && !ua.includes('Chrome')) browser = 'Safari';

  let os = 'Unknown OS';
  if (ua.includes('Windows')) os = 'Windows';
  else if (ua.includes('Mac OS')) os = 'macOS';
  else if (ua.includes('Android')) os = 'Android';
  else if (ua.includes('iPhone') || ua.includes('iPad')) os = 'iOS';
  else if (ua.includes('Linux')) os = 'Linux';

  return `${browser} on ${os}`;
}

export interface DeviceCheckResult {
  isNewDevice: boolean;
  isNewIp: boolean;
  browserLabel: string;
  ip: string | null;
}

/**
 * Called after every successful login. Checks fingerprint and IP
 * independently against this user's history, then records/updates
 * this device's row. Returns which checks were "new" so Section K's
 * email trigger can act on it — the actual email send is NOT built
 * here, this section only handles detection and storage.
 */
export async function checkAndRecordDevice(userId: string): Promise<DeviceCheckResult> {
  const fingerprint = await getDeviceFingerprint();
  const ip = await getPublicIpAddress();
  const browserLabel = getBrowserLabel();

  const { data: fingerprintMatch } = await supabase
    .from('known_devices')
    .select('id')
    .eq('user_id', userId)
    .eq('fingerprint', fingerprint)
    .limit(1);
  const isNewDevice = !fingerprintMatch || fingerprintMatch.length === 0;

  // IP history checked across ALL of this user's devices, independent
  // of which specific device/fingerprint is logging in right now.
  let isNewIp = false;
  if (ip) {
    const { data: ipMatch } = await supabase
      .from('known_devices')
      .select('id')
      .eq('user_id', userId)
      .eq('last_ip_address', ip)
      .limit(1);
    isNewIp = !ipMatch || ipMatch.length === 0;
  }

  // Record/update this device's row regardless of outcome.
  await supabase.from('known_devices').upsert(
    {
      user_id: userId,
      fingerprint,
      browser_label: browserLabel,
      user_agent: navigator.userAgent,
      last_ip_address: ip,
      last_seen: new Date().toISOString(),
    },
    { onConflict: 'user_id,fingerprint' }
  );

  // TODO (Section K): trigger the new-device security email here when
  // isNewDevice || isNewIp is true, via the transactional email Edge
  // Function built in that section. Left as detection-only for now.

  return { isNewDevice, isNewIp, browserLabel, ip };
}
