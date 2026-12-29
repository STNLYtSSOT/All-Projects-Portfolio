import { useState } from 'react';
import Icon from './Icon';
import { isPushSupported, turnPushOn } from '../lib/push';

const DISMISSED_KEY = 'quadra_push_prompt_dismissed';

/** One-time offer on the dashboard, shown only while the browser has not been asked. */
export default function PushPrompt({ triggerToast }: { triggerToast: (message: string, durationMs?: number) => void }) {
  const [isVisible, setIsVisible] = useState(
    () => isPushSupported() && Notification.permission === 'default' && !localStorage.getItem(DISMISSED_KEY),
  );
  const [isBusy, setIsBusy] = useState(false);
  if (!isVisible) return null;

  const dismiss = () => {
    localStorage.setItem(DISMISSED_KEY, 'true');
    setIsVisible(false);
  };

  const turnOn = async () => {
    setIsBusy(true);
    try {
      if (await turnPushOn() === 'on') triggerToast('Notifications are on for this device.');
      dismiss();
    } catch (err) {
      console.error('Turning on notifications failed:', err);
      triggerToast('Notifications could not be turned on. Try again.', 5000);
    } finally {
      setIsBusy(false);
    }
  };

  return (
    <div className="mb-6 p-4 rounded-2xl border border-line bg-surface flex flex-wrap items-center gap-3">
      <span className="w-9 h-9 rounded-xl bg-raised grid place-items-center text-indigo-400 shrink-0"><Icon name="bell" /></span>
      <p className="text-xs text-ink flex-1 min-w-48">Get dues, messages and other alerts on this device, even when Quadra is closed.</p>
      <div className="flex gap-2">
        <button type="button" onClick={dismiss} className="px-3 py-2 text-xs font-semibold text-soft hover:text-ink cursor-pointer">Not now</button>
        <button type="button" onClick={turnOn} disabled={isBusy} className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white font-bold rounded-xl text-xs cursor-pointer transition-colors">{isBusy ? 'Turning on...' : 'Turn on'}</button>
      </div>
    </div>
  );
}
