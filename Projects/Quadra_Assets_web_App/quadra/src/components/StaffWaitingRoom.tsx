import { useState } from 'react';
import TwoFactorModal from './TwoFactorModal';
import Toast from './Toast';
import { useToast } from './useToast';

interface StaffWaitingRoomProps {
  isDarkMode: boolean;
  /** What is still missing. 'error' means the check itself did not complete. */
  step: 'two-factor' | 'confirmation' | 'error';
  /** Asks the database again whether this account may enter. */
  onRecheck: () => Promise<void>;
  onLogout: () => void;
}

/**
 * Shown to staff who are approved members but may not enter yet: they still
 * have to set up two-factor, or an Admin still has to confirm that the
 * authenticator is theirs. The database applies the same rule, so nothing
 * behind this screen can be read by going around it.
 */
export default function StaffWaitingRoom({ isDarkMode, step, onRecheck, onLogout }: StaffWaitingRoomProps) {
  const [isSettingUp, setIsSettingUp] = useState(false);
  const [isChecking, setIsChecking] = useState(false);
  const { showToast, toastMessage, triggerToast } = useToast();

  const recheck = async () => {
    setIsChecking(true);
    try {
      await onRecheck();
    } finally {
      setIsChecking(false);
    }
  };

  const steps = [
    { label: 'Set up two-factor', detail: 'Use an authenticator app on your own phone.', done: step === 'confirmation' },
    { label: 'An Admin lets you in', detail: 'They will contact you to check it was you.', done: false },
  ];

  return (
    <div className={`min-h-screen flex items-center justify-center p-4 ${isDarkMode ? 'bg-page text-white' : 'bg-slate-50 text-slate-900'}`}>
      <div className={`max-w-md w-full p-8 rounded-3xl border shadow-2xl ${isDarkMode ? 'bg-surface border-slate-800' : 'bg-white border-slate-200'}`}>
        {step === 'error' ? (
          <div className="text-center mb-6">
            <h2 className="text-2xl font-bold mb-2">We couldn't check your access</h2>
            <p className="text-sm text-soft">Check your connection and try again. If it keeps happening, sign out and sign back in.</p>
          </div>
        ) : (
          <>
            <div className="text-center mb-6">
              <h2 className="text-2xl font-bold mb-2">Waiting room</h2>
              <p className="text-sm text-soft">
                {step === 'two-factor'
                  ? 'Your role can see company records, so your account needs two-factor before you can go in.'
                  : 'Two-factor is on. An Admin has been told and needs to confirm it was you who set it up.'}
              </p>
            </div>
            <ol className="space-y-3 mb-6">
              {steps.map((item, index) => (
                <li key={item.label} className="flex items-start gap-3 p-3 rounded-xl bg-raised">
                  <span className={`w-6 h-6 shrink-0 rounded-full flex items-center justify-center text-xs font-bold ${item.done ? 'bg-emerald-500/15 text-emerald-500' : 'bg-slate-500/15 text-soft'}`}>
                    {item.done ? '✓' : index + 1}
                  </span>
                  <div>
                    <p className="text-sm font-bold text-ink">{item.label}{item.done && <span className="sr-only"> (done)</span>}</p>
                    <p className="text-xs text-soft mt-0.5">{item.detail}</p>
                  </div>
                </li>
              ))}
            </ol>
          </>
        )}

        {step === 'two-factor' ? (
          <button onClick={() => setIsSettingUp(true)} disabled={isSettingUp} className="w-full py-3 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white rounded-xl font-bold cursor-pointer transition-colors">
            Set up two-factor
          </button>
        ) : (
          <button onClick={recheck} disabled={isChecking} className="w-full py-3 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white rounded-xl font-bold cursor-pointer transition-colors">
            {isChecking ? 'Checking...' : step === 'error' ? 'Try again' : 'Check again'}
          </button>
        )}
        <button onClick={onLogout} className="w-full mt-3 py-2 text-xs text-soft hover:text-ink cursor-pointer">Sign out</button>
      </div>

      {isSettingUp && (
        <TwoFactorModal
          isDarkMode={isDarkMode}
          triggerToast={triggerToast}
          autoOpen
          hideTrigger
          onEnrolled={recheck}
          onClose={() => setIsSettingUp(false)}
        />
      )}
      {showToast && <Toast message={toastMessage} isDarkMode={isDarkMode} />}
    </div>
  );
}
