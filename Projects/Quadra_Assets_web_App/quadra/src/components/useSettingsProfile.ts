import { useState, useEffect } from 'react';
import { supabase } from '../supabaseClient';
import { useToast } from './useToast';

export interface NotificationPreferences {
  // Email: maps to send-account-email (password change + new device)
  security_alerts: boolean;
  // Email: maps to send-dues-reminders (monthly cron)
  dues_reminders: boolean;
  // In-app System Alerts, per category — matches the categories
  // notify_users() actually creates rows for (Section J/L). Muting one
  // here means the notification is never even created for this user,
  // not just hidden client-side. new_message has no mute toggle by
  // design — direct messages are always delivered.
  mute_dues_logged: boolean;
  mute_dues_removed: boolean;
  mute_portfolio_logged: boolean;
  mute_document_uploaded: boolean;
  mute_document_deleted: boolean;
  mute_ledger_updated: boolean;
  mute_member_removed: boolean;
  mute_member_applied: boolean;

  // Per-category emails, read by the deliver-notification function. Its
  // defaults (rules.ts) must match EMAIL_DEFAULTS below.
  email_dues_logged: boolean;
  email_dues_removed: boolean;
  email_new_message: boolean;
  email_portfolio_logged: boolean;
  email_document_uploaded: boolean;
  email_document_deleted: boolean;
  email_ledger_updated: boolean;
  email_member_removed: boolean;
  email_member_applied: boolean;
  // Off: actions you take yourself still reach your bell and phone, not your inbox.
  email_own_actions: boolean;
}

export interface ProfileFormData {
  full_name: string;
  username: string;
  email: string;
  phone_number: string;
  state: string;
  country: string;
  postal_code: string;
  tax_id: string;
  department: string;
}

const EMAIL_DEFAULTS = {
  email_dues_logged: true,
  email_dues_removed: true,
  email_new_message: true,
  email_portfolio_logged: false,
  email_document_uploaded: false,
  email_document_deleted: false,
  email_ledger_updated: false,
  email_member_removed: true,
  email_member_applied: true,
  email_own_actions: false,
};

const DEFAULT_NOTIF_CONFIG: NotificationPreferences = {
  security_alerts: true,
  dues_reminders: true,
  mute_dues_logged: false,
  mute_dues_removed: false,
  mute_portfolio_logged: false,
  mute_document_uploaded: false,
  mute_document_deleted: false,
  mute_ledger_updated: false,
  mute_member_removed: false,
  mute_member_applied: false,
  ...EMAIL_DEFAULTS,
};

const EMPTY_PROFILE_DATA: ProfileFormData = {
  full_name: '', username: '', email: '', phone_number: '',
  state: '', country: '', postal_code: '', tax_id: '', department: ''
};

/**
 * What a member may save about themselves, with the initials worked out. The
 * email address and department are changed by the Admin's approval only.
 */
export const toProfileRow = (form: ProfileFormData) => ({
  full_name: form.full_name, username: form.username, phone_number: form.phone_number,
  state: form.state, country: form.country, postal_code: form.postal_code, tax_id: form.tax_id,
  avatar_initials: form.full_name.trim().split(/\s+/).map(part => part[0]).join('').toUpperCase().slice(0, 3) || '??',
  updated_at: new Date().toISOString(),
});

type ProfileUpdateFields = { name: string; initials: string; avatarUrl: string | null; username: string };

/**
 * Single shared data-hydration engine for all three Settings sub-tabs.
 * Previously this fetch/state logic lived inline inside a single
 * 759-line SettingsView.tsx; splitting it out here is what lets each
 * panel component stay under ~200 lines on its own.
 */
export function useSettingsProfile(
  subTab: 'profile' | 'account' | 'notification',
  onProfileUpdate: (fields: ProfileUpdateFields) => void
) {
  const [isLoading, setIsLoading] = useState(true);
  const [hasLoadError, setHasLoadError] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [profileData, setProfileData] = useState<ProfileFormData>(EMPTY_PROFILE_DATA);
  // What the database holds, for "Undo changes".
  const [savedProfile, setSavedProfile] = useState<ProfileFormData>(EMPTY_PROFILE_DATA);
  const [notifConfig, setNotifConfig] = useState<NotificationPreferences>(DEFAULT_NOTIF_CONFIG);
  const { showToast, toastMessage, triggerToast } = useToast();

  useEffect(() => {
    const initializeSettingsData = async () => {
      try {
        setIsLoading(true);
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) throw new Error('No active session.');

        const { data, error } = await supabase.from('profiles').select('*').eq('id', user.id).single();
        if (error) throw error;

        if (data) {
          setHasLoadError(false);
          setAvatarUrl(data.avatar_url);

          if (data.notification_settings) {
            // Merged with the defaults so a toggle added later (for example
            // Document Removals) starts switched on for existing members.
            setNotifConfig({ ...DEFAULT_NOTIF_CONFIG, ...(data.notification_settings as Partial<NotificationPreferences>) });
          }

          const loaded: ProfileFormData = {
            // The sign-in address, which is where every email goes.
            full_name: data.full_name || '', username: data.username || '', email: user.email || data.email || '',
            phone_number: data.phone_number || '', state: data.state || '', country: data.country || '',
            postal_code: data.postal_code || '', tax_id: data.tax_id || '', department: data.department || ''
          };
          setProfileData(loaded);
          setSavedProfile(loaded);

          if (subTab === 'profile') {
            onProfileUpdate({
              name: data.full_name || '', initials: data.avatar_initials || '',
              avatarUrl: data.avatar_url, username: data.username || ''
            });
          }
        }
      } catch (err) {
        console.error('Settings hydration failed:', err);
        // Never fall through to an empty form: saving it would wipe real details.
        setHasLoadError(true);
      } finally {
        setIsLoading(false);
      }
    };

    initializeSettingsData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [subTab, loadAttempt]);

  return {
    isLoading, hasLoadError,
    retryLoad: () => setLoadAttempt(n => n + 1),
    savedProfile, setSavedProfile,
    avatarUrl, setAvatarUrl,
    profileData, setProfileData,
    notifConfig, setNotifConfig,
    showToast, toastMessage, triggerToast,
  };
}
