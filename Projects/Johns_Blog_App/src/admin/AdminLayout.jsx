import { useEffect, useState } from 'react';
import { Outlet, Navigate, useNavigate, Link } from 'react-router-dom';
import { supabase } from '../lib/supabase';

export default function AdminLayout() {
  const [session, setSession] = useState(null);
  const [loading, setLoading] = useState(true);
  const navigate = useNavigate();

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

  async function handleSignOut() {
    await supabase.auth.signOut();
    navigate('/');
  }

  if (loading) {
    return <div className="min-h-screen flex items-center justify-center bg-gray-50 font-bold text-black">Verifying credentials...</div>;
  }

  // If no session exists, boot them to the login page
  if (!session) {
    return <Navigate to="/admin/login" replace />;
  }

  return (
    <div className="min-h-screen flex flex-col md:flex-row bg-gray-50 font-sans">
      {/* ADMIN SIDEBAR */}
      <aside className="w-full md:w-64 bg-black text-white p-6 flex flex-col border-r-4 border-[#EAF528]">
        <Link to="/" className="text-xl font-black text-[#EAF528] tracking-tight mb-12">
          John Newman<br/><span className="text-white text-sm uppercase tracking-widest">Workspace</span>
        </Link>
        <nav className="flex flex-col gap-4 grow">
          <Link to="/admin" className="font-bold hover:text-[#EAF528] transition-colors">Overview</Link>
          <Link to="/admin/editor" className="font-bold hover:text-[#EAF528] transition-colors">New Article</Link>
          <Link to="/admin/subscribers" className="font-bold hover:text-[#EAF528] transition-colors">Subscribers & Newsletter</Link>
        </nav>
        <button onClick={handleSignOut} className="mt-auto text-left font-bold text-gray-400 hover:text-white">
          Sign Out
        </button>
      </aside>

      {/* ADMIN MAIN CONTENT */}
      <main className="grow p-8 md:p-12 overflow-y-auto">
        <Outlet />
      </main>
    </div>
  );
}