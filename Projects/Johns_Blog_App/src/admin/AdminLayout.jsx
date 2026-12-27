import { useEffect, useState } from 'react';
import { Outlet, Navigate, useNavigate, useLocation, Link } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { getSessionClaims } from '../lib/jwtClaims';

const PRIMARY_NAV = [
  { to: '/admin', label: 'Overview', exact: true },
  { to: '/admin/articles', label: 'Articles', exact: false },
  { to: '/admin/editor', label: 'New Article', exact: true },
  { to: '/admin/subscribers', label: 'Subscribers & Newsletter', exact: false },
];

const CONTENT_NAV = [
  { to: '/admin/homepage', label: 'Homepage', exact: true },
  { to: '/admin/about-page', label: 'About Page', exact: true },
  { to: '/admin/categories', label: 'Categories', exact: true },
  { to: '/admin/settings', label: 'Site Settings', exact: true },
];

const Logo = () => (
  <Link to="/" className="flex items-center gap-3">
    <img src="/Adinkrahene Symbol_2.svg" alt="" className="w-9 h-9 drop-shadow-md" />
    <span className="leading-tight">
      <span className="block text-[#EAF528] font-black tracking-tight text-lg">John Newman</span>
      <span className="block text-white/60 text-[10px] uppercase tracking-[0.2em]">Workspace</span>
    </span>
  </Link>
);

const NavLink = ({ item }) => {
  const location = useLocation();
  const isActive = item.exact
    ? location.pathname === item.to
    : location.pathname.startsWith(item.to);

  return (
    <Link
      to={item.to}
      className={`relative pl-4 pr-3 py-3 font-bold text-sm transition-colors border-l-4 ${
        isActive
          ? 'border-[#EAF528] text-[#EAF528] bg-white/5'
          : 'border-transparent text-white/70 hover:text-white hover:border-white/30'
      }`}
    >
      {item.label}
    </Link>
  );
};

const SidebarLinks = () => (
  <nav className="flex flex-col gap-1 grow">
    {PRIMARY_NAV.map(item => <NavLink key={item.label} item={item} />)}

    <div className="mt-6 mb-2 px-4 text-[10px] font-bold uppercase tracking-[0.2em] text-white/30">
      Content
    </div>
    {CONTENT_NAV.map(item => <NavLink key={item.label} item={item} />)}
  </nav>
);

export default function AdminLayout() {
  const [session, setSession] = useState(null);
  const [loading, setLoading] = useState(true);
  const [mobileOpen, setMobileOpen] = useState(false);
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      setSession(session);
      setLoading(false);
    });
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setSession(session);
    });
    return () => subscription.unsubscribe();
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      setMobileOpen(false);
    }, 0);
    return () => clearTimeout(timer);
  }, [location.pathname]);

  async function handleSignOut() {
    const { data: { user } } = await supabase.auth.getUser();
    if (user) {
      // Un-verify server-side first — this is what actually forces a fresh
      // code next time, not just clearing local session state.
      await supabase.from('admin_verification').update({ verified: false }).eq('user_id', user.id);
    }
    await supabase.auth.signOut();
    navigate('/');
  }

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#f6fafe] font-bold text-black">
        Verifying credentials...
      </div>
    );
  }

  if (!session) {
    return <Navigate to="/admin/login" replace />;
  }

  // A valid session alone is no longer enough — it must also carry the
  // otp_verified claim, which only exists after the email-code step
  // succeeds server-side. This is the actual enforcement point; RLS
  // enforces it too, but redirecting here avoids a confusing UI where
  // every write silently fails.
  const claims = getSessionClaims(session);
  if (!claims.otp_verified) {
    return <Navigate to="/admin/login" replace />;
  }

  return (
    <div className="min-h-screen flex flex-col md:flex-row bg-[#f6fafe] font-sans">
      {/* MOBILE TOP BAR */}
      <div className="md:hidden flex items-center justify-between bg-black text-white px-4 py-3 sticky top-0 z-40">
        <Logo />
        <button onClick={() => setMobileOpen(true)} aria-label="Open menu" className="p-2 -mr-2">
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
            <line x1="3" y1="6" x2="21" y2="6" />
            <line x1="3" y1="12" x2="21" y2="12" />
            <line x1="3" y1="18" x2="21" y2="18" />
          </svg>
        </button>
      </div>

      {/* MOBILE DRAWER */}
      {mobileOpen && (
        <div className="md:hidden fixed inset-0 z-50 flex">
          <div className="absolute inset-0 bg-black/50" onClick={() => setMobileOpen(false)} />
          <aside className="relative w-72 max-w-[80vw] bg-black text-white p-6 flex flex-col h-full overflow-y-auto">
            <div className="flex items-center justify-between mb-10">
              <Logo />
              <button onClick={() => setMobileOpen(false)} aria-label="Close menu" className="p-1 text-white/60 hover:text-white">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
                  <line x1="18" y1="6" x2="6" y2="18" />
                  <line x1="6" y1="6" x2="18" y2="18" />
                </svg>
              </button>
            </div>
            <SidebarLinks />
            <button onClick={handleSignOut} className="mt-8 text-left text-sm font-bold text-white/40 hover:text-white transition-colors">
              ← Sign Out
            </button>
          </aside>
        </div>
      )}

      {/* DESKTOP SIDEBAR */}
      <aside className="hidden md:flex md:sticky md:top-0 md:h-screen w-64 bg-black text-white p-6 flex-col shrink-0 overflow-y-auto">
        <div className="mb-12"><Logo /></div>
        <SidebarLinks />
        <button onClick={handleSignOut} className="mt-8 text-left text-sm font-bold text-white/40 hover:text-white transition-colors">
          ← Sign Out
        </button>
      </aside>

      {/* MAIN CONTENT */}
      <main className="grow min-w-0 p-4 sm:p-6 md:p-12">
        <Outlet />
      </main>
    </div>
  );
}
