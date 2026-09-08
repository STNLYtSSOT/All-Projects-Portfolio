import { useState, useEffect } from 'react';
import { supabase } from '../supabaseClient';

export interface NotificationPreferences {
  security_alerts: boolean;
  dues_reminders: boolean;
  activities_digest: boolean;
  realtime_alerts: boolean;
  team_updates: boolean;
  notif_sound: boolean;
  quiet_hours: string;
  mentions_comments: boolean;
  system_alerts: boolean;
  delivery_method: string;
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

const DEFAULT_NOTIF_CONFIG: NotificationPreferences = {
  security_alerts: true, dues_reminders: true, activities_digest: false,
  realtime_alerts: true, team_updates: true, notif_sound: true, quiet_hours: 'None',
  mentions_comments: true, system_alerts: true, delivery_method: 'None'
};

const EMPTY_PROFILE_DATA: ProfileFormData = {
  full_name: '', username: '', email: '', phone_number: '',
  state: '', country: '', postal_code: '', tax_id: '', department: ''
};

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
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [profileData, setProfileData] = useState<ProfileFormData>(EMPTY_PROFILE_DATA);
  const [notifConfig, setNotifConfig] = useState<NotificationPreferences>(DEFAULT_NOTIF_CONFIG);
  const [showToast, setShowToast] = useState(false);
  const [toastMessage, setToastMessage] = useState('');

  const triggerToast = (message: string, durationMs = 3000) => {
    setToastMessage(message);
    setShowToast(true);
    setTimeout(() => setShowToast(false), durationMs);
  };

  useEffect(() => {
    const initializeSettingsData = async () => {
      try {
        setIsLoading(true);
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) return;

        const { data, error } = await supabase.from('profiles').select('*').eq('id', user.id).single();

        if (data && !error) {
          setAvatarUrl(data.avatar_url);

          if (data.notification_settings) {
            setNotifConfig(data.notification_settings as NotificationPreferences);
          }

          setProfileData({
            full_name: data.full_name || '', username: data.username || '', email: data.email || '',
            phone_number: data.phone_number || '', state: data.state || '', country: data.country || '',
            postal_code: data.postal_code || '', tax_id: data.tax_id || '', department: data.department || ''
          });

          if (subTab === 'profile') {
            onProfileUpdate({
              name: data.full_name || '', initials: data.avatar_initials || '',
              avatarUrl: data.avatar_url, username: data.username || ''
            });
          }
        }
      } catch (err) {
        console.error('Settings hydration failed:', err);
      } finally {
        setIsLoading(false);
      }
    };

    initializeSettingsData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [subTab]);

  return {
    isLoading, setIsLoading,
    avatarUrl, setAvatarUrl,
    profileData, setProfileData,
    notifConfig, setNotifConfig,
    showToast, toastMessage, triggerToast,
  };
}
