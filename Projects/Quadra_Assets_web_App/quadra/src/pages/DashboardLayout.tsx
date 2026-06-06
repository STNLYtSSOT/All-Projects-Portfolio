import { useState, useEffect } from 'react';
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
import { supabase } from '../supabaseClient';

export default function DashboardLayout({ onLogout }: { onLogout: () => void }) {
  const EXCHANGE_RATES: Record<'GHS' | 'USD' | 'EUR' | 'GBP', number> = {
    GHS: 1.0, USD: 15.10, EUR: 16.35, GBP: 19.20
  };
  const CURRENCY_SYMBOLS = { GHS: 'GH₵', USD: '$', EUR: '€', GBP: '£' };
  
  const [isDarkMode, setIsDarkMode] = useState(true);
  const [activeTab, setActiveTab] = useState('dashboard');
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [activeCurrency, setActiveCurrency] = useState<'GHS' | 'USD' | 'EUR' | 'GBP'>('USD');
  const [isSessionLoading, setIsSessionLoading] = useState(true);

  // Added operationalStatus and permissionTier to profile state
  const [profile, setProfile] = useState<{ 
    name: string; initials: string; avatarUrl: string | null; username?: string; 
    operationalStatus?: string; permissionTier?: string 
  } | null>(null);

  useEffect(() => {
    const checkUserSessionAndProfile = async () => {
      try {
        setIsSessionLoading(true);
        const { data: { user } } = await supabase.auth.getUser();
        
        if (user) {
          const { data, error } = await supabase
            .from('profiles')
            .select('full_name, avatar_initials, avatar_url, username, notification_settings, operational_status, permission_tier')
            .eq('id', user.id)
            .single();

          if (data && !error) {
            setProfile({
              name: data.full_name,
              initials: data.avatar_initials,
              avatarUrl: data.avatar_url,
              username: data.username,
              operationalStatus: data.operational_status || 'Pending', // Default to pending if null
              permissionTier: data.permission_tier || 'General Member' // Default to lowest tier
            });
          }
        }
      } catch (err) {
        console.error('Session clearance check failed:', err);
      } finally {
        setIsSessionLoading(false);
      }
    };
    checkUserSessionAndProfile();
  }, []);

  const handleSecureLogout = async () => {
    await supabase.auth.signOut();
    onLogout();
  };

  
  const formatGlobalValue = (ghsAmount: number) => {
    const rate = EXCHANGE_RATES[activeCurrency];
    const converted = ghsAmount / rate;
    return `${CURRENCY_SYMBOLS[activeCurrency]}${converted.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  };

  const handleProfileSync = (updatedFields: { name: string; initials: string; avatarUrl: string | null; username?: string }) => {
    setProfile(prev => {
      if (!prev) return null;
      return { ...prev, ...updatedFields };
    });
  };

  if (isSessionLoading) {
    return (
      <div className={`min-h-screen flex items-center justify-center ${isDarkMode ? 'bg-[#030712]' : 'bg-slate-50'}`}>
        <LoadingSpinner isDarkMode={isDarkMode} message="Securing institutional network session..." />
      </div>
    );
  }

  // --- THE WAITING ROOM INTERCEPTS ---
  
  if (profile?.operationalStatus === 'Pending') {
    return (
      <div className={`min-h-screen flex items-center justify-center p-4 ${isDarkMode ? 'bg-[#030712] text-white' : 'bg-slate-50 text-slate-900'}`}>
        <div className={`max-w-md w-full p-8 rounded-3xl border shadow-2xl ${isDarkMode ? 'bg-[#0B0F19] border-slate-800' : 'bg-white border-slate-200'}`}>
          <h2 className="text-2xl font-bold mb-2">Complete Your Application</h2>
          <p className="text-sm text-slate-400 mb-6">Please provide your details for board review.</p>
          <button 
            onClick={async () => {
              // Quick mockup to submit application. You can expand this to a full form later.
              const { data: { user } } = await supabase.auth.getUser();
              if(user) {
                await supabase.from('profiles').update({ operational_status: 'Under Review' }).eq('id', user.id);
                setProfile({...profile, operationalStatus: 'Under Review'});
              }
            }}
            className="w-full py-3 bg-sky-500 hover:bg-sky-600 text-white rounded-xl font-bold cursor-pointer transition-colors"
          >
            Submit Application
          </button>
          <button onClick={handleSecureLogout} className="w-full mt-4 text-xs text-slate-500 hover:text-slate-400 cursor-pointer">Sign Out</button>
        </div>
      </div>
    );
  }

  if (profile?.operationalStatus === 'Under Review') {
    return (
      <div className={`min-h-screen flex items-center justify-center p-4 ${isDarkMode ? 'bg-[#030712] text-white' : 'bg-slate-50 text-slate-900'}`}>
        <div className={`max-w-md w-full p-8 rounded-3xl border text-center shadow-2xl ${isDarkMode ? 'bg-[#0B0F19] border-slate-800' : 'bg-white border-slate-200'}`}>
          <div className="w-16 h-16 mx-auto mb-4 bg-amber-500/10 text-amber-500 rounded-full flex items-center justify-center">
             <svg className="w-8 h-8" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
          </div>
          <h2 className="text-2xl font-bold mb-2">Application Under Review</h2>
          <p className="text-sm text-slate-400 mb-6">Your workspace access request is currently being reviewed by an Administrator. You will be notified once approved.</p>
          <button onClick={handleSecureLogout} className="w-full py-3 border border-slate-700 hover:bg-slate-800 rounded-xl font-bold cursor-pointer transition-colors">Sign Out</button>
        </div>
      </div>
    );
  }

  // --- SECURE WORKSPACE AREA ---

  return (
    <div className={`min-h-screen lg:pl-64 pl-0 font-sans transition-colors duration-300 relative ${isDarkMode ? 'bg-[#030712]' : 'bg-slate-50'}`}>
      
      <div className={`fixed inset-y-0 left-0 z-50 transform lg:transform-none transition-transform duration-300 ${isSidebarOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'}`}>
        <Sidebar activeTab={activeTab} setActiveTab={setActiveTab} isDarkMode={isDarkMode} onLogout={handleSecureLogout} setMobileSidebarOpen={setIsSidebarOpen} isSidebarOpen={isSidebarOpen} permissionTier={profile?.permissionTier || 'General Member'} />
      </div>

      {isSidebarOpen && <div onClick={() => setIsSidebarOpen(false)} className="fixed inset-0 z-40 bg-black/40 backdrop-blur-xs lg:hidden" />}

      <header className={`h-16 border-b flex items-center justify-between px-4 sm:px-8 sticky top-0 z-20 backdrop-blur-md ${isDarkMode ? 'bg-[#030712]/80 border-slate-800' : 'bg-slate-50/80 border-slate-200'}`}>
        <div className="flex items-center gap-3">
          <button onClick={() => setIsSidebarOpen(!isSidebarOpen)} className={`p-2 rounded-lg border lg:hidden transition-colors cursor-pointer ${isDarkMode ? 'border-slate-800 text-slate-300' : 'border-slate-200 text-slate-600'}`}>
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M4 6h16M4 12h16M4 18h16" /></svg>
          </button>
          <div className="text-xs sm:text-sm font-semibold capitalize tracking-tight text-slate-400">
            Viewing Workspace / <span className={isDarkMode ? 'text-white' : 'text-slate-900'}>{activeTab.replace('-', ' ')}</span>
          </div>
        </div>
        
        <div className="flex items-center gap-4">
          <div className="flex bg-[#161C2A] p-1 border border-slate-800 rounded-xl gap-0.5">
            {(['GHS', 'USD', 'EUR', 'GBP'] as const).map((curr) => (
              <button key={curr} type="button" onClick={() => setActiveCurrency(curr)} className={`px-2 py-0.5 text-[10px] font-black rounded-lg transition-colors cursor-pointer ${activeCurrency === curr ? 'bg-indigo-600 text-white' : 'text-slate-400 hover:text-white'}`}>{curr}</button>
            ))}
          </div>

          <button onClick={() => setIsDarkMode(!isDarkMode)} className={`p-2 rounded-full border transition-colors cursor-pointer ${isDarkMode ? 'border-slate-800 text-slate-300' : 'border-slate-200 text-slate-600'}`}>{isDarkMode ? '☀️' : '🌙'}</button>
          <div className="w-8 h-8 rounded-full overflow-hidden bg-linear-to-tr from-sky-400 to-indigo-500 flex items-center justify-center text-xs font-bold text-white shadow-xs">
            {profile?.avatarUrl ? <img src={profile.avatarUrl} alt="Avatar" className="w-full h-full object-cover" /> : <span>{profile ? profile.initials : '...'}</span>}
          </div>
        </div>
      </header>

      <main className="p-4 sm:p-8 max-w-7xl mx-auto">
        {activeTab === 'dashboard' && <DashboardView isDarkMode={isDarkMode} activeCurrency={activeCurrency} formatGlobalValue={formatGlobalValue} />}
        
        {/* Pass permissionTier down to enforce read-only status */}
        {activeTab === 'trans-dues' && <MemberDuesView isDarkMode={isDarkMode} activeCurrency={activeCurrency} setActiveCurrency={setActiveCurrency} permissionTier={profile?.permissionTier || 'General Member'} />}
        {activeTab === 'trans-portfolio' && <InvestmentPortfolioView isDarkMode={isDarkMode} activeCurrency={activeCurrency} setActiveCurrency={setActiveCurrency} permissionTier={profile?.permissionTier || 'General Member'} />}
        
        {/* Strictly limit these tabs to Admin or Finance Officers at the layout level */}
        {profile?.permissionTier !== 'General Member' && (
          <>
            {activeTab.startsWith('settings') && <SettingsView subTab={activeTab.split('-')[1] as 'profile' | 'account' | 'notification'} isDarkMode={isDarkMode} onProfileUpdate={(updatedFields) => handleProfileSync(updatedFields)} />}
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