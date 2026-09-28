import { useState, useEffect, useRef} from 'react';
import { supabase } from '../supabaseClient';
import { getModalOverlayBg, getModalBoxBg } from '../lib/theme';

interface TwoFactorModalProps {
  isDarkMode: boolean;
  triggerToast: (message: string, durationMs?: number) => void;
  /** Hides the Cancel button and prevents dismissing without enrolling. */
  mandatory?: boolean;
  /** Skips the clickable trigger row and opens the enrollment flow immediately on mount. */
  autoOpen?: boolean;
  /** Hides the trigger row entirely (used alongside autoOpen for a full-page gate). */
  hideTrigger?: boolean;
  /** Called after a successful verification, in addition to the normal toast/close behavior. */
  onEnrolled?: () => void;
}

export default function TwoFactorModal({ isDarkMode, triggerToast, mandatory, autoOpen, hideTrigger, onEnrolled }: TwoFactorModalProps) {
  const [showMfaModal, setShowMfaModal] = useState(false);
  const [mfaSecret, setMfaSecret] = useState('');
  const [mfaQrSvg, setMfaQrSvg] = useState('');
  const [mfaFactorId, setMfaFactorId] = useState('');
  const [mfaTokenCode, setMfaTokenCode] = useState('');
  const [isMfaProcessing, setIsMfaProcessing] = useState(false);
  const isEnrollingRef = useRef(false);

  const modalOverlayBg = getModalOverlayBg(isDarkMode);
  const modalBoxBg = getModalBoxBg(isDarkMode);

  const handleInitialize2FA = async () => {
    if (isEnrollingRef.current) return;
    isEnrollingRef.current = true;
    
    try {
      setIsMfaProcessing(true);

      const { data: existingFactors } = await supabase.auth.mfa.listFactors();
      const staleFactors = existingFactors?.all?.filter(
        (factor) => factor.factor_type === 'totp' && factor.status === 'unverified'
      ) ?? [];
      for (const factor of staleFactors) {
          await supabase.auth.mfa.unenroll({ factorId: factor.id });
      }

      const { data, error } = await supabase.auth.mfa.enroll({
      factorType: 'totp',
      issuer: 'Quadra Assets Corp',
      friendlyName: `Authenticator-${Date.now()}`,
      });

      if (error) throw error;
      if (!data?.totp?.qr_code) {
        throw new Error('Authenticator setup did not return a QR code. Please try again.');
      }

      setMfaFactorId(data.id);
      setMfaSecret(data.totp.secret);
      setMfaQrSvg(data.totp.qr_code);
      setShowMfaModal(true);
    } catch (err: unknown) {
      console.error('2FA initialization failed:', (err as Error).message);
      triggerToast((err as Error).message || 'Failed to start 2FA enrollment.');
    } finally {
      setIsMfaProcessing(false);
      isEnrollingRef.current = false;
    }
  };

  useEffect(() => {
    if (autoOpen) {
      const initTimer = setTimeout(() => {
        handleInitialize2FA();
      }, 0);
      
      return () => clearTimeout(initTimer);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoOpen]);

  const handleConfirm2FAVerification = async (e: React.FormEvent) => {
    e.preventDefault();
    if (mfaTokenCode.trim().length !== 6 || !mfaFactorId) return;

    try {
      setIsMfaProcessing(true);
      const { error } = await supabase.auth.mfa.challengeAndVerify({
        factorId: mfaFactorId,
        code: mfaTokenCode.trim(),
      });

      if (error) throw error;

      triggerToast('Two-Factor Authentication activated successfully!');
      setShowMfaModal(false);
      setMfaTokenCode('');
      onEnrolled?.();
    } catch (err: unknown) {
      console.error('2FA verification challenge rejected:', (err as Error).message);
      alert('Invalid token code. Verification check failed, please try again.');
    } finally {
      setIsMfaProcessing(false);
      isEnrollingRef.current = false;
    }
  };

  return (
    <>
      {!hideTrigger && (
        <div
          onClick={handleInitialize2FA}
          className={`p-4 rounded-2xl border flex items-center justify-between hover:bg-slate-500/5 transition-colors cursor-pointer ${getModalBoxBg(isDarkMode)}`}
        >
          <div className="flex items-center gap-3">
            <svg className="w-5 h-5 text-slate-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" /></svg>
            <div>
              <h4 className="text-xs font-bold text-slate-200">Enable 2FA Authentication</h4>
              <p className="text-[10px] text-slate-400 mt-0.5">{isMfaProcessing ? 'Configuring secure vault factors...' : 'Add an extra layer of security to your account.'}</p>
            </div>
          </div>
          <svg className="w-4 h-4 text-slate-500" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}><path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" /></svg>
        </div>
      )}

      {/* Fallback for when hideTrigger is set (full-page gate context)
          and the autoOpen enrollment call itself failed — without this,
          there would be no visible way to retry. */}
      {hideTrigger && !showMfaModal && !isMfaProcessing && (
        <button
          type="button"
          onClick={handleInitialize2FA}
          className="px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold cursor-pointer transition-colors"
        >
          Retry 2FA Setup
        </button>
      )}

      {showMfaModal && (
        <div className={`fixed inset-0 z-50 flex items-center justify-center p-4 ${modalOverlayBg}`}>
          <div className={`w-full max-w-sm p-6 rounded-2xl border shadow-xl animate-fade-in ${modalBoxBg}`}>
            <div className="text-center space-y-2">
              <h3 className="text-sm font-bold tracking-tight">Configure Authenticator App</h3>
              <p className="text-[11px] text-slate-400">Scan this code using an app like Google Authenticator or 1Password.</p>
              {mandatory && (
                <p className="text-[10px] text-amber-400 font-medium pt-1">Two-factor authentication is required for your account tier before you can continue.</p>
              )}
            </div>

            {/* qr_code is a data URI (data:image/svg+xml;base64,...), not
                raw SVG markup — must be rendered via an img src, not
                dangerouslySetInnerHTML (which just inserted it as
                invisible white-on-white text — the original blank-box bug). */}
            {mfaQrSvg ? (
              <div className="my-5 p-3 bg-white rounded-xl flex items-center justify-center w-48 h-48 mx-auto">
                <img src={mfaQrSvg} alt="2FA QR Code" className="w-full h-full object-contain" />
              </div>
            ) : (
              <div className="my-5 p-3 bg-white rounded-xl flex items-center justify-center w-48 h-48 mx-auto text-center">
                <p className="text-[10px] text-slate-500">QR code unavailable. Use the manual key below instead.</p>
              </div>
            )}

            {mfaSecret && (
              <div className="mb-5 -mt-1 text-center">
                <p className="text-[9px] uppercase tracking-wider text-slate-500 mb-1">Or enter this key manually</p>
                <p className={`text-[11px] font-mono tracking-wider break-all px-3 py-2 rounded-lg ${isDarkMode ? 'bg-[#161C2A] text-slate-300' : 'bg-slate-100 text-slate-700'}`}>{mfaSecret}</p>
              </div>
            )}

            <form onSubmit={handleConfirm2FAVerification} className="space-y-4">
              <div className="space-y-1">
                <label className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block text-center">Enter 6-Digit Code</label>
                <input
                  type="text" placeholder="000000" maxLength={6} value={mfaTokenCode}
                  onChange={(e) => setMfaTokenCode(e.target.value.replace(/\D/g, ''))}
                  className={`w-full text-center tracking-widest text-base font-black px-4 py-2 rounded-xl border focus:outline-hidden focus:border-indigo-500 bg-[#161C2A] text-white border-slate-800 ${!isDarkMode && 'bg-slate-50 border-slate-200 text-slate-900'}`}
                  required
                />
              </div>

              <div className="flex gap-2 pt-1">
                {!mandatory && (
                  <button type="button" onClick={() => setShowMfaModal(false)} className={`w-1/2 py-2 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${isDarkMode ? 'border-slate-800 hover:bg-slate-900 text-slate-400' : 'border-slate-200 hover:bg-slate-100 text-slate-600'}`}>Cancel</button>
                )}
                <button type="submit" disabled={isMfaProcessing || mfaTokenCode.length !== 6} className={`${mandatory ? 'w-full' : 'w-1/2'} py-2 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white font-bold rounded-xl text-xs shadow-xs cursor-pointer transition-colors`}>
                  {isMfaProcessing ? 'Verifying...' : 'Verify & Enable'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}