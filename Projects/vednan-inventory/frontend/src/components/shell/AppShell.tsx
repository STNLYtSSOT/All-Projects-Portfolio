/**
 * The signed-in layout: sidebar on desktop, bottom bar on phones, top bar with
 * search, alerts, theme switch and the user menu. Menu items follow the role.
 */
import { useQuery } from '@tanstack/react-query';
import { PASSWORD_ROLES, ROLE_LABELS } from '@vednan/shared';
import { Bell, ChevronsUpDown, FlaskConical, KeyRound, LogOut, Menu, Moon, MoreHorizontal, RotateCcw, Search, Smartphone, Sun, X } from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router';
import { api } from '../../lib/api.ts';
import { IS_DEMO, resetDemoData } from '../../lib/demo.ts';
import { app, ease } from '../../lib/motion.ts';
import { initials } from '../../lib/names.ts';
import { useCan, useLogout, useSession } from '../../lib/session.tsx';
import { useTheme } from '../../lib/theme.ts';
import { InstallDialog } from '../InstallDialog.tsx';
import { useInstall } from '../../lib/install.ts';
import { ChangePasswordDialog } from '../forms/PasswordDialogs.tsx';
import { Modal } from '../ui/form.tsx';
import { Logo, LogoMark } from '../ui/Logo.tsx';
import { TestSiteStrip } from '../TestSiteStrip.tsx';
import { RenewalNotice } from '../WebAddress.tsx';
import { UndoToast } from '../UndoToast.tsx';
import { NAV, type NavItem } from './nav.ts';
import { PhoneAlertsRow } from './PhoneAlertsRow.tsx';

const DRAWER_ID = 'app-drawer';

function closeDrawer() {
  const box = document.getElementById(DRAWER_ID) as HTMLInputElement | null;
  if (box) box.checked = false;
}

function useVisibleNav() {
  const { canAny } = useCan();
  return useMemo(() => NAV.filter((n) => canAny(n.needs)), [canAny]);
}

function Sidebar({ items }: { items: NavItem[] }) {
  const { data } = useSession();
  const logout = useLogout();
  const navigate = useNavigate();
  const [resetOpen, setResetOpen] = useState(false);
  const [passwordOpen, setPasswordOpen] = useState(false);
  const install = useInstall();
  const [installOpen, setInstallOpen] = useState(false);
  const groups = [...new Set(items.map((i) => i.group))];
  return (
    <aside className="bg-base-200 border-base-300 flex min-h-full w-72 flex-col border-r lg:w-64">
      <Link to="/app" className="px-5 pt-5 pb-4" onClick={closeDrawer}>
        <Logo />
      </Link>
      <nav className="flex-1 overflow-y-auto px-3 pb-4" aria-label="Main">
        {groups.map((g) => (
          <div key={g} className="mt-4 first:mt-1">
            <p className="text-muted px-3 pb-1.5 font-mono text-[10px] tracking-[0.18em] uppercase">{g}</p>
            <ul className="menu w-full gap-0.5 p-0">
              {items
                .filter((i) => i.group === g)
                .map((i) => (
                  <li key={i.to}>
                    <NavLink
                      to={i.to}
                      end={i.to === '/app'}
                      onClick={closeDrawer}
                      className={({ isActive }) => `rounded-[10px] py-2 ${isActive ? 'bg-primary text-primary-content font-semibold' : 'hover:bg-base-300/60'}`}
                    >
                      <i.icon className="size-4.5" strokeWidth={1.6} />
                      {i.label}
                    </NavLink>
                  </li>
                ))}
            </ul>
          </div>
        ))}
      </nav>
      {data && (
        <div className="border-base-300 border-t p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          {install.can && (
            <button type="button" className="btn btn-sm mb-2 w-full lg:hidden" onClick={() => setInstallOpen(true)}>
              <Smartphone className="size-4" /> Install app
            </button>
          )}
          <div className="dropdown dropdown-top w-full">
            <button type="button" tabIndex={0} className="hover:bg-base-300/60 flex w-full items-center gap-3 rounded-xl p-2 text-left">
              <span className="bg-neutral text-neutral-content grid size-9 place-items-center rounded-full text-xs font-semibold">{initials(data.user.name)}</span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold">{data.user.name}</span>
                <span className="text-muted block text-xs">{ROLE_LABELS[data.user.role]}</span>
              </span>
              <ChevronsUpDown className="text-muted size-4" />
            </button>
            <ul tabIndex={0} className="menu dropdown-content rounded-box border-base-300 bg-base-100 z-20 mb-2 w-full border p-2 shadow-lg">
              {PASSWORD_ROLES.includes(data.user.role) && (
                <li>
                  <button type="button" onClick={() => setPasswordOpen(true)}>
                    <KeyRound className="size-4" /> Change password
                  </button>
                </li>
              )}
              {install.can && (
                <li>
                  <button type="button" onClick={() => setInstallOpen(true)}>
                    <Smartphone className="size-4" /> Install app
                  </button>
                </li>
              )}
              {IS_DEMO && (
                <li>
                  <button type="button" onClick={() => setResetOpen(true)}>
                    <RotateCcw className="size-4" /> Reset demo data
                  </button>
                </li>
              )}
              <li>
                <button
                  type="button"
                  onClick={() =>
                    logout.mutate(undefined, {
                      onSettled: () => navigate('/sign-in', { replace: true }),
                    })
                  }
                >
                  <LogOut className="size-4" /> Sign out
                </button>
              </li>
            </ul>
          </div>
          {IS_DEMO && (
            <p className="text-muted mt-2 flex items-center justify-center gap-1.5 font-mono text-[10px] tracking-widest uppercase">
              <FlaskConical className="size-3" /> Demo · sample data
            </p>
          )}
          <InstallDialog open={installOpen} onClose={() => setInstallOpen(false)} />
          {passwordOpen && <ChangePasswordDialog onClose={() => setPasswordOpen(false)} />}
          <Modal
            open={resetOpen}
            onClose={() => setResetOpen(false)}
            title="Reset the demo?"
            footer={
              <>
                <button type="button" className="btn btn-ghost" onClick={() => setResetOpen(false)}>
                  Cancel
                </button>
                <button type="button" className="btn btn-neutral" onClick={resetDemoData}>
                  <RotateCcw className="size-4" /> Reset
                </button>
              </>
            }
          >
            <p className="text-sm">Every invoice, payment, issue and count you added in this tab is removed, and the sample data comes back. You stay signed in.</p>
          </Modal>
        </div>
      )}
    </aside>
  );
}

function AlertsBell() {
  const { can } = useCan();
  const enabled = can('stock.view');
  const low = useQuery({ queryKey: ['alerts', 'low-stock'], queryFn: () => api('lowStockAlerts'), enabled, staleTime: 60_000 });
  const places = useQuery({ queryKey: ['alerts', 'places'], queryFn: () => api('placeStockAlerts'), enabled, staleTime: 60_000 });
  const exp = useQuery({ queryKey: ['alerts', 'expiring', 30], queryFn: () => api('expiringAlerts', { query: { days: 30 } }), enabled, staleTime: 60_000 });
  const reduce = useReducedMotion();
  const [installOpen, setInstallOpen] = useState(false);
  if (!enabled) return null;
  const items = [
    ...(low.data ?? []).map((a) => ({ key: `l-${a.productId}`, title: a.productName, note: a.onHand <= 0 ? 'Out of stock' : `${a.onHand} left, reorder at ${a.reorderLevel}`, tone: a.onHand <= 0 ? 'badge-error' : 'badge-warning' })),
    ...(places.data ?? []).map((a) => ({ key: `p-${a.locationId}-${a.productId}`, title: a.productName, note: `${a.onHand <= 0 ? 'None' : a.onHand} at ${a.locationName}`, tone: a.onHand <= 0 ? 'badge-error' : 'badge-warning' })),
    ...(exp.data ?? []).map((a) => ({ key: `e-${a.batchId}`, title: `${a.productName} · ${a.batchNo}`, note: a.daysToExpiry < 0 ? 'Expired' : `Expires in ${a.daysToExpiry} days`, tone: a.daysToExpiry < 0 ? 'badge-error' : 'badge-warning' })),
  ];
  return (
    <>
      <div className="dropdown dropdown-end">
        <button type="button" tabIndex={0} className="btn btn-ghost btn-circle btn-sm relative" aria-label={`Alerts: ${items.length}`}>
          <Bell className="size-4.5" strokeWidth={1.6} />
          {items.length > 0 && (
            <motion.span
              initial={reduce ? false : { scale: 0.6 }}
              animate={{ scale: [1.25, 1] }}
              transition={{ duration: 0.4 }}
              className="bg-error text-error-content absolute -top-0.5 -right-0.5 grid h-4 min-w-4 place-items-center rounded-full px-1 text-[10px] font-semibold"
            >
              {items.length}
            </motion.span>
          )}
        </button>
        <div tabIndex={0} className="dropdown-content border-base-300 bg-base-100 z-30 mt-3 w-80 rounded-2xl max-sm:-right-10 max-sm:w-[calc(100vw-2rem)] border p-2 shadow-xl">
          <p className="text-muted px-2 pt-1 pb-2 font-mono text-[10px] tracking-widest uppercase">Needs attention</p>
          {items.length === 0 ? (
            <p className="text-muted px-2 pb-3 text-sm">Nothing to act on. Stock and expiry dates look fine.</p>
          ) : (
            <ul className="max-h-80 overflow-y-auto">
              {items.map((i) => (
                <li key={i.key} className="hover:bg-base-200 flex items-center justify-between gap-3 rounded-lg px-2 py-2 text-sm">
                  <span className="truncate">{i.title}</span>
                  <span className={`badge badge-soft badge-sm shrink-0 ${i.tone}`}>{i.note}</span>
                </li>
              ))}
            </ul>
          )}
          <PhoneAlertsRow onInstall={() => setInstallOpen(true)} />
        </div>
      </div>
      {/* Not inside the panel, which closes as soon as something else gets the focus. */}
      <InstallDialog forAlerts open={installOpen} onClose={() => setInstallOpen(false)} />
    </>
  );
}

function TopBar({ title }: { title: string }) {
  const { isDark, toggle } = useTheme();
  const navigate = useNavigate();
  const search = useRef<HTMLInputElement>(null);
  /** The search box over the bar, on phones and tablets. */
  const [searching, setSearching] = useState(false);
  // "/" jumps to search from anywhere except while typing in a field.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (e.key === '/' && !['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName) && !t.isContentEditable) {
        e.preventDefault();
        search.current?.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  const onSearch = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const q = e.currentTarget.querySelector('input')?.value.trim();
    if (!q) return;
    setSearching(false);
    navigate(`/app/stock?view=all&q=${encodeURIComponent(q)}`);
  };
  return (
    <header className="border-base-300 bg-base-100/85 sticky top-0 z-20 flex h-14 items-center gap-2 border-b px-4 backdrop-blur-md sm:h-16 sm:px-6">
      <label htmlFor={DRAWER_ID} className="btn btn-ghost btn-circle btn-sm max-sm:hidden lg:hidden" aria-label="Open menu">
        <Menu className="size-5" strokeWidth={1.6} />
      </label>
      {/* A phone opens the menu from More, at the bottom. */}
      <LogoMark className="size-8 sm:hidden" />
      <h1 className="font-display truncate text-lg font-semibold">{title}</h1>
      <form onSubmit={onSearch} className="ml-auto hidden md:block" role="search">
        <label className="input input-sm bg-base-200 w-72 rounded-full border-transparent">
          <Search className="text-muted size-4" strokeWidth={1.6} />
          <input ref={search} type="search" placeholder="Search products and batches" aria-label="Search products and batches" />
          <kbd className="kbd kbd-xs">/</kbd>
        </label>
      </form>
      <div className="ml-auto flex items-center gap-1 md:ml-2">
        <button type="button" onClick={() => setSearching(true)} className="btn btn-ghost btn-circle btn-sm md:hidden" aria-label="Search">
          <Search className="size-4.5" strokeWidth={1.6} />
        </button>
        <AlertsBell />
        <button type="button" onClick={toggle} className="btn btn-ghost btn-circle btn-sm" aria-label={isDark ? 'Switch to light theme' : 'Switch to dark theme'}>
          {isDark ? <Sun className="size-4.5" strokeWidth={1.6} /> : <Moon className="size-4.5" strokeWidth={1.6} />}
        </button>
      </div>
      {searching && (
        <form onSubmit={onSearch} className="bg-base-100 absolute inset-0 flex items-center gap-2 px-4 md:hidden" role="search">
          <label className="input bg-base-200 min-w-0 flex-1 rounded-full border-transparent">
            <Search className="text-muted size-4" strokeWidth={1.6} />
            <input type="search" autoFocus enterKeyHint="search" placeholder="Search products and batches" aria-label="Search products and batches" onKeyDown={(e) => e.key === 'Escape' && setSearching(false)} />
          </label>
          <button type="button" className="btn btn-ghost btn-circle btn-sm" onClick={() => setSearching(false)} aria-label="Close search">
            <X className="size-4" />
          </button>
        </form>
      )}
    </header>
  );
}

function BottomBar({ items }: { items: NavItem[] }) {
  const primary = items.filter((i) => i.primary).slice(0, 4);
  return (
    <nav className="dock dock-md bg-base-100 border-base-300 z-30 border-t lg:hidden" aria-label="Quick">
      {primary.map((i) => (
        <NavLink key={i.to} to={i.to} end={i.to === '/app'} className={({ isActive }) => (isActive ? 'dock-active text-base-content' : 'text-muted')}>
          <i.icon className="size-5" strokeWidth={1.6} />
          <span className="dock-label">{i.label.replace(' stock', '').replace(' & cheques', '')}</span>
        </NavLink>
      ))}
      <label htmlFor={DRAWER_ID} className="text-muted cursor-pointer">
        <MoreHorizontal className="size-5" strokeWidth={1.6} />
        <span className="dock-label">More</span>
      </label>
    </nav>
  );
}

export function AppShell() {
  const items = useVisibleNav();
  const location = useLocation();
  const reduce = useReducedMotion();
  const current = [...NAV].sort((a, b) => b.to.length - a.to.length).find((n) => location.pathname === n.to || location.pathname.startsWith(`${n.to}/`));
  return (
    <div className="drawer lg:drawer-open">
      <input id={DRAWER_ID} type="checkbox" className="drawer-toggle" aria-label="Menu" />
      <div className="drawer-content flex min-h-dvh min-w-0 flex-col pr-[env(safe-area-inset-right)] pl-[env(safe-area-inset-left)]">
        <TestSiteStrip />
        <TopBar title={current?.label ?? 'Vednan'} />
        <main className="flex-1 px-4 pt-4 pb-28 sm:px-6 sm:pt-6 lg:pb-10">
          <RenewalNotice where="every-page" />
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={location.pathname}
              initial={reduce ? false : { opacity: 0, y: app.rise }}
              animate={{ opacity: 1, y: 0 }}
              exit={reduce ? undefined : { opacity: 0 }}
              transition={{ duration: app.duration, ease }}
            >
              <Outlet />
            </motion.div>
          </AnimatePresence>
        </main>
        <BottomBar items={items} />
        <UndoToast />
      </div>
      <div className="drawer-side z-40">
        <label htmlFor={DRAWER_ID} aria-label="Close menu" className="drawer-overlay" />
        <Sidebar items={items} />
      </div>
    </div>
  );
}
