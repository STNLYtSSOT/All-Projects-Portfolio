import { useState, useCallback } from 'react';


  export function useToast() {
  const [showToast, setShowToast] = useState(false);
  const [toastMessage, setToastMessage] = useState('');

  
  const triggerToast = useCallback((message: string, durationMs = 3000) => {
    setToastMessage(message);
    setShowToast(true);
    setTimeout(() => setShowToast(false), durationMs);
  }, []);

  return { showToast, toastMessage, triggerToast };
}
