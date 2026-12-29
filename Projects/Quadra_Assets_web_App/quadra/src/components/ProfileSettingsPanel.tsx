import { useState } from 'react';
import { supabase } from '../supabaseClient';
import Icon from './Icon';
import { getContainerBg } from '../lib/theme';
import { toAvatarImage } from '../lib/avatarImage';
import { toProfileRow, type ProfileFormData } from './useSettingsProfile';

interface ProfileSettingsPanelProps {
  isDarkMode: boolean;
  avatarUrl: string | null;
  setAvatarUrl: (url: string | null) => void;
  profileData: ProfileFormData;
  setProfileData: React.Dispatch<React.SetStateAction<ProfileFormData>>;
  /** The details as last saved, restored by "Undo changes". */
  savedProfile: ProfileFormData;
  setSavedProfile: (saved: ProfileFormData) => void;
  triggerToast: (message: string, durationMs?: number) => void;
  onProfileUpdate: (fields: Partial<{ name: string; initials: string; avatarUrl: string | null; username: string }>) => void;
}

export default function ProfileSettingsPanel({
  isDarkMode, avatarUrl, setAvatarUrl, profileData, setProfileData, savedProfile, setSavedProfile, triggerToast, onProfileUpdate,
}: ProfileSettingsPanelProps) {
  const [isUploading, setIsUploading] = useState(false);
  const containerBg = getContainerBg(isDarkMode);
  const iconInputClass = `w-full pl-11 pr-4 py-2.5 border rounded-xl text-sm focus:outline-hidden focus:border-indigo-500 transition-colors ${
    isDarkMode ? 'bg-raised border-slate-800 text-white' : 'bg-slate-50 border-slate-200 text-slate-900'
  }`;

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const { name, value } = e.target;
    setProfileData(prev => ({ ...prev, [name]: value }));
  };

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!e.target.files || e.target.files.length === 0) return;
    const input = e.target;
    const file = e.target.files[0];

    try {
      setIsUploading(true);
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;

      const photo = await toAvatarImage(file);
      const filePath = `${user.id}/avatar.jpg`;

      const { error: uploadError } = await supabase.storage
        .from('avatars')
        .upload(filePath, photo, { upsert: true, contentType: 'image/jpeg' });

      if (uploadError) throw uploadError;

      const { data } = supabase.storage
        .from('avatars')
        .getPublicUrl(filePath);
      // The address never changes, so without a version the old photo keeps showing.
      const publicUrl = `${data.publicUrl}?v=${Date.now()}`;

      const { error: updateError } = await supabase
        .from('profiles')
        .upsert({ id: user.id, avatar_url: publicUrl }, { onConflict: 'id' });

      if (updateError) throw updateError;

      setAvatarUrl(publicUrl);
      // FIX: this previously never told the header/DashboardLayout about
      // the new avatar, so it only updated after the full profile form
      // was separately submitted. Now it syncs immediately.
      onProfileUpdate({ avatarUrl: publicUrl });
      triggerToast('Profile picture updated.');
    } catch (err: unknown) {
      console.error('Upload process failed:', (err as Error).message);
      triggerToast((err as Error).message?.startsWith('This photo') ? (err as Error).message : 'Your photo could not be uploaded. Please try again.', 5000);
    } finally {
      setIsUploading(false);
      input.value = ''; // lets the same photo be chosen again
    }
  };

  const handleAvatarRemove = async () => {
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;

      // FIX: this previously only cleared local state — the file stayed
      // in Storage and profiles.avatar_url was untouched, so it came
      // back on refresh. Now it actually deletes the stored file(s) and
      // clears the DB column.
      const { data: files } = await supabase.storage.from('avatars').list(user.id);
      if (files && files.length > 0) {
        const pathsToRemove = files.map(f => `${user.id}/${f.name}`);
        await supabase.storage.from('avatars').remove(pathsToRemove);
      }

      const { error } = await supabase.from('profiles').update({ avatar_url: null }).eq('id', user.id);
      if (error) throw error;

      setAvatarUrl(null);
      onProfileUpdate({ avatarUrl: null });
      triggerToast('Profile picture removed.');
    } catch (err: unknown) {
      console.error('Avatar removal failed:', (err as Error).message);
      triggerToast('Failed to remove profile picture.');
    }
  };

  const handleResetForm = () => {
    const confirmed = window.confirm('Discard all unsaved changes to this form?');
    if (!confirmed) return;
    setProfileData(savedProfile);
  };

  const saveProfileChanges = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;

      const updates = { id: user.id, ...toProfileRow(profileData) };

      const { error } = await supabase.from('profiles').upsert(updates, { onConflict: 'id' });
      if (error) throw error;

      onProfileUpdate({
        name: profileData.full_name,
        initials: updates.avatar_initials,
        avatarUrl,
        username: profileData.username,
      });

      setSavedProfile(profileData);
      triggerToast('Your profile was saved.');
    } catch (err: unknown) {
      console.error('Database configuration upsert processing error caught:', (err as Error).message);
      // 23514 is the database refusing a name or username, with the reason.
      triggerToast((err as { code?: string }).code === '23514' ? (err as Error).message : 'Your profile could not be saved. Please try again.', 5000);
    }
  };

  return (
    <div className="space-y-6 text-left animate-fade-in max-w-4xl">
      {/* 1. Photo Block */}
      <div className={`p-6 rounded-2xl border ${containerBg}`}>
        <h3 className="text-base font-bold mb-4">Photo</h3>
        <div className="flex items-center gap-4">
          <div className="w-14 h-14 rounded-full bg-linear-to-tr from-sky-400 to-indigo-500 flex items-center justify-center text-lg font-bold text-white overflow-hidden shrink-0">
            {avatarUrl ? (
              <img src={avatarUrl} alt="Avatar Preview" className="w-full h-full object-cover" />
            ) : (
              <Icon name="person" className="w-7 h-7" />
            )}
          </div>

          <div className="flex items-center gap-3">
            <label className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold shadow-xs cursor-pointer transition-colors block m-0">
              {isUploading ? 'Uploading...' : 'Change photo'}
              <input type="file" accept="image/*" disabled={isUploading} onChange={handleAvatarUpload} className="hidden" />
            </label>
            <button type="button" onClick={handleAvatarRemove} className="text-xs font-bold text-rose-500 hover:text-rose-400 cursor-pointer bg-transparent border-0">Remove</button>
          </div>
        </div>
      </div>

      <form onSubmit={saveProfileChanges} className="space-y-6">
        {/* 2. Personal details */}
        <div className={`p-6 rounded-2xl border ${containerBg}`}>
          <h3 className="text-base font-bold mb-4">Personal details</h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className={`text-xs font-medium ${isDarkMode ? 'text-slate-300' : 'text-slate-700'}`}>Full Name</label>
              <div className="relative">
                <span className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-500"><Icon name="person" /></span>
                <input type="text" name="full_name" value={profileData.full_name} onChange={handleInputChange} className={iconInputClass} required />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className={`text-xs font-medium ${isDarkMode ? 'text-slate-300' : 'text-slate-700'}`}>Corporate Department</label>
              <div className="relative">
                <span className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-500"><Icon name="building" /></span>
                <input type="text" name="department" value={profileData.department || ''} onChange={handleInputChange} className={iconInputClass} placeholder="e.g., Investment Unit, Administration" />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className={`text-xs font-medium ${isDarkMode ? 'text-slate-300' : 'text-slate-700'}`}>Username</label>
              <div className="relative">
                <span className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-500">@</span>
                <input type="text" name="username" value={profileData.username} onChange={handleInputChange} className={iconInputClass} required />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className={`text-xs font-medium ${isDarkMode ? 'text-slate-300' : 'text-slate-700'}`}>Email Address</label>
              <div className="relative">
                <span className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-500"><Icon name="mail" /></span>
                <input type="email" name="email" value={profileData.email} className={`${iconInputClass} opacity-70`} readOnly />
              </div>
              <p className="text-2xs text-slate-500">You sign in with this address, and emails go to it. It can't be changed here.</p>
            </div>

            <div className="space-y-1.5">
              <label className={`text-xs font-medium ${isDarkMode ? 'text-slate-300' : 'text-slate-700'}`}>Phone Number (optional)</label>
              <div className="relative">
                <span className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-500"><Icon name="phone" /></span>
                <input type="text" name="phone_number" value={profileData.phone_number} onChange={handleInputChange} className={iconInputClass} />
              </div>
            </div>
          </div>
        </div>

        {/* 3. Address */}
        <div className={`p-6 rounded-2xl border ${containerBg}`}>
          <h3 className="text-base font-bold mb-4">Address</h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className={`text-xs font-medium ${isDarkMode ? 'text-slate-300' : 'text-slate-700'}`}>State</label>
              <div className="relative">
                <span className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-500"><Icon name="pin" /></span>
                <input type="text" name="state" value={profileData.state} onChange={handleInputChange} className={iconInputClass} />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className={`text-xs font-medium ${isDarkMode ? 'text-slate-300' : 'text-slate-700'}`}>Country</label>
              <div className="relative">
                <span className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-500"><Icon name="globe" /></span>
                <input type="text" name="country" value={profileData.country} onChange={handleInputChange} className={iconInputClass} />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className={`text-xs font-medium ${isDarkMode ? 'text-slate-300' : 'text-slate-700'}`}>Postal code</label>
              <div className="relative">
                <span className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-500"><Icon name="mail" /></span>
                <input type="text" name="postal_code" value={profileData.postal_code} onChange={handleInputChange} className={iconInputClass} />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className={`text-xs font-medium ${isDarkMode ? 'text-slate-300' : 'text-slate-700'}`}>Tax ID</label>
              <div className="relative">
                <span className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-500"><Icon name="document" /></span>
                <input type="text" name="tax_id" value={profileData.tax_id} onChange={handleInputChange} className={iconInputClass} />
              </div>
            </div>
          </div>
        </div>

        <div className="flex justify-end items-center gap-3 pt-2">
          <button type="button" onClick={handleResetForm} className={`text-xs font-bold text-slate-400 ${isDarkMode ? 'hover:text-white' : 'hover:text-slate-900'} transition-colors cursor-pointer bg-transparent border-0 px-2 py-2.5`}>
            Undo changes
          </button>
          <button type="submit" className="px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl text-xs shadow-md shadow-blue-600/10 cursor-pointer transition-all flex items-center gap-1.5 transform active:scale-95">
            <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}><path strokeLinecap="round" strokeLinejoin="round" d="M5 10l7-7m0 0l7 7m-7-7v18" /></svg>
            Save profile
          </button>
        </div>
      </form>
    </div>
  );
}
