import { useState } from 'react';
import { supabase } from '../supabaseClient';

interface MfaChallengeModalProps {
  isDarkMode: boolean;
  factorId: string;
  onVerified: () => void;
  onCancel: () => void;
}

/**
 * Shown after a successful password sign-in when the account has a
 * verified TOTP factor and the session hasn't completed the AAL2
 * step-up yet. This is the piece that was missing entirely before —
 * TwoFactorModal.tsx only ever handled enrollment, never the actual
 * login-time challenge, meaning 2FA was never really enforced at sign-in
 * for anyone, regardless of tier.
 */
export default function MfaChallengeModal({ isDarkMode, factorId, onVerified, onCancel }: MfaChallengeModalProps) {
  const [code, setCode] = useState('');
  const [isVerifying, setIsVerifying] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const modalBoxBg = isDarkMode ? 'bg-[#0B0F19] border-slate-800 text-white' : 'bg-white border-slate-200 text-slate-900';

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    if (code.trim().length !== 6) return;

    try {
      setIsVerifying(true);
      setError(null);

      const { data: challenge, error: challengeError } = await supabase.auth.mfa.challenge({ factorId });
      if (challengeError) throw challengeError;

      const { error: verifyError } = await supabase.auth.mfa.verify({
        factorId,
        challengeId: challenge.id,
        code: code.trim(),
      });
      if (verifyError) throw verifyError;

      onVerified();
    } catch (err: unknown) {
      console.error('MFA challenge verification failed:', err);
      setError('Invalid code. Please try again.');
    } finally {
      setIsVerifying(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-md">
      <div className={`w-full max-w-sm p-6 rounded-2xl border shadow-xl animate-fade-in ${modalBoxBg}`}>
        <div className="text-center space-y-2 mb-5">
          <h3 className="text-sm font-bold tracking-tight">Two-Factor Verification</h3>
          <p className="text-[11px] text-slate-400">Enter the 6-digit code from your authenticator app to finish signing in.</p>
        </div>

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
  );
}
