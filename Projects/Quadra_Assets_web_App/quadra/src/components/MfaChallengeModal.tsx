import { useState, useEffect } from 'react';
import { supabase } from '../supabaseClient';

interface MfaChallengeModalProps {
  isDarkMode: boolean;
  /** The factor to try first. All other verified factors are loaded for the device picker. */
  factorId: string;
  onVerified: () => void;
  onCancel: () => void;
}

interface DeviceOption {
  id: string;
  name: string;
}

// Factors enrolled before device naming existed carry a timestamped
// placeholder name — show something readable instead.
const displayName = (name: string) => (/^Authenticator-\d+$/.test(name) ? 'Original device' : name);

/**
 * Shown after a successful password sign-in when the account has a
 * verified TOTP factor and the session hasn't completed the AAL2
 * step-up yet. This is the piece that was missing entirely before —
 * TwoFactorModal.tsx only ever handled enrollment, never the actual
 * login-time challenge, meaning 2FA was never really enforced at sign-in
 * for anyone, regardless of tier.
 *
 * When the account has more than one authenticator, a picker lets the
 * person switch devices — so a lost phone doesn't lock them out while a
 * backup device is still available.
 */
export default function MfaChallengeModal({ isDarkMode, factorId, onVerified, onCancel }: MfaChallengeModalProps) {
  const [devices, setDevices] = useState<DeviceOption[]>([]);
  const [selectedFactorId, setSelectedFactorId] = useState(factorId);
  const [showPicker, setShowPicker] = useState(false);
  const [code, setCode] = useState('');
  const [isVerifying, setIsVerifying] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const modalBoxBg = isDarkMode ? 'bg-[#0B0F19] border-slate-800 text-white' : 'bg-white border-slate-200 text-slate-900';
  const selectedDevice = devices.find((d) => d.id === selectedFactorId);

  useEffect(() => {
    let cancelled = false;

    const loadDevices = async () => {
      const { data } = await supabase.auth.mfa.listFactors();
      if (cancelled) return;
      const list = (data?.totp ?? []).map((f) => ({ id: f.id, name: f.friendly_name || 'Authenticator' }));
      if (list.length > 0) setDevices(list);
    };

    loadDevices();
    return () => { cancelled = true; };
  }, []);

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    if (code.trim().length !== 6) return;

    try {
      setIsVerifying(true);
      setError(null);

      const { data: challenge, error: challengeError } = await supabase.auth.mfa.challenge({ factorId: selectedFactorId });
      if (challengeError) throw challengeError;

      const { error: verifyError } = await supabase.auth.mfa.verify({
        factorId: selectedFactorId,
        challengeId: challenge.id,
        code: code.trim(),
      });
      if (verifyError) throw verifyError;

      onVerified();
    } catch (err: unknown) {
      console.error('MFA challenge verification failed:', err);
      setError(
        (err as { status?: number }).status === 429
          ? 'Too many attempts. Please wait a moment and try again.'
          : 'Invalid code. Please try again.'
      );
    } finally {
      setIsVerifying(false);
    }
  };

  const handlePickDevice = (id: string) => {
    setSelectedFactorId(id);
    setShowPicker(false);
    setCode('');
    setError(null);
  };

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-black/70 backdrop-blur-md">
      <div className="flex min-h-full items-center justify-center p-4">
        <div className={`w-full max-w-sm p-6 rounded-2xl border shadow-xl animate-fade-in ${modalBoxBg}`}>
          <div className="text-center space-y-2 mb-5">
            <h3 className="text-sm font-bold tracking-tight">Two-Factor Verification</h3>
            <p className="text-[11px] text-slate-400">Enter the 6-digit code from your authenticator app to finish signing in.</p>
          </div>

          {devices.length > 1 && (
            <div className="mb-4 text-center">
              <p className="text-[10px] text-slate-500">
                Verifying with{' '}
                <span className={`font-semibold ${isDarkMode ? 'text-slate-300' : 'text-slate-700'}`}>
                  {selectedDevice ? displayName(selectedDevice.name) : 'your authenticator'}
                </span>
              </p>
              <button
                type="button"
                onClick={() => setShowPicker((prev) => !prev)}
                disabled={isVerifying}
                className="mt-1 text-[10px] font-semibold text-sky-400 hover:underline cursor-pointer disabled:opacity-50"
              >
                {showPicker ? 'Hide devices' : 'Use a different device'}
              </button>

              {showPicker && (
                <div className="mt-3 space-y-1.5 text-left">
                  {devices.map((device) => {
                    const isSelected = device.id === selectedFactorId;
                    return (
                      <button
                        key={device.id}
                        type="button"
                        onClick={() => handlePickDevice(device.id)}
                        className={`w-full flex items-center justify-between px-3 py-2 rounded-xl border text-xs transition-colors cursor-pointer ${
                          isSelected
                            ? 'border-indigo-500 bg-indigo-500/10'
                            : isDarkMode
                              ? 'border-slate-800 bg-[#161C2A] hover:border-slate-700'
                              : 'border-slate-200 bg-slate-50 hover:border-slate-300'
                        }`}
                      >
                        <span className={`font-semibold truncate ${isDarkMode ? 'text-slate-200' : 'text-slate-800'}`}>{displayName(device.name)}</span>
                        {isSelected && (
                          <svg className="w-3.5 h-3.5 text-indigo-400 shrink-0 ml-2" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}><path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" /></svg>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {error && (
            <div className="mb-4 p-3 text-xs bg-rose-500/10 border border-rose-500/20 text-rose-400 rounded-xl font-medium text-center">
              {error}
            </div>
          )}

          <form onSubmit={handleVerify} className="space-y-4">
            <input
              type="text"
              placeholder="000000"
              maxLength={6}
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
              autoFocus
              className={`w-full text-center tracking-widest text-base font-black px-4 py-2 rounded-xl border focus:outline-hidden focus:border-indigo-500 bg-[#161C2A] text-white border-slate-800 ${!isDarkMode && 'bg-slate-50 border-slate-200 text-slate-900'}`}
              required
            />

            <div className="flex gap-2 pt-1">
              <button
                type="button"
                onClick={onCancel}
                disabled={isVerifying}
                className={`w-1/2 py-2 rounded-xl text-xs font-semibold border transition-colors cursor-pointer disabled:opacity-50 ${isDarkMode ? 'border-slate-800 hover:bg-slate-900 text-slate-400' : 'border-slate-200 hover:bg-slate-100 text-slate-600'}`}
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isVerifying || code.length !== 6}
                className="w-1/2 py-2 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white font-bold rounded-xl text-xs shadow-xs cursor-pointer transition-colors"
              >
                {isVerifying ? 'Verifying...' : 'Verify'}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
