import LoadingSpinner from './LoadingSpinner';
import Toast from './Toast';
import LoadError from './LoadError';
import ProfileSettingsPanel from './ProfileSettingsPanel';
import AccountSettingsPanel from './AccountSettingsPanel';
import NotificationSettingsPanel from './NotificationSettingsPanel';
import { useSettingsProfile } from './useSettingsProfile';
import { getContainerBg } from '../lib/theme';

interface SettingsViewProps {
  subTab: 'profile' | 'account' | 'notification';
  isDarkMode: boolean;
  onProfileUpdate: (updatedFields: Partial<{ name: string; initials: string; avatarUrl: string | null; username: string }>) => void;
  isStaff: boolean;
}

/**
 * Thin router shell. Was previously a single 759-line file holding all
 * three sub-tabs' JSX, state, and Supabase calls inline — split into
 * useSettingsProfile (shared data hook) + one panel component per
 * sub-tab, each under ~250 lines.
 */
export default function SettingsView({ subTab, isDarkMode, onProfileUpdate, isStaff }: SettingsViewProps) {
  const {
    isLoading, hasLoadError, retryLoad,
    savedProfile, setSavedProfile,
    avatarUrl, setAvatarUrl,
    profileData, setProfileData,
    notifConfig, setNotifConfig,
    showToast, toastMessage, triggerToast,
  } = useSettingsProfile(subTab, onProfileUpdate);

  if (isLoading) {
    return (
      <div className={`p-12 rounded-2xl border text-center ${getContainerBg(isDarkMode)}`}>
        <LoadingSpinner isDarkMode={isDarkMode} message="Loading your settings..." />
      </div>
    );
  }

  if (hasLoadError && subTab !== 'account') {
    return (
      <div className={`p-6 rounded-2xl border ${getContainerBg(isDarkMode)}`}>
        <LoadError message="Your settings could not be loaded." onRetry={retryLoad} />
      </div>
    );
  }

  return (
    <>
      {subTab === 'account' && (
        <AccountSettingsPanel isDarkMode={isDarkMode} triggerToast={triggerToast} isStaff={isStaff} />
      )}

      {subTab === 'notification' && (
        <NotificationSettingsPanel isDarkMode={isDarkMode} notifConfig={notifConfig} setNotifConfig={setNotifConfig} triggerToast={triggerToast} />
      )}

      {subTab === 'profile' && (
        <ProfileSettingsPanel
          canChangeEmail
          isDarkMode={isDarkMode}
          avatarUrl={avatarUrl}
          setAvatarUrl={setAvatarUrl}
          profileData={profileData}
          setProfileData={setProfileData}
          savedProfile={savedProfile}
          setSavedProfile={setSavedProfile}
          triggerToast={triggerToast}
          onProfileUpdate={onProfileUpdate}
        />
      )}

      {showToast && <Toast message={toastMessage} isDarkMode={isDarkMode} />}
    </>
  );
}
