import { useState, useEffect } from 'react';
import { supabase } from '../supabaseClient';
import LoadingSpinner from './LoadingSpinner';
import Toast from './Toast';

interface SubViewProps {
  subTab: 'profile' | 'account' | 'notification';
  isDarkMode: boolean;
  onProfileUpdate: (updatedFields: { name: string; initials: string; avatarUrl: string | null; username: string }) => void;
}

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


export default function SettingsView({ subTab, isDarkMode, onProfileUpdate }: SubViewProps) {
  const [showPass, setShowPass] = useState(false);
  const [oldPassword, setOldPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [isChangingPassword, setIsChangingPassword] = useState(false);

  // 2FA / MFA Enrollment Action States
const [showMfaModal, setShowMfaModal] = useState(false);
const [, setMfaSecret] = useState('');
const [mfaQrSvg, setMfaQrSvg] = useState('');
const [mfaFactorId, setMfaFactorId] = useState('');
const [mfaTokenCode, setMfaTokenCode] = useState('');
const [isMfaProcessing, setIsMfaProcessing] = useState(false);

const modalOverlayBg = isDarkMode ? 'bg-black/60 backdrop-blur-xs' : 'bg-slate-900/40 backdrop-blur-xs';
const modalBoxBg = isDarkMode ? 'bg-[#0B0F19] border-slate-800 text-white' : 'bg-white border-slate-200 text-slate-900';

const handleInitialize2FA = async () => {
  try {
    setIsMfaProcessing(true);
    // 1. Enroll user to standard TOTP authenticator tracking configurations
    const { data, error } = await supabase.auth.mfa.enroll({
      factorType: 'totp',
      issuer: 'Quadra Assets Corp'
    });

    if (error) throw error;

    setMfaFactorId(data.id);
    setMfaSecret(data.totp.secret);
    // Supabase outputs an optimized, ready-to-render raw SVG data template image string
    setMfaQrSvg(data.totp.qr_code);
    setShowMfaModal(true);
  } catch (err: unknown) {
    console.error('2FA initialization failed:', (err as Error).message);
    setToastMessage((err as Error).message || 'Failed to start 2FA enrollment.');
    setShowToast(true);
    setTimeout(() => setShowToast(false), 3000);
  } finally {
    setIsMfaProcessing(false);
  }
};

const handleConfirm2FAVerification = async (e: React.FormEvent) => {
  e.preventDefault();
  if (mfaTokenCode.trim().length !== 6 || !mfaFactorId) return;

  try {
    setIsMfaProcessing(true);
    // 2. Challenge and activate the initialized security factors record profile
    const { error } = await supabase.auth.mfa.challengeAndVerify({
      factorId: mfaFactorId,
      code: mfaTokenCode.trim()
    });

    if (error) throw error;

    setToastMessage('Two-Factor Authentication activated successfully!');
    setShowToast(true);
    setShowMfaModal(false);
    setMfaTokenCode('');
  } catch (err: unknown) {
    console.error('2FA verification challenge rejected:', (err as Error).message);
    alert('Invalid token code. Verification check failed, please try again.');
  } finally {
    setIsMfaProcessing(false);
    setTimeout(() => setShowToast(false), 3000);
  }
};


  const containerBg = isDarkMode ? 'bg-[#0B0F19] border-slate-800' : 'bg-white border-slate-200 shadow-xs';
  
  const inputClass = `w-full px-4 py-2.5 border rounded-xl text-sm focus:outline-hidden focus:border-indigo-500 transition-colors ${
    isDarkMode ? 'bg-[#161C2A] border-slate-800 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
  }`;

   

  const [showToast, setShowToast] = useState(false);
  const [toastMessage, setToastMessage] = useState('');
  
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!e.target.files || e.target.files.length === 0) return;
    const file = e.target.files[0]; // Excellent catch adding [0] here!
    
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;

      const fileExt = file.name.split('.').pop();
      const filePath = `${user.id}/avatar.${fileExt}`;

      const { error: uploadError } = await supabase.storage
        .from('avatars')
        .upload(filePath, file, { upsert: true });

      if (uploadError) throw uploadError;

      const { data: { publicUrl } } = supabase.storage
        .from('avatars')
        .getPublicUrl(filePath);

      const { error: updateError } = await supabase
        .from('profiles')
        .upsert({ 
          id: user.id, 
          avatar_url: publicUrl 
        }, { onConflict: 'id' });
        

      if (updateError) throw updateError;
      
      setAvatarUrl(publicUrl);
      setToastMessage('Profile picture updated successfully!');
      setShowToast(true);
      setTimeout(() => setShowToast(false), 3000); 
    } catch (err: unknown) {
      console.error('Upload process failed:', (err as Error).message);
    }
  };

    // Automatically fetch user avatar path when component mounts
  useEffect(() => {
    const fetchCurrentAvatar = async () => {
      try {
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) return;

        const { data, error } = await supabase
          .from('profiles')
          .select('avatar_url')
          .eq('id', user.id)
          .single();

        if (data?.avatar_url && !error) {
          setAvatarUrl(data.avatar_url);
        }
      } catch (err) {
        console.error('Failed fetching current profile picture:', err);
      }
    };

    fetchCurrentAvatar();
  });

  const [profileData, setProfileData] = useState({
  full_name: '',
  username: '',
  email: '',
  phone_number: '',
  state: '',
  country: '',
  postal_code: '',
  tax_id: '',
  department: ''
});

// Generic input change handler for standard text inputs
const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
  const { name, value } = e.target;
  setProfileData(prev => ({ ...prev, [name]: value }));
};

  const [notifConfig, setNotifConfig] = useState<NotificationPreferences>({
  security_alerts: true,
  dues_reminders: true,
  activities_digest: false,
  realtime_alerts: true,
  team_updates: true,
  notif_sound: true,
  quiet_hours: 'None',
  mentions_comments: true,
  system_alerts: true,
  delivery_method: 'None'
});

// Generic state toggler for form checkbox element modifications
const handleToggleChange = (key: keyof NotificationPreferences) => {
  setNotifConfig(prev => ({ ...prev, [key]: !prev[key] as unknown }));
};

// Selection handler for select input boxes
const handleSelectChange = (key: keyof NotificationPreferences, value: string) => {
  setNotifConfig(prev => ({ ...prev, [key]: value }));
};

// Fetch preferences on mount if current tab matches notifications view context
useEffect(() => {
  const fetchNotificationSettings = async () => {
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;

      const { data, error } = await supabase
        .from('profiles')
        .select('notification_settings')
        .eq('id', user.id)
        .single();

      if (data?.notification_settings && !error) {
        setNotifConfig(data.notification_settings as NotificationPreferences);
      }
    } catch (err) {
      console.error('Failed reading user notification profiles payload:', err);
    }
  };

  if (subTab === 'notification') {
    fetchNotificationSettings();
  }
}, [subTab]);


  const handleSaveNotificationPreferences = async () => {
  try {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;

    const { error } = await supabase
      .from('profiles')
      .update({
        notification_settings: notifConfig,
        updated_at: new Date().toISOString()
      })
      .eq('id', user.id);

    if (error) throw error;

    setToastMessage('Notification preferences synchronized securely!');
    setShowToast(true);
    setTimeout(() => setShowToast(false), 3000);
  } catch (err: unknown) {
    console.error('Failed updates on metadata structures profile settings:', err);
    setToastMessage('Error syncing notifications.');
    setShowToast(true);
    setTimeout(() => setShowToast(false), 3000);
  }
};



  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    const fetchCompleteProfileData = async () => {
      try {
        setIsLoading(true);
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) return;

        const { data, error } = await supabase
          .from('profiles')
          .select('*')
          .eq('id', user.id)
          .single();

        if (data && !error) {
          setAvatarUrl(data.avatar_url);
          setProfileData({
            full_name: data.full_name || '',
            username: data.username || '',
            email: data.email || '',
            phone_number: data.phone_number || '',
            state: data.state || '',
            country: data.country || '',
            postal_code: data.postal_code || '',
            tax_id: data.tax_id || '',
            department: data.department || ''
          });
          
          onProfileUpdate({
            name: data.full_name || '',
            initials: data.avatar_initials || '',
            avatarUrl: data.avatar_url,
            username: data.username || ''
          });
        }
      } catch (err) {
        console.error('Failed fetching full database workspace details profile:', err);
      } finally {
        setIsLoading(false);
      }
    };

    if (subTab === 'profile') {
      fetchCompleteProfileData();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [subTab]);

    if (isLoading) {
    return (
      <div className={`p-12 rounded-2xl border text-center ${containerBg}`}>
        <LoadingSpinner isDarkMode={isDarkMode} message="Loading your personal workspace dashboard profiles..." />
      </div>
    );
  }

    const saveProfileChanges = async (e: React.FormEvent) => {
  e.preventDefault();
  try {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;

    // Build initials out of full name modifications
    const nameParts = profileData.full_name.trim().split(' ');
    const derivedInitials = nameParts.map(p => p[0]).join('').toUpperCase().slice(0, 3) || '??';

    const updates = {
      id: user.id,
      full_name: profileData.full_name,
      department: profileData.department,
      username: profileData.username,
      email: profileData.email,
      phone_number: profileData.phone_number,
      state: profileData.state,
      country: profileData.country,
      postal_code: profileData.postal_code,
      tax_id: profileData.tax_id,
      avatar_initials: derivedInitials,
      updated_at: new Date().toISOString(),
    };

    const { error } = await supabase.from('profiles').upsert(updates, { onConflict: 'id' });
    if (error) throw error;

    // Send up structural notification states to force rendering cycles in your header layout shell instantly
    onProfileUpdate({
      name: profileData.full_name,
      initials: derivedInitials,
      avatarUrl: avatarUrl,
      username: profileData.username
    });

    setToastMessage('Workspace metadata details configuration updated successfully!');
    setShowToast(true);
    setTimeout(() => setShowToast(false), 3000);
  } catch (err: unknown) {
    console.error('Database configuration upsert processing error caught:', (err as Error).message);
    setToastMessage('Error updates failed profiles processing.');
    setShowToast(true);
    setTimeout(() => setShowToast(false), 3000);
  }
};



  


  if (subTab === 'account') {
    const handlePasswordUpdate = async (e: React.FormEvent) => {
  e.preventDefault();
  if (!newPassword || newPassword.length < 6) {
    setToastMessage('New password must be at least 6 characters long.');
    setShowToast(true);
    setTimeout(() => setShowToast(false), 3000);
    return;
  }
  try {
    setIsChangingPassword(true);
    const { data: { user } } = await supabase.auth.getUser();
    if (!user || !user.email) throw new Error('User session not found.');

    // Step A: Explicitly re-verify the old password against Supabase Core Engine
    const { error: verifyError } = await supabase.auth.signInWithPassword({
      email: user.email,
      password: oldPassword,
    });
    if (verifyError) throw new Error('Incorrect old password. Verification failed.');

    // Step B: Proceed with the secure password update query
    const { error: updateError } = await supabase.auth.updateUser({
      password: newPassword
    });
    if (updateError) throw updateError;

    setToastMessage('Password updated successfully!');
    setShowToast(true);
    setOldPassword('');
    setNewPassword('');
  } catch (err: unknown) {
    console.error('Password routine exception:', (err as Error).message);
    setToastMessage((err as Error).message || 'Failed to update password.');
    setShowToast(true);
  } finally {
    setIsChangingPassword(false);
    setTimeout(() => setShowToast(false), 3000);
  }
};
    
    
    const handlePermanentDeleteAccount = async () => {
  const confirmDeletion = window.confirm(
    "WARNING: This action is permanent and completely irreversible. Are you absolutely sure you want to delete your entire institutional account and all related workspace profiles data?"
  );
  if (!confirmDeletion) return;

  try {
    setIsLoading(true); // Bring up the dashboard shield screen overlay
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error('Active user session not detected.');

    // Step A: Terminate the row in public.profiles. Cascades through your database schemas.
    const { error: dbError } = await supabase
      .from('profiles')
      .delete()
      .eq('id', user.id);
    if (dbError) throw dbError;

    // Step B: Wipe the browser context signatures and boot the client out to the login view screen
    await supabase.auth.signOut();
    window.location.reload(); // Hard reloads context to mount your clean landing layout views
  } catch (err: unknown) {
    console.error('Critical account erasure failure:', (err as Error).message);
    setToastMessage('Account deletion process aborted: ' + (err as Error).message);
    setShowToast(true);
    setIsLoading(false);
    setTimeout(() => setShowToast(false), 4000);
  }
};

    


    return (
      <div className="space-y-6 text-left animate-fade-in max-w-4xl">
        {/* Top Warning Banner Layout */}
        <div className="p-4 rounded-xl border border-rose-500/20 bg-rose-500/5 text-xs text-rose-400 flex items-center gap-2">
          <svg className="w-4 h-4 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" /></svg>
          <p>This page contains important details, so make changes with caution.</p>
        </div>

        {/* 1. Update Password Section */}
        <div className={`p-6 rounded-2xl border ${containerBg}`}>
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-4">Update Password</h3>
          <form className="grid grid-cols-1 md:grid-cols-2 gap-4" onSubmit={handlePasswordUpdate}>
  <div className="space-y-1.5 relative">
    <label className="text-xs font-medium text-slate-300">Old Password</label>
    <input 
      type={showPass ? 'text' : 'password'} 
      placeholder="Password" 
      className={inputClass} 
      value={oldPassword}
      onChange={(e) => setOldPassword(e.target.value)}
    />
  </div>
  
  <div className="space-y-1.5 relative">
    <label className="text-xs font-medium text-slate-300">New Password</label>
    <input 
      type={showPass ? 'text' : 'password'} 
      placeholder="New Password" 
      className={inputClass} 
      value={newPassword}
      onChange={(e) => setNewPassword(e.target.value)}
      required
    />
  </div>
  
  <div className="md:col-span-2 flex justify-between items-center pt-2">
    <button 
      type="button" 
      onClick={() => setShowPass(!showPass)} 
      className="text-xs text-indigo-400 hover:underline cursor-pointer bg-transparent border-0"
    >
      {showPass ? 'Hide Passwords' : 'Show Passwords'}
    </button>
    <button 
      type="submit"
      disabled={isChangingPassword}
      className="px-5 py-2.5 bg-[#E11D48] hover:bg-rose-700 disabled:opacity-50 text-white rounded-xl text-xs font-semibold shadow-sm cursor-pointer transition-colors"
    >
      {isChangingPassword ? 'Updating...' : 'Change Password'}
    </button>
  </div>
</form>

        </div>

        

        {/* 3. Two-Factor Authentication Link Row */}
<div 
  onClick={handleInitialize2FA}
  className={`p-4 rounded-2xl border flex items-center justify-between hover:bg-slate-500/5 transition-colors cursor-pointer ${containerBg}`}
>
  <div className="flex items-center gap-3">
    <svg className="w-5 h-5 text-slate-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" /></svg>
    <div>
      <h4 className="text-xs font-bold text-slate-200">Enable 2FA Authentication</h4>
      <p className="text-[10px] text-slate-400 mt-0.5">{isMfaProcessing ? 'Configuring secure vault factors...' : 'Add an extra layer of security to your account.'}</p>
    </div>
  </div>
  <svg className="w-4 h-4 text-slate-500" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}><path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" /></svg>
</div>

{/* Pop-up Verification Modal Element Overlay positioned right at the bottom of the return block */}
{showMfaModal && (
  <div className={`fixed inset-0 z-50 flex items-center justify-center p-4 ${modalOverlayBg}`}>
    <div className={`w-full max-w-sm p-6 rounded-2xl border shadow-xl animate-fade-in ${modalBoxBg}`}>
      <div className="text-center space-y-2">
        <h3 className="text-sm font-bold tracking-tight">Configure Authenticator App</h3>
        <p className="text-[11px] text-slate-400">Scan this code using an app like Google Authenticator or 1Password.</p>
      </div>

      {/* Render the raw SVG QR string directly onto the browser canvas page layer */}
      <div className="my-5 p-3 bg-white rounded-xl flex items-center justify-center w-40 h-40 mx-auto" dangerouslySetInnerHTML={{ __html: mfaQrSvg }} />

      <form onSubmit={handleConfirm2FAVerification} className="space-y-4">
        <div className="space-y-1">
          <label className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block text-center">Enter 6-Digit Code</label>
          <input 
            type="text" placeholder="000000" maxLength={6} value={mfaTokenCode} 
            onChange={(e) => setMfaTokenCode(e.target.value.replace(/\D/g, ''))} 
            className={`w-full text-center tracking-widest text-base font-black px-4 py-2 rounded-xl border focus:outline-hidden focus:border-indigo-500 bg-[#161C2A] text-white border-slate-800 ${!isDarkMode && 'bg-slate-50 border-slate-200 text-slate-900'}`} 
            required 
          />
        </div>

        <div className="flex gap-2 pt-1">
          <button type="button" onClick={() => setShowMfaModal(false)} className={`w-1/2 py-2 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${isDarkMode ? 'border-slate-800 hover:bg-slate-900 text-slate-400' : 'border-slate-200 hover:bg-slate-100 text-slate-600'}`}>Cancel</button>
          <button type="submit" disabled={isMfaProcessing || mfaTokenCode.length !== 6} className="w-1/2 py-2 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white font-bold rounded-xl text-xs shadow-xs cursor-pointer transition-colors">
            {isMfaProcessing ? 'Verifying...' : 'Verify & Enable'}
          </button>
        </div>
      </form>
    </div>
  </div>
)}


        {/* 4. Danger Zone Actions Box */}
<div className="space-y-3 pt-2">
  <h4 className="text-xs font-bold text-[#E11D48]">Danger zone</h4>
  
  <div className={`p-4 rounded-2xl border flex items-center justify-between hover:bg-rose-500/5 transition-colors cursor-pointer group ${containerBg}`}>
    <div className="flex items-center gap-3">
      <svg className="w-5 h-5 text-slate-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M10 9v6m4-6v6m7-3a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
      <div>
        <h5 className="text-xs font-bold text-slate-200">Deactivate Account</h5>
        <p className="text-[10px] text-slate-400 mt-0.5">Temporarily disable your account and restore it anytime.</p>
      </div>
    </div>
    <svg className="w-4 h-4 text-slate-500" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}><path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" /></svg>
  </div>

  {/* Bound permanent deletion routine via onClick block handler targeting our cascade trigger workflows */}
  <div 
    onClick={handlePermanentDeleteAccount}
    className={`p-4 rounded-2xl border flex items-center justify-between hover:bg-rose-500/10 transition-colors cursor-pointer group ${containerBg}`}
  >
    <div className="flex items-center gap-3">
      <svg className="w-5 h-5 text-[#E11D48]" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-4v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" /></svg>
      <div>
        <h5 className="text-xs font-bold text-slate-200">Permanently Delete Account</h5>
        <p className="text-[10px] text-slate-400 mt-0.5">This action is irreversible. All your data will be lost.</p>
      </div>
    </div>
    <svg className="w-4 h-4 text-slate-500" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}><path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" /></svg>
  </div>
</div>


      </div>
    );
  }

  if (subTab === 'notification') {
  
    return (
      <div className={`space-y-6 text-left animate-fade-in max-w-4xl`}>
        
        {/* 1. Email Notifications Matrix */}
      <div className={`p-6 rounded-2xl border ${containerBg}`}>
        <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-4">Email Notifications</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <label className="flex items-center gap-3 text-xs font-medium text-slate-300 cursor-pointer select-none">
            <input type="checkbox" checked={notifConfig.security_alerts} onChange={() => handleToggleChange('security_alerts')} className="w-4 h-4 rounded border-slate-700 bg-slate-900 text-indigo-600 focus:ring-indigo-500" />
            <span>Security Alerts</span>
          </label>
          <label className="flex items-center gap-3 text-xs font-medium text-slate-300 cursor-pointer select-none">
            <input type="checkbox" checked={notifConfig.dues_reminders} onChange={() => handleToggleChange('dues_reminders')} className="w-4 h-4 rounded border-slate-700 bg-slate-900 text-indigo-600 focus:ring-indigo-500" />
            <span>Dues Payment Reminders</span>
          </label>
          <label className="flex items-center gap-3 text-xs font-medium text-slate-300 cursor-pointer select-none">
            <input type="checkbox" checked={notifConfig.activities_digest} onChange={() => handleToggleChange('activities_digest')} className="w-4 h-4 rounded border-slate-700 bg-slate-900 text-indigo-600 focus:ring-indigo-500" />
            <span>Activities Summary Digest</span>
          </label>
        </div>
      </div>

      {/* 2. Push Preferences Panel */}
      <div className={`p-6 rounded-2xl border ${containerBg}`}>
        <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-4">Push Notifications</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-6">
          <label className="flex items-center gap-3 text-xs font-medium text-slate-300 cursor-pointer select-none">
            <input type="checkbox" checked={notifConfig.realtime_alerts} onChange={() => handleToggleChange('realtime_alerts')} className="w-4 h-4 rounded border-slate-700 bg-slate-900 text-indigo-600 focus:ring-indigo-500" />
            <span>Real-Time Alerts</span>
          </label>
          <label className="flex items-center gap-3 text-xs font-medium text-slate-300 cursor-pointer select-none">
            <input type="checkbox" checked={notifConfig.team_updates} onChange={() => handleToggleChange('team_updates')} className="w-4 h-4 rounded border-slate-700 bg-slate-900 text-indigo-600 focus:ring-indigo-500" />
            <span>Team Activity Updates</span>
          </label>
        </div>
        
        <div className="border-t border-slate-800/60 pt-4 flex flex-col sm:flex-row gap-4 justify-between items-start sm:items-center">
          <label className="flex items-center gap-3 text-xs font-medium text-slate-300 cursor-pointer">
            <div className="relative inline-flex items-center">
              <input type="checkbox" className="sr-only peer" checked={notifConfig.notif_sound} onChange={() => handleToggleChange('notif_sound')} />
              <div className="w-9 h-5 bg-slate-800 rounded-full peer peer-checked:after:translate-x-full after:content-[''] after:absolute after:top-0.5 after:left-0.5 after:bg-slate-400 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-indigo-600 peer-checked:after:bg-white" />
            </div>
            <span>Notification Sound</span>
          </label>

          <div className="flex items-center gap-2 w-full sm:w-auto">
            <span className="text-xs font-medium text-slate-400 whitespace-nowrap">Quiet Hours</span>
            <select value={notifConfig.quiet_hours} onChange={(e) => handleSelectChange('quiet_hours', e.target.value)} className={`px-3 py-1.5 bg-[#161C2A] border border-slate-800 text-white rounded-lg text-xs font-medium focus:outline-hidden ${!isDarkMode && 'bg-slate-50 border-slate-200 text-slate-900'}`}>
              <option value="None">None</option>
              <option value="10 PM - 7 AM">10 PM - 7 AM</option>
              <option value="12 AM - 6 AM">12 AM - 6 AM</option>
            </select>
          </div>
        </div>
      </div>

      {/* 3. In-App Notification Configuration Box */}
      <div className={`p-6 rounded-2xl border ${containerBg}`}>
        <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-4">In-App Notifications</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-4">
          <label className="flex items-center gap-3 text-xs font-medium text-slate-300 cursor-pointer select-none">
            <input type="checkbox" checked={notifConfig.mentions_comments} onChange={() => handleToggleChange('mentions_comments')} className="w-4 h-4 rounded border-slate-700 bg-slate-900 text-indigo-600 focus:ring-indigo-500" />
            <span>Mentions & Comments</span>
          </label>
          <label className="flex items-center gap-3 text-xs font-medium text-slate-300 cursor-pointer select-none">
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

      {/* Action Submit Buttons Row */}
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

    // Handles the Profile view when subTab === 'profile'
    const iconInputClass = `w-full pl-11 pr-4 py-2.5 bg-[#161C2A] border rounded-xl text-sm text-white focus:outline-hidden focus:border-indigo-500 transition-colors ${isDarkMode ? 'border-slate-800' : 'border-slate-200 bg-slate-50 text-slate-900'}`;

    

  return (
    <div className="space-y-6 text-left animate-fade-in max-w-4xl">
      {/* 1. Public Avatar Block Layout (Connected to Supabase Storage) */}
      <div className={`p-6 rounded-2xl border ${containerBg}`}>
        <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-4">Public Avatar</h3>
        <div className="flex items-center gap-4">
          
          {/* Dynamic Image / Emoji Display Bubble Selector */}
          <div className="w-14 h-14 rounded-full bg-linear-to-tr from-sky-400 to-indigo-500 flex items-center justify-center text-lg font-bold text-white overflow-hidden border border-slate-800 shrink-0">
            {avatarUrl ? (
              <img src={avatarUrl} alt="Avatar Preview" className="w-full h-full object-cover" />
            ) : (
              <span className="text-2xl">👦🏽</span>
            )}
          </div>

          <div className="flex items-center gap-3">
            {/* Clickable label triggering our hidden native HTML operating system file picker */}
            <label className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold shadow-xs cursor-pointer transition-colors block m-0">
              Change Avatar
              <input 
                type="file" 
                accept="image/*" 
                onChange={handleAvatarUpload} 
                className="hidden" 
              />
            </label>
            <button type="button" onClick={() => setAvatarUrl(null)} className="text-xs font-bold text-rose-500 hover:text-rose-400 cursor-pointer bg-transparent border-0">Remove</button>
          </div>
        </div>
      </div>

        {/* Wrap Section 2 and Section 3 inside this form wrapper element tag structure */}
<form onSubmit={saveProfileChanges} className="space-y-6">

  {/* 2. Personal Information Fields Grid Group */}
  <div className={`p-6 rounded-2xl border ${containerBg}`}>
    <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-4">Personal Information</h3>
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
      
      <div className="space-y-1.5">
        <label className="text-xs font-medium text-slate-300">Full Name</label>
        <div className="relative">
          <span className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-500">👤</span>
          <input type="text" name="full_name" value={profileData.full_name} onChange={handleInputChange} className={iconInputClass} required />
        </div>
      </div>

      <div className="space-y-1.5">
  <label className="text-xs font-medium text-slate-300">Corporate Department</label>
  <div className="relative">
    <span className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-500">🏢</span>
    <input 
      type="text" 
      name="department" 
      value={profileData.department || ''} 
      onChange={handleInputChange} 
      className={iconInputClass} 
      placeholder="e.g., Investment Unit, Administration"
    />
  </div>
</div>

      <div className="space-y-1.5">
        <label className="text-xs font-medium text-slate-300">Username</label>
        <div className="relative">
          <span className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-500">@</span>
          <input type="text" name="username" value={profileData.username} onChange={handleInputChange} className={iconInputClass} required />
        </div>
      </div>

      <div className="space-y-1.5">
        <label className="text-xs font-medium text-slate-300">Email Address</label>
        <div className="relative">
          <span className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-500">✉️</span>
          <input type="email" name="email" value={profileData.email} onChange={handleInputChange} className={iconInputClass} required />
        </div>
      </div>

      <div className="space-y-1.5">
        <label className="text-xs font-medium text-slate-300">Phone Number (optional)</label>
        <div className="relative">
          <span className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-500">📞</span>
          <input type="text" name="phone_number" value={profileData.phone_number} onChange={handleInputChange} className={iconInputClass} />
        </div>
      </div>

    </div>
  </div>

  {/* 3. Address Identification Specifications Grid Group */}
  <div className={`p-6 rounded-2xl border ${containerBg}`}>
    <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-4">Address</h3>
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
      
      <div className="space-y-1.5">
        <label className="text-xs font-medium text-slate-300">State</label>
        <div className="relative">
          <span className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-500">📍</span>
          <input type="text" name="state" value={profileData.state} onChange={handleInputChange} className={iconInputClass} />
        </div>
      </div>

      <div className="space-y-1.5">
        <label className="text-xs font-medium text-slate-300">Country</label>
        <div className="relative">
          <span className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-500">🌐</span>
          <input type="text" name="country" value={profileData.country} onChange={handleInputChange} className={iconInputClass} />
        </div>
      </div>

      <div className="space-y-1.5">
        <label className="text-xs font-medium text-slate-300">Postal code</label>
        <div className="relative">
          <span className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-500">📮</span>
          <input type="text" name="postal_code" value={profileData.postal_code} onChange={handleInputChange} className={iconInputClass} />
        </div>
      </div>

      <div className="space-y-1.5">
        <label className="text-xs font-medium text-slate-300">Tax ID</label>
        <div className="relative">
          <span className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-500">📄</span>
          <input type="text" name="tax_id" value={profileData.tax_id} onChange={handleInputChange} className={iconInputClass} />
        </div>
      </div>

    </div>
  </div>

  {/* Bottom Submissions Anchor with HTML native submission button trigger type configuration */}
  <div className="flex justify-end items-center gap-3 pt-2">
    <button 
      type="button"
      onClick={() => setProfileData({ full_name: '',  username: '', email: '', phone_number: '', state: '', country: '', postal_code: '', tax_id: '', department: '' })} 
      className="text-xs font-bold text-slate-400 hover:text-white transition-colors cursor-pointer bg-transparent border-0 px-2 py-2.5"
    >
      Reset Form Fields
    </button>
    <button type="submit" className="px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl text-xs shadow-md shadow-blue-600/10 cursor-pointer transition-all flex items-center gap-1.5 transform active:scale-95">
      <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}><path strokeLinecap="round" strokeLinejoin="round" d="M5 10l7-7m0 0l7 7m-7-7v18" /></svg>
      Update Profile
    </button>
  </div>

</form>


        {/* Toast Notification Component */}
      {showToast && <Toast message={toastMessage} isDarkMode={isDarkMode} />}

    </div>
  );
}

