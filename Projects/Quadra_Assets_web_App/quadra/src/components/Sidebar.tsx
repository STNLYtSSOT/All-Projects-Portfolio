import BrandMark from './BrandMark';

interface SidebarProps {
  activeTab: string;
  setActiveTab: (tab: string) => void;
  onLogout: () => void;
  setMobileSidebarOpen?: (open: boolean) => void;
  permissionTier: string;
}

// 'staff' = every tier except General Member. The database enforces the same rules.
type Access = 'everyone' | 'staff' | 'admin';

interface NavItem { tab: string; label: string; icon: string; access: Access }

const NAV_GROUPS: { title: string | null; items: NavItem[] }[] = [
  {
    title: null,
    items: [
      { tab: 'dashboard', label: 'Dashboard', access: 'everyone', icon: 'M4 5h6v6H4zM14 5h6v4h-6zM14 13h6v6h-6zM4 15h6v4H4z' },
      { tab: 'stats', label: 'Stats', access: 'staff', icon: 'M5 20V11M12 20V4M19 20v-6' },
      { tab: 'messages', label: 'Messages', access: 'everyone', icon: 'M4 5h16v11H9l-5 4z' },
    ],
  },
  {
    title: 'Money',
    items: [
      { tab: 'trans-dues', label: 'Dues', access: 'everyone', icon: 'M3 7h18v11H3zM3 11h18M7 15h3' },
      { tab: 'trans-portfolio', label: 'Portfolio', access: 'staff', icon: 'M4 17l5-6 4 3 7-8M15 6h5v5' },
      { tab: 'assets-capital', label: 'Capital', access: 'staff', icon: 'M4 9l8-5 8 5zM6 9v8M10 9v8M14 9v8M18 9v8M4 20h16' },
      { tab: 'assets-liabilities', label: 'Liabilities', access: 'staff', icon: 'M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6' },
      { tab: 'assets-calculator', label: 'Interest calculator', access: 'staff', icon: 'M5 3h14v18H5zM8 7h8M8 12h.01M12 12h.01M16 12h.01M8 16h.01M12 16h.01M16 16h.01' },
    ],
  },
  {
    title: 'Records',
    items: [
      { tab: 'logs-minutes', label: 'Minutes', access: 'staff', icon: 'M6 3h8l4 4v14H6zM9 11h6M9 15h6' },
      { tab: 'logs-records', label: 'Documents', access: 'staff', icon: 'M3 6h6l2 2h10v11H3z' },
      { tab: 'logs-balance-sheet', label: 'Balance sheet', access: 'staff', icon: 'M12 4v16M5 7h14M5 7l-3 7h6zM19 7l-3 7h6zM8 20h8' },
    ],
  },
  {
    title: 'Administration',
    items: [
      { tab: 'users', label: 'Members', access: 'admin', icon: 'M9 11a4 4 0 100-8 4 4 0 000 8zM2 21c0-4 3-7 7-7s7 3 7 7M16 3.5a4 4 0 010 7M18 14.5c2.5.8 4 3.3 4 6.5' },
      { tab: 'member-email', label: 'Email members', access: 'admin', icon: 'M3 6h18v12H3zM3 7l9 7 9-7' },
      { tab: 'audit-log', label: 'Audit log', access: 'admin', icon: 'M12 7v5l3 2M12 21a9 9 0 100-18 9 9 0 000 18z' },
      { tab: 'backups', label: 'Backups', access: 'admin', icon: 'M4 6c0-1.7 3.6-3 8-3s8 1.3 8 3-3.6 3-8 3-8-1.3-8-3zM4 6v12c0 1.7 3.6 3 8 3s8-1.3 8-3V6M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3' },
    ],
  },
  {
    title: 'Settings',
    items: [
      { tab: 'settings-profile', label: 'Profile', access: 'everyone', icon: 'M12 12a4 4 0 100-8 4 4 0 000 8zM4 21c0-4 4-6 8-6s8 2 8 6' },
      { tab: 'settings-account', label: 'Account', access: 'everyone', icon: 'M6 11h12v9H6zM9 11V7a3 3 0 016 0v4' },
      { tab: 'settings-notification', label: 'Notifications', access: 'everyone', icon: 'M6 16V11a6 6 0 0112 0v5l2 2H4zM10 21h4' },
    ],
  },
];

export default function Sidebar({ activeTab, setActiveTab, onLogout, setMobileSidebarOpen, permissionTier }: SidebarProps) {
  const canSee = (access: Access) =>
    access === 'everyone' || (access === 'staff' ? permissionTier !== 'General Member' : permissionTier === 'Admin');

  const handleTabClick = (tab: string) => {
    setActiveTab(tab);
    setMobileSidebarOpen?.(false);
  };

  return (
    <aside className="w-64 h-dvh flex flex-col border-r border-line bg-surface text-ink">
      <div className="h-16 flex items-center gap-2.5 px-5 border-b border-line shrink-0">
        <BrandMark className="h-8 w-8 shrink-0" />
        <span className="font-display font-extrabold text-base tracking-tight">Quadra Assets</span>
      </div>

      <nav aria-label="Main" className="flex-1 px-3 pt-4 pb-4 overflow-y-auto">
        {NAV_GROUPS.map(({ title, items }) => {
          const visible = items.filter(item => canSee(item.access));
          if (visible.length === 0) return null;
          return (
            <div key={title ?? 'overview'} className="mb-4">
              {title && <p className="px-3 mb-1 text-2xs font-medium text-slate-500">{title}</p>}
              {visible.map(({ tab, label, icon }) => {
                const isActive = activeTab === tab;
                return (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => handleTabClick(tab)}
                    aria-current={isActive ? 'page' : undefined}
                    className={`w-full flex items-center gap-3 px-3 py-2.5 lg:py-2 rounded-xl text-sm font-medium text-left transition-colors cursor-pointer ${
                      isActive ? 'bg-indigo-600 text-white' : 'text-soft hover:bg-raised hover:text-ink'
                    }`}
                  >
                    <svg className="w-4.5 h-4.5 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={icon} /></svg>
                    {label}
                  </button>
                );
              })}
            </div>
          );
        })}
      </nav>

      <div className="p-3 border-t border-line shrink-0">
        <button type="button" onClick={onLogout} className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium text-rose-500 hover:bg-rose-500/10 transition-colors cursor-pointer">
          <svg className="w-4.5 h-4.5 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M14 4h5v16h-5M4 12h11M11 8l4 4-4 4" /></svg>
          Sign out
        </button>
      </div>
    </aside>
  );
}
