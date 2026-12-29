import { useState } from 'react';
import { supabase } from '../supabaseClient';
import { toProfileRow, useSettingsProfile } from './useSettingsProfile';
import ProfileSettingsPanel from './ProfileSettingsPanel';
import Toast from './Toast';
import LoadingSpinner from './LoadingSpinner';
import LoadError from './LoadError';

interface PendingApplicationViewProps {
  isDarkMode: boolean;
  onProfileUpdate: (fields: Partial<{ name: string; initials: string; avatarUrl: string | null; username: string }>) => void;
  onSubmitted: () => void;
  onLogout: () => void;
}

/**
 * Shown only while profile.operationalStatus === 'Pending'. Deliberately
 * has no Sidebar, no header nav, and no other routes reachable — a
 * Pending applicant can set up their profile and submit for review, and
 * nothing else, per the agreed scope.
 */
export default function PendingApplicationView({ isDarkMode, onProfileUpdate, onSubmitted, onLogout }: PendingApplicationViewProps) {
  const {
    isLoading, hasLoadError, retryLoad, savedProfile, setSavedProfile, avatarUrl, setAvatarUrl, profileData, setProfileData, showToast, toastMessage, triggerToast,
  } = useSettingsProfile('profile', onProfileUpdate);

  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmitApplication = async () => {
    if (!profileData.full_name.trim() || !profileData.email.trim()) {
      triggerToast('Please fill in at least your full name and email before submitting.');
      return;
    }

    try {
      setIsSubmitting(true);
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;

      // Saved with the application, in case "Save profile" was not pressed first.
      const { error } = await supabase.from('profiles').update({ ...toProfileRow(profileData), operational_status: 'Under Review' }).eq('id', user.id);
      if (error) throw error;

      onSubmitted();
    } catch (err) {
      console.error('Application submission failed:', err);
      triggerToast((err as { code?: string }).code === '23514' ? (err as Error).message : 'Failed to submit application. Please try again.', 5000);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className={`min-h-screen p-4 sm:p-8 ${isDarkMode ? 'bg-page text-white' : 'bg-slate-50 text-slate-900'}`}>
      <div className="max-w-4xl mx-auto space-y-6">
        <div className="text-center pt-8 pb-2">
          <h1 className="text-2xl font-bold mb-2">Complete Your Application</h1>
          <p className="text-sm text-slate-400 max-w-lg mx-auto">
            Fill in your profile details below, then submit for board review. You'll get access to the rest of the workspace once approved.
          </p>
        </div>

        {isLoading ? (
          <div className={`p-12 rounded-2xl border text-center ${isDarkMode ? 'bg-surface border-slate-800' : 'bg-white border-slate-200'}`}>
            <LoadingSpinner isDarkMode={isDarkMode} message="Loading your application form..." />
          </div>
        ) : hasLoadError ? (
          <LoadError message="Your application form could not be loaded." onRetry={retryLoad} />
        ) : (
          <ProfileSettingsPanel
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

        <div className="flex justify-center gap-3 pb-8">
          <button
            onClick={handleSubmitApplication}
            disabled={isSubmitting || isLoading || hasLoadError}
            className="px-6 py-3 bg-sky-500 hover:bg-sky-600 disabled:opacity-50 text-white rounded-xl font-bold cursor-pointer transition-colors"
          >
            {isSubmitting ? 'Submitting...' : 'Submit Application'}
          </button>
          <button onClick={onLogout} className="px-6 py-3 text-xs text-slate-500 hover:text-slate-400 cursor-pointer">Sign Out</button>
        </div>
      </div>

      {showToast && <Toast message={toastMessage} isDarkMode={isDarkMode} />}
    </div>
  );
}
