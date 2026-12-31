import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { supabase } from '../supabaseClient';
import { readInvokeError } from '../lib/functionError';

interface ChangeEmailModalProps {
  currentEmail: string;
  /** Set when an Admin starts the change for a member who cannot sign in. */
  member?: { id: string; name: string };
  onClose: () => void;
  onStarted: () => void;
}

/**
 * Starts a change of sign-in email. The server checks the proof (a fresh
 * two-factor code, plus the password for your own account), emails a link to
 * the new address and warns the current one. Nothing changes until an Admin
 * approves.
 */
export default function ChangeEmailModal({ currentEmail, member, onClose, onStarted }: ChangeEmailModalProps) {
  const [devices, setDevices] = useState<{ id: string; name: string }[] | null>(null);
  const [factorId, setFactorId] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    supabase.auth.mfa.listFactors().then(({ data, error: listError }) => {
      if (cancelled) return;
      if (listError) {
        setError('Your two-factor could not be checked. Close this and try again.');
        return;
      }
      const list = data.totp.map(f => ({
        id: f.id,
        name: !f.friendly_name || /^Authenticator-\d+$/.test(f.friendly_name) ? 'Original device' : f.friendly_name,
      }));
      setDevices(list);
      setFactorId(list[0]?.id ?? '');
    });
    return () => { cancelled = true; };
  }, []);

  const hasTwoFactor = (devices?.length ?? 0) > 0;
  const canSend = newEmail.trim() !== '' && devices !== null
    && (!hasTwoFactor || code.length === 6) && (Boolean(member) || password !== '');

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    e.stopPropagation(); // the profile form around the button must not be saved too
    if (!canSend) return;
    setIsSending(true);
    setError(null);
    try {
      const address = newEmail.trim().toLowerCase();
      const { error: invokeError } = await supabase.functions.invoke('change-email', {
        body: {
          action: 'start', newEmail: address,
          ...(hasTwoFactor ? { factorId, code } : {}),
          ...(member ? { userId: member.id } : { password }),
        },
      });
      if (invokeError) throw new Error(await readInvokeError(invokeError));
      setSentTo(address);
      onStarted();
    } catch (err) {
      console.error('Starting an email change failed:', err);
      setError(err instanceof Error ? err.message : 'The change could not be started. Try again.');
      setCode('');
    } finally {
      setIsSending(false);
    }
  };

  const close = () => { if (!isSending) onClose(); };
  const labelClass = 'text-xs font-medium text-ink block mb-1.5';
  const inputClass = 'w-full px-4 py-2.5 border rounded-xl text-sm bg-raised border-line text-ink placeholder-slate-500 focus:outline-hidden focus:border-indigo-500';

  return createPortal(
    <div className="fixed inset-0 z-60 overflow-y-auto bg-black/70 backdrop-blur-md" onClick={close}>
      <div className="flex min-h-full items-center justify-center p-4">
        <div role="dialog" aria-modal="true" aria-labelledby="change-email-title" onClick={e => e.stopPropagation()} className="w-full max-w-md rounded-3xl shadow-2xl bg-surface border border-line text-ink text-left p-6 sm:p-8 animate-fade-in">
          {sentTo ? (
            <>
              <h2 id="change-email-title" className="text-xl font-extrabold tracking-tight mb-2">Check the new inbox</h2>
              <p className="text-sm text-soft leading-relaxed mb-3">
                We sent a link to <span className="font-semibold text-ink break-all">{sentTo}</span>. {member ? 'The member has to open' : 'Open'} it within 24 hours to confirm the address.
              </p>
              <p className="text-sm text-soft leading-relaxed mb-6">
                {member ? 'After that, it appears on the Members page for you to approve.' : 'After that, the Admin approves the change. Keep signing in with your current address until then.'}
              </p>
              <button type="button" onClick={onClose} className="w-full py-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-sm cursor-pointer transition-colors">Done</button>
            </>
          ) : (
            <form onSubmit={send} className="space-y-4">
              <div>
                <h2 id="change-email-title" className="text-xl font-extrabold tracking-tight mb-2">{member ? `Change ${member.name}'s email` : 'Change your email'}</h2>
                <p className="text-sm text-soft leading-relaxed">
                  {member ? 'Use this when a member has lost their old inbox and cannot sign in. Call them first to be sure it is them.' : 'We confirm the new address, then the Admin approves the change.'}
                </p>
                <p className="text-sm text-soft leading-relaxed mt-2">Current: <span className="text-ink break-all">{currentEmail}</span></p>
              </div>
              <div>
                <label htmlFor="new-email" className={labelClass}>New email address</label>
                <input id="new-email" type="email" autoComplete="off" autoFocus required maxLength={254} value={newEmail} onChange={e => setNewEmail(e.target.value)} disabled={isSending} className={inputClass} />
              </div>
              {!member && (
                <div>
                  <label htmlFor="change-email-password" className={labelClass}>Your password</label>
                  <input id="change-email-password" type="password" autoComplete="current-password" required value={password} onChange={e => setPassword(e.target.value)} disabled={isSending} className={inputClass} />
                </div>
              )}
              {devices === null && !error && <p className="text-xs text-soft">Checking your two-factor...</p>}
              {devices !== null && devices.length > 1 && (
                <div>
                  <label htmlFor="change-email-device" className={labelClass}>Authenticator</label>
                  <select id="change-email-device" value={factorId} onChange={e => setFactorId(e.target.value)} disabled={isSending} className={inputClass}>
                    {devices.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}
                  </select>
                </div>
              )}
              {hasTwoFactor && (
                <div>
                  <label htmlFor="change-email-code" className={labelClass}>6-digit code from your authenticator app</label>
                  <input id="change-email-code" type="text" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={e => setCode(e.target.value.replace(/\D/g, ''))} disabled={isSending} placeholder="000000" className={inputClass} />
                </div>
              )}
              {error && <p role="alert" className="text-xs text-rose-500">{error}</p>}
              <div className="flex gap-3 pt-2">
                <button type="button" onClick={close} disabled={isSending} className="flex-1 py-3 rounded-xl border border-line hover:bg-raised text-ink font-semibold text-sm cursor-pointer transition-colors disabled:opacity-50">Cancel</button>
                <button type="submit" disabled={isSending || !canSend} className="flex-1 py-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white font-semibold text-sm cursor-pointer transition-colors">{isSending ? 'Sending...' : 'Send the link'}</button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
