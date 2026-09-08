import { useState, useEffect } from 'react';
import Home from './pages/Home';
import DashboardLayout from './pages/DashboardLayout';
import LoadingSpinner from './components/LoadingSpinner';
import { supabase } from './supabaseClient';
import { checkAndRecordDevice } from './lib/deviceFingerprint';

export default function App() {
  // Previously this was `useState(false)` with no connection to Supabase
  // at all — it reset to false on every mount, which is exactly what a
  // hard refresh does. That meant a perfectly valid session sitting in
  // localStorage was ignored, and the app always fell back to <Home>
  // regardless of whether the user was actually still logged in. This
  // is the confirmed root cause of the "refresh logs me out" bug.
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [isCheckingSession, setIsCheckingSession] = useState(true);

  useEffect(() => {
    // On mount, ask Supabase directly whether a valid session already
    // exists in storage, rather than assuming logged-out by default.
    supabase.auth.getSession().then(({ data: { session } }) => {
      setIsAuthenticated(!!session);
      setIsCheckingSession(false);
    });

    // Keep isAuthenticated in sync with Supabase going forward — covers
    // sign-in, sign-out, and token refresh events happening anywhere in
    // the app (e.g. the 2FA/password flows in Settings, or the
    // inactivity timeout's signOut() call in DashboardLayout).
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      setIsAuthenticated(!!session);

      // Hooked here rather than into Home.tsx's sign-in form directly,
      // since this also covers a session starting via the email
      // confirmation redirect link — a path that never touches the
      // manual sign-in handler at all. Filtered to SIGNED_IN only
      // (not TOKEN_REFRESHED, which fires periodically) to avoid
      // unnecessary repeated writes to known_devices.
      if (event === 'SIGNED_IN' && session?.user) {
        checkAndRecordDevice(session.user.id).catch(err =>
          console.error('Device check/record failed (non-fatal):', err)
        );
      }
    });

    return () => subscription.unsubscribe();
  }, []);

  // Avoid flashing <Home> while the session check above is still in
  // flight — that flash was effectively the same bug from the user's
  // perspective even for the split second before this fix.
  if (isCheckingSession) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#030712]">
        <LoadingSpinner isDarkMode={true} message="Restoring your session..." />
      </div>
    );
  }

  // CRUCIAL SWITCH BOARD: If true, completely swap out the view!
  if (isAuthenticated) {
    return <DashboardLayout onLogout={() => setIsAuthenticated(false)} />;
  }

  // If false, show the Home page and pass down the success function
  return <Home onLoginSuccess={() => setIsAuthenticated(true)} />;
}
