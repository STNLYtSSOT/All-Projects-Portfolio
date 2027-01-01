import { useState, useEffect, useRef } from 'react';
import Home from './pages/Home';
import DashboardLayout from './pages/DashboardLayout';
import LoadingSpinner from './components/LoadingSpinner';
import ConfirmEmailPage from './components/ConfirmEmailPage';
import MfaChallengeModal from './components/MfaChallengeModal';
import { signOutThisDevice, supabase } from './supabaseClient';
import { isIdleExpired, markActive } from './lib/idleSession';
import { checkAndRecordDevice } from './lib/deviceFingerprint';
import { refreshRates, startRateRefresh } from './lib/currency';
import type { Session } from '@supabase/supabase-js';

const STARTED_AS_RECOVERY =
  window.location.hash.includes('type=recovery') ||
  new URLSearchParams(window.location.search).get('type') === 'recovery';

/** The code from the link sent to a new sign-in address, if that is what was opened. */
const readEmailToken = () => /^#confirm-email=([0-9a-f]{64})$/.exec(window.location.hash)?.[1] ?? null;

export default function App() {
  const [emailToken, setEmailToken] = useState(readEmailToken);
  // Previously this was `useState(false)` with no connection to Supabase
  // at all — it reset to false on every mount, which is exactly what a
  // hard refresh does. That meant a perfectly valid session sitting in
  // localStorage was ignored, and the app always fell back to <Home>
  // regardless of whether the user was actually still logged in. This
  // is the confirmed root cause of the "refresh logs me out" bug.
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [isCheckingSession, setIsCheckingSession] = useState(true);
  const [pendingMfaFactorId, setPendingMfaFactorId] = useState<string | null>(null);
  // Set when the two-factor check itself could not be completed.
  const [mfaCheckFailed, setMfaCheckFailed] = useState(false);
  const [isRecovering, setIsRecoveringState] = useState(STARTED_AS_RECOVERY);
  const isRecoveringRef = useRef(STARTED_AS_RECOVERY);
  const isCheckingDeviceRef = useRef(false);
  const setIsRecovering = (value: boolean) => {
  isRecoveringRef.current = value;
  setIsRecoveringState(value);
  };

  // Shared by both the initial session restore AND the ongoing auth
  // listener below. This matters because signInWithPassword() persists
  // an AAL1 session to localStorage immediately, before any MFA check
  // happens — if a user refreshes the page while the challenge modal is
  // showing, a getSession()-only check on the next mount would find
  // that already-persisted session and grant access directly, silently
  // bypassing the gate. Routing both paths through the same check
  // closes that hole.
  const resolveAuthState = async (session: Session | null, isFreshSignIn: boolean) => {
    if (isRecoveringRef.current) return;
    setMfaCheckFailed(false);
    // A renewal already under way during an idle sign-out can still report a session.
    if (!session?.user || isIdleExpired()) {
      setIsAuthenticated(false);
      setPendingMfaFactorId(null);
      return;
    }

    const { data: aal, error: aalError } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
    if (aalError) {
      // Never let someone in because the check failed.
      console.error('Two-factor check failed:', aalError);
      setPendingMfaFactorId(null);
      setIsAuthenticated(false);
      setMfaCheckFailed(true);
      return;
    }
    if (aal.nextLevel === 'aal2' && aal.currentLevel !== 'aal2') {
      const { data: factorsData } = await supabase.auth.mfa.listFactors();
      const verifiedFactor = factorsData?.totp?.find(f => f.status === 'verified');
      if (verifiedFactor) {
        setPendingMfaFactorId(verifiedFactor.id);
        setIsAuthenticated(false);
        return;
      }

      // A code is required but the authenticator could not be loaded.
      setPendingMfaFactorId(null);
      setIsAuthenticated(false);
      setMfaCheckFailed(true);
      return;
    }

    setPendingMfaFactorId(null);
    setIsAuthenticated(true);

    // Only record on an actual fresh sign-in event, not on every
    // session restore/refresh — avoids redundant known_devices writes.
    // Supabase also reports SIGNED_IN when the tab regains focus, so one
    // check runs at a time or a new device could be emailed about twice.
    if (isFreshSignIn && !isCheckingDeviceRef.current) {
      isCheckingDeviceRef.current = true;
      checkAndRecordDevice(session.user.id)
        .then(({ isNewDevice, browserLabel, ip }) => {
          if (isNewDevice) {
            supabase.functions.invoke('send-account-email', {
              body: { type: 'new_device', details: { browserLabel, ip: ip || 'Unknown' } },
            }).catch(err => console.error('New-device email failed (non-fatal):', err));
          }
        })
        .catch(err => console.error('Device check/record failed (non-fatal):', err))
        .finally(() => { isCheckingDeviceRef.current = false; });
    }
  };

  useEffect(() => {
    supabase.auth.getSession().then(async ({ data: { session } }) => {
      await resolveAuthState(session, false);
      setIsCheckingSession(false);
    });

    // Keep auth state in sync going forward — covers sign-in, sign-out,
    // and token refresh events happening anywhere in the app (e.g. the
    // 2FA/password flows in Settings, or the inactivity timeout's
    // signOut() call in DashboardLayout).
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'SIGNED_OUT') {
        setMfaCheckFailed(false);
        setIsAuthenticated(false);
        setPendingMfaFactorId(null);
        return;
      }
      if (event === 'PASSWORD_RECOVERY') {
        setIsRecovering(true);
        setIsAuthenticated(false);
        setPendingMfaFactorId(null);
        return;
      }
      setTimeout(() => {
        resolveAuthState(session, event === 'SIGNED_IN');
        }, 0);
        });
    return () => subscription.unsubscribe();
    
  }, []);

  // The link can also land in a tab that already has the app open.
  useEffect(() => {
    const onHashChange = () => { const token = readEmailToken(); if (token) setEmailToken(token); };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  // Exchange rates load once the member is signed in (the rates table is
  // readable by authenticated users only) and are then kept fresh in the
  // background: hourly and whenever the tab regains focus. This no longer
  // blocks session restore, so a slow rates request can't hang the app.
  useEffect(() => {
    if (!isAuthenticated) return;
    void refreshRates();
    return startRateRefresh();
  }, [isAuthenticated]);

  if (emailToken) {
    return (
      <ConfirmEmailPage
        key={emailToken}
        token={emailToken}
        onDone={() => {
          window.history.replaceState(null, '', window.location.pathname);
          setEmailToken(null);
        }}
      />
    );
  }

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

  if (isRecovering) {
  return <Home isRecovering onRecoveryDone={() => setIsRecovering(false)} />;
  }

  if (mfaCheckFailed) {
    return (
      <div className="min-h-screen flex items-center justify-center p-4 bg-[#030712] text-white">
        <div className="max-w-md w-full p-8 rounded-3xl border border-slate-800 bg-[#0B0F19] text-center">
          <h2 className="text-xl font-bold mb-2">We couldn't check your two-factor sign-in</h2>
          <p className="text-sm text-slate-400 mb-6">Check your connection and try again.</p>
          <button
            onClick={() => {
              supabase.auth.getSession().then(({ data: { session } }) => resolveAuthState(session, true));
            }}
            className="w-full py-3 bg-sky-500 hover:bg-sky-600 rounded-xl font-bold cursor-pointer transition-colors"
          >
            Try again
          </button>
          <button onClick={() => { void signOutThisDevice(); }} className="w-full mt-3 text-xs text-slate-500 hover:text-slate-400 cursor-pointer">Sign out</button>
        </div>
      </div>
    );
  }

  // A verified 2FA factor exists but this session hasn't completed the
  // step-up challenge yet — hold here regardless of what's behind it.
  if (pendingMfaFactorId) {
    return (
      <>
        <Home />
        <MfaChallengeModal
          isDarkMode={true}
          factorId={pendingMfaFactorId}
          onVerified={() => {
            markActive();
            supabase.auth.getSession().then(({ data: { session } }) => resolveAuthState(session, true));
          }}
          onCancel={async () => {
            await signOutThisDevice();
          }}
        />
      </>
    );
  }

  // CRUCIAL SWITCH BOARD: If true, completely swap out the view!
  if (isAuthenticated) {
    // DashboardLayout's handleSecureLogout already signs
    // out itself before invoking onLogout, and the
    // listener above reacts to that SIGNED_OUT event automatically — no
    // need to call signOut() a second time here.
    return <DashboardLayout onLogout={() => {}} />;
  }

  // If false, show the Home page
  return <Home />;
}
