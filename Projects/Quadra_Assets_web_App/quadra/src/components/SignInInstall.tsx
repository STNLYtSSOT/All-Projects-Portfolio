import Icon from './Icon';
import { useInstall } from '../lib/install';

/** Under the sign-in and sign-up forms, unless Quadra is already installed here. */
export default function SignInInstall() {
  const { canInstall, steps, askToInstall } = useInstall();
  if (!canInstall) return null;

  return (
    <div className="mt-6 p-3 rounded-xl border border-slate-800 bg-[#161C2A] flex items-center gap-3 text-left">
      <img src="/icon-192.png" alt="" className="w-10 h-10 rounded-lg shrink-0" />
      <div className="flex-1 min-w-0">
        <p className="text-sm font-semibold text-white">Install app on your device</p>
        <p className="text-xs text-slate-400 mt-0.5">{steps ?? 'Open Quadra from your home screen or desktop.'}</p>
      </div>
      {!steps && (
        <button type="button" onClick={askToInstall} className="shrink-0 flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-700 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer transition-colors">
          <Icon name="install" className="w-3.5 h-3.5" /> Install
        </button>
      )}
    </div>
  );
}
