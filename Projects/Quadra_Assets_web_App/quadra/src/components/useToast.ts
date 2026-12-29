import { useState, useCallback, useRef } from 'react';

export function useToast() {
  const [showToast, setShowToast] = useState(false);
  const [toastMessage, setToastMessage] = useState('');
  const hideTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const triggerToast = useCallback((message: string, durationMs = 3000) => {
    // Otherwise an earlier message's timer would hide this one early.
    clearTimeout(hideTimer.current);
    setToastMessage(message);
    setShowToast(true);
    hideTimer.current = setTimeout(() => setShowToast(false), durationMs);
  }, []);

  return { showToast, toastMessage, triggerToast };
}
