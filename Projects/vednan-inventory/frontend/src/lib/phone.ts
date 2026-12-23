/** Phone-sized screens: the same width as Tailwind's `max-sm`. For what classes alone cannot do. */
import { useSyncExternalStore } from 'react';

const query = () => window.matchMedia?.('(width < 40rem)');

export const isPhone = () => query()?.matches ?? false;

function subscribe(changed: () => void) {
  const q = query();
  q?.addEventListener('change', changed);
  return () => q?.removeEventListener('change', changed);
}

export const usePhone = () => useSyncExternalStore(subscribe, isPhone);
