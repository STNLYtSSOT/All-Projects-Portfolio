import { useState, useEffect } from 'react';
import ServicesSection from '../components/ServicesSection';
import ResetPasswordModal from '../components/ResetPasswordModal';
//import TestimonialsSection from '../components/TestimonialsSection';
import TeamSection from '../components/TeamSection';
import AboutUsSection from '../components/AboutUsSection';
import { supabase } from '../supabaseClient';
import { markActive } from '../lib/idleSession';
import { MIN_PASSWORD_LENGTH, findPasswordProblem } from '../lib/password';
import SignInInstall from '../components/SignInInstall';
import InviteCodeForm from '../components/InviteCodeForm';
import HumanCheck from '../components/HumanCheck';
import { INITIAL_HUMAN_CHECK, describeAuthError, type HumanCheckState } from '../lib/humanCheck';
import GridBackground from '../components/GridBackground';
import { getStoredTheme, setStoredTheme } from '../lib/theme';


// 'invite' asks for the invitation code; a valid one leads to 'signup'.
type AuthMode = 'signin' | 'invite' | 'signup' | null;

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
  const [authMode, setAuthMode] = useState<AuthMode>(() =>
    // Invitation emails link to /?signup.
    new URLSearchParams(window.location.search).has('signup') ? 'invite' : null);
  const [showPassword, setShowPassword] = useState(false);
  const [showScrollTop, setShowScrollTop] = useState(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);

  const [inviteCode, setInviteCode] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [humanCheck, setHumanCheck] = useState<HumanCheckState>(INITIAL_HUMAN_CHECK);
  const [humanCheckRound, setHumanCheckRound] = useState(0);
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
      
      const problem = await findPasswordProblem(password);
      if (problem) {
        setAuthError(problem);
        setLoading(false);
        return;
      }

      markActive();
      const { error } = await supabase.auth.signUp({
        email,
        password,
        // The database checks the code again before it creates the account.
        options: { captchaToken: humanCheck.token, data: { invite_code: inviteCode } },
      });
      setHumanCheckRound((round) => round + 1);
      if (error) {
        setAuthError(describeAuthError(error));
      } else {
        setAuthMode(null);
        setShowEmailSent(true);
      }
    } else if (authMode === 'signin') {
      markActive();
      const { error } = await supabase.auth.signInWithPassword({ email, password, options: { captchaToken: humanCheck.token } });
      setHumanCheckRound((round) => round + 1);
      if (error) {
        setAuthError(describeAuthError(error));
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
      captchaToken: humanCheck.token,
    });
    setHumanCheckRound((round) => round + 1);

    if (error) {
        setAuthError(describeAuthError(error));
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
      <GridBackground isDarkMode={isDarkMode} paused={Boolean(authMode) || showEmailSent || showResetSent || Boolean(isRecovering)}>
      <div className={`font-sans relative overflow-x-hidden w-full ${isDarkMode ? 'text-white' : 'text-slate-900'}`}>

      {/* 1. Header Navigation Bar */}
<header className="w-full max-w-5xl mx-auto px-4 pt-4 sm:pt-6 relative z-40">
  <div className="relative">
    {/* Top bar */}
    <div className={`flex items-center justify-between gap-2 rounded-2xl sm:rounded-full px-3 sm:px-6 py-2.5 sm:py-3 border backdrop-blur-md ${isDarkMode ? 'bg-slate-950/60 border-slate-800' : 'bg-white/60 border-slate-200'}`}>

      {/* Logo */}
      <div className="flex items-center gap-2 sm:gap-3 min-w-0">
        <img
          src="logo.svg"
          alt="Quadra Assets Logo"
          className="h-8 w-8 sm:h-9 sm:w-9 object-contain aspect-square shrink-0 mix-blend-screen brightness-125"
          loading="eager"
        />
        <span className="text-base sm:text-xl font-bold tracking-tight whitespace-nowrap bg-linear-to-r from-sky-400 to-indigo-500 bg-clip-text text-transparent">
          Quadra Assets
        </span>
      </div>

      {/* Center Navigation Links (desktop) */}
      <nav className="hidden lg:flex items-center gap-5 xl:gap-6">
        {[
          ['#home', 'Home'],
          ['#services', 'Services'],
          ['#team', 'Team'],
          ['#about', 'About Us'],
        ].map(([href, label]) => (
          <a
            key={href}
            href={href}
            className={`text-sm font-medium transition-colors ${isDarkMode ? 'text-slate-300 hover:text-white' : 'text-slate-600 hover:text-slate-900'}`}
          >
            {label}
          </a>
        ))}
      </nav>

      {/* Right actions */}
      <div className="flex items-center gap-1.5 sm:gap-4 shrink-0">
        <button
          onClick={() => setIsDarkMode(!isDarkMode)}
          className={`p-2 rounded-full border transition-colors cursor-pointer ${isDarkMode ? 'border-slate-800 hover:bg-slate-900 text-slate-300' : 'border-slate-200 hover:bg-slate-100 text-slate-600'}`}
          aria-label="Toggle Theme"
        >
          {isDarkMode ? (
            <svg className="w-4 h-4 sm:w-5 sm:h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M12 3v1m0 16v1m9-9h-1M4 12H3m15.364-6.364l-.707.707M6.343 17.657l-.707.707m12.728 0l-.707-.707M6.343 6.343l-.707-.707m2.828 9.9a5 5 0 117.072 0l-7.072 0z" /></svg>
          ) : (
            <svg className="w-4 h-4 sm:w-5 sm:h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M20.354 15.354A9 9 0 018.646 3.646 9.003 9.003 0 0012 21a9.003 9.003 0 008.354-5.646z" /></svg>
          )}
        </button>

        <button
          onClick={() => { setAuthMode('signin'); setShowPassword(false); setIsMobileMenuOpen(false); }}
          className="whitespace-nowrap text-xs sm:text-sm font-semibold px-3 sm:px-4 py-2 rounded-xl transition-all duration-200 bg-linear-to-r from-sky-500 to-indigo-600 hover:from-sky-600 hover:to-indigo-700 text-white shadow-md shadow-sky-500/10 cursor-pointer active:scale-95"
        >
          Sign In
        </button>

        {/* Mobile menu toggle */}
        <button
          onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
          className={`p-2 rounded-xl border lg:hidden transition-colors cursor-pointer ${isDarkMode ? 'border-slate-800 text-slate-300 hover:bg-slate-900' : 'border-slate-200 text-slate-600 hover:bg-slate-100'}`}
          aria-label="Toggle Mobile Menu"
          aria-expanded={isMobileMenuOpen}
        >
          {isMobileMenuOpen ? (
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" /></svg>
          ) : (
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M4 6h16M4 12h16M4 18h16" /></svg>
          )}
        </button>
      </div>
    </div>

    {/* Mobile dropdown: outside the flex row, floats under the bar */}
    {isMobileMenuOpen && (
      <div className={`lg:hidden absolute left-0 right-0 top-full mt-2 flex flex-col gap-1 p-2 rounded-2xl border backdrop-blur-md shadow-xl ${isDarkMode ? 'bg-slate-950/95 border-slate-800 text-slate-300' : 'bg-white/95 border-slate-200 text-slate-600'}`}>
        {[
          ['#home', 'Home'],
          ['#services', 'Services'],
          ['#team', 'Team'],
          ['#about', 'About Us'],
        ].map(([href, label]) => (
          <a
            key={href}
            href={href}
            onClick={() => setIsMobileMenuOpen(false)}
            className="text-sm font-medium px-4 py-3 rounded-xl hover:bg-sky-500/10 hover:text-sky-400 transition-colors"
          >
            {label}
          </a>
        ))}
    </div>
    )}
  </div>
</header>

      {/* 2. Hero Section Content */}
      <main className="max-w-7xl mx-auto px-4 pt-12 sm:pt-20 pb-16 relative z-10">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          
          {/* 1. New Left Floating Review (Stacked higher, clear of Navbar) */}
          <div className="hidden xl:block absolute top-10 -left-15 transform rotate-3 transition-transform hover:rotate-0 duration-300 z-10">
            <div className={`p-4 rounded-xl max-w-60 border shadow-xl backdrop-blur-xs ${isDarkMode ? 'bg-slate-950/80 border-slate-800' : 'bg-white border-slate-200'}`}>
              <div className="flex text-amber-400 mb-2 text-xs">★★★★★</div>
              <p className={`text-[10px] italic leading-relaxed mb-3 ${isDarkMode ? 'text-slate-300' : 'text-slate-600'}`}>
                "Our agricultural valuation interface is highly intuitive. We at Quadra transform seasonal harvest capital frameworks."
              </p>
              <div className="flex items-center gap-2">
                <img 
                    src="pic-amo.jpeg" 
                    alt="Profile" 
                    className="w-8 h-8 rounded-full object-cover bg-slate-700" 
                />
                <div>
                  <h4 className="text-[10px] font-bold">Amo Kofi Manu Asare</h4>
                  <p className="text-[8px] text-slate-500">Business And Ground Operations Lead</p>
                </div>
              </div>
            </div>
          </div>

          {/* 2. New Right Floating Review (Stacked higher, clear of Navbar) */}
          <div className="hidden xl:block absolute top-5 -right-15 transform -rotate-3 transition-transform hover:rotate-0 duration-300 z-10">
            <div className={`p-4 rounded-xl max-w-60 border shadow-xl backdrop-blur-xs ${isDarkMode ? 'bg-slate-950/80 border-slate-800' : 'bg-white border-slate-200'}`}>
              <div className="flex text-amber-400 mb-2 text-xs">★★★★★</div>
              <p className={`text-[10px] italic leading-relaxed mb-3 ${isDarkMode ? 'text-slate-300' : 'text-slate-600'}`}>
                " We are highly driven to possess the best mineral asset to help grow generational wealth with our mineral reserves
              </p>
              <div className="flex items-center gap-2">
                <img 
                    src="pic-festus.jpeg" 
                    alt="Profile" 
                    className="w-8 h-8 rounded-full object-cover bg-slate-700" 
                />
                <div>
                  <h4 className="text-[10px] font-bold">Festus Asaaya</h4>
                  <p className="text-[8px] text-slate-500">Director of Mineral Asset Strategy</p>
                </div>
              </div>
            </div>
          </div>

          

          {/* Floating Left Testimonial Card */}
          <div className="hidden lg:block lg:col-span-3 justify-self-end transform -rotate-3 transition-transform hover:rotate-0 duration-300">
            <div className={`p-5 rounded-2xl max-w-xs border shadow-xl backdrop-blur-xs ${isDarkMode ? 'bg-slate-950/80 border-slate-800' : 'bg-white border-slate-200'}`}>
              <div className="flex text-amber-400 mb-3 text-sm">★★★★★</div>
              <p className={`text-xs italic leading-relaxed mb-4 ${isDarkMode ? 'text-slate-300' : 'text-slate-600'}`}>
                " As a corporate entity we use real-world resources to completely unify our physical commodity and stock portfolios."
              </p>
              <div className="flex items-center gap-3">
                <img 
                    src="pic-john.jpeg" 
                    alt="Profile" 
                    className="w-8 h-8 rounded-full object-cover bg-slate-700" 
                />
                <div>
                  <h4 className="text-xs font-bold">John Acquah Newman</h4>
                  <p className="text-[10px] text-slate-400">Chief of Global Equities</p>
                </div>
              </div>
            </div>
          </div>

          {/* Central Marketing Core Layout */}
          <div className="col-span-1 lg:col-span-6 text-center px-2">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full border border-sky-500/20 bg-sky-500/5 text-[11px] sm:text-xs text-sky-400 font-medium mb-6">
              <span className="w-1.5 h-1.5 rounded-full bg-sky-400 animate-pulse" />
              Advanced Wealth Portfolio Platform
            </div>

            <h1 className="text-3xl sm:text-5xl lg:text-6xl font-extrabold tracking-tight leading-tight sm:leading-none">
              We are Quadra Assets. Assets Acquired. <span className="bg-linear-to-r from-sky-400 to-cyan-400 bg-clip-text text-transparent">Future Secured</span> We are innovators of the future.
            </h1>

            <p className={`mt-4 sm:mt-6 text-sm sm:text-base md:text-lg max-w-xl mx-auto leading-relaxed ${isDarkMode ? 'text-slate-400' : 'text-slate-600'}`}>
              We help invest and grow portfolios that build tomorrow, Navigating global financial horizons, anchored in African growth and also expanding the horizons of Africa by connecting it to the global economy. </p>

            {/* Core Action Call To Actions */}
            <div className="mt-8 flex flex-col sm:flex-row justify-center items-center gap-3 sm:gap-4 max-w-sm sm:max-w-none mx-auto">
              <button 
                onClick={() => { setAuthMode('signin'); setShowPassword(false); }}
                className="w-full sm:w-auto flex items-center justify-center gap-2 px-6 py-3 rounded-full font-medium bg-sky-500 hover:bg-sky-600 text-white shadow-lg shadow-sky-500/20 transition-all hover:scale-[1.01] active:scale-95 cursor-pointer text-sm sm:text-base"
              >
                Explore Dashboard
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}><path strokeLinecap="round" strokeLinejoin="round" d="M14 5l7 7m0 0l-7 7m7-7H3" /></svg>
              </button>
            </div>

            
          </div>

          {/* Floating Right Testimonial Card */}
          <div className="hidden lg:block lg:col-span-3 justify-self-start transform rotate-3 transition-transform hover:rotate-0 duration-300">
            <div className={`p-5 rounded-2xl max-w-xs border shadow-xl backdrop-blur-xs ${isDarkMode ? 'bg-slate-950/80 border-slate-800' : 'bg-white border-slate-200'}`}>
              <div className="flex text-amber-400 mb-3 text-sm">★★★★★</div>
              <p className={`text-xs italic leading-relaxed mb-4 ${isDarkMode ? 'text-slate-300' : 'text-slate-600'}`}>
                "The Global Market and Africa as a whole have an intelligent framework that is very perceptive. Our team completely synchronized our global stock equity yields."</p>
              <div className="flex items-center gap-3">
                <img 
                    src="pic-godwin.jpg" 
                    alt="Profile" 
                    className="w-8 h-8 rounded-full object-cover bg-slate-700" 
                />
                <div>
                  <h4 className="text-xs font-bold">Ankomah Godwin Kwaku</h4>
                  <p className="text-[10px] text-slate-400">Principal of Capital Market Optimization</p>
                </div>
              </div>
            </div>
          </div>

        </div>

        {/* Inline Mobile/Tablet Alternative Testimonials Section */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-16 lg:hidden max-w-2xl mx-auto">
          <div className={`p-4 rounded-xl border ${isDarkMode ? 'bg-slate-950/40 border-slate-800' : 'bg-white border-slate-200'}`}>
            <p className={`text-sm leading-relaxed ${isDarkMode ? 'text-slate-200' : 'text-slate-600'}`}>
              "The Global Market and Africa as a whole have an intelligent framework that is very perceptive. Our team completely synchronized our global stock equity yields."</p>
            <p className="mt-4 text-xs font-semibold text-slate-400">- Ankomah Godwin Kwaku</p>
          </div>
          <div className={`p-4 rounded-xl border ${isDarkMode ? 'bg-slate-950/40 border-slate-800' : 'bg-white border-slate-200'}`}>
            <p className={`text-sm leading-relaxed ${isDarkMode ? 'text-slate-200' : 'text-slate-600'}`}>
              "Our agricultural valuation interface is highly intuitive. We at Quadra transform seasonal harvest capital frameworks."
            </p>
            <p className="mt-4 text-xs font-semibold text-slate-400">- Amo Kofi Manu Asare</p>
          </div>
        </div>
        
</main>
          

          {/* 3. POP-UP INTERACTIVE MODAL OVERLAY */}
          {authMode && (
            <div className="fixed inset-0 z-50 overflow-y-auto bg-black/70 backdrop-blur-md" onClick={() => setAuthMode(null)}>
              <div className="flex min-h-full items-center justify-center p-4">
              {/* Modal Card Layout Container */}
              <div className="w-full max-w-4xl rounded-3xl overflow-hidden shadow-2xl bg-[#0B0F19] text-white border border-slate-800 flex flex-col md:flex-row relative" onClick={(e) => e.stopPropagation()}>
                {/* Close Button Top Right */}
                <button onClick={() => setAuthMode(null)} className="absolute top-4 right-4 z-50 p-2 rounded-full bg-black/40 hover:bg-black/70 text-slate-400 hover:text-white transition-colors cursor-pointer" aria-label="Close Modal">
                  <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}><path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" /></svg>
                </button>

                {/* LEFT SPLIT PANEL: Visual Identity Card */}
                <div className="w-full md:w-1/2 p-4 hidden sm:block">
                  <div className="w-full h-62.5 md:h-125 rounded-2xl overflow-hidden relative shadow-inner">
                    <img src={authMode === 'signin' ? '/auth-signin.png' : '/auth-signup.png'} alt="Corporate Presentation Visual" className="w-full h-full object-cover object-center"/>
                    <div className="absolute inset-0 bg-linear-to-t from-black/50 via-transparent to-transparent pointer-events-none" />
                  </div>
                </div>

                {/* RIGHT SPLIT PANEL: Interactive Authentication Input Form */}
                <div className="w-full md:w-1/2 p-6 md:p-10 flex flex-col justify-center overflow-y-auto">
                  <div className="text-center md:text-left">
                    <h2 className="px-8 md:px-0 text-xl sm:text-2xl md:text-3xl font-bold tracking-tight">
                      {authMode === 'signin' ? 'Welcome back' : authMode === 'invite' ? 'Enter invitation code' : 'Create your account'}
                    </h2>
                    <p className="text-sm text-slate-400 mt-1">
                      {authMode === 'signin' ? 'Sign in to your account' : authMode === 'invite' ? 'The code is in your invitation email' : 'Your code is accepted. Now choose a password.'}
                    </p>
                  </div>

                  {/*Interactive Form Layout Panel */}
                  {authMode === 'invite' ? (
                    <InviteCodeForm
                      isDarkMode={isDarkMode}
                      onAccepted={(code, invitedEmail) => {
                        setInviteCode(code);
                        setEmail(invitedEmail);
                        setPassword('');
                        setConfirmPassword('');
                        setAuthError(null);
                        setAuthMode('signup');
                      }}
                    />
                  ) : (
                  <form className="mt-8 space-y-5" onSubmit={handleAuthSubmit}>
                    {authError && (
                      <div className="p-3 text-xs bg-rose-500/10 border border-rose-500/20 text-rose-400 rounded-xl font-medium">
                        {authError}
                      </div>
                    )}

                    {/* Email Input Field (Changed from Username for Supabase compatibility) */}
                    <div className="space-y-1.5 text-left">
                      <label className="text-sm font-medium text-slate-300">Email Address</label>
                      <input 
                        type="email" 
                        required
                        readOnly={authMode === 'signup'}
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="Enter your email"
                        className={`w-full read-only:opacity-70 px-4 py-3 border rounded-xl placeholder-slate-500 focus:outline-hidden focus:border-sky-500/80 transition-colors text-sm ${isDarkMode ? 'bg-[#161C2A] border-slate-800 text-white' : 'bg-slate-50 border-slate-200 text-slate-900'}`}
                      />
                    </div>

                    {/* Password Input Field */}
                    <div className="space-y-1.5 text-left">
                      <label className="text-sm font-medium text-slate-300">Password</label>
                      <div className="relative">
                        <input 
                          type={showPassword ? 'text' : 'password'} 
                          required
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          placeholder={authMode === 'signup' ? `At least ${MIN_PASSWORD_LENGTH} characters` : 'Enter your password'}
                          className={`w-full px-4 py-3 pr-11 border rounded-xl placeholder-slate-500 focus:outline-hidden focus:border-sky-500/80 transition-colors text-sm ${isDarkMode ? 'bg-[#161C2A] border-slate-800 text-white' : 'bg-slate-50 border-slate-200 text-slate-900'}`}
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword(!showPassword)}
                          className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer"
                        >
                          {showPassword ? (
                            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 011.563-3.029m5.858.908a3 3 0 114.243 4.243M9.878 9.878l4.242 4.242M9.88 9.88l-3.29-3.29m7.532 7.532l3.29 3.29M3 3l18 18" /></svg>
                          ) : (
                            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" /><path strokeLinecap="round" strokeLinejoin="round" d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" /></svg>
                          )}
                        </button>
                      </div>

                      {/* PASTE THE RECOVERY LINK HERE: */}
                      {authMode === 'signin' && (
                        <div className="text-right pt-1">
                          <button
                            type="button"
                            onClick={handleForgotPassword}
                            disabled={loading || humanCheck.status === 'waiting'}
                            className="text-xs text-slate-400 hover:text-sky-400 underline transition-colors cursor-pointer disabled:opacity-50"
                          >
                            Forgot password?
                          </button>
                        </div>
                      )}

                    </div>

                    {/* Confirm Password Input Field (Sign Up Only) */}
                    {authMode === 'signup' && (
                      <div className="space-y-1.5 text-left">
                        <label className="text-sm font-medium text-slate-300">Confirm Password</label>
                        <input 
                          type={showPassword ? 'text' : 'password'} 
                          required
                          value={confirmPassword}
                          onChange={(e) => setConfirmPassword(e.target.value)}
                          placeholder="Re-enter your password"
                          className={`w-full px-4 py-3 border rounded-xl placeholder-slate-500 focus:outline-hidden focus:border-sky-500/80 transition-colors text-sm ${isDarkMode ? 'bg-[#161C2A] border-slate-800 text-white' : 'bg-slate-50 border-slate-200 text-slate-900'}`}
                        />
                      
                          

                      </div>
                    )}

                    <HumanCheck key={humanCheckRound} isDarkMode onChange={setHumanCheck} />

                    {/* Submit Form CTA Button */}
                    <button 
                      type="submit"
                      disabled={loading || humanCheck.status === 'waiting'}
                      className="w-full py-3 mt-4 bg-white text-black font-semibold rounded-xl hover:bg-slate-100 transition-colors cursor-pointer text-sm tracking-wide shadow-md shadow-black/20 transform active:scale-95 disabled:opacity-50"
                    >
                      {loading ? 'Processing...' : humanCheck.status === 'waiting' ? 'Confirm you are human above' : authMode === 'signin' ? 'Sign in' : 'Sign up'}
                    </button>
                  </form>
                  )}


                  {/* Bottom Screen Redirection Links */}
                  <div className="mt-8 text-center text-xs text-slate-400">
                    {authMode === 'signin' ? (
                      <span>
                        Have an invitation?{' '}
                        <button 
                          onClick={() => { setAuthMode('invite'); setShowPassword(false); setAuthError(null); }} 
                          className="text-white font-semibold underline hover:text-sky-400 cursor-pointer ml-1"
                        >
                          Enter invitation code
                        </button>
                      </span>
                    ) : (
                      <span>
                        Already have an account?{' '}
                        <button 
                          onClick={() => { setAuthMode('signin'); setShowPassword(false); setAuthError(null); }} 
                          className="text-white font-semibold underline hover:text-sky-400 cursor-pointer ml-1"
                        >
                          Sign in
                        </button>
                      </span>
                    )}
                  </div>

                  <SignInInstall />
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
                className="relative w-full max-w-md rounded-3xl overflow-hidden shadow-2xl bg-[#0B0F19] border border-slate-800 text-white p-8 flex flex-col items-center text-center"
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
                  <span className="absolute inset-0 rounded-2xl border border-sky-400/30 animate-ping opacity-40" />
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
                      <span className="text-[10px] font-black font-mono px-2 py-0.5 rounded-md bg-sky-500/10 text-sky-400 border border-sky-500/20 shrink-0">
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

                <p className="text-[11px] text-slate-600 mt-4">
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
      className="relative w-full max-w-md rounded-3xl overflow-hidden shadow-2xl bg-[#0B0F19] border border-slate-800 text-white p-8 flex flex-col items-center text-center animate-fade-in"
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
        <span className="absolute inset-0 rounded-2xl border border-emerald-400/30 animate-ping opacity-40" />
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
            <span className="text-[10px] font-black font-mono px-2 py-0.5 rounded-md bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 shrink-0">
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

      <p className="text-[11px] text-slate-600 mt-4">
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
                className="w-5 h-5 animate-pulse" 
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

          <ServicesSection isDarkMode={isDarkMode} />
          {/* <TestimonialsSection isDarkMode={isDarkMode} /> */}
          <TeamSection isDarkMode={isDarkMode} />
          <AboutUsSection isDarkMode={isDarkMode} />
        </div>
      </GridBackground>
    );
  }

