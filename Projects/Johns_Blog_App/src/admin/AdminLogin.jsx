import { useState, useEffect } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { supabase } from '../lib/supabase';
import { getSessionClaims } from '../lib/jwtClaims';
import AnimatedBrand from '../components/AnimatedBrand';

function EyeToggle({ show, onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={show ? 'Hide password' : 'Show password'}
      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 transition-colors"
    >
      {show ? (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M17.94 17.94A10.94 10.94 0 0 1 12 20c-6 0-10-6-10-8a13.5 13.5 0 0 1 3.06-4.06M9.9 4.24A10.94 10.94 0 0 1 12 4c6 0 10 6 10 8a13.5 13.5 0 0 1-1.67 2.68M14.12 14.12a3 3 0 1 1-4.24-4.24" />
          <line x1="1" y1="1" x2="23" y2="23" />
        </svg>
      ) : (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M2 12s4-8 10-8 10 8 10 8-4 8-10 8-10-8-10-8Z" />
          <circle cx="12" cy="12" r="3" />
        </svg>
      )}
    </button>
  );
}

function LoginFields({ step, email, setEmail, password, setPassword, showPassword, setShowPassword, otpCode, setOtpCode }) {
  if (step === 'otp') {
    return (
      <div>
        <label className="block text-xs font-bold text-slate-700 mb-1.5 uppercase tracking-wide">6-digit code</label>
        <input
          type="text"
          inputMode="numeric"
          value={otpCode}
          onChange={(e) => setOtpCode(e.target.value)}
          className="w-full px-4 py-3 bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#EAF528] focus:border-slate-900 tracking-[0.3em] text-center text-xl"
          required
          autoFocus
        />
      </div>
    );
  }

  return (
    <>
      <div>
        <label className="block text-xs font-bold text-slate-700 mb-1.5 uppercase tracking-wide">Email</label>
        <input
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className="w-full px-4 py-3 bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#EAF528] focus:border-slate-900 transition-colors"
          required
        />
      </div>
      <div>
        <label className="block text-xs font-bold text-slate-700 mb-1.5 uppercase tracking-wide">Password</label>
        <div className="relative">
          <input
            type={showPassword ? 'text' : 'password'}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="w-full px-4 py-3 pr-11 bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#EAF528] focus:border-slate-900 transition-colors"
            required
          />
          <EyeToggle show={showPassword} onClick={() => setShowPassword(s => !s)} />
        </div>
      </div>
    </>
  );
}

export default function AdminLogin() {
  const navigate = useNavigate();
  const [step, setStep] = useState('password'); // 'password' | 'otp'
  const [checkingSession, setCheckingSession] = useState(true);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [otpCode, setOtpCode] = useState('');
  const [error, setError] = useState(null);
  const [info, setInfo] = useState(null);
  const [loading, setLoading] = useState(false);
  const [resending, setResending] = useState(false);
  const [mobileFormOpen, setMobileFormOpen] = useState(false);

  // Forgot password
  const [forgotOpen, setForgotOpen] = useState(false);
  const [resetEmail, setResetEmail] = useState('');
  const [resetSending, setResetSending] = useState(false);
  const [resetSent, setResetSent] = useState(false);
  const [resetError, setResetError] = useState(null);

  useEffect(() => {
    async function checkExisting() {
      const { data: { session } } = await supabase.auth.getSession();
      if (session) {
        const claims = getSessionClaims(session);
        if (claims.otp_verified) {
          navigate('/admin');
          return;
        }
        setStep('otp');
      }
      setCheckingSession(false);
    }
    checkExisting();
  }, [navigate]);

  async function sendOtp() {
    const { error } = await supabase.functions.invoke('send-admin-otp');
    if (error) {
      setError('Could not send the code. Please try again.');
      return false;
    }
    return true;
  }

  async function handlePasswordSubmit(e) {
    e.preventDefault();
    setLoading(true);
    setError(null);

    const { error: signInError } = await supabase.auth.signInWithPassword({ email, password });
    if (signInError) {
      setError(signInError.message);
      setLoading(false);
      return;
    }

    const sent = await sendOtp();
    setLoading(false);
    if (sent) {
      setInfo('Code sent — check your email.');
      setStep('otp');
    }
  }

  async function handleOtpSubmit(e) {
    e.preventDefault();
    setLoading(true);
    setError(null);

    const { data, error: fnError } = await supabase.functions.invoke('verify-admin-otp', {
      body: { code: otpCode },
    });

    if (fnError || data?.error) {
      setError(data?.error || 'Could not verify that code. Please try again.');
      setLoading(false);
      return;
    }

    await supabase.auth.refreshSession();
    navigate('/admin');
  }

  async function handleResend() {
    setResending(true);
    setError(null);
    const sent = await sendOtp();
    setResending(false);
    if (sent) setInfo('New code sent.');
  }

  async function handleStartOver() {
    await supabase.auth.signOut();
    setStep('password');
    setEmail('');
    setPassword('');
    setOtpCode('');
    setError(null);
    setInfo(null);
  }

  function closeForgotModal() {
    setForgotOpen(false);
    setResetSent(false);
    setResetError(null);
  }

  async function handleSendReset(e) {
    e.preventDefault();
    setResetSending(true);
    setResetError(null);

    const { error } = await supabase.auth.resetPasswordForEmail(resetEmail, {
      redirectTo: `${window.location.origin}/admin/reset-password`,
    });

    setResetSending(false);
    if (error) {
      setResetError(error.message);
    } else {
      setResetSent(true);
    }
  }

  const handleSubmit = step === 'password' ? handlePasswordSubmit : handleOtpSubmit;

  if (checkingSession) {
    return <div className="min-h-screen flex items-center justify-center bg-[#f6fafe] font-bold text-black">Loading…</div>;
  }

  const heroTitle = step === 'otp' ? (<>One more<br />step.</>) : (<>The workspace<br />behind the<br />words.</>);
  const heroBody = step === 'otp'
    ? 'Enter the code we just emailed you.'
    : 'Where the articles, the newsletter, and the narrative get shaped.';
  const formTitle = step === 'otp' ? 'Enter your code' : 'Sign in';
  const formSubtitle = step === 'otp'
    ? "We've emailed a 6-digit code — it expires in 10 minutes."
    : 'Access the workspace to manage the blog.';
  const submitLabel = loading ? 'Please wait…' : step === 'otp' ? 'Verify' : 'Sign in';

  return (
    <>
      {/* ============ DESKTOP (lg+): split panel ============ */}
      <div className="hidden lg:grid min-h-screen w-full grid-cols-2 bg-white">
        <div
          className="flex flex-col justify-between p-12 xl:p-16 bg-top bg-no-repeat"
          style={{ backgroundImage: "url('/Footer.png')", backgroundSize: '100% auto', backgroundColor: '#FFF546' }}
        >
          <Link to="/">
            <AnimatedBrand symbolClassName="w-6 h-6" textClassName="text-lg font-black text-slate-900 tracking-tight" />
          </Link>

          <div>
            <h1 className="text-5xl xl:text-6xl font-black tracking-tighter text-slate-900 leading-[1.05] mb-6">
              {heroTitle}
            </h1>
            <p className="text-slate-800 font-medium text-lg max-w-sm border-l-[3px] border-slate-900 pl-4">
              {heroBody}
            </p>
          </div>

          <p className="text-xs text-slate-700/70 font-medium uppercase tracking-widest">
            Private workspace
          </p>
        </div>

        <div className="flex items-center justify-center p-8 sm:p-12">
          <div className="w-full max-w-sm">
            <h2 className="text-2xl font-black text-slate-900 tracking-tight mb-1">{formTitle}</h2>
            <p className="text-slate-500 text-sm font-medium mb-8">{formSubtitle}</p>

            {error && (
              <div className="mb-6 p-3 bg-red-50 border border-red-300 text-red-700 text-sm font-bold rounded-md">
                {error}
              </div>
            )}
            {info && !error && (
              <div className="mb-6 p-3 bg-green-50 border border-green-300 text-green-700 text-sm font-bold rounded-md">
                {info}
              </div>
            )}

            <form onSubmit={handleSubmit} className="flex flex-col gap-4">
              <LoginFields
                step={step}
                email={email} setEmail={setEmail}
                password={password} setPassword={setPassword}
                showPassword={showPassword} setShowPassword={setShowPassword}
                otpCode={otpCode} setOtpCode={setOtpCode}
              />

              {step === 'password' && (
                <button
                  type="button"
                  onClick={() => setForgotOpen(true)}
                  className="self-end -mt-2 text-xs font-bold text-slate-500 hover:text-slate-800 transition-colors"
                >
                  Forgot password?
                </button>
              )}

              <button
                type="submit"
                disabled={loading}
                className="mt-3 w-full bg-slate-900 text-white px-6 py-3.5 font-bold rounded-md hover:bg-[#EAF528] hover:text-slate-900 transition-colors disabled:opacity-50"
              >
                {submitLabel}
              </button>
            </form>

            {step === 'otp' && (
              <div className="flex items-center justify-center gap-3 mt-4 text-sm">
                <button
                  onClick={handleResend}
                  disabled={resending}
                  className="text-slate-500 hover:text-slate-800 font-medium transition-colors disabled:opacity-50"
                >
                  {resending ? 'Sending…' : "Didn't get it? Resend"}
                </button>
                <span className="text-slate-300">·</span>
                <button
                  onClick={handleStartOver}
                  className="text-slate-500 hover:text-slate-800 font-medium transition-colors"
                >
                  Not you? Start over
                </button>
              </div>
            )}

            <Link to="/" className="block mt-8 text-center text-sm text-slate-400 hover:text-slate-700 font-medium transition-colors">
              ← Back to the blog
            </Link>
          </div>
        </div>
      </div>

      {/* ============ MOBILE (below lg): full-screen yellow hero + tap-to-open sign-in ============ */}
      <div
        className="lg:hidden min-h-screen w-full flex flex-col p-8 bg-top bg-no-repeat"
        style={{ backgroundImage: "url('/Footer.png')", backgroundSize: '100% auto', backgroundColor: '#FFF546' }}
      >
        <Link to="/">
          <AnimatedBrand symbolClassName="w-6 h-6" textClassName="text-lg font-black text-slate-900 tracking-tight" />
        </Link>

        <div className="flex-1 flex flex-col justify-center">
          <h1 className="text-4xl sm:text-5xl font-black tracking-tighter text-slate-900 leading-[1.05] mb-6">
            The workspace<br />behind the<br />words.
          </h1>
          <p className="text-slate-800 font-medium text-lg max-w-sm border-l-[3px] border-slate-900 pl-4 mb-8">
            Where the articles, the newsletter, and the narrative get shaped.
          </p>

          <button
            onClick={() => setMobileFormOpen(true)}
            className="self-start bg-slate-900 text-white px-6 py-3.5 font-bold rounded-md hover:bg-black transition-colors"
          >
            Sign In
          </button>
        </div>

        <p className="text-xs text-slate-700/70 font-medium uppercase tracking-widest">
          Private workspace
        </p>
      </div>

      {/* ============ MOBILE: blurred sign-in modal ============ */}
      <AnimatePresence>
        {(mobileFormOpen || step === 'otp') && (
          <div className="lg:hidden fixed inset-0 z-70 flex items-end sm:items-center justify-center">
            <motion.div
              className="absolute inset-0 bg-black/50 backdrop-blur-md"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.18 }}
              onClick={() => step === 'password' && setMobileFormOpen(false)}
              aria-hidden="true"
            />
            <motion.div
              role="dialog"
              aria-modal="true"
              aria-label="Sign in"
              className="relative w-full sm:max-w-sm bg-white rounded-t-2xl sm:rounded-2xl shadow-2xl p-8"
              initial={{ opacity: 0, y: 40 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 30 }}
              transition={{ duration: 0.22, delay: 0.08, ease: [0.22, 1, 0.36, 1] }}
            >
              {step === 'password' && (
                <button
                  onClick={() => setMobileFormOpen(false)}
                  aria-label="Close"
                  className="absolute top-4 right-4 w-9 h-9 flex items-center justify-center text-slate-400 hover:text-black transition-colors"
                >
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <line x1="18" y1="6" x2="6" y2="18"></line>
                    <line x1="6" y1="6" x2="18" y2="18"></line>
                  </svg>
                </button>
              )}

              <h2 className="text-2xl font-black text-slate-900 tracking-tight mb-1">{formTitle}</h2>
              <p className="text-slate-500 text-sm font-medium mb-6">{formSubtitle}</p>

              {error && (
                <div className="mb-6 p-3 bg-red-50 border border-red-300 text-red-700 text-sm font-bold rounded-md">
                  {error}
                </div>
              )}
              {info && !error && (
                <div className="mb-6 p-3 bg-green-50 border border-green-300 text-green-700 text-sm font-bold rounded-md">
                  {info}
                </div>
              )}

              <form onSubmit={handleSubmit} className="flex flex-col gap-4">
                <LoginFields
                  step={step}
                  email={email} setEmail={setEmail}
                  password={password} setPassword={setPassword}
                  showPassword={showPassword} setShowPassword={setShowPassword}
                  otpCode={otpCode} setOtpCode={setOtpCode}
                />

                {step === 'password' && (
                  <button
                    type="button"
                    onClick={() => setForgotOpen(true)}
                    className="self-end -mt-2 text-xs font-bold text-slate-500 hover:text-slate-800 transition-colors"
                  >
                    Forgot password?
                  </button>
                )}

                <button
                  type="submit"
                  disabled={loading}
                  className="mt-3 w-full bg-slate-900 text-white px-6 py-3.5 font-bold rounded-md hover:bg-[#EAF528] hover:text-slate-900 transition-colors disabled:opacity-50"
                >
                  {submitLabel}
                </button>
              </form>

              {step === 'otp' && (
                <div className="flex items-center justify-center gap-3 mt-4 text-sm">
                  <button
                    onClick={handleResend}
                    disabled={resending}
                    className="text-slate-500 hover:text-slate-800 font-medium transition-colors disabled:opacity-50"
                  >
                    {resending ? 'Sending…' : "Didn't get it? Resend"}
                  </button>
                  <span className="text-slate-300">·</span>
                  <button
                    onClick={handleStartOver}
                    className="text-slate-500 hover:text-slate-800 font-medium transition-colors"
                  >
                    Not you? Start over
                  </button>
                </div>
              )}
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* ============ FORGOT PASSWORD MODAL — shared, works regardless of viewport ============ */}
      <AnimatePresence>
        {forgotOpen && (
          <div className="fixed inset-0 z-80 flex items-center justify-center p-4">
            <motion.div
              className="absolute inset-0 bg-black/50 backdrop-blur-md"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.18 }}
              onClick={closeForgotModal}
              aria-hidden="true"
            />
            <motion.div
              role="dialog"
              aria-modal="true"
              aria-label="Reset password"
              className="relative w-full max-w-sm bg-white rounded-2xl shadow-2xl p-8"
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.96 }}
              transition={{ duration: 0.2, delay: 0.05, ease: [0.22, 1, 0.36, 1] }}
            >
              <button
                onClick={closeForgotModal}
                aria-label="Close"
                className="absolute top-4 right-4 w-9 h-9 flex items-center justify-center text-slate-400 hover:text-black transition-colors"
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <line x1="18" y1="6" x2="6" y2="18"></line>
                  <line x1="6" y1="6" x2="18" y2="18"></line>
                </svg>
              </button>

              {resetSent ? (
                <>
                  <h2 className="text-xl font-black text-slate-900 mb-2">Check your email</h2>
                  <p className="text-slate-500 text-sm font-medium">
                    If an account exists for <span className="font-bold text-slate-700">{resetEmail}</span>, a reset link is on its way.
                  </p>
                </>
              ) : (
                <>
                  <h2 className="text-xl font-black text-slate-900 mb-1">Reset password</h2>
                  <p className="text-slate-500 text-sm font-medium mb-6">We'll email you a link to set a new one.</p>

                  {resetError && (
                    <div className="mb-4 p-3 bg-red-50 border border-red-300 text-red-700 text-sm font-bold rounded-md">
                      {resetError}
                    </div>
                  )}

                  <form onSubmit={handleSendReset} className="flex flex-col gap-4">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1.5 uppercase tracking-wide">Email</label>
                      <input
                        type="email"
                        value={resetEmail}
                        onChange={(e) => setResetEmail(e.target.value)}
                        className="w-full px-4 py-3 bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#EAF528] focus:border-slate-900"
                        required
                        autoFocus
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={resetSending}
                      className="w-full bg-slate-900 text-white px-6 py-3.5 font-bold rounded-md hover:bg-[#EAF528] hover:text-slate-900 transition-colors disabled:opacity-50"
                    >
                      {resetSending ? 'Sending…' : 'Send reset link'}
                    </button>
                  </form>
                </>
              )}
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </>
  );
}
