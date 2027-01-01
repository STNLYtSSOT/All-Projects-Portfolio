import { useState, useEffect, useEffectEvent, useLayoutEffect, useCallback } from 'react';
import Sidebar from '../components/Sidebar';
import DashboardView from '../components/DashboardView';
import MemberOverview from '../components/MemberOverview';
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
import StaffWaitingRoom from '../components/StaffWaitingRoom';
import ProfileCard from '../components/ProfileCard';
import NotificationBell from '../components/NotificationBell';
import DashboardPrompts from '../components/DashboardPrompts';
import { renewPush, stopPushOnThisDevice } from '../lib/push';
import MemberEmailView from '../components/MemberEmailView';
import AuditLogView from '../components/AuditLogView';
import BackupsView from '../components/BackupsView';
import Toast from '../components/Toast';
import { useToast } from '../components/useToast';
import { announceNotificationsChanged, type NotificationRow } from '../components/useNotifications';
import { signOutThisDevice, supabase } from '../supabaseClient';
import { isIdleExpired, markActive } from '../lib/idleSession';
import { type CurrencyCode, DEFAULT_CURRENCY, formatCurrency, useExchangeRates } from '../lib/currency';
import { getStoredTheme, setStoredTheme } from '../lib/theme';
import { resolveNotificationDestination, type NavDestination } from '../lib/notificationRouting';

const IDLE_CHECK_MS = 10 * 1000;

const TAB_TITLES: Record<string, string> = {
  dashboard: 'Dashboard',
  stats: 'Stats',
  messages: 'Messages',
  'trans-dues': 'Dues',
  'trans-portfolio': 'Portfolio',
  'assets-capital': 'Capital',
  'assets-liabilities': 'Liabilities',
  'assets-calculator': 'Interest calculator',
  'logs-minutes': 'Minutes',
  'logs-records': 'Documents',
  'logs-balance-sheet': 'Balance sheet',
  users: 'Members',
  'member-email': 'Email members',
  'audit-log': 'Audit log',
  backups: 'Backups',
  'settings-profile': 'Profile',
  'settings-account': 'Account',
  'settings-notification': 'Notifications',
};

/**
 * Mirrors the gating in the render below, so a notification can't route a
 * member to a page they aren't allowed to open.
 */
function canAccessTab(tab: string, tier: string): boolean {
  if (tab === 'dashboard' || tab === 'messages' || tab === 'trans-dues' || tab.startsWith('settings')) return true;
  if (tier === 'General Member') return false;
  if (tab === 'users' || tab === 'member-email' || tab === 'audit-log' || tab === 'backups') return tier === 'Admin';
  return true;
}

export default function DashboardLayout({ onLogout }: { onLogout: () => void }) {
  const [isDarkMode, setIsDarkModeState] = useState(getStoredTheme);
  const setIsDarkMode = (value: boolean) => {
    setIsDarkModeState(value);
    setStoredTheme(value);
  };
  // Switches the page to the workspace look (see index.css) before the first
  // paint, and hands the public page its own look back on sign-out.
  useLayoutEffect(() => {
    const root = document.documentElement;
    root.dataset.skin = 'workspace';
    root.dataset.theme = isDarkMode ? 'dark' : 'light';
    root.style.colorScheme = isDarkMode ? 'dark' : 'light';
    return () => {
      delete root.dataset.skin;
      delete root.dataset.theme;
      root.style.colorScheme = '';
    };
  }, [isDarkMode]);

  // Subscribes this tree to exchange-rate changes: when rates arrive late
  // or refresh in the background, everything below re-renders with them.
  useExchangeRates();

  const [activeTab, setActiveTab] = useState('dashboard');
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [isProfileCardOpen, setIsProfileCardOpen] = useState(false);
  const [activeCurrency, setActiveCurrency] = useState<CurrencyCode>(DEFAULT_CURRENCY);
  const [isSessionLoading, setIsSessionLoading] = useState(true);
  const [profileLoadFailed, setProfileLoadFailed] = useState(false);
  const [openConversationUserId, setOpenConversationUserId] = useState<string | null>(null);
  const [openArchive, setOpenArchive] = useState(false);
  const [isReactivating, setIsReactivating] = useState(false);
  const [statusScreenError, setStatusScreenError] = useState<string | null>(null);

  const [profile, setProfile] = useState<{ 
    name: string; initials: string; avatarUrl: string | null; username?: string; 
    operationalStatus?: string; permissionTier?: string; canReactivate?: boolean
  } | null>(null);

  // Mandatory 2FA enforcement for every tier except General Member. Note
  // this is enrollment enforcement only — whether the CURRENT session
  // has actually completed the login-time challenge is handled
  // separately and earlier, by App.tsx's AAL check (a session can't
  // reach this component at all without having already stepped up if
  // it was enrolled). This check exists for the case where the tier
  // requires 2FA but no factor has ever been enrolled yet.
  const [access, setAccess] = useState<'checking' | 'allowed' | 'two-factor' | 'confirmation' | 'error'>('checking');

  // General-purpose toast for the dashboard itself (e.g. "no access").
  const { showToast, toastMessage, triggerToast } = useToast();

  // "You have messages" login popup — shows once per login for DMs
  // received while the user was away. Uses sessionStorage (not
  // localStorage) so it re-appears on each new login rather than being
  // permanently dismissed.
  const [unreadMessageCount, setUnreadMessageCount] = useState(0);
  const [showMessagePopup, setShowMessagePopup] = useState(false);

  const handleSecureLogout = useCallback(async () => {
    // Only this device. The default would sign the member out everywhere, so
    // one idle computer would also end the session on their phone.
    await signOutThisDevice();
    onLogout();
  }, [onLogout]);

  // Pressing "Sign out" also stops notifications on this device. The idle
  // sign-out does not: alerts matter most while the app is closed.
  const handleManualLogout = useCallback(async () => {
    await stopPushOnThisDevice();
    await handleSecureLogout();
  }, [handleSecureLogout]);

  // Signs out after 15 minutes without use. The last use is a saved time, not
  // a countdown: a countdown stops when the app closes or the computer sleeps.
  // App start checks the same time before restoring a session.
  useEffect(() => {
    let lastMark = 0;
    let isEnding = false;

    const check = () => {
      if (isEnding || !isIdleExpired()) return;
      isEnding = true;
      void handleSecureLogout();
    };
    const onActivity = () => {
      const now = Date.now();
      if (now - lastMark < 1000) return; // scroll/touchmove fire constantly
      lastMark = now;
      // Check first: the movement that wakes a computer must not renew the time.
      check();
      if (!isEnding) markActive();
    };

    const events: (keyof WindowEventMap)[] = ['mousemove', 'keydown', 'click', 'touchstart', 'touchmove', 'wheel'];
    events.forEach(name => window.addEventListener(name, onActivity, { passive: true }));
    // "scroll" doesn't bubble, so capture it to also catch inner scroll containers.
    window.addEventListener('scroll', onActivity, { passive: true, capture: true });
    window.addEventListener('focus', check);
    document.addEventListener('visibilitychange', check);
    const intervalId = setInterval(check, IDLE_CHECK_MS);
    onActivity(); // Opening the app counts as use.

    return () => {
      clearInterval(intervalId);
      events.forEach(name => window.removeEventListener(name, onActivity));
      window.removeEventListener('scroll', onActivity, { capture: true });
      window.removeEventListener('focus', check);
      document.removeEventListener('visibilitychange', check);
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
              permissionTier: data.permission_tier || 'General Member',
              canReactivate: data.deactivated_by === session.user.id
            });
          } else {
            console.error('Profile load failed:', error);
            setProfileLoadFailed(true);
          }
        } else {
          onLogout();
        }
      } catch (err) {
        console.error('Session clearance failed:', err);
        setProfileLoadFailed(true);
      } finally {
        setIsSessionLoading(false);
      }
    };
    initSession();
  }, [onLogout]);

  // Asks the database whether this account may enter. Staff wait until they
  // have two-factor and an Admin has confirmed it. A failed check never lets
  // anyone in; the database applies the same rule to the data itself.
  const checkStaffAccess = useCallback(async () => {
    try {
      const { data, error } = await supabase.rpc('check_staff_access');
      if (error) throw error;
      if (data === 'allowed' || data === 'not_required') setAccess('allowed');
      else if (data === 'needs_two_factor') setAccess('two-factor');
      else if (data === 'needs_confirmation') setAccess('confirmation');
      else setAccess('error');
    } catch (err) {
      console.error('Staff access check failed:', err);
      setAccess('error');
    }
  }, []);

  const needsAccessCheck = profile?.operationalStatus === 'Active' && profile.permissionTier !== 'General Member';
  useEffect(() => {
    if (!needsAccessCheck) return;
    // Deferred so no state is set while the effect itself is running.
    const timer = setTimeout(checkStaffAccess, 0);
    return () => clearTimeout(timer);
  }, [needsAccessCheck, checkStaffAccess]);

  const canEnter = profile?.operationalStatus === 'Active' && (!needsAccessCheck || access === 'allowed');

  const formatGlobalValue = (ghsAmount: number) => formatCurrency(ghsAmount, activeCurrency);

  // Checks for unread direct-message notifications once the user is
  // fully through the gates. sessionStorage keeps this to once per
  // login rather than re-firing on every tab switch or re-render.
  useEffect(() => {
    if (!canEnter) return;
    if (sessionStorage.getItem('quadra_message_popup_shown')) return;

    const checkUnreadMessages = async () => {
      try {
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) return;

        const { count } = await supabase
          .from('notifications')
          .select('*', { count: 'exact', head: true })
          .eq('user_id', user.id)
          .eq('category', 'new_message')
          .eq('is_read', false);

        if (count && count > 0) {
          setUnreadMessageCount(count);
          setShowMessagePopup(true);
        }
        sessionStorage.setItem('quadra_message_popup_shown', 'true');
      } catch (err) {
        console.error('Unread message check failed (non-fatal):', err);
      }
    };
    checkUnreadMessages();
  }, [canEnter]);

  const handleProfileSync = (updatedFields: Partial<{ name: string; initials: string; avatarUrl: string | null; username: string }>) => {
    setProfile(prev => prev ? { ...prev, ...updatedFields } : null);
  };

  const permissionTier = profile?.permissionTier || 'General Member';
  const isStaff = permissionTier !== 'General Member';

  // ---- Navigation -------------------------------------------------
  // Single place that changes the visible page, so the sidebar, the
  // notification panel and the login popup all behave the same way.
  const navigateTo = (destination: NavDestination) => {
    if (!canAccessTab(destination.tab, permissionTier)) {
      triggerToast("You don't have access to that page.", 3500);
      return;
    }
    setOpenConversationUserId(destination.messageUserId ?? null);
    setOpenArchive(!!destination.openArchive);
    setActiveTab(destination.tab);
    setIsSidebarOpen(false);
  };

  const handleSidebarNavigate = (tab: string) => {
    setOpenConversationUserId(null);
    setOpenArchive(false);
    setActiveTab(tab);
  };

  const handleNotificationNavigate = async (notification: NotificationRow) => {
    navigateTo(await resolveNotificationDestination(notification));
  };

  // Tapping a phone or desktop notification opens the page it is about. The
  // id stays in the address until the member is signed in and let through.
  const openNotificationById = useEffectEvent(async (id: string) => {
    const { data } = await supabase
      .from('notifications')
      .select('id, category, message, related_id, is_read, created_at')
      .eq('id', id)
      .maybeSingle();
    if (!data) return;
    if (!data.is_read) {
      await supabase.from('notifications').update({ is_read: true }).eq('id', id);
      announceNotificationsChanged();
    }
    await handleNotificationNavigate(data as NotificationRow);
  });

  useEffect(() => {
    if (!canEnter) return;
    const url = new URL(window.location.href);
    const id = url.searchParams.get('notification');
    if (id) {
      url.searchParams.delete('notification');
      window.history.replaceState(null, '', url);
      queueMicrotask(() => void openNotificationById(id));
    }

    void renewPush();
    const onMessage = (event: MessageEvent) => {
      if (event.data?.type === 'open-notification' && typeof event.data.id === 'string') void openNotificationById(event.data.id);
    };
    navigator.serviceWorker?.addEventListener('message', onMessage);
    return () => navigator.serviceWorker?.removeEventListener('message', onMessage);
  }, [canEnter]);

  // "View Messages" in the login popup opens the newest unread
  // conversation directly, falling back to the Messages page.
  const handleViewMessagesFromPopup = async () => {
    setShowMessagePopup(false);
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (user) {
        const { data } = await supabase
          .from('notifications')
          .select('id, category, message, related_id, is_read, created_at')
          .eq('user_id', user.id)
          .eq('category', 'new_message')
          .eq('is_read', false)
          .order('created_at', { ascending: false })
          .limit(1);
        if (data && data.length > 0) {
          await handleNotificationNavigate(data[0] as NotificationRow);
          return;
        }
      }
    } catch (err) {
      console.error('Opening newest unread message failed (non-fatal):', err);
    }
    navigateTo({ tab: 'messages' });
  };

  // Self-service reactivation. The database only allows this for a
  // member who deactivated themselves ('Deactivated' -> 'Active').
  const handleReactivate = async () => {
    try {
      setIsReactivating(true);
      setStatusScreenError(null);
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error('No active session.');

      const { error } = await supabase.from('profiles').update({ operational_status: 'Active' }).eq('id', user.id);
      if (error) throw error;

      setProfile(prev => prev ? { ...prev, operationalStatus: 'Active' } : null);
    } catch (err) {
      console.error('Reactivation failed:', err);
      setStatusScreenError('Could not reactivate your account. Please try again or contact an administrator.');
    } finally {
      setIsReactivating(false);
    }
  };

  if (isSessionLoading) {
    return (
      <div className={`min-h-screen flex items-center justify-center ${isDarkMode ? 'bg-page' : 'bg-slate-50'}`}>
        <LoadingSpinner isDarkMode={isDarkMode} message="Loading your workspace..." />
      </div>
    );
  }

  if (profile?.operationalStatus === 'Pending') {
    return (
      <PendingApplicationView
        isDarkMode={isDarkMode}
        onProfileUpdate={(fields) => handleProfileSync(fields)}
        onSubmitted={() => setProfile(prev => prev ? { ...prev, operationalStatus: 'Under Review' } : null)}
        onLogout={handleManualLogout}
      />
    );
  }

  if (profile?.operationalStatus === 'Under Review') {
    return (
      <div className={`min-h-screen flex items-center justify-center p-4 ${isDarkMode ? 'bg-page text-white' : 'bg-slate-50 text-slate-900'}`}>
        <div className={`max-w-md w-full p-8 rounded-3xl border text-center shadow-2xl ${isDarkMode ? 'bg-surface border-slate-800' : 'bg-white border-slate-200'}`}>
          <h2 className="text-2xl font-bold mb-2">Application Under Review</h2>
          <p className="text-sm text-slate-400 mb-6">Your workspace access request is currently being reviewed by an Administrator. You will be notified once approved.</p>
          <button onClick={handleManualLogout} className="w-full py-3 border border-slate-700 hover:bg-slate-800 rounded-xl font-bold cursor-pointer transition-colors">Sign Out</button>
        </div>
      </div>
    );
  }

  // 'Deactivated' = the account was switched off, by the member in
  // Settings -> Account or by an Admin. Only a member who did it
  // themselves can switch it back on (the database enforces this).
  if (profile?.operationalStatus === 'Deactivated') {
    return (
      <div className={`min-h-screen flex items-center justify-center p-4 ${isDarkMode ? 'bg-page text-white' : 'bg-slate-50 text-slate-900'}`}>
        <div className={`max-w-md w-full p-8 rounded-3xl border text-center shadow-2xl ${isDarkMode ? 'bg-surface border-slate-800' : 'bg-white border-slate-200'}`}>
          <h2 className="text-2xl font-bold mb-2">Account Deactivated</h2>
          <p className="text-sm text-slate-400 mb-6">{profile.canReactivate ? 'Your account is currently deactivated. You can reactivate it below to regain access.' : 'Your account was deactivated by an administrator. Please contact an administrator to regain access.'}</p>
          {statusScreenError && <p className="text-xs text-rose-400 mb-4">{statusScreenError}</p>}
          {profile.canReactivate && (
            <button
              onClick={handleReactivate}
              disabled={isReactivating}
              className="w-full py-3 bg-sky-500 hover:bg-sky-600 disabled:opacity-50 text-white rounded-xl font-bold cursor-pointer transition-colors"
            >
              {isReactivating ? 'Reactivating...' : 'Reactivate My Account'}
            </button>
          )}
          <button onClick={handleManualLogout} className="w-full mt-3 text-xs text-slate-500 hover:text-slate-400 cursor-pointer">Sign Out</button>
        </div>
      </div>
    );
  }

  // 'Suspended' = set by an administrator. Members cannot undo this
  // themselves (the database refuses it), so no reactivate button here.
  if (profile?.operationalStatus === 'Suspended') {
    return (
      <div className={`min-h-screen flex items-center justify-center p-4 ${isDarkMode ? 'bg-page text-white' : 'bg-slate-50 text-slate-900'}`}>
        <div className={`max-w-md w-full p-8 rounded-3xl border text-center shadow-2xl ${isDarkMode ? 'bg-surface border-slate-800' : 'bg-white border-slate-200'}`}>
          <h2 className="text-2xl font-bold mb-2">Account Suspended</h2>
          <p className="text-sm text-slate-400 mb-6">Your account has been suspended by an administrator. Please contact an administrator if you believe this is a mistake.</p>
          <button onClick={handleManualLogout} className="w-full py-3 border border-slate-700 hover:bg-slate-800 rounded-xl font-bold cursor-pointer transition-colors">Sign Out</button>
        </div>
      </div>
    );
  }

  if (profileLoadFailed) {
    return (
      <div className="min-h-screen flex items-center justify-center p-4 bg-page">
        <div className="max-w-md w-full p-8 rounded-3xl border border-line bg-surface text-center">
          <h2 className="text-xl font-bold mb-2">We couldn't load your profile</h2>
          <p className="text-sm text-soft mb-6">Check your connection and try again.</p>
          <button onClick={() => window.location.reload()} className="w-full py-3 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl font-bold cursor-pointer transition-colors">Try again</button>
          <button onClick={handleManualLogout} className="w-full mt-3 text-xs text-soft hover:text-ink cursor-pointer">Sign out</button>
        </div>
      </div>
    );
  }

  // Hold the page back until the check answers, so the workspace never flashes.
  if (!canEnter && access === 'checking') {
    return (
      <div className={`min-h-screen flex items-center justify-center ${isDarkMode ? 'bg-page' : 'bg-slate-50'}`}>
        <LoadingSpinner isDarkMode={isDarkMode} message="Verifying account security requirements..." />
      </div>
    );
  }

  if (!canEnter) {
    return (
      <StaffWaitingRoom
        isDarkMode={isDarkMode}
        step={access === 'two-factor' || access === 'confirmation' ? access : 'error'}
        onRecheck={checkStaffAccess}
        onLogout={handleManualLogout}
      />
    );
  }

  return (
    <div className={`min-h-screen lg:pl-64 pl-0 font-sans transition-colors duration-300 relative ${isDarkMode ? 'bg-page text-slate-100' : 'bg-slate-50 text-slate-900'}`}>
      
      <div className={`fixed inset-y-0 left-0 z-50 transform lg:transform-none transition-transform duration-300 ${isSidebarOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'}`}>
        <Sidebar activeTab={activeTab} setActiveTab={handleSidebarNavigate} onLogout={handleManualLogout} setMobileSidebarOpen={setIsSidebarOpen} permissionTier={permissionTier} />
      </div>

      {isSidebarOpen && <div onClick={() => setIsSidebarOpen(false)} className="fixed inset-0 z-40 bg-black/40 backdrop-blur-xs lg:hidden" />}

      <header className={`h-16 border-b flex items-center justify-between px-4 sm:px-8 sticky top-0 z-20 backdrop-blur-md ${isDarkMode ? 'bg-page/80 border-slate-800' : 'bg-slate-50/80 border-slate-200'}`}>
        <div className="flex items-center gap-3 min-w-0">
          <button onClick={() => setIsSidebarOpen(!isSidebarOpen)} className={`p-2 rounded-lg border lg:hidden transition-colors shrink-0 cursor-pointer ${isDarkMode ? 'border-slate-800 text-slate-300' : 'border-slate-200 text-slate-600'}`}>
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M4 6h16M4 12h16M4 18h16" /></svg>
          </button>
          <p className="font-display text-base font-bold truncate">{TAB_TITLES[activeTab] ?? 'Quadra Assets'}</p>
        </div>
        
        <div className="flex items-center gap-1 sm:gap-2 shrink-0">
          <NotificationBell isDarkMode={isDarkMode} onNavigate={handleNotificationNavigate} />
          <button onClick={() => setIsDarkMode(!isDarkMode)} aria-label={isDarkMode ? 'Switch to light theme' : 'Switch to dark theme'} className="h-10 w-10 grid place-items-center rounded-xl text-soft hover:bg-raised hover:text-ink transition-colors cursor-pointer">
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              {isDarkMode
                ? <><circle cx="12" cy="12" r="4" /><path d="M12 2v2m0 16v2M2 12h2m16 0h2M4.9 4.9l1.4 1.4m11.4 11.4l1.4 1.4m0-14.2l-1.4 1.4M6.3 17.7l-1.4 1.4" /></>
                : <path d="M20.354 15.354A9 9 0 018.646 3.646 9.003 9.003 0 0012 21a9.003 9.003 0 008.354-5.646z" />}
            </svg>
          </button>
          <button
            onClick={() => setIsProfileCardOpen(true)}
            aria-label="Show your profile"
            aria-haspopup="dialog"
            className="ml-1 w-9 h-9 rounded-full overflow-hidden bg-linear-to-tr from-sky-400 to-indigo-500 flex items-center justify-center text-xs font-bold text-white shadow-xs shrink-0 cursor-pointer hover:ring-2 hover:ring-indigo-400/50 transition-all"
          >
            {profile?.avatarUrl ? <img src={profile.avatarUrl} alt="Avatar" className="w-full h-full object-cover" /> : <span>{profile ? profile.initials : '...'}</span>}
          </button>
        </div>
      </header>

      <main className="p-4 sm:p-8 max-w-7xl mx-auto">
        {activeTab === 'dashboard' && <DashboardPrompts triggerToast={triggerToast} />}
        {activeTab === 'dashboard' && !isStaff && <MemberOverview isDarkMode={isDarkMode} activeCurrency={activeCurrency} setActiveCurrency={setActiveCurrency} formatGlobalValue={formatGlobalValue} onNavigateToDues={() => navigateTo({ tab: 'trans-dues' })} />}
        {activeTab === 'dashboard' && isStaff && <DashboardView isDarkMode={isDarkMode} activeCurrency={activeCurrency} setActiveCurrency={setActiveCurrency} formatGlobalValue={formatGlobalValue} permissionTier={permissionTier} onNavigate={(tab) => navigateTo({ tab })} />}
        {/* key remounts the view when a notification opens a specific conversation */}
        {activeTab === 'messages' && <MessagesView key={openConversationUserId ?? 'default'} isDarkMode={isDarkMode} initialUserId={openConversationUserId} />}
        {activeTab === 'trans-dues' && <MemberDuesView isDarkMode={isDarkMode} activeCurrency={activeCurrency} setActiveCurrency={setActiveCurrency} permissionTier={permissionTier} />}
        {activeTab === 'trans-portfolio' && isStaff && <InvestmentPortfolioView isDarkMode={isDarkMode} activeCurrency={activeCurrency} setActiveCurrency={setActiveCurrency} permissionTier={permissionTier} />}
        
        {activeTab.startsWith('settings') && <SettingsView 
        subTab={activeTab.split('-')[1] as 'profile' | 'account' | 'notification'} 
        isDarkMode={isDarkMode} 
        onProfileUpdate={(updatedFields) => handleProfileSync(updatedFields)}  
        isStaff={isStaff}
    />}

        {profile?.permissionTier !== 'General Member' && (
          <>
            {activeTab === 'users' && profile?.permissionTier === 'Admin' && <UsersView isDarkMode={isDarkMode} />}
            {activeTab === 'member-email' && profile?.permissionTier === 'Admin' && <MemberEmailView isDarkMode={isDarkMode} />}
            {activeTab === 'audit-log' && profile?.permissionTier === 'Admin' && <AuditLogView isDarkMode={isDarkMode} />}
            {activeTab === 'backups' && profile?.permissionTier === 'Admin' && <BackupsView isDarkMode={isDarkMode} />}
            {activeTab === 'assets-capital' && <CapitalLiabilitiesView type="capital" permissionTier={permissionTier} isDarkMode={isDarkMode} activeCurrency={activeCurrency} setActiveCurrency={setActiveCurrency} />}
            {activeTab === 'assets-liabilities' && <CapitalLiabilitiesView type="liabilities" permissionTier={permissionTier} isDarkMode={isDarkMode} activeCurrency={activeCurrency} setActiveCurrency={setActiveCurrency} />}
            {activeTab === 'assets-calculator' && <InterestCalculatorView isDarkMode={isDarkMode} activeCurrency={activeCurrency} setActiveCurrency={setActiveCurrency} />}
            {activeTab === 'stats' && <StatsView isDarkMode={isDarkMode} permissionTier={permissionTier} onNavigate={(tab) => navigateTo({ tab })} />}
            {activeTab === 'logs-minutes' && <LogsView key={`minutes-${openArchive}`} type="minutes" isDarkMode={isDarkMode} permissionTier={permissionTier} initialShowArchive={openArchive} />}
            {activeTab === 'logs-balance-sheet' && <BalanceSheetView isDarkMode={isDarkMode} permissionTier={permissionTier} />}
            {activeTab === 'logs-records' && <LogsView key={`records-${openArchive}`} type="records" isDarkMode={isDarkMode} permissionTier={permissionTier} initialShowArchive={openArchive} />}
          </>
        )}
      </main>

      {isProfileCardOpen && (
        <ProfileCard
          isDarkMode={isDarkMode}
          initials={profile?.initials ?? ''}
          permissionTier={permissionTier}
          onOpenProfile={() => { setIsProfileCardOpen(false); navigateTo({ tab: 'settings-profile' }); }}
          onClose={() => setIsProfileCardOpen(false)}
        />
      )}

      {/* "You have messages" login popup — DMs received while away. */}
      {showMessagePopup && (
        <div className="fixed inset-0 z-60 flex items-center justify-center p-4 bg-black/70 backdrop-blur-md" onClick={() => setShowMessagePopup(false)}>
          <div
            className="relative w-full max-w-md rounded-3xl overflow-hidden shadow-2xl bg-surface border border-line text-ink p-8 flex flex-col items-center text-center animate-fade-in"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              onClick={() => setShowMessagePopup(false)}
              className="absolute top-4 right-4 p-2 rounded-full bg-raised hover:bg-line text-soft hover:text-ink transition-colors cursor-pointer"
            >
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}><path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" /></svg>
            </button>

            <div className="w-20 h-20 rounded-2xl bg-cyan-500/10 border border-cyan-500/20 flex items-center justify-center mb-6 relative">
              <svg className="w-9 h-9 text-cyan-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" />
              </svg>
            </div>

            <h2 className="text-2xl font-extrabold tracking-tight mb-2">You have new messages</h2>
            <p className="text-slate-400 text-sm leading-relaxed max-w-xs mb-8">
              {unreadMessageCount === 1
                ? 'You received 1 new message while you were away.'
                : `You received ${unreadMessageCount} new messages while you were away.`}
            </p>

            <div className="w-full flex gap-3">
              <button
                onClick={() => setShowMessagePopup(false)}
                className="flex-1 py-3 rounded-xl border border-line hover:bg-raised text-ink font-semibold text-sm transition-colors cursor-pointer"
              >
                Later
              </button>
              <button
                onClick={handleViewMessagesFromPopup}
                className="flex-1 py-3 rounded-xl bg-sky-500 hover:bg-sky-600 text-white font-semibold text-sm transition-colors cursor-pointer shadow-lg shadow-sky-500/20 active:scale-95"
              >
                View Messages
              </button>
            </div>
          </div>
        </div>
      )}

      {showToast && <Toast message={toastMessage} isDarkMode={isDarkMode} />}
    </div>
  );
}
