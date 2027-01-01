/**
 * Keeps the time the app was last used on this device, so the 15-minute
 * sign-out also counts time while the app is closed or the computer is asleep.
 * All windows share it: using one keeps the others signed in.
 */
export const IDLE_LIMIT_MS = 15 * 60 * 1000;

const LAST_ACTIVE_KEY = 'quadra_last_active';
/** How far ahead a saved time may be before the clock must have been changed. */
const CLOCK_TOLERANCE_MS = 60 * 1000;

export function markActive(): void {
  localStorage.setItem(LAST_ACTIVE_KEY, String(Date.now()));
}

/** True when the app went unused for too long, or when that can't be told. */
export function isIdleExpired(): boolean {
  const lastActive = Number(localStorage.getItem(LAST_ACTIVE_KEY));
  if (!lastActive) return true;
  const idleFor = Date.now() - lastActive;
  return idleFor >= IDLE_LIMIT_MS || idleFor < -CLOCK_TOLERANCE_MS;
}

/** Removes the saved sign-in from this device. Needs no internet. */
export function clearSavedSignIn(storageKey: string): void {
  localStorage.removeItem(LAST_ACTIVE_KEY);
  for (const suffix of ['', '-user', '-code-verifier']) localStorage.removeItem(storageKey + suffix);
}

/** Runs before the sign-in is restored, so an expired one is never used. */
export function dropExpiredSignIn(storageKey: string): void {
  if (isIdleExpired()) clearSavedSignIn(storageKey);
  // An emailed link carries a new sign-in of its own, which starts now.
  const { hash, search } = window.location;
  if (/[#&]access_token=/.test(hash) || /[?&]code=/.test(search)) markActive();
}
