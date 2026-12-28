import { useState, useEffect, useRef } from 'react';
import { supabase } from '../supabaseClient';
import { getModalOverlayBg, getModalBoxBg } from '../lib/theme';

interface TwoFactorModalProps {
  isDarkMode: boolean;
  triggerToast: (message: string, durationMs?: number) => void;
  /** Skips the clickable trigger row and opens the enrollment flow immediately on mount. */
  autoOpen?: boolean;
  /** Hides the trigger row entirely (used alongside autoOpen for a full-page gate). */
  hideTrigger?: boolean;
  /** Called after a successful verification, in addition to the normal toast/close behavior. */
  onEnrolled?: () => void;
  /** Called when an auto-opened setup is cancelled, finished or fails to start. */
  onClose?: () => void;
  /** Staff accounts always need an authenticator, so the last one cannot be removed. */
  keepOne?: boolean;
}

interface EnrolledDevice {
  id: string;
  name: string;
  createdAt: string;
}

const FIRST_DEVICE_NAME = 'Primary device';
const MAX_NAME_LENGTH = 30;

const SHIELD_PATH =
  'M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z';

// Factors enrolled before device naming existed carry a timestamped
// placeholder name — show something readable instead.
const displayName = (name: string) => (/^Authenticator-\d+$/.test(name) ? 'Original device' : name);

export default function TwoFactorModal({ isDarkMode, triggerToast, autoOpen, hideTrigger, onEnrolled, onClose, keepOne }: TwoFactorModalProps) {
  const [showMfaModal, setShowMfaModal] = useState(false);
  const [mfaSecret, setMfaSecret] = useState('');
  const [mfaQrSvg, setMfaQrSvg] = useState('');
  const [mfaFactorId, setMfaFactorId] = useState('');
  const [mfaTokenCode, setMfaTokenCode] = useState('');
  const [isMfaProcessing, setIsMfaProcessing] = useState(false);
  const isEnrollingRef = useRef(false);

  const [devices, setDevices] = useState<EnrolledDevice[]>([]);
  const [isCheckingFactors, setIsCheckingFactors] = useState(true);
  const [deviceToRemove, setDeviceToRemove] = useState<EnrolledDevice | null>(null);

  const [showNameModal, setShowNameModal] = useState(false);
  const [newDeviceName, setNewDeviceName] = useState('');
  const [nameError, setNameError] = useState<string | null>(null);

  const modalOverlayBg = getModalOverlayBg(isDarkMode);
  const modalBoxBg = getModalBoxBg(isDarkMode);

  const cancelBtnClass = `w-1/2 py-2 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
    isDarkMode ? 'border-slate-800 hover:bg-slate-900 text-slate-400' : 'border-slate-200 hover:bg-slate-100 text-slate-600'
  }`;

  const refreshFactorStatus = async () => {
    try {
      const { data } = await supabase.auth.mfa.listFactors();
      // `.totp` only contains VERIFIED factors
      const list = (data?.totp ?? [])
        .map((f) => ({ id: f.id, name: f.friendly_name || 'Authenticator', createdAt: f.created_at }))
        .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
      setDevices(list);
    } finally {
      setIsCheckingFactors(false);
    }
  };

  useEffect(() => {
    if (!hideTrigger) refreshFactorStatus();
  }, [hideTrigger]);

  const handleRemoveDevice = async () => {
    if (!deviceToRemove) return;
    try {
      setIsMfaProcessing(true);
      if (keepOne) {
        // The authenticator that stays must be a trusted one, or removing
        // this one would send the member back to the waiting room.
        const { data: trusted, error: trustError } = await supabase.rpc('trust_my_two_factor_devices');
        if (trustError || !trusted) throw new Error('Your other device could not be checked. Nothing was removed.');
      }
      const { error } = await supabase.auth.mfa.unenroll({ factorId: deviceToRemove.id });
      if (error) throw error;

      triggerToast(`"${displayName(deviceToRemove.name)}" removed.`);
      setDeviceToRemove(null);

      await refreshFactorStatus();
    } catch (err: unknown) {
      triggerToast((err as Error).message || 'Failed to remove device.');
    } finally {
      setIsMfaProcessing(false);
    }
  };

  const startEnrollment = async (friendlyName: string) => {
    if (isEnrollingRef.current) return;
    isEnrollingRef.current = true;

    try {
      setIsMfaProcessing(true);

      // Clear leftovers from earlier abandoned attempts first.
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
        friendlyName,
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
      onClose?.();
    } finally {
      setIsMfaProcessing(false);
      isEnrollingRef.current = false;
    }
  };

  useEffect(() => {
    if (autoOpen) {
      const initTimer = setTimeout(() => {
        startEnrollment(FIRST_DEVICE_NAME);
      }, 0);

      return () => clearTimeout(initTimer);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoOpen]);

  const openNameModal = () => {
    setNewDeviceName('');
    setNameError(null);
    setShowNameModal(true);
  };

  const handleConfirmName = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newDeviceName.trim();

    if (!trimmed) {
      setNameError('Enter a name for this device.');
      return;
    }
    if (devices.some((d) => displayName(d.name).toLowerCase() === trimmed.toLowerCase())) {
      setNameError('You already have a device with that name. Choose a different one.');
      return;
    }

    setShowNameModal(false);
    startEnrollment(trimmed);
  };

  const handleConfirm2FAVerification = async (e: React.FormEvent) => {
    e.preventDefault();
    if (mfaTokenCode.trim().length !== 6 || !mfaFactorId) return;

    const wasAddingAnother = devices.length > 0;

    try {
      setIsMfaProcessing(true);
      const { error } = await supabase.auth.mfa.challengeAndVerify({
        factorId: mfaFactorId,
        code: mfaTokenCode.trim(),
      });

      if (error) throw error;

      if (keepOne) {
        // Also done before a removal, so a failure here is not the last chance.
        const { error: trustError } = await supabase.rpc('trust_my_two_factor_devices');
        if (trustError) console.error('Trusting the new device failed (non-fatal):', trustError);
      }

      triggerToast(wasAddingAnother ? 'New authenticator added successfully!' : 'Two-Factor Authentication activated successfully!');
      setShowMfaModal(false);
      setMfaTokenCode('');
      await refreshFactorStatus();
      onEnrolled?.();
      onClose?.();
    } catch (err: unknown) {
      console.error('2FA verification challenge rejected:', (err as Error).message);
      triggerToast('Invalid token code. Please try again.');
    } finally {
      setIsMfaProcessing(false);
      isEnrollingRef.current = false;
    }
  };

  const isRemovingLast = devices.length === 1;

  return (
    <>
      {!hideTrigger && (
        devices.length > 0 ? (
          <div className={`p-4 rounded-2xl border space-y-3 ${modalBoxBg}`}>
            <div className="flex items-center gap-3">
              <svg className="w-5 h-5 text-emerald-400 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d={SHIELD_PATH} /></svg>
              <div>
                <h4 className="text-sm font-bold text-ink flex items-center gap-2">
                  2FA Authentication
                  <span className="text-2xs px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-400 font-bold">Enabled</span>
                </h4>
                <p className="text-2xs text-slate-400 mt-0.5">
                  {devices.length === 1
                    ? keepOne
                      ? 'Your role needs an authenticator at all times. Add a second device so a lost phone cannot lock you out.'
                      : 'Add a second device so a lost phone cannot lock you out.'
                    : `${devices.length} authenticator devices registered.`}
                </p>
              </div>
            </div>

            <div className="space-y-2">
              {devices.map((device) => (
                <div key={device.id} className={`flex items-center justify-between p-3 rounded-xl ${isDarkMode ? 'bg-raised' : 'bg-slate-50'}`}>
                  <div className="min-w-0">
                    <p className={`text-xs font-bold truncate ${isDarkMode ? 'text-slate-200' : 'text-slate-800'}`}>{displayName(device.name)}</p>
                    <p className="text-2xs text-slate-500 mt-0.5">
                      Added {new Date(device.createdAt).toLocaleDateString(undefined, { month: 'short', day: '2-digit', year: 'numeric' })}
                    </p>
                  </div>
                  {!(keepOne && devices.length === 1) && (
                    <button
                      type="button"
                      onClick={() => setDeviceToRemove(device)}
                      disabled={isMfaProcessing}
                      className="text-2xs font-bold text-rose-500 hover:text-rose-400 cursor-pointer transition-colors disabled:opacity-50 shrink-0 ml-3"
                    >
                      Remove
                    </button>
                  )}
                </div>
              ))}
            </div>

            <button
              type="button"
              onClick={openNameModal}
              disabled={isMfaProcessing}
              className="w-full py-2 rounded-xl text-2xs font-bold border border-dashed border-indigo-500/40 text-indigo-400 hover:bg-indigo-500/10 transition-colors cursor-pointer disabled:opacity-50"
            >
              + Add another device
            </button>
          </div>
        ) : (
          <div
            onClick={isCheckingFactors ? undefined : () => startEnrollment(FIRST_DEVICE_NAME)}
            className={`p-4 rounded-2xl border flex items-center justify-between hover:bg-slate-500/5 transition-colors cursor-pointer ${modalBoxBg}`}
          >
            <div className="flex items-center gap-3">
              <svg className="w-5 h-5 text-slate-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d={SHIELD_PATH} /></svg>
              <div>
                <h4 className="text-sm font-bold text-ink">Enable 2FA Authentication</h4>
                <p className="text-2xs text-slate-400 mt-0.5">{isMfaProcessing ? 'Configuring secure vault factors...' : 'Add an extra layer of security to your account.'}</p>
              </div>
            </div>
            <svg className="w-4 h-4 text-slate-500" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}><path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" /></svg>
          </div>
        )
      )}

      {/* Fallback for when hideTrigger is set (full-page gate context)
          and the autoOpen enrollment call itself failed — without this,
          there would be no visible way to retry. */}
      {hideTrigger && !showMfaModal && !isMfaProcessing && (
        <button
          type="button"
          onClick={() => startEnrollment(FIRST_DEVICE_NAME)}
          className="px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold cursor-pointer transition-colors"
        >
          Retry 2FA Setup
        </button>
      )}

      {/* Name the new device (only shown when adding an additional one) */}
      {showNameModal && (
        <div className={`fixed inset-0 z-50 overflow-y-auto backdrop-blur ${modalOverlayBg}`}>
          <div className="flex min-h-full items-center justify-center p-4">
            <div className={`w-full max-w-sm p-6 rounded-3xl border shadow-xl animate-fade-in ${modalBoxBg}`}>
              <div className="text-center space-y-2">
                <h3 className="text-sm font-bold tracking-tight">Name This Device</h3>
                <p className="text-2xs text-slate-400">Use a name you will recognise later, like "Backup phone".</p>
              </div>

              <form onSubmit={handleConfirmName} className="space-y-4 mt-5">
                {nameError && (
                  <div className="p-3 text-xs bg-rose-500/10 border border-rose-500/20 text-rose-400 rounded-xl font-medium text-center">
                    {nameError}
                  </div>
                )}
                <input
                  type="text"
                  maxLength={MAX_NAME_LENGTH}
                  value={newDeviceName}
                  onChange={(e) => { setNewDeviceName(e.target.value); setNameError(null); }}
                  placeholder="e.g., Backup phone"
                  autoFocus
                  className={`w-full px-4 py-2 text-sm rounded-xl border focus:outline-hidden focus:border-indigo-500 ${isDarkMode ? 'bg-raised text-white border-slate-800' : 'bg-slate-50 border-slate-200 text-slate-900'}`}
                />
                <div className="flex gap-2 pt-1">
                  <button type="button" onClick={() => setShowNameModal(false)} className={cancelBtnClass}>Cancel</button>
                  <button type="submit" className="w-1/2 py-2 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-xl text-xs shadow-xs cursor-pointer transition-colors">Continue</button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}

      {showMfaModal && (
        <div className={`fixed inset-0 z-50 overflow-y-auto ${modalOverlayBg}`}>
          <div className="flex min-h-full items-center justify-center p-4">
            <div className={`w-full max-w-sm p-6 rounded-2xl border shadow-xl animate-fade-in ${modalBoxBg}`}>
              <div className="text-center space-y-2">
                <h3 className="text-sm font-bold tracking-tight">Configure Authenticator App</h3>
                <p className="text-2xs text-slate-400">Scan this code using an app like Google Authenticator or 1Password.</p>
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
                  <p className="text-2xs text-slate-500">QR code unavailable. Use the manual key below instead.</p>
                </div>
              )}

              {mfaSecret && (
                <div className="mb-5 -mt-1 text-center">
                  <p className="text-2xs text-slate-500 mb-1">Or enter this key manually</p>
                  <p className={`text-2xs font-mono tracking-wider break-all px-3 py-2 rounded-lg ${isDarkMode ? 'bg-raised text-slate-300' : 'bg-slate-100 text-slate-700'}`}>{mfaSecret}</p>
                </div>
              )}

              <form onSubmit={handleConfirm2FAVerification} className="space-y-4">
                <div className="space-y-1">
                  <label className="text-2xs font-bold text-slate-400 block text-center">Enter 6-Digit Code</label>
                  <input
                    type="text" placeholder="000000" maxLength={6} value={mfaTokenCode}
                    onChange={(e) => setMfaTokenCode(e.target.value.replace(/\D/g, ''))}
                    className={`w-full text-center tracking-widest text-base font-black px-4 py-2 rounded-xl border focus:outline-hidden focus:border-indigo-500 bg-raised text-white border-slate-800 ${!isDarkMode && 'bg-slate-50 border-slate-200 text-slate-900'}`}
                    required
                  />
                </div>

                <div className="flex gap-2 pt-1">
                  <button type="button" onClick={() => { setShowMfaModal(false); setMfaTokenCode(''); onClose?.(); }} className={cancelBtnClass}>Cancel</button>
                  <button type="submit" disabled={isMfaProcessing || mfaTokenCode.length !== 6} className={`w-1/2 py-2 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white font-bold rounded-xl text-xs shadow-xs cursor-pointer transition-colors`}>
                    {isMfaProcessing ? 'Verifying...' : 'Verify & Enable'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}

      {deviceToRemove && (
        <div className={`fixed inset-0 z-50 overflow-y-auto backdrop-blur ${modalOverlayBg}`}>
          <div className="flex min-h-full items-center justify-center p-4">
            <div className={`w-full max-w-sm p-6 rounded-3xl border shadow-xl animate-fade-in ${modalBoxBg}`}>
              <div className="text-center space-y-2">
                <h3 className="text-sm font-bold tracking-tight">Remove "{displayName(deviceToRemove.name)}"?</h3>
                <p className="text-2xs text-slate-400">
                  {isRemovingLast
                    ? "This is your only authenticator. Your account will be less secure."
                    : "That device will stop working for sign-in and password resets. You can still use your other authenticator."}
                </p>
              </div>
              <div className="flex gap-2 pt-5">
                <button type="button" onClick={() => setDeviceToRemove(null)} disabled={isMfaProcessing} className={`${cancelBtnClass} disabled:opacity-50`}>Cancel</button>
                <button type="button" onClick={handleRemoveDevice} disabled={isMfaProcessing} className="w-1/2 py-2 bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white font-bold rounded-xl text-xs cursor-pointer transition-colors">
                  {isMfaProcessing ? 'Removing...' : 'Remove device'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
