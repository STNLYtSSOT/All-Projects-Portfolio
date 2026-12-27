/**
 * Installing the web app from the browser, without an app store. Chrome, Edge and Samsung
 * Internet say when it can be installed and ask for us; an iPhone has no such question,
 * so there the person is shown where the button is.
 */
import { useSyncExternalStore } from 'react';

interface InstallPromptEvent extends Event {
  prompt: () => Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

let offer: InstallPromptEvent | null = null;
const listeners = new Set<() => void>();
const tell = () => listeners.forEach((l) => l());

/** The browser asks once, early, so this must run before the app starts. */
export function listenForInstall() {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    offer = e as InstallPromptEvent;
    tell();
  });
  window.addEventListener('appinstalled', () => {
    offer = null;
    tell();
  });
}

export const isInstalled = () => window.matchMedia?.('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;
/** An iPad calls itself a Mac, but a Mac has no touch screen. */
export const isApple = (nav: Pick<Navigator, 'userAgent' | 'maxTouchPoints'> = navigator) => /iPhone|iPad|iPod/.test(nav.userAgent) || (/Macintosh/.test(nav.userAgent) && nav.maxTouchPoints > 1);

type State = 'ask' | 'show-steps' | 'no';
const state = (): State => (isInstalled() ? 'no' : offer ? 'ask' : isApple() ? 'show-steps' : 'no');

export function useInstall() {
  const now = useSyncExternalStore((l) => (listeners.add(l), () => listeners.delete(l)), state);
  return {
    can: now !== 'no',
    steps: now === 'show-steps',
    /** Shows the browser's own question. It can only be used once. */
    ask: async () => {
      const e = offer;
      offer = null;
      await e?.prompt();
      tell();
    },
  };
}
