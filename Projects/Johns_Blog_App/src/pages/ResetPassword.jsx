import { useState, useEffect } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { supabase } from '../lib/supabase';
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

export default function ResetPassword() {
  const navigate = useNavigate();
  const [ready, setReady] = useState(false);
  const [invalidLink, setInvalidLink] = useState(false);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState(false);

  useEffect(() => {
    // supabase-js auto-detects the recovery token in the URL and fires
    // PASSWORD_RECOVERY once a temporary session is established from it.
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'PASSWORD_RECOVERY') {
        setReady(true);
      }
    });

    // Fallback in case the event already fired before this listener
    // attached, or the session was already present on mount.
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (session) {
        setReady(true);
      } else {
        setTimeout(() => {
          supabase.auth.getSession().then(({ data: { session: retry } }) => {
            if (!retry) setInvalidLink(true);
          });
        }, 1500);
      }
    });

    return () => subscription.unsubscribe();
  }, []);

  async function handleSubmit(e) {
    e.preventDefault();
    setError(null);

    if (password.length < 8) {
      setError('Password must be at least 8 characters.');
      return;
    }
    if (password !== confirmPassword) {
      setError("Passwords don't match.");
      return;
    }

    setLoading(true);
    const { error: updateError } = await supabase.auth.updateUser({ password });
    setLoading(false);

    if (updateError) {
      setError(updateError.message);
      return;
    }

    // Deliberate: a password reset never skips the email-code step. Sign
    // out of this temporary recovery session entirely and send them back
    // to a completely fresh sign-in, password + code both required again.
    await supabase.auth.signOut();
    setDone(true);
    setTimeout(() => navigate('/admin/login'), 2500);
  }

  return (
    <div
      className="min-h-screen flex items-center justify-center px-4 bg-cover bg-center"
      style={{ backgroundImage: "url('/Gradient background.png')" }}
    >
      <div className="w-full max-w-sm bg-white/95 backdrop-blur-sm rounded-2xl p-8 shadow-lg">
        <div className="mb-6">
          <AnimatedBrand symbolClassName="w-6 h-6" textClassName="text-lg font-black text-slate-900 tracking-tight" />
        </div>

        {done ? (
          <>
            <h1 className="text-2xl font-black text-slate-900 mb-2">Password updated</h1>
            <p className="text-slate-500 text-sm font-medium">
              Redirecting you to sign in with your new password…
            </p>
          </>
        ) : invalidLink ? (
          <>
            <h1 className="text-2xl font-black text-slate-900 mb-2">Link expired</h1>
            <p className="text-slate-500 text-sm font-medium mb-6">
              This reset link is invalid or has expired. Please request a new one from the sign-in page.
            </p>
            <Link to="/admin/login" className="text-sm font-bold text-blue-600 hover:underline">
              ← Back to sign in
            </Link>
          </>
        ) : !ready ? (
          <p className="text-slate-500 text-sm font-medium">Verifying your reset link…</p>
        ) : (
          <>
            <h1 className="text-2xl font-black text-slate-900 mb-1">Set a new password</h1>
            <p className="text-slate-500 text-sm font-medium mb-6">Choose something you haven't used before.</p>

            {error && (
              <div className="mb-4 p-3 bg-red-50 border border-red-300 text-red-700 text-sm font-bold rounded-md">
                {error}
              </div>
            )}

            <form onSubmit={handleSubmit} className="flex flex-col gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5 uppercase tracking-wide">New password</label>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full px-4 py-3 pr-11 bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#EAF528] focus:border-slate-900"
                    required
                  />
                  <EyeToggle show={showPassword} onClick={() => setShowPassword(s => !s)} />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5 uppercase tracking-wide">Confirm password</label>
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="w-full px-4 py-3 bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#EAF528] focus:border-slate-900"
                  required
                />
              </div>

              <button
                type="submit"
                disabled={loading}
                className="mt-2 w-full bg-slate-900 text-white px-6 py-3.5 font-bold rounded-md hover:bg-[#EAF528] hover:text-slate-900 transition-colors disabled:opacity-50"
              >
                {loading ? 'Saving…' : 'Set new password'}
              </button>
            </form>
          </>
        )}
      </div>
    </div>
  );
}
