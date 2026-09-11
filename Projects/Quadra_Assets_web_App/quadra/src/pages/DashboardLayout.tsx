import { useState, useEffect, useCallback } from 'react';
import Sidebar from '../components/Sidebar';
import DashboardView from '../components/DashboardView';
import SettingsView from '../components/SettingsView';
import CapitalLiabilitiesView from '../components/CapitalLiabilitiesView';
import InterestCalculatorView from '../components/InterestCalculatorView';
import MemberDuesView from '../components/MemberDuesView';
import InvestmentPortfolioView from '../components/InvestmentPortfolioView';
import LogsView from '../components/LogsView';
import UsersView from '../components/UsersView';
import BalanceSheetView from '../components/BalanceSheetView';
import StatsView from '../components/StatsView';
import MessagesView from '../components/MessagesView';
import LoadingSpinner from '../components/LoadingSpinner';
import PendingApplicationView from '../components/PendingApplicationView';
import TwoFactorModal from '../components/TwoFactorModal';
import Toast from '../components/Toast';
import { useToast } from '../components/useToast';
import { supabase } from '../supabaseClient';
import { type CurrencyCode, formatCurrency } from '../lib/currency';
import { getStoredTheme, setStoredTheme } from '../lib/theme';

const MFA_REQUIRED_TIERS = ['Admin', 'Financial Analyst'];

export default function DashboardLayout({ onLogout }: { onLogout: () => void }) {
  const [isDarkMode, setIsDarkModeState] = useState(getStoredTheme);
  const setIsDarkMode = (value: boolean) => {
    setIsDarkModeState(value);
    setStoredTheme(value);
  };
  const [activeTab, setActiveTab] = useState('dashboard');
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [activeCurrency, setActiveCurrency] = useState<CurrencyCode>('USD');
  const [isSessionLoading, setIsSessionLoading] = useState(true);

  const [profile, setProfile] = useState<{ 
    name: string; initials: string; avatarUrl: string | null; username?: string; 
    operationalStatus?: string; permissionTier?: string 
  } | null>(null);

  // Mandatory 2FA enforcement for Admin/Financial Analyst tiers. Note
  // this is enrollment enforcement only — whether the CURRENT session
  // has actually completed the login-time challenge is handled
  // separately and earlier, by App.tsx's AAL check (a session can't
  // reach this component at all without having already stepped up if
  // it was enrolled). This check exists for the case where the tier
  // requires 2FA but no factor has ever been enrolled yet.
  const [mfaCheckStatus, setMfaCheckStatus] = useState<'checking' | 'required' | 'satisfied' | 'not-applicable'>('checking');
  const { showToast: showMfaToast, toastMessage: mfaToastMessage, triggerToast: triggerMfaToast } = useToast();

  const handleSecureLogout = useCallback(async () => {
    await supabase.auth.signOut();
    onLogout();
  }, [onLogout]);

  // 15-Minute Inactivity Auto-Logout
  useEffect(() => {
    let timeoutId: ReturnType<typeof setTimeout>;
    const resetTimer = () => {
      clearTimeout(timeoutId);
      timeoutId = setTimeout(() => handleSecureLogout(), 15 * 60 * 1000); // 15 minutes
    };
    window.addEventListener('mousemove', resetTimer);
    window.addEventListener('keypress', resetTimer);
    resetTimer();
    return () => {
      clearTimeout(timeoutId);
      window.removeEventListener('mousemove', resetTimer);
      window.removeEventListener('keypress', resetTimer);
    };
  }, [handleSecureLogout]);

  // Session & Profile Hydration
  useEffect(() => {
    const initSession = async () => {
      try {
        setIsSessionLoading(true);
        const { data: { session } } = await supabase.auth.getSession(); // Prevents flash-logout on refresh
        
        if (session?.user) {
          const { data, error } = await supabase
            .from('profiles')
            .select('*')
            .eq('id', session.user.id)
            .single();

          if (data && !error) {
            setProfile({
              name: data.full_name,
              initials: data.avatar_initials,
              avatarUrl: data.avatar_url,
              username: data.username,
              operationalStatus: data.operational_status || 'Pending',
              permissionTier: data.permission_tier || 'General Member'
            });
          }
        } else {
          onLogout();
        }
      } catch (err) {
        console.error('Session clearance failed:', err);
      } finally {
        setIsSessionLoading(false);
      }
    };
    initSession();
  }, [onLogout]);

  // Checks whether an Admin/Financial Analyst has a verified TOTP
  // factor enrolled yet. Runs once profile.permissionTier is known.
  // Tiers not in MFA_REQUIRED_TIERS skip this entirely.
  useEffect(() => {
    if (!profile) return;

    if (!profile.permissionTier || !MFA_REQUIRED_TIERS.includes(profile.permissionTier)) {
      const applyNotApplicableStatus = () => setMfaCheckStatus('not-applicable');
      setTimeout(applyNotApplicableStatus, 0);
      return;
    }

    const checkMfaEnrollment = async () => {
      try {
        const { data, error } = await supabase.auth.mfa.listFactors();
        if (error) throw error;
        const hasVerifiedFactor = data?.totp?.some(f => f.status === 'verified');
        setMfaCheckStatus(hasVerifiedFactor ? 'satisfied' : 'required');
      } catch (err) {
        console.error('MFA enrollment check failed:', err);
        // Fail closed for these tiers rather than silently granting
        // access if the check itself errors — matches "mandatory."
        setMfaCheckStatus('required');
      }
    };
    checkMfaEnrollment();
  }, [profile]);

  const formatGlobalValue = (ghsAmount: number) => formatCurrency(ghsAmount, activeCurrency);

  const handleProfileSync = (updatedFields: Partial<{ name: string; initials: string; avatarUrl: string | null; username: string }>) => {
    setProfile(prev => prev ? { ...prev, ...updatedFields } : null);
  };

  if (isSessionLoading) {
    return (
      <div className={`min-h-screen flex items-center justify-center ${isDarkMode ? 'bg-[#030712]' : 'bg-slate-50'}`}>
        <LoadingSpinner isDarkMode={isDarkMode} message="Securing institutional network session..." />
      </div>
    );
  }

  if (profile?.operationalStatus === 'Pending') {
    return (
      <PendingApplicationView
        isDarkMode={isDarkMode}
        onProfileUpdate={(fields) => handleProfileSync(fields)}
        onSubmitted={() => setProfile(prev => prev ? { ...prev, operationalStatus: 'Under Review' } : null)}
        onLogout={handleSecureLogout}
      />
    );
  }

  if (profile?.operationalStatus === 'Under Review') {
    return (
      <div className={`min-h-screen flex items-center justify-center p-4 ${isDarkMode ? 'bg-[#030712] text-white' : 'bg-slate-50 text-slate-900'}`}>
        <div className={`max-w-md w-full p-8 rounded-3xl border text-center shadow-2xl ${isDarkMode ? 'bg-[#0B0F19] border-slate-800' : 'bg-white border-slate-200'}`}>
          <h2 className="text-2xl font-bold mb-2">Application Under Review</h2>
          <p className="text-sm text-slate-400 mb-6">Your workspace access request is currently being reviewed by an Administrator. You will be notified once approved.</p>
          <button onClick={handleSecureLogout} className="w-full py-3 border border-slate-700 hover:bg-slate-800 rounded-xl font-bold cursor-pointer transition-colors">Sign Out</button>
        </div>
      </div>
    );
  }

  // 'Suspended' previously existed as a selectable status in UsersView's
  // Manage Access dropdown, but nothing anywhere in the app actually
  // checked for or enforced it — a suspended member's dashboard would
  // render completely normally. This closes that gap, and gives a
  // self-service way back in, matching Account Settings' "Deactivate
  // Account" row, which explicitly promises "restore it anytime."
  if (profile?.operationalStatus === 'Suspended') {
    return (
      <div className={`min-h-screen flex items-center justify-center p-4 ${isDarkMode ? 'bg-[#030712] text-white' : 'bg-slate-50 text-slate-900'}`}>
        <div className={`max-w-md w-full p-8 rounded-3xl border text-center shadow-2xl ${isDarkMode ? 'bg-[#0B0F19] border-slate-800' : 'bg-white border-slate-200'}`}>
          <h2 className="text-2xl font-bold mb-2">Account Deactivated</h2>
          <p className="text-sm text-slate-400 mb-6">Your account is currently deactivated. You can reactivate it below to regain access.</p>
          <button
            onClick={async () => {
              const { data: { user } } = await supabase.auth.getUser();
              if (user) {
                await supabase.from('profiles').update({ operational_status: 'Active' }).eq('id', user.id);
                setProfile(prev => prev ? { ...prev, operationalStatus: 'Active' } : null);
              }
            }}
            className="w-full py-3 bg-sky-500 hover:bg-sky-600 text-white rounded-xl font-bold cursor-pointer transition-colors"
          >
            Reactivate My Account
          </button>
          <button onClick={handleSecureLogout} className="w-full mt-3 text-xs text-slate-500 hover:text-slate-400 cursor-pointer">Sign Out</button>
        </div>
      </div>
    );
  }

  // Still checking whether this tier needs 2FA and, if so, whether a
  // factor is already enrolled — brief gate to avoid a flash of the
  // full dashboard before the check resolves.
  if (mfaCheckStatus === 'checking') {
    return (
      <div className={`min-h-screen flex items-center justify-center ${isDarkMode ? 'bg-[#030712]' : 'bg-slate-50'}`}>
        <LoadingSpinner isDarkMode={isDarkMode} message="Verifying account security requirements..." />
      </div>
    );
  }

  // Mandatory 2FA enforcement: Admin/Financial Analyst tiers cannot
  // proceed into the dashboard at all without a verified TOTP factor.
  // Reuses TwoFactorModal's existing enroll/verify logic (autoOpen +
  // hideTrigger render it as a standalone full-page flow rather than a
  // clickable row + floating modal), with the Cancel button removed via
  // `mandatory` since this can't be dismissed.
  if (mfaCheckStatus === 'required') {
    return (
      <div className={`min-h-screen flex flex-col items-center justify-center p-4 gap-6 ${isDarkMode ? 'bg-[#030712] text-white' : 'bg-slate-50 text-slate-900'}`}>
        <div className="text-center max-w-md">
          <h2 className="text-xl font-bold mb-2">Two-Factor Authentication Required</h2>
          <p className="text-sm text-slate-400">Your role requires two-factor authentication to be enabled before you can access the workspace.</p>
        </div>
        <TwoFactorModal
          isDarkMode={isDarkMode}
          triggerToast={triggerMfaToast}
          mandatory
          autoOpen
          hideTrigger
          onEnrolled={() => setMfaCheckStatus('satisfied')}
        />
        <button onClick={handleSecureLogout} className="text-xs text-slate-500 hover:text-slate-400 cursor-pointer">Sign Out</button>
        {showMfaToast && <Toast message={mfaToastMessage} isDarkMode={isDarkMode} />}
      </div>
    );
  }

  return (
    <div className={`min-h-screen lg:pl-64 pl-0 font-sans transition-colors duration-300 relative ${isDarkMode ? 'bg-[#030712]' : 'bg-slate-50'}`}>
      
      <div className={`fixed inset-y-0 left-0 z-50 transform lg:transform-none transition-transform duration-300 ${isSidebarOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'}`}>
        <Sidebar activeTab={activeTab} setActiveTab={setActiveTab} isDarkMode={isDarkMode} onLogout={handleSecureLogout} setMobileSidebarOpen={setIsSidebarOpen} isSidebarOpen={isSidebarOpen} permissionTier={profile?.permissionTier || 'General Member'} />
      </div>

      {isSidebarOpen && <div onClick={() => setIsSidebarOpen(false)} className="fixed inset-0 z-40 bg-black/40 backdrop-blur-xs lg:hidden" />}

      <header className={`h-16 border-b flex items-center justify-between px-4 sm:px-8 sticky top-0 z-20 backdrop-blur-md ${isDarkMode ? 'bg-[#030712]/80 border-slate-800' : 'bg-slate-50/80 border-slate-200'}`}>
        <div className="flex items-center gap-3 min-w-0">
          <button onClick={() => setIsSidebarOpen(!isSidebarOpen)} className={`p-2 rounded-lg border lg:hidden transition-colors shrink-0 cursor-pointer ${isDarkMode ? 'border-slate-800 text-slate-300' : 'border-slate-200 text-slate-600'}`}>
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M4 6h16M4 12h16M4 18h16" /></svg>
          </button>
          <div className="text-xs sm:text-sm font-semibold tracking-tight text-slate-400 truncate">
            @{profile?.username || 'user'} / <span className={`capitalize ${isDarkMode ? 'text-white' : 'text-slate-900'}`}>{activeTab.replace('-', ' ')}</span>
          </div>
        </div>
        
        <div className="flex items-center gap-3 sm:gap-4 shrink-0">
          <button onClick={() => setIsDarkMode(!isDarkMode)} aria-label="Toggle theme" className={`p-2 rounded-full border transition-colors cursor-pointer ${isDarkMode ? 'border-slate-800 text-slate-300' : 'border-slate-200 text-slate-600'}`}>{isDarkMode ? '🌙' : '☀️'}</button>
          <button
            onClick={() => setActiveTab('settings-profile')}
            aria-label="Go to profile settings"
            className="w-8 h-8 rounded-full overflow-hidden bg-linear-to-tr from-sky-400 to-indigo-500 flex items-center justify-center text-xs font-bold text-white shadow-xs shrink-0 cursor-pointer hover:ring-2 hover:ring-indigo-400/50 transition-all"
          >
            {profile?.avatarUrl ? <img src={profile.avatarUrl} alt="Avatar" className="w-full h-full object-cover" /> : <span>{profile ? profile.initials : '...'}</span>}
          </button>
        </div>
      </header>

      <main className="p-4 sm:p-8 max-w-7xl mx-auto">
        {activeTab === 'dashboard' && <DashboardView isDarkMode={isDarkMode} activeCurrency={activeCurrency} formatGlobalValue={formatGlobalValue} onNavigateToStats={() => setActiveTab('stats')} />}
        {activeTab === 'trans-dues' && <MemberDuesView isDarkMode={isDarkMode} activeCurrency={activeCurrency} setActiveCurrency={setActiveCurrency} permissionTier={profile?.permissionTier || 'General Member'} />}
        {activeTab === 'trans-portfolio' && <InvestmentPortfolioView isDarkMode={isDarkMode} activeCurrency={activeCurrency} setActiveCurrency={setActiveCurrency} permissionTier={profile?.permissionTier || 'General Member'} />}
        
        {activeTab.startsWith('settings') && <SettingsView subTab={activeTab.split('-')[1] as 'profile' | 'account' | 'notification'} isDarkMode={isDarkMode} onProfileUpdate={(updatedFields) => handleProfileSync(updatedFields)} />}

        {profile?.permissionTier !== 'General Member' && (
          <>
            {activeTab === 'users' && profile?.permissionTier === 'Admin' && <UsersView isDarkMode={isDarkMode} />}
            {activeTab === 'assets-capital' && <CapitalLiabilitiesView type="capital" isDarkMode={isDarkMode} activeCurrency={activeCurrency} setActiveCurrency={setActiveCurrency} />}
            {activeTab === 'assets-liabilities' && <CapitalLiabilitiesView type="liabilities" isDarkMode={isDarkMode} activeCurrency={activeCurrency} setActiveCurrency={setActiveCurrency} />}
            {activeTab === 'assets-calculator' && <InterestCalculatorView isDarkMode={isDarkMode} activeCurrency={activeCurrency} setActiveCurrency={setActiveCurrency} />}
            {activeTab === 'stats' && <StatsView isDarkMode={isDarkMode} />}
            {activeTab === 'logs-minutes' && <LogsView type="minutes" isDarkMode={isDarkMode} />}
            {activeTab === 'logs-balance-sheet' && <BalanceSheetView isDarkMode={isDarkMode} />}
            {activeTab === 'logs-records' && <LogsView type="records" isDarkMode={isDarkMode} />}
            {activeTab === 'messages' && <MessagesView isDarkMode={isDarkMode} />}
          </>
        )}
      </main>
    </div>
  );
}