import { supabase } from '../supabaseClient';
import { getContainerBg } from '../lib/theme';
import DeviceNotifications from './DeviceNotifications';
import type { NotificationPreferences } from './useSettingsProfile';

interface NotificationSettingsPanelProps {
  isDarkMode: boolean;
  notifConfig: NotificationPreferences;
  setNotifConfig: React.Dispatch<React.SetStateAction<NotificationPreferences>>;
  triggerToast: (message: string, durationMs?: number) => void;
}

type Key = keyof NotificationPreferences;

const ALERTS: { mute: Key | null; email: Key; label: string; description: string }[] = [
  { mute: 'mute_dues_logged', email: 'email_dues_logged', label: 'Dues Logged', description: 'When a Financial Analyst or Admin logs a dues payment for a member.' },
  { mute: 'mute_dues_removed', email: 'email_dues_removed', label: 'Dues Changed', description: 'When a dues payment is corrected or removed.' },
  { mute: null, email: 'email_new_message', label: 'Messages', description: 'When someone sends you a direct message. Always shown in the app.' },
  { mute: 'mute_portfolio_logged', email: 'email_portfolio_logged', label: 'Portfolio Positions', description: 'When a new investment position is logged.' },
  { mute: 'mute_document_uploaded', email: 'email_document_uploaded', label: 'Document Uploads', description: 'When minutes or corporate records are uploaded.' },
  { mute: 'mute_document_deleted', email: 'email_document_deleted', label: 'Document Removals', description: 'When a document is archived, restored or permanently deleted.' },
  { mute: 'mute_ledger_updated', email: 'email_ledger_updated', label: 'Ledger Updates', description: 'When a capital or liabilities entry is added, corrected or removed, or an investment is sold, lost, corrected or removed.' },
  { mute: 'mute_member_applied', email: 'email_member_applied', label: 'New Applications', description: 'When someone applies to join. Admins only.' },
  { mute: 'mute_member_removed', email: 'email_member_removed', label: 'Member Removed', description: 'When an applicant is rejected or a member is removed. Admins only.' },
];

function Switch({ label, checked, disabled, onChange }: { label: string; checked: boolean; disabled?: boolean; onChange: () => void }) {
  return (
    <label className={`relative inline-flex items-center shrink-0 ${disabled ? 'opacity-40' : 'cursor-pointer'}`}>
      <input type="checkbox" className="sr-only peer" aria-label={label} checked={checked} disabled={disabled} onChange={onChange} />
      <div className="w-9 h-5 bg-line rounded-full peer peer-checked:after:translate-x-full after:content-[''] after:absolute after:top-0.5 after:left-0.5 after:bg-white after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-indigo-600 peer-checked:after:bg-white peer-focus-visible:ring-2 peer-focus-visible:ring-indigo-400" />
    </label>
  );
}

export default function NotificationSettingsPanel({
  isDarkMode, notifConfig, setNotifConfig, triggerToast,
}: NotificationSettingsPanelProps) {
  const containerBg = getContainerBg(isDarkMode);

  const handleToggleChange = (key: keyof NotificationPreferences) =>
    setNotifConfig(prev => ({ ...prev, [key]: !prev[key] }));

  const handleSaveNotificationPreferences = async () => {
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;
      const { error } = await supabase.from('profiles').update({ notification_settings: notifConfig, updated_at: new Date().toISOString() }).eq('id', user.id);
      if (error) throw error;
      triggerToast('Notification preferences synchronized securely!');
    } catch (err: unknown) {
      console.error(err);
      triggerToast('Error syncing notifications.');
    }
  };

  const handleMuteAll = () => {
    setNotifConfig(prev => {
      const next = { ...prev };
      ALERTS.forEach(a => { if (a.mute) next[a.mute] = true; });
      return next;
    });
  };

  const handleUnmuteAll = () => {
    setNotifConfig(prev => {
      const next = { ...prev };
      ALERTS.forEach(a => { if (a.mute) next[a.mute] = false; });
      return next;
    });
  };

  return (
    <div className="space-y-6 text-left animate-fade-in max-w-4xl">
      <DeviceNotifications isDarkMode={isDarkMode} triggerToast={triggerToast} />

      <div className={`p-6 rounded-2xl border ${containerBg}`}>
        <h3 className="text-base font-bold mb-1">Emails</h3>
        <p className="text-2xs text-slate-500 mb-4">Sent to your account email.</p>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <label className={`flex items-start gap-3 text-xs font-medium ${isDarkMode ? 'text-slate-300' : 'text-slate-700'} cursor-pointer select-none`}>
            <input type="checkbox" checked={notifConfig.security_alerts} onChange={() => handleToggleChange('security_alerts')} className="w-4 h-4 mt-0.5 rounded border-slate-700 bg-slate-900 text-indigo-600 focus:ring-indigo-500" />
            <span>
              <span className="block">Security Alerts</span>
              <span className="block text-2xs text-slate-500 font-normal mt-0.5">Password changes and sign-ins from a new device.</span>
            </span>
          </label>
          <label className={`flex items-start gap-3 text-xs font-medium ${isDarkMode ? 'text-slate-300' : 'text-slate-700'} cursor-pointer select-none`}>
            <input type="checkbox" checked={notifConfig.dues_reminders} onChange={() => handleToggleChange('dues_reminders')} className="w-4 h-4 mt-0.5 rounded border-slate-700 bg-slate-900 text-indigo-600 focus:ring-indigo-500" />
            <span>
              <span className="block">Dues Payment Reminders</span>
              <span className="block text-2xs text-slate-500 font-normal mt-0.5">Sent automatically on the 5th if you have an outstanding balance.</span>
            </span>
          </label>
          <label className={`flex items-start gap-3 text-xs font-medium ${isDarkMode ? 'text-slate-300' : 'text-slate-700'} cursor-pointer select-none`}>
            <input type="checkbox" checked={notifConfig.email_own_actions} onChange={() => handleToggleChange('email_own_actions')} className="w-4 h-4 mt-0.5 rounded border-slate-700 bg-slate-900 text-indigo-600 focus:ring-indigo-500" />
            <span>
              <span className="block">My Own Actions</span>
              <span className="block text-2xs text-slate-500 font-normal mt-0.5">Also email me about things I do myself.</span>
            </span>
          </label>
        </div>
      </div>

      <div className={`p-6 rounded-2xl border ${containerBg}`}>
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 mb-1">
          <h3 className="text-base font-bold">What to tell me about</h3>
          <div className="flex gap-3">
            <button type="button" onClick={handleUnmuteAll} className="text-2xs font-semibold text-indigo-400 hover:underline cursor-pointer">Unmute All</button>
            <button type="button" onClick={handleMuteAll} className="text-2xs font-semibold text-slate-500 hover:underline cursor-pointer">Mute All</button>
          </div>
        </div>
        <p className="text-2xs text-slate-500 mb-4">Switching "App" off stops that alert everywhere, including phone and email.</p>
        <div className="flex justify-end gap-4 mb-2 text-2xs font-semibold text-slate-500" aria-hidden="true">
          <span className="w-9 text-center">App</span>
          <span className="w-9 text-center">Email</span>
        </div>
        <div className="space-y-3">
          {ALERTS.map(({ mute, email, label, description }) => {
            const inApp = mute === null || !notifConfig[mute];
            return (
              <div key={label} className="flex items-center justify-between border-t border-line pt-3">
                <div className="min-w-0">
                  <p className={`text-xs font-medium ${isDarkMode ? 'text-slate-300' : 'text-slate-700'}`}>{label}</p>
                  <p className="text-2xs text-slate-500 mt-0.5">{description}</p>
                </div>
                <div className="flex gap-4 ml-4 shrink-0">
                  <Switch label={`${label} in the app`} checked={inApp} disabled={mute === null} onChange={() => mute && handleToggleChange(mute)} />
                  <Switch label={`${label} by email`} checked={inApp && notifConfig[email]} disabled={!inApp} onChange={() => handleToggleChange(email)} />
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <div className="flex justify-end items-center gap-3 pt-2">
        <button onClick={handleSaveNotificationPreferences} className="px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl text-xs shadow-md shadow-blue-600/10 cursor-pointer transition-colors">
          Save preferences
        </button>
      </div>
    </div>
  );
}
