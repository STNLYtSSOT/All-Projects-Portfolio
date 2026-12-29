import { supabase } from '../supabaseClient';

const DEVICE_ID_STORAGE_KEY = 'quadra_device_id';

async function sha256Hex(text: string): Promise<string> {
  const hashBuffer = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(hashBuffer)).map(b => b.toString(16).padStart(2, '0')).join('');
}

function getDeviceId(): string {
  let deviceId = window.localStorage.getItem(DEVICE_ID_STORAGE_KEY);
  if (!deviceId) {
    deviceId = crypto.randomUUID();
    window.localStorage.setItem(DEVICE_ID_STORAGE_KEY, deviceId);
  }
  return deviceId;
}

/**
 * Tells which saved devices are this browser. A browser is known by the hash
 * of a random ID kept in its localStorage, so browser updates and a changing
 * internet address don't matter. Clearing browser data does reset it.
 *
 * Rows saved before this rule hashed the user agent as well, which made every
 * browser update look like a new device. They still match here through the
 * user agent stored with them.
 */
export async function findThisDevice<T extends { fingerprint: string; user_agent: string | null }>(rows: T[]): Promise<T[]> {
  const deviceId = getDeviceId();
  const fingerprint = await sha256Hex(deviceId);
  const isMatch = await Promise.all(rows.map(async row =>
    row.fingerprint === fingerprint ||
    row.fingerprint === await sha256Hex(`${row.user_agent ?? ''}::${deviceId}`)
  ));
  return rows.filter((_, i) => isMatch[i]);
}

/**
 * Public IP lookup via a free third-party service. This is a new
 * external network dependency the app didn't have before — if ipify is
 * unreachable, this fails gracefully (returns null) rather than
 * blocking login. The address is only shown to the member; it plays no
 * part in deciding whether a device is new.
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
  browserLabel: string;
  ip: string | null;
}

/**
 * Called after every successful login. Looks for this browser among the
 * member's saved devices, then adds or updates its row. The caller sends the
 * security email when isNewDevice is true.
 */
export async function checkAndRecordDevice(userId: string): Promise<DeviceCheckResult> {
  const browserLabel = getBrowserLabel();
  const [fingerprint, ip, { data: rows, error }] = await Promise.all([
    sha256Hex(getDeviceId()),
    getPublicIpAddress(),
    supabase
      .from('known_devices')
      .select('id, fingerprint, user_agent')
      .eq('user_id', userId)
      .order('last_seen', { ascending: false }),
  ]);
  // A failed lookup says nothing about the device. Nothing is saved, so a
  // device that really is new is still reported at its next sign-in.
  if (error) throw error;

  const matches = await findThisDevice(rows);
  const known = matches.find(row => row.fingerprint === fingerprint) ?? matches[0];
  const details = {
    fingerprint,
    browser_label: browserLabel,
    user_agent: navigator.userAgent,
    last_ip_address: ip,
    last_seen: new Date().toISOString(),
  };

  const { error: saveError } = known
    ? await supabase.from('known_devices').update(details).eq('id', known.id)
    : await supabase.from('known_devices').upsert({ user_id: userId, ...details }, { onConflict: 'user_id,fingerprint' });
  if (saveError) console.error('Saving this device failed (non-fatal):', saveError);

  // Older entries for this same browser, one per past browser update.
  const duplicates = matches.filter(row => row !== known).map(row => row.id);
  if (!saveError && duplicates.length > 0) {
    const { error: cleanupError } = await supabase.from('known_devices').delete().in('id', duplicates);
    if (cleanupError) console.error('Removing duplicate device entries failed (non-fatal):', cleanupError);
  }

  return { isNewDevice: !known, browserLabel, ip };
}
