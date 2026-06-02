import { useState, useEffect } from 'react';
import Sidebar from '../components/Sidebar';
import DashboardView from '../components/DashboardView';
import SettingsView from '../components/SettingsView';
import CapitalLiabilitiesView from '../components/CapitalLiabilitiesView';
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
    GHS: 1.0,
    USD: 15.10,
    EUR: 16.35,
    GBP: 19.20
  };

  const CURRENCY_SYMBOLS = { GHS: 'GH₵', USD: '$', EUR: '€', GBP: '£' };
  
  const [isDarkMode, setIsDarkMode] = useState(true);
  const [activeTab, setActiveTab] = useState('dashboard');
  const [isSidebarOpen, setIsSidebarOpen] = useState(false); //mobile sidebar state
  const [activeCurrency, setActiveCurrency] = useState<'GHS' | 'USD' | 'EUR' | 'GBP'>('USD');

  const [profile, setProfile] = useState<{ name: string; initials: string; avatarUrl: string | null; username?: string } | null>(null);

   useEffect(() => {
    const fetchUserProfile = async () => {
      const { data: { user } } = await supabase.auth.getUser();
      
      if (user) {
        const { data, error } = await supabase
          .from('profiles')
          .select('full_name, avatar_initials, avatar_url')
          .eq('id', user.id)
          .single();

        if (data && !error) {
          setProfile({
            name: data.full_name,
            initials: data.avatar_initials,
            avatarUrl: data.avatar_url
          });
        }
      }
    };

    fetchUserProfile();
  }, []);

      

  const handleSecureLogout = async () => {
      const { error } = await supabase.auth.signOut();
      if (error) {
        console.error('Error destroying session token:', error.message);
      }
      // Call parent closure state function to unmount dashboard layout view
      onLogout();
    };

    const [isSessionLoading, setIsSessionLoading] = useState(true);

      useEffect(() => {
    const checkUserSessionAndProfile = async () => {
      try {
        setIsSessionLoading(true);
        const { data: { user } } = await supabase.auth.getUser();
        
        if (user) {
          const { data, error } = await supabase
            .from('profiles')
            .select('full_name, avatar_initials, avatar_url, username, notification_settings')
            .eq('id', user.id)
            .single();

          if (data && !error) {
            setProfile({
              name: data.full_name,
              initials: data.avatar_initials,
              avatarUrl: data.avatar_url,
              username: data.username
            });



            // Clean, isolated conditional block safely running inside the try/catch engine
            const preferences = data.notification_settings as { realtime_alerts?: boolean; notif_sound?: boolean } | null;
            if (preferences?.realtime_alerts) {
              if (preferences.notif_sound) {
                const audioChime = new Audio('https://mixkit.co');
                audioChime.volume = 0.4;
                audioChime.play().catch(e => console.log("Audio waiting for gesture:", e));
              }
              alert(`Secure Session Connected: Welcome back to Quadra Workspace Hub (@${data.username || 'Member'})!`);
            }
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

   const formatGlobalValue = (ghsAmount: number) => {
    const rate = EXCHANGE_RATES[activeCurrency];
    const converted = ghsAmount / rate;
    return `${CURRENCY_SYMBOLS[activeCurrency]}${converted.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  };


  if (isSessionLoading) {
    return (
      <div className={`min-h-screen flex items-center justify-center ${isDarkMode ? 'bg-[#030712]' : 'bg-slate-50'}`}>
        <LoadingSpinner isDarkMode={isDarkMode} message="Securing institutional network session..." />
      </div>
    );
  }

  const handleProfileSync = (updatedFields: { name: string; initials: string; avatarUrl: string | null; username?: string }) => {
  setProfile(prev => prev ? { ...prev, ...updatedFields } : updatedFields);
};

  return (
    <div className={`min-h-screen lg:pl-64 pl-0 font-sans transition-colors duration-300 relative ${isDarkMode ? 'bg-[#030712]' : 'bg-slate-50'}`}>
      
      <div className={`fixed inset-y-0 left-0 z-50 transform lg:transform-none transition-transform duration-300 ${isSidebarOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'}`}>
        <Sidebar activeTab={activeTab} setActiveTab={setActiveTab} isDarkMode={isDarkMode} onLogout={handleSecureLogout} setMobileSidebarOpen={setIsSidebarOpen} isSidebarOpen={isSidebarOpen} />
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
          {/* Universal Header Conversion Toggle Button Panel Row */}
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

             {/* Core Display Board View Area Panel (Optimized responsive padding) */}
      <main className="p-4 sm:p-8 max-w-7xl mx-auto">
        {activeTab === 'dashboard' && (
          <DashboardView isDarkMode={isDarkMode} activeCurrency={activeCurrency} formatGlobalValue={formatGlobalValue} />
        )}
        
        {activeTab.startsWith('settings') && (
          <SettingsView 
            subTab={activeTab.split('-')[1] as 'profile' | 'account' | 'notification'} 
            isDarkMode={isDarkMode} 
            onProfileUpdate={(updatedFields) => handleProfileSync(updatedFields)}
          />
        )}

        {activeTab === 'users' && <UsersView isDarkMode={isDarkMode} />}
        {activeTab === 'assets-capital' && <CapitalLiabilitiesView type="capital" isDarkMode={isDarkMode} activeCurrency={activeCurrency} setActiveCurrency={setActiveCurrency} />}
        {activeTab === 'assets-liabilities' && <CapitalLiabilitiesView type="liabilities" isDarkMode={isDarkMode} activeCurrency={activeCurrency} setActiveCurrency={setActiveCurrency} />}
        {activeTab === 'trans-dues' && <MemberDuesView isDarkMode={isDarkMode} activeCurrency={activeCurrency} setActiveCurrency={setActiveCurrency} />}
        {activeTab === 'trans-portfolio' && <InvestmentPortfolioView isDarkMode={isDarkMode} activeCurrency={activeCurrency} setActiveCurrency={setActiveCurrency} />}
        {activeTab === 'stats' && <StatsView isDarkMode={isDarkMode} />}
        {activeTab === 'logs-minutes' && <LogsView type="minutes" isDarkMode={isDarkMode} />}
        {activeTab === 'logs-balance-sheet' && <BalanceSheetView isDarkMode={isDarkMode} />}
        {activeTab === 'logs-records' && <LogsView type="records" isDarkMode={isDarkMode} />}
        {activeTab === 'messages' && <MessagesView isDarkMode={isDarkMode} />}
      </main>
    </div>
  );
}

