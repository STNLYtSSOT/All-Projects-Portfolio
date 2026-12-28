import { useEffect, useState } from 'react';
import { supabase } from '../supabaseClient';
import { readInvokeError } from '../lib/functionError';

interface DeleteAccountModalProps {
  isDarkMode: boolean;
  isExporting: boolean;
  onExport: () => void;
  onClose: () => void;
}

/**
 * Deleting an account asks for a fresh two-factor code, or for the password
 * when the account has no authenticator, so an unlocked computer or a stolen
 * password alone cannot erase it. The server checks the proof.
 */
export default function DeleteAccountModal({ isDarkMode, isExporting, onExport, onClose }: DeleteAccountModalProps) {
  const [devices, setDevices] = useState<{ id: string; name: string }[] | null>(null);
  const [factorId, setFactorId] = useState('');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [confirmText, setConfirmText] = useState('');
  const [isDeleting, setIsDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    supabase.auth.mfa.listFactors().then(({ data, error: listError }) => {
      if (cancelled) return;
      if (listError) {
        setError('Could not check your two-factor. Close this and try again.');
        return;
      }
      const list = data.totp.map((f) => ({
        id: f.id,
        name: !f.friendly_name || /^Authenticator-\d+$/.test(f.friendly_name) ? 'Original device' : f.friendly_name,
      }));
      setDevices(list);
      setFactorId(list[0]?.id ?? '');
    });
    return () => { cancelled = true; };
  }, []);

  const canDelete = confirmText.trim().toUpperCase() === 'DELETE'
    && devices !== null
    && (devices.length > 0 ? code.length === 6 : password.length > 0);

  const deleteAccount = async () => {
    if (!canDelete || !devices) return;
    setIsDeleting(true);
    setError(null);
    try {
      const proof = devices.length > 0 ? { factorId, code } : { password };
      const { data, error: invokeError } = await supabase.functions.invoke('delete-my-account', {
        body: { confirm: 'DELETE', ...proof },
      });
      if (invokeError) throw new Error(await readInvokeError(invokeError));
      if (data?.error) throw new Error(data.error);

      await supabase.auth.signOut();
      window.location.reload();
    } catch (err) {
      console.error('Account deletion failed:', err);
      setError(err instanceof Error ? err.message : 'The account could not be deleted.');
      setCode('');
      setIsDeleting(false);
    }
  };

  const inputClass = 'w-full px-4 py-2.5 border rounded-xl text-sm bg-raised border-line text-ink placeholder-slate-600 focus:outline-hidden focus:border-rose-500/80';

  return (
    <div
      className="fixed inset-0 z-60 overflow-y-auto bg-black/70 backdrop-blur-md"
      onClick={() => !isDeleting && onClose()}
    >
      <div className="flex min-h-full items-center justify-center p-4">
      <div
        className="relative w-full max-w-md rounded-3xl overflow-hidden shadow-2xl bg-surface border border-line text-ink p-8 flex flex-col items-center text-center animate-fade-in"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          onClick={onClose}
          disabled={isDeleting}
          className="absolute top-4 right-4 p-2 rounded-full bg-raised hover:bg-line text-soft hover:text-ink transition-colors cursor-pointer disabled:opacity-50"
        >
          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
          </svg>
        </button>

        <div className="w-20 h-20 rounded-2xl bg-rose-500/10 border border-rose-500/20 flex items-center justify-center mb-6 relative">
          <svg className="w-9 h-9 text-rose-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-4v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
          </svg>
        </div>

        <h2 className="text-2xl font-extrabold tracking-tight mb-2">Permanently Delete Account</h2>
        <p className="text-slate-400 text-sm leading-relaxed max-w-xs mb-6">
          This is completely irreversible. Your profile, dues history, and messages will be permanently erased.
        </p>

        <p className="text-xs text-ink leading-relaxed text-left w-full mb-4">
          Once deleted, there is no way to recover this account or its data. If you're unsure, consider using "Deactivate Account" instead, which can be reversed.
        </p>
        <div className="w-full text-left mb-4">
          <label htmlFor="delete-confirm" className="text-xs font-medium text-ink block mb-1.5">
            Type <span className="font-bold text-rose-400">DELETE</span> to confirm
          </label>
          <input
            id="delete-confirm"
            type="text"
            value={confirmText}
            onChange={(e) => setConfirmText(e.target.value)}
            disabled={isDeleting}
            autoComplete="off"
            placeholder="DELETE"
            className={inputClass}
          />
        </div>

        {devices === null ? (
          <p className="w-full text-left text-xs text-soft mb-4">Checking how to confirm it is you...</p>
        ) : devices.length > 0 ? (
          <div className="w-full text-left mb-4 space-y-3">
            {devices.length > 1 && (
              <div>
                <label htmlFor="delete-device" className="text-xs font-medium text-ink block mb-1.5">Authenticator</label>
                <select id="delete-device" value={factorId} onChange={(e) => setFactorId(e.target.value)} disabled={isDeleting} className={inputClass}>
                  {devices.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                </select>
              </div>
            )}
            <div>
              <label htmlFor="delete-code" className="text-xs font-medium text-ink block mb-1.5">6-digit code from your authenticator app</label>
              <input
                id="delete-code"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
                disabled={isDeleting}
                placeholder="000000"
                className={inputClass}
              />
            </div>
          </div>
        ) : (
          <div className="w-full text-left mb-4">
            <label htmlFor="delete-password" className="text-xs font-medium text-ink block mb-1.5">Your password</label>
            <input
              id="delete-password"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              disabled={isDeleting}
              className={inputClass}
            />
          </div>
        )}

        {error && <p role="alert" className="w-full text-left text-xs text-rose-500 mb-4">{error}</p>}

        <button
          type="button"
          onClick={onExport}
          disabled={isExporting}
          className={`w-full flex items-center justify-center gap-2 py-2.5 mb-8 rounded-xl text-xs font-semibold border transition-colors cursor-pointer disabled:opacity-50 ${isDarkMode ? 'border-indigo-500/30 bg-indigo-500/5 text-indigo-300 hover:bg-indigo-500/10' : 'border-indigo-200 bg-indigo-50 text-indigo-600 hover:bg-indigo-100'}`}
        >
          <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}><path strokeLinecap="round" strokeLinejoin="round" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" /></svg>
          {isExporting ? 'Exporting...' : 'Download My Data First'}
        </button>

        <div className="w-full flex gap-3">
          <button
            onClick={onClose}
            disabled={isDeleting}
            className="flex-1 py-3 rounded-xl border border-line hover:bg-raised text-ink font-semibold text-sm transition-colors cursor-pointer disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            onClick={deleteAccount}
            disabled={isDeleting || !canDelete}
            className="flex-1 py-3 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white font-semibold text-sm transition-colors cursor-pointer shadow-lg shadow-rose-500/20 active:scale-95"
          >
            {isDeleting ? 'Deleting...' : 'Delete Forever'}
          </button>
        </div>
      </div>
      </div>
    </div>
  );
}
