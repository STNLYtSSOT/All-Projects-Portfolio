import { useState } from 'react';
import Icon from './Icon';
import PushPrompt from './PushPrompt';
import { useInstall } from '../lib/install';

const DISMISSED_KEY = 'quadra_install_prompt_dismissed';

/** Offers to install the app, then to turn on notifications: one banner at a time. */
export default function DashboardPrompts({ triggerToast }: { triggerToast: (message: string, durationMs?: number) => void }) {
  const { canInstall, steps, askToInstall } = useInstall();
  const [isDismissed, setIsDismissed] = useState(() => Boolean(localStorage.getItem(DISMISSED_KEY)));
  if (!canInstall || isDismissed) return <PushPrompt triggerToast={triggerToast} />;

  const dismiss = () => {
    localStorage.setItem(DISMISSED_KEY, 'true');
    setIsDismissed(true);
  };

  return (
    <div className="mb-6 p-4 rounded-2xl border border-line bg-surface flex flex-wrap items-center gap-3">
      <span className="w-9 h-9 rounded-xl bg-raised grid place-items-center text-indigo-400 shrink-0"><Icon name="install" /></span>
      <div className="flex-1 min-w-48">
        <p className="text-xs font-bold text-ink">Install app on your device</p>
        <p className="text-xs text-soft mt-0.5">{steps ?? 'Open Quadra from your home screen or desktop, like any other app.'}</p>
      </div>
      <div className="flex gap-2">
        <button type="button" onClick={dismiss} className="px-3 py-2 text-xs font-semibold text-soft hover:text-ink cursor-pointer">{steps ? 'Got it' : 'Not now'}</button>
        {!steps && <button type="button" onClick={askToInstall} className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-xl text-xs cursor-pointer transition-colors">Install</button>}
      </div>
    </div>
  );
}
