import { useState, useEffect } from 'react';
import { supabase, isCorrectPassword } from '../supabaseClient';
import { stopPushOnOtherDevices } from '../lib/push';
import { MIN_PASSWORD_LENGTH, findPasswordProblem } from '../lib/password';
import { getContainerBg } from '../lib/theme';
import { findThisDevice } from '../lib/deviceFingerprint';
import HumanCheck from './HumanCheck';
import { INITIAL_HUMAN_CHECK, describeAuthError, type HumanCheckState } from '../lib/humanCheck';
import TwoFactorModal from './TwoFactorModal';
import DeleteAccountModal from './DeleteAccountModal';

interface KnownDevice {
  id: string;
  fingerprint: string;
  user_agent: string | null;
  browser_label: string | null;
  last_ip_address: string | null;
  last_seen: string;
  first_seen: string;
}

interface AccountSettingsPanelProps {
  isDarkMode: boolean;
  triggerToast: (message: string, durationMs?: number) => void;
  isStaff: boolean;
}

export default function AccountSettingsPanel({ isDarkMode, triggerToast, isStaff }: AccountSettingsPanelProps) {
  const [showPass, setShowPass] = useState(false);
  const [oldPassword, setOldPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [isChangingPassword, setIsChangingPassword] = useState(false);
  const [humanCheck, setHumanCheck] = useState<HumanCheckState>(INITIAL_HUMAN_CHECK);
  const [humanCheckRound, setHumanCheckRound] = useState(0);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [isDeactivating, setIsDeactivating] = useState(false);
  const [isExporting, setIsExporting] = useState(false);

  const [knownDevices, setKnownDevices] = useState<KnownDevice[]>([]);
  const [thisDeviceIds, setThisDeviceIds] = useState<string[]>([]);
  const [isLoadingDevices, setIsLoadingDevices] = useState(true);
  const [isSigningOutOthers, setIsSigningOutOthers] = useState(false);
  const [forgettingId, setForgettingId] = useState<string | null>(null);

  const [confirmAction, setConfirmAction] = useState<'signout-others' | 'deactivate' | null>(null);

  // Captured exactly once when the panel opens using a lazy initial state.
  // This avoids the "impure function during render" issue when calculating relative times.
  const [nowMs] = useState(() => Date.now());

  const containerBg = getContainerBg(isDarkMode);
  const inputClass = `w-full px-4 py-2.5 border rounded-xl text-sm focus:outline-hidden focus:border-indigo-500 transition-colors ${
    isDarkMode ? 'bg-raised border-slate-800 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
  }`;

  useEffect(() => {
    const loadDevices = async () => {
      try {
        setIsLoadingDevices(true);
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) return;

        const { data, error } = await supabase
          .from('known_devices')
          .select('id, fingerprint, user_agent, browser_label, last_ip_address, last_seen, first_seen')
          .eq('user_id', user.id)
          .order('last_seen', { ascending: false });

        if (error) throw error;
        setThisDeviceIds((await findThisDevice(data)).map(d => d.id));
        setKnownDevices(data);
      } catch (err) {
        console.error('Failed loading known devices:', err);
      } finally {
        setIsLoadingDevices(false);
      }
    };
    loadDevices();
  }, []);

  // Deletes the device's recognition record only — this does NOT
  // invalidate any live session on that device (Supabase's client SDK
  // has no API for targeted single-session revocation). Framed
  // honestly as "Forget" rather than "Revoke" for that reason: the
  // practical effect is that device will be treated as unrecognized
  // (triggering a fresh new-device check) the next time it logs in.
  const handleForgetDevice = async (deviceId: string) => {
    try {
      setForgettingId(deviceId);
      const { error } = await supabase.from('known_devices').delete().eq('id', deviceId);
      if (error) throw error;
      setKnownDevices(prev => prev.filter(d => d.id !== deviceId));
      triggerToast('Device forgotten. It will be treated as new next time it signs in.');
    } catch (err: unknown) {
      console.error('Failed to forget device:', (err as Error).message);
      triggerToast('Failed to forget device.');
    } finally {
      setForgettingId(null);
    }
  };

  // This one IS a genuinely supported, real session revocation — it
  // invalidates every other active session for this account at once
  // (not one at a time, which Supabase doesn't support from the client).
  const handleSignOutOtherDevices = async () => {
    

    try {
      setIsSigningOutOthers(true);
      const { error } = await supabase.auth.signOut({ scope: 'others' });
      if (error) throw error;
      await stopPushOnOtherDevices();
      triggerToast('Signed out of all other devices.');
    } catch (err: unknown) {
      console.error('Failed to sign out other devices:', (err as Error).message);
      triggerToast('Failed to sign out other devices.');
    } finally {
      setIsSigningOutOthers(false);
      setConfirmAction(null);
    }
  };

  const formatRelativeTime = (isoDate: string): string => {
    const diffMs = nowMs - new Date(isoDate).getTime();
    const diffMins = Math.floor(diffMs / 60000);
    if (diffMins < 1) return 'just now';
    if (diffMins < 60) return `${diffMins}m ago`;
    const diffHours = Math.floor(diffMins / 60);
    if (diffHours < 24) return `${diffHours}h ago`;
    const diffDays = Math.floor(diffHours / 24);
    return `${diffDays}d ago`;
  };

  const handlePasswordUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setIsChangingPassword(true);
      const { data: { user } } = await supabase.auth.getUser();
      if (!user || !user.email) throw new Error('User session not found.');

      const problem = await findPasswordProblem(newPassword);
      if (problem) throw new Error(problem);
      const isCorrect = await isCorrectPassword(user.email, oldPassword, humanCheck.token)
        .finally(() => setHumanCheckRound((round) => round + 1));
      if (!isCorrect) throw new Error('Your old password is not right.');

      const { error: updateError } = await supabase.auth.updateUser({ password: newPassword });
      if (updateError) throw updateError;

      // Fire-and-forget: a failed confirmation email shouldn't block or
      // fail the password change itself, which has already succeeded.
      supabase.functions.invoke('send-account-email', { body: { type: 'password_changed' } })
        .catch(err => console.error('Password-change email failed (non-fatal):', err));

      triggerToast('Password updated successfully!');
      setOldPassword('');
      setNewPassword('');
    } catch (err: unknown) {
      console.error('Password routine exception:', (err as Error).message);
      triggerToast(describeAuthError(err as Error) || 'Failed to update password.');
    } finally {
      setIsChangingPassword(false);
    }
  };

  // Sets operational_status to 'Deactivated' and signs the user out.
  // DashboardLayout.tsx now has a dedicated 'Suspended' screen (a real
  // pre-existing gap: 'Suspended' was already a valid status value in
  // UsersView.tsx's dropdown, but nothing in the app actually enforced
  // or handled it) with a self-service "Reactivate My Account" button,
  // matching this row's "restore it anytime" promise.
  const handleDeactivateAccount = async () => {
    try {
      setIsDeactivating(true);
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error('Active user session not detected.');

      const { error } = await supabase.from('profiles').update({ operational_status: 'Deactivated' }).eq('id', user.id);
      if (error) throw error;

      await supabase.auth.signOut();
    } catch (err: unknown) {
      console.error('Account deactivation failed:', (err as Error).message);
      triggerToast('Failed to deactivate account: ' + (err as Error).message, 4000);
      setIsDeactivating(false);
      setConfirmAction(null);
    }
  };

  type ExportTableQuery = PromiseLike<{ data?: unknown | null; error?: unknown } | null>;

  // Exports everything this account can see about itself — profile,
  // dues history, messages, notifications, known devices, and (for
  // staff tiers) whatever ledger/portfolio/document entries they
  // logged. Each table is fetched independently and skipped silently
  // on error, since RLS will legitimately deny some of these for a
  // General Member — that's not a failure, just means less to export.
  const handleExportData = async () => {
    try {
      setIsExporting(true);
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error('Active user session not detected.');

      const exportData: Record<string, unknown> = {
        exportedAt: new Date().toISOString(),
        accountId: user.id,
        accountEmail: user.email,
      };

      const tables: { key: string; query: ExportTableQuery }[] = [
        { key: 'profile', query: supabase.from('profiles').select('*').eq('id', user.id).single() },
        { key: 'duesPayments', query: supabase.from('member_dues_ledgers').select('*').eq('user_id', user.id) },
        { key: 'messagesSent', query: supabase.from('messages').select('*').eq('sender_id', user.id) },
        { key: 'messagesReceived', query: supabase.from('messages').select('*').eq('receiver_id', user.id) },
        { key: 'notifications', query: supabase.from('notifications').select('*').eq('user_id', user.id) },
        { key: 'knownDevices', query: supabase.from('known_devices').select('id, browser_label, last_ip_address, first_seen, last_seen').eq('user_id', user.id) },
        { key: 'portfolioPositionsLogged', query: supabase.from('investment_portfolios').select('*').eq('logged_by', user.id) },
        { key: 'investmentSalesLogged', query: supabase.from('investment_sales').select('*').eq('logged_by', user.id) },
        { key: 'documentsUploaded', query: supabase.from('corporate_documents').select('*').eq('uploaded_by', user.id) },
        { key: 'ledgerEntriesLogged', query: supabase.from('company_ledgers').select('*').eq('logged_by', user.id) },
      ];

      const results = await Promise.allSettled(tables.map(t => t.query));
      results.forEach((result, i) => {
        if (result.status === 'fulfilled' && result.value?.data) {
          exportData[tables[i].key] = result.value.data;
        }
      });

      const blob = new Blob([JSON.stringify(exportData, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `quadra-assets-my-data-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);

      triggerToast('Your data export has started downloading.');
    } catch (err: unknown) {
      console.error('Data export failed:', (err as Error).message);
      triggerToast('Failed to export your data. Please try again.');
    } finally {
      setIsExporting(false);
    }
  };

  const confirmConfigs = {
  'signout-others': {
    title: 'Sign Out Other Devices',
    body: 'Every other device where you are currently logged in will be signed out. Your session on this device is not affected.',
    confirmLabel: 'Sign Out Others',
    busyLabel: 'Signing out...',
    isBusy: isSigningOutOthers,
    onConfirm: handleSignOutOtherDevices,
    iconBox: 'bg-sky-500/10 border-sky-500/20',
    iconColor: 'text-sky-400',
    ping: 'border-sky-400/30',
    button: 'bg-sky-500 hover:bg-sky-600 shadow-sky-500/20',
    iconPath: 'M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1',
  },
  deactivate: {
    title: 'Deactivate Account',
    body: 'You will be signed out and your account will be disabled. You can reactivate it yourself the next time you log in.',
    confirmLabel: 'Deactivate',
    busyLabel: 'Deactivating...',
    isBusy: isDeactivating,
    onConfirm: handleDeactivateAccount,
    iconBox: 'bg-amber-500/10 border-amber-500/20',
    iconColor: 'text-amber-400',
    ping: 'border-amber-400/30',
    button: 'bg-amber-700 hover:bg-amber-800 shadow-amber-500/20',
    iconPath: 'M10 9v6m4-6v6m7-3a9 9 0 11-18 0 9 9 0 0118 0z',
  },
} as const;

const activeConfirm = confirmAction ? confirmConfigs[confirmAction] : null;

  return (
    <div className="space-y-6 text-left animate-fade-in max-w-4xl">
      <div className="p-4 rounded-xl border border-rose-500/20 bg-rose-500/5 text-xs text-rose-400 flex items-center gap-2">
        <svg className="w-4 h-4 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" /></svg>
        <p>This page contains important details, so make changes with caution.</p>
      </div>

      <div className={`p-6 rounded-2xl border ${containerBg}`}>
        <h3 className="text-base font-bold mb-4">Update Password</h3>
        <form className="grid grid-cols-1 md:grid-cols-2 gap-4" onSubmit={handlePasswordUpdate}>
          <div className="space-y-1.5 relative">
            <label className={`text-xs font-medium ${isDarkMode ? 'text-slate-300' : 'text-slate-700'}`}>Old Password</label>
            <input type={showPass ? 'text' : 'password'} placeholder="Password" className={inputClass} value={oldPassword} onChange={(e) => setOldPassword(e.target.value)} />
          </div>

          <div className="space-y-1.5 relative">
            <label className={`text-xs font-medium ${isDarkMode ? 'text-slate-300' : 'text-slate-700'}`}>New Password</label>
            <input type={showPass ? 'text' : 'password'} placeholder={`At least ${MIN_PASSWORD_LENGTH} characters`} autoComplete="new-password" className={inputClass} value={newPassword} onChange={(e) => setNewPassword(e.target.value)} required />
          </div>

          {/* Checking the old password counts as a sign-in, which needs the human check. */}
          <div className="md:col-span-2 max-w-sm empty:hidden">
            <HumanCheck key={humanCheckRound} isDarkMode={isDarkMode} onChange={setHumanCheck} />
          </div>

          <div className="md:col-span-2 flex justify-between items-center pt-2">
            <button type="button" onClick={() => setShowPass(!showPass)} className="text-xs text-indigo-400 hover:underline cursor-pointer bg-transparent border-0">
              {showPass ? 'Hide Passwords' : 'Show Passwords'}
            </button>
            <button type="submit" disabled={isChangingPassword || humanCheck.status === 'waiting'} className="px-5 py-2.5 bg-[#E11D48] hover:bg-rose-700 disabled:opacity-50 text-white rounded-xl text-xs font-semibold shadow-sm cursor-pointer transition-colors">
              {isChangingPassword ? 'Updating...' : 'Change Password'}
            </button>
          </div>
        </form>
      </div>

      {/* Active Devices — see handleForgetDevice/handleSignOutOtherDevices
          above for what these two actions actually do and don't do. */}
      <div className={`p-6 rounded-2xl border ${containerBg}`}>
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-base font-bold">Devices You've Signed In From</h3>
          <button
            type="button"
            onClick={() => setConfirmAction('signout-others')}
            disabled={isSigningOutOthers}
            className="text-xs font-semibold text-rose-500 hover:underline cursor-pointer disabled:opacity-50"
          >
            {isSigningOutOthers ? 'Signing out...' : 'Sign Out All Other Devices'}
          </button>
        </div>

        {isLoadingDevices ? (
          <p className="text-xs text-slate-500">Loading devices...</p>
        ) : knownDevices.length === 0 ? (
          <p className="text-xs text-slate-500">No device history recorded yet.</p>
        ) : (
          <div className="space-y-2">
            {knownDevices.map((device) => {
              const isThisDevice = thisDeviceIds.includes(device.id);
              return (
                <div key={device.id} className={`flex items-center justify-between p-3 rounded-xl ${isDarkMode ? 'bg-raised' : 'bg-slate-50'}`}>
                  <div>
                    <div className="flex items-center gap-2">
                      <span className={`text-xs font-bold ${isDarkMode ? 'text-slate-200' : 'text-slate-800'}`}>{device.browser_label || 'Unknown Device'}</span>
                      {isThisDevice && <span className="text-2xs font-bold px-1.5 py-0.5 rounded-full bg-emerald-500/10 text-emerald-400">This device</span>}
                    </div>
                    <p className="text-2xs text-slate-500 mt-0.5">
                      {device.last_ip_address || 'Unknown IP'} · Last active {formatRelativeTime(device.last_seen)}
                    </p>
                  </div>
                  {!isThisDevice && (
                    <button
                      type="button"
                      onClick={() => handleForgetDevice(device.id)}
                      disabled={forgettingId === device.id}
                      className="text-2xs font-bold text-slate-400 hover:text-rose-400 cursor-pointer disabled:opacity-50 transition-colors"
                    >
                      {forgettingId === device.id ? 'Forgetting...' : 'Forget'}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      <TwoFactorModal isDarkMode={isDarkMode} triggerToast={triggerToast} keepOne={isStaff} />

      <div className={`p-4 rounded-2xl border flex items-center justify-between ${containerBg}`}>
        <div className="flex items-center gap-3">
          <svg className="w-5 h-5 text-slate-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" /></svg>
          <div>
            <h5 className="text-sm font-bold text-ink">Download My Data</h5>
            <p className="text-2xs text-slate-400 mt-0.5">Export your profile, dues history, messages, and other records as a JSON file.</p>
          </div>
        </div>
        <button
          type="button"
          onClick={handleExportData}
          disabled={isExporting}
          className="px-3 py-1.5 bg-indigo-600/10 text-indigo-500 hover:bg-indigo-600 hover:text-white text-2xs font-bold rounded-lg transition-colors cursor-pointer disabled:opacity-50 shrink-0"
        >
          {isExporting ? 'Exporting...' : 'Export'}
        </button>
      </div>

      <div className="space-y-3 pt-2">
        <h4 className="text-xs font-bold text-[#E11D48]">Danger zone</h4>

        <div
          onClick={() => {
            if (isDeactivating) return;
            setConfirmAction('deactivate');
          }}
          className={`p-4 rounded-2xl border flex items-center justify-between hover:bg-rose-500/5 transition-colors cursor-pointer group disabled:opacity-50 ${containerBg}`}
        >
          <div className="flex items-center gap-3">
            <svg className="w-5 h-5 text-slate-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M10 9v6m4-6v6m7-3a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
            <div>
              <h5 className="text-sm font-bold text-ink">{isDeactivating ? 'Deactivating...' : 'Deactivate Account'}</h5>
              <p className="text-2xs text-slate-400 mt-0.5">Temporarily disable your account and restore it anytime.</p>
            </div>
          </div>
          <svg className="w-4 h-4 text-slate-500" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}><path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" /></svg>
        </div>

        <div onClick={() => { setShowDeleteModal(true); }} className={`p-4 rounded-2xl border flex items-center justify-between hover:bg-rose-500/10 transition-colors cursor-pointer group ${containerBg}`}>
          <div className="flex items-center gap-3">
            <svg className="w-5 h-5 text-[#E11D48]" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-4v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" /></svg>
            <div>
              <h5 className="text-sm font-bold text-ink">Permanently Delete Account</h5>
              <p className="text-2xs text-slate-400 mt-0.5">This action is irreversible. All your data will be lost.</p>
            </div>
          </div>
          <svg className="w-4 h-4 text-slate-500" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}><path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" /></svg>
        </div>
      </div>

      {activeConfirm && (
  <div
    className="fixed inset-0 z-60 flex items-center justify-center p-4 bg-black/70 backdrop-blur-md"
    onClick={() => !activeConfirm.isBusy && setConfirmAction(null)}
  >
    <div
      className="relative w-full max-w-md rounded-3xl overflow-hidden shadow-2xl bg-surface border border-line text-ink p-8 flex flex-col items-center text-center animate-fade-in"
      onClick={(e) => e.stopPropagation()}
    >
      <button
        onClick={() => setConfirmAction(null)}
        disabled={activeConfirm.isBusy}
        className="absolute top-4 right-4 p-2 rounded-full bg-raised hover:bg-line text-soft hover:text-ink transition-colors cursor-pointer disabled:opacity-50"
      >
        <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
        </svg>
      </button>

      <div className={`w-20 h-20 rounded-2xl border flex items-center justify-center mb-6 relative ${activeConfirm.iconBox}`}>
        <svg className={`w-9 h-9 ${activeConfirm.iconColor}`} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
          <path strokeLinecap="round" strokeLinejoin="round" d={activeConfirm.iconPath} />
        </svg>
      </div>

      <h2 className="text-2xl font-extrabold tracking-tight mb-2">{activeConfirm.title}</h2>
      <p className="text-slate-400 text-sm leading-relaxed max-w-xs mb-8">{activeConfirm.body}</p>

      <div className="w-full flex gap-3">
        <button
          onClick={() => setConfirmAction(null)}
          disabled={activeConfirm.isBusy}
          className="flex-1 py-3 rounded-xl border border-line hover:bg-raised text-ink font-semibold text-sm transition-colors cursor-pointer disabled:opacity-50"
        >
          Cancel
        </button>
        <button
          onClick={activeConfirm.onConfirm}
          disabled={activeConfirm.isBusy}
          className={`flex-1 py-3 rounded-xl disabled:opacity-50 text-white font-semibold text-sm transition-colors cursor-pointer shadow-lg active:scale-95 ${activeConfirm.button}`}
        >
          {activeConfirm.isBusy ? activeConfirm.busyLabel : activeConfirm.confirmLabel}
        </button>
      </div>
    </div>
  </div>
)}
      
      {showDeleteModal && (
        <DeleteAccountModal
          isDarkMode={isDarkMode}
          isExporting={isExporting}
          onExport={handleExportData}
          onClose={() => setShowDeleteModal(false)}
        />
      )}
    </div>
  );
}
