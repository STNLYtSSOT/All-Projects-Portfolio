import { useState, useCallback } from 'react';

/**
 * Shared toast-trigger hook. The Settings panels already used this
 * exact pattern inline (see useSettingsProfile.ts); pulling it out here
 * lets any other view adopt the same Toast-based feedback instead of
 * raw alert() calls or silently failing to a blank/empty state with
 * only a console.error the user never sees.
 */
export function useToast() {
  const [showToast, setShowToast] = useState(false);
  const [toastMessage, setToastMessage] = useState('');

  // useCallback gives this a stable identity across renders. Without
  // it, any effect that lists triggerToast as a dependency (as
  // exhaustive-deps linting will suggest) re-fires on every single
  // render, since a plain function here is a new reference each time —
  // that was the actual cause of the dashboard's flicker: an infinite
  // render loop, not a rendering/animation bug.
  const triggerToast = useCallback((message: string, durationMs = 3000) => {
    setToastMessage(message);
    setShowToast(true);
    setTimeout(() => setShowToast(false), durationMs);
  }, []);

  return { showToast, toastMessage, triggerToast };
}
