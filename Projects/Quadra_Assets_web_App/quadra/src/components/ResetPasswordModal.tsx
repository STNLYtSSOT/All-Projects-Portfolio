import { useState, useEffect } from 'react';
import { supabase } from '../supabaseClient';
import { stopPushOnOtherDevices } from '../lib/push';
import { MIN_PASSWORD_LENGTH, findPasswordProblem } from '../lib/password';
import LoadingSpinner from './LoadingSpinner';

interface ResetPasswordModalProps {
  onDone: () => void;
}

type Step = 'checking' | 'verify' | 'form' | 'success';

interface DeviceOption {
  id: string;
  name: string;
}

const STRENGTH_LABELS = ['Too weak', 'Weak', 'Fair', 'Good', 'Strong'];
const STRENGTH_BAR = ['bg-slate-700', 'bg-rose-500', 'bg-amber-500', 'bg-sky-500', 'bg-emerald-500'];
const STRENGTH_TEXT = ['text-slate-500', 'text-rose-400', 'text-amber-400', 'text-sky-400', 'text-emerald-400'];

function getStrength(pw: string): number {
  let score = 0;
  if (pw.length >= MIN_PASSWORD_LENGTH) score++;
  if (/[a-z]/.test(pw) && /[A-Z]/.test(pw)) score++;
  if (/\d/.test(pw)) score++;
  if (/[^A-Za-z0-9]/.test(pw)) score++;
  return score;
}

// Factors enrolled before device naming existed carry a timestamped
// placeholder name — show something readable instead.
const displayName = (name: string) => (/^Authenticator-\d+$/.test(name) ? 'Original device' : name);

const clearRecoveryUrl = () => {
  window.history.replaceState(null, '', window.location.pathname);
};

/** Progress chips. `current` is the active index; anything before it is done. */
function StepIndicator({ labels, current }: { labels: string[]; current: number }) {
  return (
    <div className="flex flex-wrap items-center justify-center gap-2 mb-6">
      {labels.map((label, i) => {
        const done = i < current;
        const active = i === current;
        const chipClass = done
          ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20'
          : active
            ? 'bg-sky-500/10 text-sky-400 border-sky-500/20'
            : 'bg-slate-800/60 text-slate-500 border-slate-800';
        return (
          <div key={label} className="flex items-center gap-2">
            {i > 0 && <span className={`w-5 border-t ${done || active ? 'border-emerald-500/40' : 'border-slate-700'}`} />}
            <span className={`text-[10px] font-black font-mono px-2 py-0.5 rounded-md border ${chipClass}`}>
              {done ? '✓' : String(i + 1).padStart(2, '0')}
            </span>
            <span className={`text-[10px] font-semibold ${done ? 'text-slate-400' : active ? 'text-slate-300' : 'text-slate-500'}`}>{label}</span>
          </div>
        );
      })}
    </div>
  );
}

export default function ResetPasswordModal({ onDone }: ResetPasswordModalProps) {
  const [step, setStep] = useState<Step>('checking');
  const [requiresVerify, setRequiresVerify] = useState(false);

  // Authenticator step
  const [devices, setDevices] = useState<DeviceOption[]>([]);
  const [selectedFactorId, setSelectedFactorId] = useState('');
  const [showPicker, setShowPicker] = useState(false);
  const [code, setCode] = useState('');

  // New password step
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const strength = getStrength(password);
  const meetsLength = password.length >= MIN_PASSWORD_LENGTH;
  const matches = confirm.length > 0 && password === confirm;
  const selectedDevice = devices.find((d) => d.id === selectedFactorId);

  const inputClass =
    'w-full px-4 py-3 pr-11 border rounded-xl placeholder-slate-500 focus:outline-hidden focus:border-sky-500/80 transition-colors text-sm bg-[#161C2A] border-slate-800 text-white';

  const stepLabels = requiresVerify ? ['Verify', 'New password', 'Done'] : ['New password', 'Done'];
  const stepIndex =
    step === 'success' ? stepLabels.length : step === 'verify' ? 0 : requiresVerify ? 1 : 0;

  // A recovery link only proves access to the email inbox. If the account has
  // an authenticator, the session must step up (AAL2) before Supabase allows a
  // password change — this decides whether that step is still needed.
  const checkAssurance = async (): Promise<'verify' | 'form'> => {
    const { data: aal, error: aalError } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
    if (aalError || !aal || aal.nextLevel !== 'aal2' || aal.currentLevel === 'aal2') return 'form';

    const { data: factorsData } = await supabase.auth.mfa.listFactors();
    const list = (factorsData?.totp ?? []).map((f) => ({ id: f.id, name: f.friendly_name || 'Authenticator' }));
    if (list.length === 0) return 'form';

    setDevices(list);
    setSelectedFactorId((prev) => prev || list[0].id);
    setRequiresVerify(true);
    return 'verify';
  };

  useEffect(() => {
    let cancelled = false;

    const init = async () => {
      const next = await checkAssurance();
      if (!cancelled) setStep(next);
    };

    init();
    return () => { cancelled = true; };
    
  }, []);

  const handleVerifyCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (code.trim().length !== 6 || !selectedFactorId) return;

    try {
      setLoading(true);
      setError(null);

      const { data: challenge, error: challengeError } = await supabase.auth.mfa.challenge({ factorId: selectedFactorId });
      if (challengeError) throw challengeError;

      const { error: verifyError } = await supabase.auth.mfa.verify({
        factorId: selectedFactorId,
        challengeId: challenge.id,
        code: code.trim(),
      });
      if (verifyError) throw verifyError;

      setCode('');
      setStep('form');
    } catch (err: unknown) {
      console.error('Reset MFA verification failed:', err);
      setError(
        (err as { status?: number }).status === 429
          ? 'Too many attempts. Wait a moment and try again.'
          : "That code didn't work. Check your authenticator app and try again."
      );
    } finally {
      setLoading(false);
    }
  };

  const handlePickDevice = (id: string) => {
    setSelectedFactorId(id);
    setShowPicker(false);
    setCode('');
    setError(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!meetsLength) {
      setError(`Password must be at least ${MIN_PASSWORD_LENGTH} characters long.`);
      return;
    }
    if (password !== confirm) {
      setError('Passwords do not match.');
      return;
    }

    try {
      setLoading(true);
      const problem = await findPasswordProblem(password);
      if (problem) {
        setError(problem);
        return;
      }
      const { error: updateError } = await supabase.auth.updateUser({ password });

      if (updateError) {
        if (updateError.code === 'insufficient_aal' || updateError.message.toLowerCase().includes('aal2')) {
          // The step-up is missing or has lapsed — send them back to verify.
          const next = await checkAssurance();
          if (next === 'verify') {
            setStep('verify');
            setError('Verify your authenticator code first, then choose a new password.');
            return;
          }
        }
        if (updateError.message.toLowerCase().includes('session')) {
          throw new Error('This reset link has expired. Cancel and request a new one.');
        }
        throw updateError;
      }

      // Awaited BEFORE signOut so the request still has a valid token.
      try {
        const { error: emailError } = await supabase.functions.invoke('send-account-email', { body: { type: 'password_changed' } });
        if (emailError) console.error('Password-change email failed (non-fatal):', emailError);
      } catch (emailErr) {
        console.error('Password-change email failed (non-fatal):', emailErr);
      }

      await stopPushOnOtherDevices();

      // Global scope: a password reset should also end any other live sessions.
      await supabase.auth.signOut({ scope: 'global' });
      setStep('success');
    } catch (err: unknown) {
      console.error('Password reset failed:', err);
      setError(err instanceof Error ? err.message : 'Failed to update password. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleCancel = async () => {
    await supabase.auth.signOut({ scope: 'local' });
    clearRecoveryUrl();
    onDone();
  };

  const handleFinish = () => {
    clearRecoveryUrl();
    onDone();
  };

  const errorBanner = error && (
    <div className="p-3 text-xs bg-rose-500/10 border border-rose-500/20 text-rose-400 rounded-xl font-medium">
      {error}
    </div>
  );

  return (
    <div className="fixed inset-0 z-60 overflow-y-auto bg-black/70 backdrop-blur-md">
      <div className="flex min-h-full items-center justify-center p-4">
        <div className="relative w-full max-w-md rounded-3xl shadow-2xl bg-[#0B0F19] border border-slate-800 text-white p-6 sm:p-8 flex flex-col items-center text-center animate-fade-in">

          {step === 'checking' && (
            <div className="py-10">
              <LoadingSpinner isDarkMode={true} message="Checking your account..." />
            </div>
          )}

          {step !== 'checking' && <StepIndicator labels={stepLabels} current={stepIndex} />}

          {/* STEP: verify authenticator (accounts with 2FA only) */}
          {step === 'verify' && (
            <>
              <div className="w-20 h-20 rounded-2xl bg-sky-500/10 border border-sky-500/20 flex items-center justify-center mb-6 relative">
                <svg className="w-9 h-9 text-sky-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75L11.25 15 15 9.75m-3-7.036A11.959 11.959 0 013.598 6 11.99 11.99 0 003 9.749c0 5.592 3.824 10.29 9 11.623 5.176-1.332 9-6.03 9-11.622 0-1.31-.21-2.571-.598-3.751h-.152c-3.196 0-6.1-1.248-8.25-3.285z" />
                </svg>
                <span className="absolute inset-0 rounded-2xl border border-sky-400/30 animate-ping opacity-40" />
              </div>

              <h2 className="text-2xl font-extrabold tracking-tight mb-2">Verify it's you</h2>
              <p className="text-slate-400 text-sm leading-relaxed max-w-xs mb-6">
                This account uses two-factor authentication. Enter the 6-digit code from your authenticator app to continue.
              </p>

              <form onSubmit={handleVerifyCode} className="w-full space-y-4 text-left">
                {errorBanner}

                {devices.length > 1 && (
                  <div className="text-center">
                    <p className="text-[11px] text-slate-500">
                      Verifying with{' '}
                      <span className="font-semibold text-slate-300">{selectedDevice ? displayName(selectedDevice.name) : 'your authenticator'}</span>
                    </p>
                    <button
                      type="button"
                      onClick={() => setShowPicker((prev) => !prev)}
                      disabled={loading}
                      className="mt-1 text-[11px] font-semibold text-sky-400 hover:underline cursor-pointer disabled:opacity-50"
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
                                isSelected ? 'border-sky-500 bg-sky-500/10' : 'border-slate-800 bg-[#161C2A] hover:border-slate-700'
                              }`}
                            >
                              <span className="font-semibold text-slate-200 truncate">{displayName(device.name)}</span>
                              {isSelected && (
                                <svg className="w-3.5 h-3.5 text-sky-400 shrink-0 ml-2" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}><path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" /></svg>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}

                <input
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  placeholder="000000"
                  maxLength={6}
                  value={code}
                  onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
                  autoFocus
                  required
                  className="w-full text-center tracking-widest text-base font-black px-4 py-3 rounded-xl border focus:outline-hidden focus:border-sky-500/80 bg-[#161C2A] text-white border-slate-800"
                />

                <button
                  type="submit"
                  disabled={loading || code.length !== 6}
                  className="w-full py-3 rounded-xl bg-sky-500 hover:bg-sky-600 disabled:opacity-50 disabled:cursor-not-allowed text-white font-semibold text-sm transition-colors cursor-pointer shadow-lg shadow-sky-500/20 active:scale-95"
                >
                  {loading ? 'Verifying...' : 'Verify'}
                </button>

                <button
                  type="button"
                  onClick={handleCancel}
                  disabled={loading}
                  className="w-full text-xs text-slate-500 hover:text-slate-300 transition-colors cursor-pointer disabled:opacity-50"
                >
                  Cancel
                </button>
              </form>
            </>
          )}

          {/* STEP: choose the new password */}
          {step === 'form' && (
            <>
              <div className="w-20 h-20 rounded-2xl bg-sky-500/10 border border-sky-500/20 flex items-center justify-center mb-6 relative">
                <svg className="w-9 h-9 text-sky-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M16.5 10.5V6.75a4.5 4.5 0 10-9 0v3.75m-.75 11.25h10.5a2.25 2.25 0 002.25-2.25v-6.75a2.25 2.25 0 00-2.25-2.25H6.75a2.25 2.25 0 00-2.25 2.25v6.75a2.25 2.25 0 002.25 2.25z" />
                </svg>
                <span className="absolute inset-0 rounded-2xl border border-sky-400/30 animate-ping opacity-40" />
              </div>

              <h2 className="text-2xl font-extrabold tracking-tight mb-2">Set a new password</h2>
              <p className="text-slate-400 text-sm leading-relaxed max-w-xs mb-6">
                Choose a strong password you haven't used elsewhere.
              </p>

              <form onSubmit={handleSubmit} className="w-full space-y-4 text-left">
                {errorBanner}

                <div className="space-y-1.5">
                  <label className="text-sm font-medium text-slate-300">New Password</label>
                  <div className="relative">
                    <input
                      type={showPassword ? 'text' : 'password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Enter new password"
                      autoComplete="new-password"
                      autoFocus
                      required
                      className={inputClass}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer"
                      aria-label={showPassword ? 'Hide passwords' : 'Show passwords'}
                    >
                      {showPassword ? (
                        <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 011.563-3.029m5.858.908a3 3 0 114.243 4.243M9.878 9.878l4.242 4.242M9.88 9.88l-3.29-3.29m7.532 7.532l3.29 3.29M3 3l18 18" /></svg>
                      ) : (
                        <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" /><path strokeLinecap="round" strokeLinejoin="round" d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" /></svg>
                      )}
                    </button>
                  </div>

                  {/* Strength meter */}
                  {password.length > 0 && (
                    <div className="pt-1">
                      <div className="flex gap-1">
                        {[0, 1, 2, 3].map((i) => (
                          <span key={i} className={`h-1 flex-1 rounded-full transition-colors ${i < strength ? STRENGTH_BAR[strength] : 'bg-slate-800'}`} />
                        ))}
                      </div>
                      <p className={`text-[10px] font-semibold mt-1 ${STRENGTH_TEXT[strength]}`}>{STRENGTH_LABELS[strength]}</p>
                    </div>
                  )}
                </div>

                <div className="space-y-1.5">
                  <label className="text-sm font-medium text-slate-300">Confirm Password</label>
                  <input
                    type={showPassword ? 'text' : 'password'}
                    value={confirm}
                    onChange={(e) => setConfirm(e.target.value)}
                    placeholder="Re-enter new password"
                    autoComplete="new-password"
                    required
                    className={inputClass}
                  />
                </div>

                {/* Live requirements */}
                <div className="space-y-1.5 pt-1">
                  {[
                    { ok: meetsLength, text: `At least ${MIN_PASSWORD_LENGTH} characters` },
                    { ok: matches, text: 'Both passwords match' },
                  ].map(({ ok, text }) => (
                    <div key={text} className="flex items-center gap-2">
                      <span className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 transition-colors ${ok ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-400' : 'border-slate-700 text-transparent'}`}>
                        <svg className="w-2.5 h-2.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3.5}><path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" /></svg>
                      </span>
                      <p className={`text-xs ${ok ? 'text-slate-300' : 'text-slate-500'}`}>{text}</p>
                    </div>
                  ))}
                </div>

                <button
                  type="submit"
                  disabled={loading || !meetsLength || !matches}
                  className="w-full py-3 mt-2 rounded-xl bg-sky-500 hover:bg-sky-600 disabled:opacity-50 disabled:cursor-not-allowed text-white font-semibold text-sm transition-colors cursor-pointer shadow-lg shadow-sky-500/20 active:scale-95"
                >
                  {loading ? 'Updating...' : 'Update Password'}
                </button>

                <button
                  type="button"
                  onClick={handleCancel}
                  disabled={loading}
                  className="w-full text-xs text-slate-500 hover:text-slate-300 transition-colors cursor-pointer disabled:opacity-50"
                >
                  Cancel
                </button>
              </form>
            </>
          )}

          {/* STEP: done */}
          {step === 'success' && (
            <>
              <div className="w-20 h-20 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center mb-6 relative">
                <svg className="w-9 h-9 text-emerald-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75L11.25 15 15 9.75M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
                <span className="absolute inset-0 rounded-2xl border border-emerald-400/30 animate-ping opacity-40" />
              </div>

              <h2 className="text-2xl font-extrabold tracking-tight mb-2">Password updated</h2>
              <p className="text-slate-400 text-sm leading-relaxed max-w-xs mb-6">
                Your password has been changed successfully.
              </p>

              <div className="w-full border-t border-slate-800 mb-6" />

              <div className="w-full space-y-3 text-left mb-8">
                {[
                  { step: '01', text: 'You were signed out of all devices' },
                  { step: '02', text: 'A confirmation email is on its way' },
                  { step: '03', text: 'Sign in with your new password' },
                ].map(({ step: s, text }) => (
                  <div key={s} className="flex items-center gap-3">
                    <span className="text-[10px] font-black font-mono px-2 py-0.5 rounded-md bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 shrink-0">{s}</span>
                    <p className="text-xs text-slate-300">{text}</p>
                  </div>
                ))}
              </div>

              <button
                onClick={handleFinish}
                className="w-full py-3 rounded-xl bg-sky-500 hover:bg-sky-600 text-white font-semibold text-sm transition-colors cursor-pointer shadow-lg shadow-sky-500/20 active:scale-95"
              >
                Go to Sign In
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
