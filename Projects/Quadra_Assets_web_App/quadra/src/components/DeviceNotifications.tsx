import { useEffect, useState } from 'react';
import { getContainerBg } from '../lib/theme';
import { getPushState, sendTestNotification, turnPushOff, turnPushOn, type PushState } from '../lib/push';

interface DeviceNotificationsProps {
  isDarkMode: boolean;
  triggerToast: (message: string, durationMs?: number) => void;
}

const EXPLANATIONS: Record<PushState, string> = {
  on: 'On. Alerts reach this device even when Quadra is closed.',
  off: 'Off. Turn this on to get alerts on this device when Quadra is closed.',
  blocked: 'Blocked by this browser. Allow notifications for this site in the browser or phone settings, then come back here.',
  unsupported: 'Not available in this browser. On an iPhone, add Quadra to your Home Screen from the Share menu, then open it from there.',
};

/** Settings > Notifications: phone and desktop alerts for the device in use. */
export default function DeviceNotifications({ isDarkMode, triggerToast }: DeviceNotificationsProps) {
  const [state, setState] = useState<PushState | null>(null);
  const [isBusy, setIsBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    getPushState()
      .then(result => { if (!cancelled) setState(result); })
      .catch(() => { if (!cancelled) setState('off'); });
    return () => { cancelled = true; };
  }, []);

  const run = async (action: () => Promise<void>, failure: string) => {
    setIsBusy(true);
    try {
      await action();
    } catch (err) {
      console.error(failure, err);
      triggerToast(failure, 5000);
    } finally {
      setIsBusy(false);
    }
  };

  const turnOn = () => run(async () => {
    const result = await turnPushOn();
    setState(result);
    if (result === 'on') triggerToast('Notifications are on for this device.');
  }, 'Notifications could not be turned on. Try again.');

  const turnOff = () => run(async () => {
    await turnPushOff();
    setState('off');
    triggerToast('Notifications are off for this device.');
  }, 'Notifications could not be turned off. Try again.');

  const sendTest = () => run(async () => {
    await sendTestNotification();
    triggerToast('Test sent. It should arrive in a few seconds.');
  }, 'The test could not be sent. Wait a few seconds and try again.');

  return (
    <div className={`p-6 rounded-2xl border ${getContainerBg(isDarkMode)}`}>
      <h3 className="text-base font-bold mb-1">Notifications on this device</h3>
      <p className="text-2xs text-slate-500 mb-4" role="status">{state ? EXPLANATIONS[state] : 'Checking this device...'}</p>
      <div className="flex flex-wrap gap-3">
        {state === 'off' && (
          <button type="button" onClick={turnOn} disabled={isBusy} className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white font-bold rounded-xl text-xs cursor-pointer transition-colors">
            {isBusy ? 'Turning on...' : 'Turn on'}
          </button>
        )}
        {state === 'on' && (
          <>
            <button type="button" onClick={sendTest} disabled={isBusy} className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white font-bold rounded-xl text-xs cursor-pointer transition-colors">Send a test</button>
            <button type="button" onClick={turnOff} disabled={isBusy} className="px-4 py-2 border border-line hover:bg-raised disabled:opacity-50 font-bold rounded-xl text-xs cursor-pointer transition-colors">Turn off</button>
          </>
        )}
      </div>
    </div>
  );
}
