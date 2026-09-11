import { useState, useEffect } from 'react';
import Home from './pages/Home';
import DashboardLayout from './pages/DashboardLayout';
import LoadingSpinner from './components/LoadingSpinner';
import MfaChallengeModal from './components/MfaChallengeModal';
import { supabase } from './supabaseClient';
import { checkAndRecordDevice } from './lib/deviceFingerprint';
import type { Session } from '@supabase/supabase-js';

export default function App() {
  
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [isCheckingSession, setIsCheckingSession] = useState(true);
  const [pendingMfaFactorId, setPendingMfaFactorId] = useState<string | null>(null);

 
  const resolveAuthState = async (session: Session | null, isFreshSignIn: boolean) => {
    if (!session?.user) {
      setIsAuthenticated(false);
      setPendingMfaFactorId(null);
      return;
    }

    const { data: aal, error: aalError } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
    if (!aalError && aal.nextLevel === 'aal2' && aal.currentLevel !== 'aal2') {
      const { data: factorsData } = await supabase.auth.mfa.listFactors();
      const verifiedFactor = factorsData?.totp?.find(f => f.status === 'verified');
      if (verifiedFactor) {
        setPendingMfaFactorId(verifiedFactor.id);
        setIsAuthenticated(false);
        return;
      }
    }

    setPendingMfaFactorId(null);
    setIsAuthenticated(true);

    
    if (isFreshSignIn) {
      checkAndRecordDevice(session.user.id).catch(err =>
        console.error('Device check/record failed (non-fatal):', err)
      );
    }
  };

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      resolveAuthState(session, false).finally(() => setIsCheckingSession(false));
    });

    
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'SIGNED_OUT') {
        setIsAuthenticated(false);
        setPendingMfaFactorId(null);
        return;
      }
      resolveAuthState(session, event === 'SIGNED_IN');
    });

    return () => subscription.unsubscribe();
    
  }, []);

  
  if (isCheckingSession) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#030712]">
        <LoadingSpinner isDarkMode={true} message="Restoring your session..." />
      </div>
    );
  }

  
  if (pendingMfaFactorId) {
    return (
      <>
        <Home />
        <MfaChallengeModal
          isDarkMode={true}
          factorId={pendingMfaFactorId}
          onVerified={() => {
            supabase.auth.getSession().then(({ data: { session } }) => resolveAuthState(session, true));
          }}
          onCancel={async () => {
            await supabase.auth.signOut();
          }}
        />
      </>
    );
  }

  
  if (isAuthenticated) {
    
    return <DashboardLayout onLogout={() => {}} />;
  }

  
  return <Home />;
}
