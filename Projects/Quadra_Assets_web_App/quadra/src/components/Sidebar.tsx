import { useState } from 'react';

interface SidebarProps {
  activeTab: string;
  setActiveTab: (tab: string) => void;
  isDarkMode: boolean;
  onLogout: () => void;
  setMobileSidebarOpen?: (open: boolean) => void;
  isSidebarOpen: boolean;
  permissionTier: string; // Added permissionTier prop
}

export default function Sidebar({ activeTab, setActiveTab, isDarkMode, onLogout, setMobileSidebarOpen, isSidebarOpen, permissionTier }: SidebarProps) {
  const [openMenus, setOpenMenus] = useState<Record<string, boolean>>({
    assets: false,
    transactions: false,
    logs: false,
    settings: false,
  });

  // The section holding the current page stays open, so the highlighted
  // link is visible after a refresh or when a notification opens a page.
  const sectionPrefix: Record<string, string> = { assets: 'assets-', transactions: 'trans-', logs: 'logs-', settings: 'settings-' };
  const isOpen = (menu: string) => openMenus[menu] || activeTab.startsWith(sectionPrefix[menu]);

  const chevron = (menu: string) => (
    <svg aria-hidden="true" className={`w-3.5 h-3.5 shrink-0 opacity-60 transition-transform duration-200 ${isOpen(menu) ? 'rotate-180' : ''}`} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}><path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" /></svg>
  );

  const handleTabClick = (tabId: string) => {
    setActiveTab(tabId);
    if (setMobileSidebarOpen) setMobileSidebarOpen(false);
  };

  const navClass = (tabId: string) => `
    w-full text-left flex items-center justify-between px-4 py-2.5 rounded-xl text-sm font-medium transition-colors cursor-pointer
    ${activeTab === tabId 
      ? 'bg-linear-to-r from-indigo-600 to-indigo-500 text-white shadow-md shadow-indigo-600/20' 
      : isDarkMode ? 'text-slate-400 hover:bg-slate-900 hover:text-slate-200' : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'}
  `;

  const subNavClass = (subTabId: string) => `
    w-full text-left block pl-11 pr-4 py-2 text-xs font-medium transition-colors cursor-pointer rounded-lg
    ${activeTab === subTabId
      ? 'text-indigo-500 bg-indigo-500/5 font-semibold'
      : isDarkMode ? 'text-slate-400 hover:text-slate-200' : 'text-slate-500 hover:text-slate-800'}
  `;

  return (
    <aside className={`w-64 fixed inset-y-0 left-0 z-50 flex flex-col border-r h-screen transition-transform duration-300 ease-in-out lg:translate-x-0 ${
      isSidebarOpen ? 'translate-x-0' : '-translate-x-full'
    } ${isDarkMode ? 'bg-[#0B0F19] border-slate-800' : 'bg-white border-slate-200'}`}>

        <div className="h-16 flex items-center px-6 border-b border-inherit">
        <div className="flex items-center gap-3">
          {/* Logo  */}
          <img src="/logo.svg" alt="Quadra Assets Corp" className="h-10 w-10 object-contain shrink-0" loading="eager" />
          <span className={`font-bold text-sm tracking-tight ${isDarkMode ? 'text-white' : 'text-slate-900'}`}>Quadra Assets Corp</span>
        </div>
      </div>

      <nav className="flex-1 px-4 py-6 space-y-1.5 overflow-y-auto">
        <button type="button" aria-current={activeTab === 'dashboard' ? 'page' : undefined} onClick={() => handleTabClick('dashboard')} className={navClass('dashboard')}>
          <div className="flex items-center gap-3">
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6" /></svg>
            <span>Dashboard</span>
          </div>
        </button>

        {/* Restricted: Users View (Admin Only) */}
        {permissionTier === 'Admin' && (
          <button type="button" aria-current={activeTab === 'users' ? 'page' : undefined} onClick={() => handleTabClick('users')} className={navClass('users')}>
            <div className="flex items-center gap-3">
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M17 20h5v-2a4 4 0 00-5-3.87M9 20H2v-2a4 4 0 014-4h6a4 4 0 014 4v2H9zm4-13a4 4 0 11-8 0 4 4 0 018 0zm6 0a3 3 0 01-3 3" /></svg>
              <span>Users</span>
            </div>
          </button>
        )}

        {permissionTier === 'Admin' && (
          <button type="button" aria-current={activeTab === 'audit-log' ? 'page' : undefined} onClick={() => handleTabClick('audit-log')} className={navClass('audit-log')}>
            <div className="flex items-center gap-3">
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" /></svg>
              <span>Audit Log</span>
            </div>
          </button>
        )}

        {/* Restricted: Assets (Admin/Finance Only) */}
        {permissionTier !== 'General Member' && (
          <div>
            <button type="button" aria-expanded={isOpen('assets')} onClick={() => setOpenMenus(p => ({...p, assets: !p.assets}))} className={navClass('assets-parent')}>
              <div className="flex items-center gap-3">
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10" /></svg>
                <span>Assets</span>
              </div>{chevron('assets')}</button>
            {isOpen('assets') && (
              <div className="mt-1 space-y-1">
                <button type="button" aria-current={activeTab === 'assets-capital' ? 'page' : undefined} onClick={() => handleTabClick('assets-capital')} className={subNavClass('assets-capital')}>Capital</button>
                <button type="button" aria-current={activeTab === 'assets-liabilities' ? 'page' : undefined} onClick={() => handleTabClick('assets-liabilities')} className={subNavClass('assets-liabilities')}>Liabilities</button>
                <button type="button" aria-current={activeTab === 'assets-calculator' ? 'page' : undefined} onClick={() => handleTabClick('assets-calculator')} className={subNavClass('assets-calculator')}>Interest Calculator</button>
              </div>
            )}
          </div>
        )}

        {/* Transactions (Always available - Read Only mode handled in view) */}
        <div>
          <button type="button" aria-expanded={isOpen('transactions')} onClick={() => setOpenMenus(p => ({...p, transactions: !p.transactions}))} className={navClass('transactions-parent')}>
            <div className="flex items-center gap-3">
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-3 7h3m-3 4h3m-6-4h.01M9 16h.01" /></svg>
              <span>Transactions</span>
            </div>{chevron('transactions')}</button>
          {isOpen('transactions') && (
            <div className="mt-1 space-y-1">
              <button type="button" aria-current={activeTab === 'trans-dues' ? 'page' : undefined} onClick={() => handleTabClick('trans-dues')} className={subNavClass('trans-dues')}>Dues</button>
              <button type="button" aria-current={activeTab === 'trans-portfolio' ? 'page' : undefined} onClick={() => handleTabClick('trans-portfolio')} className={subNavClass('trans-portfolio')}>Portfolio</button>
            </div>
          )}
        </div>

        {/* Stats & Logs (Restricted) */}
        {permissionTier !== 'General Member' && (
          <>
            <button type="button" aria-current={activeTab === 'stats' ? 'page' : undefined} onClick={() => handleTabClick('stats')} className={navClass('stats')}>
              <div className="flex items-center gap-3">
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10a2 2 0 01-2 2h-2a2 2 0 01-2-2zm9 0v-4a2 2 0 00-2-2h-2a2 2 0 00-2 2v4a2 2 0 002 2h2a2 2 0 002-2z" /></svg>
                <span>Stats</span>
              </div>
            </button>
            <div>
              <button type="button" aria-expanded={isOpen('logs')} onClick={() => setOpenMenus(p => ({...p, logs: !p.logs}))} className={navClass('logs-parent')}>
                <div className="flex items-center gap-3">
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.168.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253" /></svg>
                  <span>Logs</span>
                </div>{chevron('logs')}</button>
              {isOpen('logs') && (
                <div className="mt-1 space-y-1">
                  <button type="button" aria-current={activeTab === 'logs-minutes' ? 'page' : undefined} onClick={() => handleTabClick('logs-minutes')} className={subNavClass('logs-minutes')}>Browse minutes</button>
                  <button type="button" aria-current={activeTab === 'logs-balance-sheet' ? 'page' : undefined} onClick={() => handleTabClick('logs-balance-sheet')} className={subNavClass('logs-balance-sheet')}>Generate balance sheet</button>
                  <button type="button" aria-current={activeTab === 'logs-records' ? 'page' : undefined} onClick={() => handleTabClick('logs-records')} className={subNavClass('logs-records')}>Records</button>
                </div>
              )}
            </div>
          </>
        )}

        <button type="button" aria-current={activeTab === 'messages' ? 'page' : undefined} onClick={() => handleTabClick('messages')} className={navClass('messages')}>
          <div className="flex items-center gap-3">
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" /></svg>
            <span>Messages</span>
          </div>
        </button>

        {/* Settings (Always available) */}
        <div>
          <button type="button" aria-expanded={isOpen('settings')} onClick={() => setOpenMenus(p => ({...p, settings: !p.settings}))} className={navClass('settings-parent')}>
            <div className="flex items-center gap-3">
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" /><path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" /></svg>
              <span>Settings</span>
            </div>{chevron('settings')}</button>
          {isOpen('settings') && (
            <div className="mt-1 space-y-1">
              <button type="button" aria-current={activeTab === 'settings-profile' ? 'page' : undefined} onClick={() => handleTabClick('settings-profile')} className={subNavClass('settings-profile')}>Profile</button>
              <button type="button" aria-current={activeTab === 'settings-account' ? 'page' : undefined} onClick={() => handleTabClick('settings-account')} className={subNavClass('settings-account')}>Account</button>
              <button type="button" aria-current={activeTab === 'settings-notification' ? 'page' : undefined} onClick={() => handleTabClick('settings-notification')} className={subNavClass('settings-notification')}>Notifications</button>
            </div>
          )}
        </div>

        <button type="button" onClick={onLogout} className={`block w-full text-left pt-4 mt-4 border-t ${isDarkMode ? 'border-slate-800' : 'border-slate-200'}`}>
          <div className="flex items-center gap-3 px-4 py-2.5 rounded-xl text-sm font-medium text-rose-500 hover:bg-rose-500/10 transition-colors cursor-pointer">
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" /></svg>
            <span>Sign Out</span>
          </div>
        </button>
      </nav>
    </aside>
  );
}