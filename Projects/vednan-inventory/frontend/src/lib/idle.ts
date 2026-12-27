/**
 * Signs the screen out when nobody has used it for the clinic's idle time (Settings), so records
 * do not stay on a computer someone walked away from. The server ends such a session too, but
 * without this the page would go on showing what it had already loaded.
 *
 * Any tab in use keeps the others open, and typing counts as use: the server is told now and
 * then, so a long entry is not lost because nothing was saved for a while.
 */
import { useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { api } from './api.ts';
import { changePerson, sessionKey, useSession } from './session.tsx';

const LAST_USED = 'vednan-last-used';
const SIGNED_OUT = 'vednan-signed-out';
const EVENTS = ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart'] as const;

/** Storage can be switched off in a browser; then each tab only knows about itself. */
function read(store: () => Storage, key: string): string | null {
  try {
    return store().getItem(key);
  } catch {
    return null;
  }
}
function write(store: () => Storage, key: string, value: string | null) {
  try {
    if (value === null) store().removeItem(key);
    else store().setItem(key, value);
  } catch {
    /* nothing to keep it in */
  }
}
const shared = () => localStorage;
const thisTab = () => sessionStorage;

/** Minutes without use after which this tab was signed out, for the message on the sign-in page. */
export const signedOutAfter = () => Number(read(thisTab, SIGNED_OUT)) || null;
export const forgetSignedOut = () => write(thisTab, SIGNED_OUT, null);

export function useIdleSignOut() {
  const qc = useQueryClient();
  const minutes = useSession().data?.idleMinutes;
  useEffect(() => {
    if (!minutes) return;
    const limit = minutes * 60_000;
    let used = Date.now();
    let told = used;
    write(shared, LAST_USED, String(used));

    const onUse = () => {
      const now = Date.now();
      if (now - used < 5_000) return;
      // Back at a computer that slept: check before this first touch counts as use.
      if (check()) return;
      used = now;
      write(shared, LAST_USED, String(now));
    };
    /** True when the time was up. */
    const check = () => {
      const now = Date.now();
      const last = Math.max(used, Number(read(shared, LAST_USED)) || 0);
      if (now - last >= limit) {
        write(thisTab, SIGNED_OUT, String(minutes));
        void api('logout').catch(() => undefined);
        changePerson(qc, null);
        return true;
      }
      if (last > told && now - told > Math.min(limit / 3, 5 * 60_000)) {
        told = now;
        void qc.invalidateQueries({ queryKey: sessionKey });
      }
      return false;
    };
    const onShow = () => document.visibilityState === 'visible' && check();

    const timer = setInterval(check, 10_000);
    for (const e of EVENTS) window.addEventListener(e, onUse, { passive: true, capture: true });
    document.addEventListener('visibilitychange', onShow);
    return () => {
      clearInterval(timer);
      for (const e of EVENTS) window.removeEventListener(e, onUse, { capture: true });
      document.removeEventListener('visibilitychange', onShow);
    };
  }, [minutes, qc]);
}
