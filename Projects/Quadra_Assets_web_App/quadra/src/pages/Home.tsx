import { useState, useEffect } from 'react';
import ServicesSection from '../components/ServicesSection';
import ResetPasswordModal from '../components/ResetPasswordModal';
import TeamSection from '../components/TeamSection';
import AboutUsSection from '../components/AboutUsSection';
import { supabase } from '../supabaseClient';
import BrandMark from '../components/BrandMark';
import { SectorRing } from '../components/SectorScenes';
import { getStoredTheme, setStoredTheme } from '../lib/theme';

const NAV_LINKS = [
  ['#services', 'Services'],
  ['#team', 'Team'],
  ['#about', 'About us'],
];

type AuthMode = 'signin' | 'signup' | null;

interface HomeProps {
  isRecovering?: boolean;
  onRecoveryDone?: () => void;
}

export default function Home({ isRecovering, onRecoveryDone }: HomeProps) {
  const [isDarkMode, setIsDarkModeState] = useState(getStoredTheme);
  const setIsDarkMode = (value: boolean) => {
    setIsDarkModeState(value);
    setStoredTheme(value);
  };
  const [authMode, setAuthMode] = useState<AuthMode>(null);
  const [showPassword, setShowPassword] = useState(false);
  const [showScrollTop, setShowScrollTop] = useState(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [showEmailSent, setShowEmailSent] = useState(false);
  const [showResetSent, setShowResetSent] = useState(false);


  const handleVisibility = () => {
    if (window.scrollY > 300) {
      setShowScrollTop(true);
    } else {
      setShowScrollTop(false);
    }
  };

  useEffect(() => {
  window.addEventListener('scroll', handleVisibility);
  return () => {
    window.removeEventListener('scroll', handleVisibility);
  };
  }, []);

  const scrollToTop = () => {
    window.scrollTo({
      top: 0,
      behavior: 'smooth',
    });
  };

  // Checks the flagged_emails table (via a safe boolean-only RPC — see
  // Section B migration) before ever attempting signup or sign-in.
  // Returns true if the email is flagged, and sets a clear error message
  // telling the person how to resolve it, matching the agreed messaging:
  // contact the admin to have the flag removed before signing up again.
  const checkIfEmailFlagged = async (emailToCheck: string): Promise<boolean> => {
    const { data, error } = await supabase.rpc('is_email_flagged', { check_email: emailToCheck });
    if (error) {
      console.error('Flagged-email check failed:', error);
      return false; // fail open rather than blocking legitimate users on an RPC hiccup
    }
    if (data === true) {
      setAuthError(
        'This email is flagged on the platform and can no longer be used to sign up or log in. ' +
        'Please contact the administrator at stanleykoduah111@gmail.com to have the flag removed.'
      );
      return true;
    }
    return false;
  };
  
    const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setAuthError(null);

    const isFlagged = await checkIfEmailFlagged(email);
    if (isFlagged) {
      setLoading(false);
      return;
    }

    if (authMode === 'signup') {
      if (password !== confirmPassword) {
        setAuthError('Passwords do not match.');
        setLoading(false);
        return;
      }
      
      const { error } = await supabase.auth.signUp({ email, password });
      if (error) {
        setAuthError(error.message);
      } else {
        setAuthMode(null);
        setShowEmailSent(true);
      }
    } else if (authMode === 'signin') {
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) {
        setAuthError(error.message);
      }
      // No onLoginSuccess() call here — App.tsx's onAuthStateChange
      // listener is the sole authority for flipping isAuthenticated,
      // since it also needs to check whether an MFA step-up challenge
      // is required before treating the session as fully authenticated.
      // Calling onLoginSuccess() directly here would race against (and
      // could bypass) that check.
    }
    setLoading(false);
  };

    const handleForgotPassword = async (e: React.MouseEvent) => {
    e.preventDefault();
    if (!email) {
      setAuthError('Please enter your email address first.');
      return;
    }
    setLoading(true);
    setAuthError(null);

    const isFlagged = await checkIfEmailFlagged(email);
    if (isFlagged) {
      setLoading(false);
      return;
    }
    
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}/`,
    });

    if (error) {
        setAuthError(error.message);
   } else {
      setShowResetSent(true);
    }
    setLoading(false);
  };

  const handleRecoveryDone = () => {
  setPassword('');
  setConfirmPassword('');
  setAuthError(null);
  setAuthMode('signin');
  onRecoveryDone?.();
  };

  useEffect(() => {
  const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ''));
  const errorCode = hashParams.get('error_code');
  if (!errorCode) return;

  window.history.replaceState(null, '', window.location.pathname);
  setTimeout(() => {
    setAuthMode('signin');
    setAuthError(
      errorCode === 'otp_expired'
        ? 'That reset link is invalid or has expired. Enter your email and use "Forgot password?" to get a new one.'
        : 'That link could not be verified. Please try again.'
    );
  }, 0);
}, []);

  return (
    <div className="font-sans bg-page text-ink overflow-x-clip">

      {/* Opening screen: brand navy in both themes */}
      <div id="home" data-theme="dark" className="bg-navy text-white">
        <header className="max-w-6xl mx-auto px-4 sm:px-6 py-4 relative z-40">
          <div className="flex items-center justify-between gap-3">
            <a href="#home" className="flex items-center gap-2.5 min-w-0">
              <BrandMark className="h-9 w-9 shrink-0" />
              <span className="font-display text-lg sm:text-xl font-extrabold tracking-tight whitespace-nowrap">Quadra Assets</span>
            </a>

            <nav className="hidden md:flex items-center gap-8">
              {NAV_LINKS.map(([href, label]) => (
                <a key={href} href={href} className="text-sm font-medium text-slate-200 hover:text-white transition-colors">{label}</a>
              ))}
            </nav>

            <div className="flex items-center gap-1.5 sm:gap-3 shrink-0">
              <button
                onClick={() => setIsDarkMode(!isDarkMode)}
                className="h-10 w-10 grid place-items-center rounded-xl text-slate-200 hover:bg-white/10 transition-colors cursor-pointer"
                aria-label={isDarkMode ? 'Switch to light theme' : 'Switch to dark theme'}
              >
                {isDarkMode ? (
                  <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} strokeLinecap="round"><circle cx="12" cy="12" r="4" /><path d="M12 2v2m0 16v2M2 12h2m16 0h2M4.9 4.9l1.4 1.4m11.4 11.4l1.4 1.4m0-14.2l-1.4 1.4M6.3 17.7l-1.4 1.4" /></svg>
                ) : (
                  <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M20.354 15.354A9 9 0 018.646 3.646 9.003 9.003 0 0012 21a9.003 9.003 0 008.354-5.646z" /></svg>
                )}
              </button>
              <button
                onClick={() => { setAuthMode('signin'); setShowPassword(false); setIsMobileMenuOpen(false); }}
                className="h-10 px-4 rounded-xl text-sm font-semibold whitespace-nowrap bg-white text-navy hover:bg-slate-200 transition-colors cursor-pointer"
              >
                Sign In
              </button>
              <button
                onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
                className="h-10 w-10 grid place-items-center rounded-xl text-slate-200 hover:bg-white/10 md:hidden transition-colors cursor-pointer"
                aria-label="Toggle menu"
                aria-expanded={isMobileMenuOpen}
              >
                <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d={isMobileMenuOpen ? 'M6 18L18 6M6 6l12 12' : 'M4 6h16M4 12h16M4 18h16'} /></svg>
              </button>
            </div>
          </div>

          {isMobileMenuOpen && (
            <nav className="md:hidden absolute inset-x-4 top-full p-2 rounded-2xl bg-navy-deep border border-line shadow-xl">
              {NAV_LINKS.map(([href, label]) => (
                <a key={href} href={href} onClick={() => setIsMobileMenuOpen(false)} className="block px-4 py-3 rounded-xl text-base font-medium hover:bg-white/10 transition-colors">{label}</a>
              ))}
            </nav>
          )}
        </header>

        <main className="max-w-6xl mx-auto px-4 sm:px-6 pt-8 pb-14 sm:pt-12 sm:pb-20 grid md:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] gap-10 lg:gap-16 items-center">
          <div>
            <h1 className="text-4xl sm:text-5xl lg:text-6xl font-extrabold tracking-tight leading-[1.05] text-balance">
              Assets acquired, futures secured.
            </h1>
            <p className="mt-6 text-base sm:text-lg text-slate-200 leading-relaxed max-w-lg">
              We invest in and grow portfolios that build tomorrow: anchored in African growth, and connecting Africa to the global economy.
            </p>
            <div className="mt-8 flex flex-col sm:flex-row md:flex-col lg:flex-row gap-3">
              <button
                onClick={() => { setAuthMode('signup'); setShowPassword(false); }}
                className="h-12 px-6 rounded-xl font-semibold bg-glow text-navy-deep hover:bg-white transition-colors cursor-pointer"
              >
                Create account
              </button>
              <button
                onClick={() => { setAuthMode('signin'); setShowPassword(false); }}
                className="h-12 px-6 rounded-xl font-semibold border border-white/35 hover:bg-white/10 transition-colors cursor-pointer"
              >
                Open your dashboard
              </button>
            </div>
          </div>
          <SectorRing className="w-full max-w-md md:max-w-none mx-auto" />
        </main>
      </div>

          {/* 3. POP-UP INTERACTIVE MODAL OVERLAY */}
          {authMode && (
            <div className="fixed inset-0 z-50 overflow-y-auto bg-black/70 backdrop-blur-md" onClick={() => setAuthMode(null)}>
              <div className="flex min-h-full items-center justify-center p-4">
              {/* Modal Card Layout Container */}
              <div className="w-full max-w-4xl rounded-3xl overflow-hidden shadow-2xl bg-surface text-ink border border-line flex flex-col md:flex-row relative" onClick={(e) => e.stopPropagation()}>
                {/* Close Button Top Right */}
                <button onClick={() => setAuthMode(null)} className="absolute top-4 right-4 z-50 p-2 rounded-full bg-raised text-soft hover:text-ink transition-colors cursor-pointer" aria-label="Close Modal">
                  <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}><path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" /></svg>
                </button>

                {/* LEFT SPLIT PANEL: Visual Identity Card */}
                <div className="w-full md:w-1/2 p-4 hidden sm:block">
                  <div className="w-full h-62.5 md:h-125 rounded-2xl overflow-hidden relative shadow-inner">
                    <img src={authMode === 'signin' ? '/auth-signin.webp' : '/auth-signup.webp'} alt="Corporate Presentation Visual" className="w-full h-full object-cover object-center"/>
                    <div className="absolute inset-0 bg-linear-to-t from-black/50 via-transparent to-transparent pointer-events-none" />
                  </div>
                </div>

                {/* RIGHT SPLIT PANEL: Interactive Authentication Input Form */}
                <div className="w-full md:w-1/2 p-6 md:p-10 flex flex-col justify-center overflow-y-auto">
                  <div className="text-center md:text-left">
                    <h2 className="text-2xl md:text-3xl font-bold tracking-tight">
                      {authMode === 'signin' ? 'Welcome back' : 'Create your account'}
                    </h2>
                    <p className="text-sm text-slate-400 mt-1">
                      {authMode === 'signin' ? 'Sign in to your account' : 'Sign up to get started'}
                    </p>
                  </div>

                  {/*Interactive Form Layout Panel */}
                  <form className="mt-8 space-y-5" onSubmit={handleAuthSubmit}>
                    {authError && (
                      <div className="p-3 text-xs bg-rose-500/10 border border-rose-500/20 text-rose-400 rounded-xl font-medium">
                        {authError}
                      </div>
                    )}

                    {/* Email Input Field (Changed from Username for Supabase compatibility) */}
                    <div className="space-y-1.5 text-left">
                      <label className="text-sm font-medium text-ink">Email Address</label>
                      <input 
                        type="email" 
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="Enter your email"
                        className="w-full px-4 py-3 border rounded-xl placeholder-slate-500 focus:outline-hidden focus:border-sky-500/80 transition-colors text-sm bg-raised border-line text-ink"
                      />
                    </div>

                    {/* Password Input Field */}
                    <div className="space-y-1.5 text-left">
                      <label className="text-sm font-medium text-ink">Password</label>
                      <div className="relative">
                        <input 
                          type={showPassword ? 'text' : 'password'} 
                          required
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          placeholder="Enter your password"
                          className="w-full px-4 py-3 pr-11 border rounded-xl placeholder-slate-500 focus:outline-hidden focus:border-sky-500/80 transition-colors text-sm bg-raised border-line text-ink"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword(!showPassword)}
                          className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-ink cursor-pointer"
                        >
                          {showPassword ? (
                            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 011.563-3.029m5.858.908a3 3 0 114.243 4.243M9.878 9.878l4.242 4.242M9.88 9.88l-3.29-3.29m7.532 7.532l3.29 3.29M3 3l18 18" /></svg>
                          ) : (
                            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" /><path strokeLinecap="round" strokeLinejoin="round" d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" /></svg>
                          )}
                        </button>
                      </div>

                      {authMode === 'signin' && (
                        <div className="text-right pt-1">
                          <button
                            type="button"
                            onClick={handleForgotPassword}
                            className="text-xs text-slate-400 hover:text-sky-400 underline transition-colors cursor-pointer"
                          >
                            Forgot password?
                          </button>
                        </div>
                      )}

                    </div>

                    {/* Confirm Password Input Field (Sign Up Only) */}
                    {authMode === 'signup' && (
                      <div className="space-y-1.5 text-left">
                        <label className="text-sm font-medium text-ink">Confirm Password</label>
                        <input 
                          type={showPassword ? 'text' : 'password'} 
                          required
                          value={confirmPassword}
                          onChange={(e) => setConfirmPassword(e.target.value)}
                          placeholder="Re-enter your password"
                          className="w-full px-4 py-3 border rounded-xl placeholder-slate-500 focus:outline-hidden focus:border-sky-500/80 transition-colors text-sm bg-raised border-line text-ink"
                        />
                      
                          

                      </div>
                    )}

                    {/* Submit Form CTA Button */}
                    <button 
                      type="submit"
                      disabled={loading}
                      className="w-full py-3 mt-4 bg-sky-500 hover:bg-sky-600 text-white font-semibold rounded-xl transition-colors cursor-pointer text-sm disabled:opacity-50"
                    >
                      {loading ? 'Processing...' : authMode === 'signin' ? 'Sign in' : 'Sign up'}
                    </button>
                  </form>


                  {/* Bottom Screen Redirection Links */}
                  <div className="mt-8 text-center text-xs text-slate-400">
                    {authMode === 'signin' ? (
                      <span>
                        Don't have an account?{' '}
                        <button 
                          onClick={() => { setAuthMode('signup'); setShowPassword(false); }} 
                          className="text-ink font-semibold underline hover:text-sky-400 cursor-pointer ml-1"
                        >
                          Sign up
                        </button>
                      </span>
                    ) : (
                      <span>
                        Already have an account?{' '}
                        <button 
                          onClick={() => { setAuthMode('signin'); setShowPassword(false); }} 
                          className="text-ink font-semibold underline hover:text-sky-400 cursor-pointer ml-1"
                        >
                          Sign in
                        </button>
                      </span>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>
          )}

          {/* Email Verification Sent Modal */}
          {showEmailSent && (
            <div
              className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-md"
              onClick={() => { setShowEmailSent(false); setAuthMode('signin'); }}
            >
              <div
                data-theme="dark" className="relative w-full max-w-md rounded-3xl overflow-hidden shadow-2xl bg-surface border border-slate-800 text-white p-8 flex flex-col items-center text-center"
                onClick={(e) => e.stopPropagation()}
              >
                {/* Close button */}
                <button
                  onClick={() => { setShowEmailSent(false); setAuthMode('signin'); }}
                  className="absolute top-4 right-4 p-2 rounded-full bg-slate-800/60 hover:bg-slate-700 text-slate-400 hover:text-white transition-colors cursor-pointer"
                >
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>

                {/* Animated envelope icon */}
                <div className="w-20 h-20 rounded-2xl bg-sky-500/10 border border-sky-500/20 flex items-center justify-center mb-6 relative">
                  <svg className="w-9 h-9 text-sky-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M21.75 6.75v10.5a2.25 2.25 0 01-2.25 2.25h-15a2.25 2.25 0 01-2.25-2.25V6.75m19.5 0A2.25 2.25 0 0019.5 4.5h-15a2.25 2.25 0 00-2.25 2.25m19.5 0v.243a2.25 2.25 0 01-1.07 1.916l-7.5 4.615a2.25 2.25 0 01-2.36 0L3.32 8.91a2.25 2.25 0 01-1.07-1.916V6.75" />
                  </svg>
                  {/* Pulse ring */}
                </div>

                {/* Heading */}
                <h2 className="text-2xl font-extrabold tracking-tight mb-2">Check your inbox</h2>
                <p className="text-slate-400 text-sm leading-relaxed max-w-xs mb-1">
                  We've sent a verification link to
                </p>
                <p className="text-sky-400 font-semibold text-sm mb-6 break-all">{email}</p>

                {/* Divider */}
                <div className="w-full border-t border-slate-800 mb-6" />

                {/* Steps */}
                <div className="w-full space-y-3 text-left mb-8">
                  {[
                    { step: '01', text: 'Open the email from Quadra Assets' },
                    { step: '02', text: 'Click the verification link inside' },
                    { step: '03', text: 'Return here and sign in to your account' },
                  ].map(({ step, text }) => (
                    <div key={step} className="flex items-center gap-3">
                      <span className="text-2xs font-black font-mono px-2 py-0.5 rounded-md bg-sky-500/10 text-sky-400 border border-sky-500/20 shrink-0">
                        {step}
                      </span>
                      <p className="text-xs text-slate-300">{text}</p>
                    </div>
                  ))}
                </div>

                {/* CTA */}
                <button
                  onClick={() => { setShowEmailSent(false); setAuthMode('signin'); }}
                  className="w-full py-3 rounded-xl bg-sky-500 hover:bg-sky-600 text-white font-semibold text-sm transition-colors cursor-pointer shadow-lg shadow-sky-500/20 active:scale-95"
                >
                  Go to Sign In
                </button>

                <p className="text-2xs text-slate-600 mt-4">
                  Didn't receive it? Check your spam folder or contact support.
                </p>
              </div>
            </div>
          )}

          {/* Password Reset Link Sent Modal */}
{showResetSent && (
  <div
    className="fixed inset-0 z-60 flex items-center justify-center p-4 bg-black/70 backdrop-blur-md"
    onClick={() => setShowResetSent(false)}
  >
    <div
      data-theme="dark" className="relative w-full max-w-md rounded-3xl overflow-hidden shadow-2xl bg-surface border border-slate-800 text-white p-8 flex flex-col items-center text-center animate-fade-in"
      onClick={(e) => e.stopPropagation()}
    >
      <button
        onClick={() => setShowResetSent(false)}
        className="absolute top-4 right-4 p-2 rounded-full bg-slate-800/60 hover:bg-slate-700 text-slate-400 hover:text-white transition-colors cursor-pointer"
        aria-label="Close"
      >
        <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
        </svg>
      </button>

      <div className="w-20 h-20 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center mb-6 relative">
        <svg className="w-9 h-9 text-emerald-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 5.25a3 3 0 013 3m3 0a6 6 0 01-7.029 5.912c-.563-.097-1.159.026-1.563.43L10.5 17.25H8.25v2.25H6v2.25H2.25v-2.818c0-.597.237-1.17.659-1.591l6.499-6.499c.404-.404.527-1 .43-1.563A6 6 0 1121.75 8.25z" />
        </svg>
      </div>

      <h2 className="text-2xl font-extrabold tracking-tight mb-2">Reset link sent</h2>
      <p className="text-slate-400 text-sm leading-relaxed max-w-xs mb-1">
        We've sent a password reset link to
      </p>
      <p className="text-emerald-400 font-semibold text-sm mb-6 break-all">{email}</p>

      <div className="w-full border-t border-slate-800 mb-6" />

      <div className="w-full space-y-3 text-left mb-8">
        {[
          { step: '01', text: 'Open the email from Quadra Assets' },
          { step: '02', text: 'Click the reset link inside' },
          { step: '03', text: 'Choose a new secure password' },
        ].map(({ step, text }) => (
          <div key={step} className="flex items-center gap-3">
            <span className="text-2xs font-black font-mono px-2 py-0.5 rounded-md bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 shrink-0">
              {step}
            </span>
            <p className="text-xs text-slate-300">{text}</p>
          </div>
        ))}
      </div>

      <button
        onClick={() => setShowResetSent(false)}
        className="w-full py-3 rounded-xl bg-sky-500 hover:bg-sky-600 text-white font-semibold text-sm transition-colors cursor-pointer shadow-lg shadow-sky-500/20 active:scale-95"
      >
        Got it
      </button>

      <p className="text-2xs text-slate-600 mt-4">
        Didn't receive it? Check your spam folder.
      </p>
    </div>
  </div>
)}

{isRecovering && <ResetPasswordModal onDone={handleRecoveryDone} />}

          {/* Floating Back To Home View Action Trigger Button */}
          {showScrollTop && (
            <button
              onClick={scrollToTop}
              className={`fixed bottom-6 right-6 z-50 p-3 rounded-full border shadow-2xl transition-all duration-300 transform scale-100 hover:scale-110 active:scale-95 cursor-pointer flex items-center justify-center ${
                isDarkMode 
                  ? 'bg-slate-900/80 border-slate-800 text-sky-400 hover:bg-slate-800 shadow-sky-500/10' 
                  : 'bg-white/90 border-slate-200 text-slate-700 hover:bg-slate-100 shadow-slate-900/10'
              }`}
              aria-label="Scroll back to Home"
            >
              {/* Chevron Up SVG Icon */}
              <svg 
                className="w-5 h-5" 
                fill="none" 
                viewBox="0 0 24 24" 
                stroke="currentColor" 
                strokeWidth={2.5}
              >
                <path 
                  strokeLinecap="round" 
                  strokeLinejoin="round" 
                  d="M5 10l7-7m0 0l7 7m-7-7v18" 
                />
              </svg>
            </button>
          )}

          <ServicesSection />
          <TeamSection />
          <AboutUsSection />

      <footer data-theme="dark" className="bg-navy-deep text-white">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-12 flex flex-col sm:flex-row sm:items-center justify-between gap-8">
          <div className="flex items-center gap-3">
            <BrandMark className="h-11 w-11 shrink-0" />
            <div>
              <p className="font-display font-extrabold text-lg">Quadra Assets</p>
              <p className="text-sm text-slate-300">Assets acquired, futures secured.</p>
            </div>
          </div>
          <nav className="flex flex-wrap gap-x-8 gap-y-3">
            {NAV_LINKS.map(([href, label]) => (
              <a key={href} href={href} className="text-sm text-slate-200 hover:text-white transition-colors">{label}</a>
            ))}
          </nav>
        </div>
      </footer>
    </div>
  );
}
