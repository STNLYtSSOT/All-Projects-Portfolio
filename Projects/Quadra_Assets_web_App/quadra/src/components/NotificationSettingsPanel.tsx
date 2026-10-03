import { supabase } from '../supabaseClient';
import { getContainerBg } from '../lib/theme';
import type { NotificationPreferences } from './useSettingsProfile';

interface NotificationSettingsPanelProps {
  isDarkMode: boolean;
  notifConfig: NotificationPreferences;
  setNotifConfig: React.Dispatch<React.SetStateAction<NotificationPreferences>>;
  triggerToast: (message: string, durationMs?: number) => void;
}

const SYSTEM_ALERT_CATEGORIES: { key: keyof NotificationPreferences; label: string; description: string }[] = [
  { key: 'mute_dues_logged', label: 'Dues Logged', description: 'When a Financial Analyst or Admin logs a dues payment for a member.' },
  { key: 'mute_dues_removed', label: 'Dues Removed', description: 'When a dues payment entry is corrected/removed.' },
  { key: 'mute_portfolio_logged', label: 'Portfolio Positions', description: 'When a new investment position is logged.' },
  { key: 'mute_document_uploaded', label: 'Document Uploads', description: 'When minutes or corporate records are uploaded.' },
  { key: 'mute_document_deleted', label: 'Document Removals', description: 'When a document is archived, restored or permanently deleted.' },
  { key: 'mute_ledger_updated', label: 'Ledger Updates', description: 'When a capital or liabilities transaction record is updated.' },
  { key: 'mute_member_removed', label: 'Member Removed', description: 'When an applicant is rejected or a member is removed.' },
];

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
      SYSTEM_ALERT_CATEGORIES.forEach(cat => { next[cat.key] = true; });
      return next;
    });
  };

  const handleUnmuteAll = () => {
    setNotifConfig(prev => {
      const next = { ...prev };
      SYSTEM_ALERT_CATEGORIES.forEach(cat => { next[cat.key] = false; });
      return next;
    });
  };

  return (
    <div className="space-y-6 text-left animate-fade-in max-w-4xl">
      {/* Email Notifications — repurposed to the two email types
          Section K actually sends. Previously included "Activities
          Summary Digest", which corresponded to no real feature and
          has been removed rather than left as a decorative toggle. */}
      <div className={`p-6 rounded-2xl border ${containerBg}`}>
        <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1">Email Notifications</h3>
        <p className="text-[10px] text-slate-500 mb-4">Sent to your account email, independent of what's shown in-app.</p>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <label className={`flex items-start gap-3 text-xs font-medium ${isDarkMode ? 'text-slate-300' : 'text-slate-700'} cursor-pointer select-none`}>
            <input type="checkbox" checked={notifConfig.security_alerts} onChange={() => handleToggleChange('security_alerts')} className="w-4 h-4 mt-0.5 rounded border-slate-700 bg-slate-900 text-indigo-600 focus:ring-indigo-500" />
            <span>
              <span className="block">Security Alerts</span>
              <span className="block text-[10px] text-slate-500 font-normal mt-0.5">Password changes and sign-ins from a new device.</span>
            </span>
          </label>
          <label className={`flex items-start gap-3 text-xs font-medium ${isDarkMode ? 'text-slate-300' : 'text-slate-700'} cursor-pointer select-none`}>
            <input type="checkbox" checked={notifConfig.dues_reminders} onChange={() => handleToggleChange('dues_reminders')} className="w-4 h-4 mt-0.5 rounded border-slate-700 bg-slate-900 text-indigo-600 focus:ring-indigo-500" />
            <span>
              <span className="block">Dues Payment Reminders</span>
              <span className="block text-[10px] text-slate-500 font-normal mt-0.5">Sent automatically on the 5th if you have an outstanding balance.</span>
            </span>
          </label>
        </div>
      </div>

      {/* In-App System Alerts — per-category mutes. Direct messages
          have no toggle here by design; they're always delivered. */}
      <div className={`p-6 rounded-2xl border ${containerBg}`}>
        <div className="flex items-center justify-between mb-1">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">In-App System Alerts</h3>
          <div className="flex gap-3">
            <button type="button" onClick={handleUnmuteAll} className="text-[10px] font-semibold text-indigo-400 hover:underline cursor-pointer">Unmute All</button>
            <button type="button" onClick={handleMuteAll} className="text-[10px] font-semibold text-slate-500 hover:underline cursor-pointer">Mute All</button>
          </div>
        </div>
        <p className="text-[10px] text-slate-500 mb-4">Muting a category means you won't receive that notification at all — it's not just hidden.</p>
        <div className="space-y-3">
          {SYSTEM_ALERT_CATEGORIES.map((cat) => (
            <div key={cat.key} className="flex items-center justify-between border-t border-slate-800/40 pt-3 first:border-t-0 first:pt-0">
              <div>
                <p className={`text-xs font-medium ${isDarkMode ? 'text-slate-300' : 'text-slate-700'}`}>{cat.label}</p>
                <p className="text-[10px] text-slate-500 mt-0.5">{cat.description}</p>
              </div>
              <label className="relative inline-flex items-center cursor-pointer shrink-0 ml-4">
                <input
                  type="checkbox"
                  className="sr-only peer"
                  checked={!notifConfig[cat.key]}
                  onChange={() => handleToggleChange(cat.key)}
                />
                <div className="w-9 h-5 bg-slate-800 rounded-full peer peer-checked:after:translate-x-full after:content-[''] after:absolute after:top-0.5 after:left-0.5 after:bg-slate-400 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-indigo-600 peer-checked:after:bg-white" />
              </label>
            </div>
          ))}
        </div>
      </div>

      <div className="flex justify-end items-center gap-3 pt-2">
        <button onClick={handleSaveNotificationPreferences} className="px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl text-xs shadow-md shadow-blue-600/10 cursor-pointer transition-colors">
          Save Preference
        </button>
      </div>
    </div>
  );
}
