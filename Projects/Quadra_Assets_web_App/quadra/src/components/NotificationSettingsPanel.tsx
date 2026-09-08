import { supabase } from '../supabaseClient';
import { getContainerBg } from '../lib/theme';
import type { NotificationPreferences } from './useSettingsProfile';

interface NotificationSettingsPanelProps {
  isDarkMode: boolean;
  notifConfig: NotificationPreferences;
  setNotifConfig: React.Dispatch<React.SetStateAction<NotificationPreferences>>;
  triggerToast: (message: string, durationMs?: number) => void;
}

export default function NotificationSettingsPanel({
  isDarkMode, notifConfig, setNotifConfig, triggerToast,
}: NotificationSettingsPanelProps) {
  const containerBg = getContainerBg(isDarkMode);

  const handleToggleChange = (key: keyof NotificationPreferences) =>
    setNotifConfig(prev => ({ ...prev, [key]: !prev[key] as unknown }));
  const handleSelectChange = (key: keyof NotificationPreferences, value: string) =>
    setNotifConfig(prev => ({ ...prev, [key]: value }));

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

  return (
    <div className="space-y-6 text-left animate-fade-in max-w-4xl">
      <div className={`p-6 rounded-2xl border ${containerBg}`}>
        <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-4">Email Notifications</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <label className={`flex items-center gap-3 text-xs font-medium ${isDarkMode ? 'text-slate-300' : 'text-slate-700'} cursor-pointer select-none`}>
            <input type="checkbox" checked={notifConfig.security_alerts} onChange={() => handleToggleChange('security_alerts')} className="w-4 h-4 rounded border-slate-700 bg-slate-900 text-indigo-600 focus:ring-indigo-500" />
            <span>Security Alerts</span>
          </label>
          <label className={`flex items-center gap-3 text-xs font-medium ${isDarkMode ? 'text-slate-300' : 'text-slate-700'} cursor-pointer select-none`}>
            <input type="checkbox" checked={notifConfig.dues_reminders} onChange={() => handleToggleChange('dues_reminders')} className="w-4 h-4 rounded border-slate-700 bg-slate-900 text-indigo-600 focus:ring-indigo-500" />
            <span>Dues Payment Reminders</span>
          </label>
          <label className={`flex items-center gap-3 text-xs font-medium ${isDarkMode ? 'text-slate-300' : 'text-slate-700'} cursor-pointer select-none`}>
            <input type="checkbox" checked={notifConfig.activities_digest} onChange={() => handleToggleChange('activities_digest')} className="w-4 h-4 rounded border-slate-700 bg-slate-900 text-indigo-600 focus:ring-indigo-500" />
            <span>Activities Summary Digest</span>
          </label>
        </div>
      </div>

      <div className={`p-6 rounded-2xl border ${containerBg}`}>
        <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-4">Push Notifications</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-6">
          <label className={`flex items-center gap-3 text-xs font-medium ${isDarkMode ? 'text-slate-300' : 'text-slate-700'} cursor-pointer select-none`}>
            <input type="checkbox" checked={notifConfig.realtime_alerts} onChange={() => handleToggleChange('realtime_alerts')} className="w-4 h-4 rounded border-slate-700 bg-slate-900 text-indigo-600 focus:ring-indigo-500" />
            <span>Real-Time Alerts</span>
          </label>
          <label className={`flex items-center gap-3 text-xs font-medium ${isDarkMode ? 'text-slate-300' : 'text-slate-700'} cursor-pointer select-none`}>
            <input type="checkbox" checked={notifConfig.team_updates} onChange={() => handleToggleChange('team_updates')} className="w-4 h-4 rounded border-slate-700 bg-slate-900 text-indigo-600 focus:ring-indigo-500" />
            <span>Team Activity Updates</span>
          </label>
        </div>

        <div className="border-t border-slate-800/60 pt-4 flex flex-col sm:flex-row gap-4 justify-between items-start sm:items-center">
          <label className={`flex items-center gap-3 text-xs font-medium ${isDarkMode ? 'text-slate-300' : 'text-slate-700'} cursor-pointer`}>
            <div className="relative inline-flex items-center">
              <input type="checkbox" className="sr-only peer" checked={notifConfig.notif_sound} onChange={() => handleToggleChange('notif_sound')} />
              <div className="w-9 h-5 bg-slate-800 rounded-full peer peer-checked:after:translate-x-full after:content-[''] after:absolute after:top-0.5 after:left-0.5 after:bg-slate-400 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-indigo-600 peer-checked:after:bg-white" />
            </div>
            <span>Notification Sound</span>
          </label>

          <div className="flex items-center gap-2 w-full sm:w-auto">
            <span className={`text-xs font-medium ${isDarkMode ? 'text-slate-400' : 'text-slate-700'} whitespace-nowrap`}>Quiet Hours</span>
            <select value={notifConfig.quiet_hours} onChange={(e) => handleSelectChange('quiet_hours', e.target.value)} className={`px-3 py-1.5 bg-[#161C2A] border border-slate-800 text-white rounded-lg text-xs font-medium focus:outline-hidden ${!isDarkMode && 'bg-slate-50 border-slate-200 text-slate-900'}`}>
              <option value="None">None</option>
              <option value="10 PM - 7 AM">10 PM - 7 AM</option>
              <option value="12 AM - 6 AM">12 AM - 6 AM</option>
            </select>
          </div>
        </div>
      </div>

      <div className={`p-6 rounded-2xl border ${containerBg}`}>
        <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-4">In-App Notifications</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-4">
          <label className={`flex items-center gap-3 text-xs font-medium ${isDarkMode ? 'text-slate-300' : 'text-slate-700'} cursor-pointer select-none`}>
            <input type="checkbox" checked={notifConfig.mentions_comments} onChange={() => handleToggleChange('mentions_comments')} className="w-4 h-4 rounded border-slate-700 bg-slate-900 text-indigo-600 focus:ring-indigo-500" />
            <span>Mentions & Comments</span>
          </label>
          <label className={`flex items-center gap-3 text-xs font-medium ${isDarkMode ? 'text-slate-300' : 'text-slate-700'} cursor-pointer select-none`}>
            <input type="checkbox" checked={notifConfig.system_alerts} onChange={() => handleToggleChange('system_alerts')} className="w-4 h-4 rounded border-slate-700 bg-slate-900 text-indigo-600 focus:ring-indigo-500" />
            <span>System Alerts</span>
          </label>
        </div>

        <div className="border-t border-slate-800/60 pt-4 flex items-center justify-between">
          <span className="text-xs font-medium text-slate-400">Delivery Method</span>
          <select value={notifConfig.delivery_method} onChange={(e) => handleSelectChange('delivery_method', e.target.value)} className={`px-3 py-1.5 bg-[#161C2A] border border-slate-800 text-white rounded-lg text-xs font-medium focus:outline-hidden ${!isDarkMode && 'bg-slate-50 border-slate-200 text-slate-900'}`}>
            <option value="None">None</option>
            <option value="Immediate Drawer">Immediate Drawer</option>
            <option value="Hourly Summary Digest">Hourly Summary Digest</option>
          </select>
        </div>
      </div>

      <div className="flex justify-end items-center gap-3 pt-2">
        <button onClick={() => setNotifConfig({ security_alerts: false, dues_reminders: false, activities_digest: false, realtime_alerts: false, team_updates: false, notif_sound: false, quiet_hours: 'None', mentions_comments: false, system_alerts: false, delivery_method: 'None' })} className={`px-4 py-2.5 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${isDarkMode ? 'border-slate-800 hover:bg-slate-900 text-slate-400 hover:text-white' : 'border-slate-200 hover:bg-slate-100 text-slate-600'}`}>
          Mute All Notifications
        </button>
        <button onClick={handleSaveNotificationPreferences} className="px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl text-xs shadow-md shadow-blue-600/10 cursor-pointer transition-colors">
          Save Preference
        </button>
      </div>
    </div>
  );
}
