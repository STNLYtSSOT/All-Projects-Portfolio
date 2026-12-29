import { useSyncExternalStore } from 'react';

// Chrome, Edge and Samsung Internet announce that the site can be installed
// and let us open their question. Safari and Firefox have no such question,
// so members there are told where the button is.
interface InstallPromptEvent extends Event {
  prompt: () => Promise<unknown>;
}

type InstallState = 'ask' | 'ios' | 'mac' | 'firefox' | 'none';

const STEPS: Record<InstallState, string | null> = {
  ask: null,
  none: null,
  ios: 'Tap the Share button (in Safari it may be under the ••• menu), then "Add to Home Screen".',
  mac: 'In Safari\'s menu bar, choose File, then "Add to Dock".',
  firefox: 'Open the browser menu, then tap "Install" or "Add to Home screen".',
};

let offer: InstallPromptEvent | null = null;
let installedNow = false;
const listeners = new Set<() => void>();
const announce = () => listeners.forEach(listener => listener());

/** The browser makes its offer once, early, so this runs before the app renders. */
export function listenForInstall(): void {
  window.addEventListener('beforeinstallprompt', event => {
    event.preventDefault();
    offer = event as InstallPromptEvent;
    announce();
  });
  window.addEventListener('appinstalled', () => {
    offer = null;
    installedNow = true;
    announce();
  });
}

const isRunningInstalled = () =>
  window.matchMedia('(display-mode: standalone)').matches ||
  (navigator as { standalone?: boolean }).standalone === true;

function getInstallState(): InstallState {
  if (installedNow || isRunningInstalled()) return 'none';
  if (offer) return 'ask';
  const ua = navigator.userAgent;
  const isMac = ua.includes('Macintosh');
  // An iPad calls itself a Mac, but no Mac has a touch screen.
  if (/iPhone|iPad|iPod/.test(ua) || (isMac && navigator.maxTouchPoints > 1)) return 'ios';
  // Safari can add sites to the Dock from version 17.
  if (isMac && Number(ua.match(/Version\/(\d+).*Safari/)?.[1]) >= 17) return 'mac';
  if (ua.includes('Android') && ua.includes('Firefox')) return 'firefox';
  return 'none';
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

async function askToInstall(): Promise<void> {
  const current = offer;
  // The browser accepts each offer only once.
  offer = null;
  try {
    await current?.prompt();
  } catch (err) {
    console.error('The install question could not be shown:', err);
  }
  announce();
}

export function useInstall() {
  const state = useSyncExternalStore(subscribe, getInstallState);
  return { canInstall: state !== 'none', steps: STEPS[state], askToInstall };
}
