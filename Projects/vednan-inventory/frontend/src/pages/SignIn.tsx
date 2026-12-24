/**
 * Sign-in: password + authenticator code for Admin and Manager (opens first, as only
 * administrators use the app), or a 6-digit PIN for desk roles on approved devices.
 */
import { InstallDialog } from '../components/InstallDialog.tsx';
import { useInstall } from '../lib/install.ts';
import { useLightOnly } from '../lib/theme.ts';
import { zodResolver } from '@hookform/resolvers/zod';
import { Username, type LoginRequest } from '@vednan/shared';
import { ArrowLeft, ArrowRight, Eye, EyeOff, KeyRound, LockKeyhole, ShieldCheck, Smartphone } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useState, type FormEvent } from 'react';
import { useForm } from 'react-hook-form';
import { Link, Navigate, useLocation, useNavigate } from 'react-router';
import { z } from 'zod';
import { TestSiteStrip } from '../components/TestSiteStrip.tsx';
import { Logo, LogoFull } from '../components/ui/Logo.tsx';
import { PinInput } from '../components/ui/PinInput.tsx';
import { isApiError } from '../lib/api.ts';
import { useBotCheck } from '../lib/bot-check.ts';
import { forgetSignedOut, signedOutAfter } from '../lib/idle.ts';
import { app, ease } from '../lib/motion.ts';
import { useLogin, useSession } from '../lib/session.tsx';

type Method = 'pin' | 'password';

const Form = z.object({
  username: Username,
  password: z.string().max(128),
});

const DEMO_ACCOUNTS = [
  { username: 'nana', name: 'Nana Yeboah' },
  { username: 'kwabena', name: 'Kwabena Yeboah' },
  { username: 'akosua', name: 'Akosua Yeboah' },
];

function messageFor(err: unknown, method: Method): string {
  if (isApiError(err, 'ACCOUNT_LOCKED')) return 'Too many wrong attempts. The account is locked for 15 minutes, and your administrator has been told.';
  if (isApiError(err, 'ACCOUNT_DISABLED')) return 'Your access has been removed. Ask an administrator.';
  if (isApiError(err, 'DEVICE_NOT_APPROVED')) return 'PIN sign-in is only allowed on approved devices. Ask your administrator.';
  if (isApiError(err, 'BOT_CHECK')) return 'The security check did not go through. Try again. If it keeps happening, reload the page or turn off your ad blocker.';
  if (isApiError(err, 'RATE_LIMITED')) return 'Too many attempts from this network. Wait a minute and try again.';
  if (isApiError(err, 'INVALID_CREDENTIALS') && err.fields.totp) return 'That code is not right. Codes change every 30 seconds; try the newest one.';
  if (isApiError(err, 'INVALID_CREDENTIALS')) return method === 'pin' ? 'Wrong username or PIN.' : 'Wrong username or password.';
  return err instanceof Error ? err.message : 'Sign-in failed. Try again.';
}

export function SignInPage() {
  const install = useInstall();
  const [installOpen, setInstallOpen] = useState(false);
  useLightOnly();
  const { data: session } = useSession();
  const location = useLocation();
  const navigate = useNavigate();
  const login = useLogin();
  const bot = useBotCheck();
  const [checking, setChecking] = useState(false);
  const [method, setMethod] = useState<Method>('password');
  const [pin, setPin] = useState('');
  const [totp, setTotp] = useState('');
  const [needsCode, setNeedsCode] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [shake, setShake] = useState(0);
  const [idleFor] = useState(signedOutAfter);
  const [showPassword, setShowPassword] = useState(false);

  const form = useForm<z.input<typeof Form>, unknown, z.output<typeof Form>>({
    resolver: zodResolver(Form),
    defaultValues: { username: '', password: '' },
    mode: 'onTouched',
  });

  const from = (location.state as { from?: string } | null)?.from ?? '/app';
  if (session) return <Navigate to={from} replace />;

  const submit = async (body: LoginRequest) => {
    setError(null);
    try {
      setChecking(true);
      const botToken = await bot.take().finally(() => setChecking(false));
      await login.mutateAsync(botToken ? { ...body, botToken } : body);
      forgetSignedOut();
      navigate(from, { replace: true });
    } catch (err) {
      if (isApiError(err, 'MFA_REQUIRED')) {
        setNeedsCode(true);
        return;
      }
      setError(messageFor(err, method));
      setShake((n) => n + 1);
      setPin('');
      setTotp('');
    }
  };

  /** Digits typed into a PIN box arrive here directly, before React state catches up. */
  const go = (typed: { pin?: string; totp?: string } = {}) =>
    form.handleSubmit(({ username, password }) => {
      const p = typed.pin ?? pin;
      const code = typed.totp ?? totp;
      if (method === 'pin') {
        if (p.length !== 6) return setError('Enter your 6-digit PIN.');
        return submit({ method: 'pin', username, pin: p });
      }
      if (!password) return form.setError('password', { message: 'Enter your password' });
      if (needsCode && code.length !== 6) return setError('Enter the 6-digit code from your authenticator app.');
      return submit({ method: 'password', username, password, ...(needsCode ? { totp: code } : {}) });
    })();
  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    void go();
  };

  const switchMethod = (m: Method) => {
    setMethod(m);
    setError(null);
    setNeedsCode(false);
    setPin('');
    setTotp('');
  };

  const fillDemo = (a: (typeof DEMO_ACCOUNTS)[number]) => {
    switchMethod('password');
    form.setValue('username', a.username, { shouldValidate: true });
    form.setValue('password', 'Vednan-Demo-2026');
  };

  const busy = login.isPending || checking;
  const usernameError = form.formState.errors.username?.message;

  return (
    <div className="page-backdrop grid min-h-dvh lg:grid-cols-[1.1fr_1fr]">
      {/* Artwork side, on large screens only; lazy, so phones never download it. To change the picture, replace frontend/public/images/landing/signin-pedestals.webp (same name). */}
      <aside className="relative hidden p-4 lg:block">
        <div className="relative h-full overflow-hidden rounded-[28px]">
        <img src="/images/landing/signin-pedestals.webp" alt="" loading="lazy" className="absolute inset-0 size-full object-cover object-bottom" draggable={false} />
        <div className="relative flex h-full flex-col p-10">
          <Link to="/" className="w-fit" aria-label="Vednan Medical Centre home">
            <LogoFull />
          </Link>
          <div className="mt-12 max-w-md">
            <h1 className="text-5xl leading-[1.02] font-semibold tracking-[-0.03em]">
              Good to see you.
              <span className="block font-serif font-normal italic">Let’s check the shelves.</span>
            </h1>
          </div>
          <p className="text-base-content/70 mt-auto flex items-center gap-2 text-sm">
            <LockKeyhole className="size-4" /> Encrypted · Two-step sign-in · Every action logged
          </p>
        </div>
        </div>
      </aside>

      {/* Form side */}
      <main className="flex flex-col px-5 py-8 sm:px-10">
        <TestSiteStrip />
        <div className="flex items-center justify-between lg:justify-end">
          <Link to="/" className="lg:hidden">
            <Logo />
          </Link>
          <Link to="/" className="btn btn-ghost btn-sm gap-1.5">
            <ArrowLeft className="size-4" /> Back to site
          </Link>
        </div>

        <div className="m-auto w-full max-w-sm py-10">
          <h2 className="text-3xl font-semibold tracking-tight">Sign in</h2>
          <p className="text-muted mt-1.5">Use the details your administrator gave you.</p>
          {idleFor && (
            <p role="status" className="alert alert-info alert-soft mt-4 text-sm">
              You were signed out because nobody used the app for {idleFor} minutes.
            </p>
          )}

          <div role="tablist" aria-label="Sign-in method" className="tabs tabs-box bg-base-200 mt-6 grid grid-cols-2">
            {(['password', 'pin'] as const).map((m) => (
              <button key={m} role="tab" type="button" aria-selected={method === m} onClick={() => switchMethod(m)} className={`tab gap-2 ${method === m ? 'tab-active' : ''}`}>
                {m === 'pin' ? <KeyRound className="size-4" strokeWidth={1.5} /> : <ShieldCheck className="size-4" strokeWidth={1.5} />}
                {m === 'pin' ? 'PIN' : 'Password + 2FA'}
              </button>
            ))}
          </div>

          <form onSubmit={onSubmit} className="mt-6 space-y-5" noValidate>
            <fieldset className="fieldset">
              <label className="fieldset-legend" htmlFor="username">
                Username
              </label>
              <input
                id="username"
                autoComplete="username"
                autoCapitalize="none"
                spellCheck={false}
                autoFocus
                className={`input w-full ${usernameError ? 'input-error' : ''}`}
                {...form.register('username')}
                disabled={busy || needsCode}
              />
              {usernameError && <p className="text-error text-xs">{usernameError}</p>}
            </fieldset>

            <AnimatePresence mode="wait" initial={false}>
              {method === 'pin' ? (
                <motion.fieldset key="pin" className="fieldset" initial={{ opacity: 0, y: app.rise }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -app.rise }} transition={{ duration: app.duration, ease }}>
                  <span className="fieldset-legend">PIN</span>
                  <PinInput key={shake} label="6-digit PIN" value={pin} onChange={(v) => { setPin(v); setError(null); }} onComplete={(v) => void go({ pin: v })} keypad invalid={!!error} disabled={busy} />
                </motion.fieldset>
              ) : (
                <motion.div key="pw" className="space-y-5" initial={{ opacity: 0, y: app.rise }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -app.rise }} transition={{ duration: app.duration, ease }}>
                  <fieldset className="fieldset">
                    <label className="fieldset-legend" htmlFor="password">
                      Password
                    </label>
                    <label className="input w-full">
                      <input id="password" type={showPassword ? 'text' : 'password'} autoComplete="current-password" className="grow" {...form.register('password')} disabled={busy || needsCode} />
                      <button
                        type="button"
                        className="text-muted hover:text-base-content -mr-1 grid size-8 place-items-center rounded-md"
                        onClick={() => setShowPassword((v) => !v)}
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                        aria-pressed={showPassword}
                      >
                        {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                      </button>
                    </label>
                    {form.formState.errors.password && <p className="text-error text-xs">{form.formState.errors.password.message}</p>}
                  </fieldset>
                  <AnimatePresence>
                    {needsCode && (
                      <motion.fieldset className="fieldset" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} transition={{ duration: app.duration, ease }}>
                        <span className="fieldset-legend">Authenticator code</span>
                        <PinInput key={shake} label="6-digit authenticator code" value={totp} onChange={(v) => { setTotp(v); setError(null); }} onComplete={(v) => void go({ totp: v })} reveal invalid={!!error} disabled={busy} />
                        <p className="text-muted text-xs">Open Google or Microsoft Authenticator and enter the code for Vednan.</p>
                      </motion.fieldset>
                    )}
                  </AnimatePresence>
                </motion.div>
              )}
            </AnimatePresence>

            <AnimatePresence>
              {error && (
                <motion.div role="alert" className="alert alert-error alert-soft text-sm" initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
                  {error}
                </motion.div>
              )}
            </AnimatePresence>

            <div>
              {bot.ask && <p className="mb-2 text-sm">Tick the box to show you are not a robot.</p>}
              <div ref={bot.box} className={bot.ask ? 'mb-4' : ''} />
              <button type="submit" className="btn btn-primary w-full" disabled={busy}>
                {busy ? <span className="loading loading-spinner loading-sm" /> : <>{needsCode ? 'Verify and sign in' : 'Sign in'} <ArrowRight className="size-4" /></>}
              </button>
            </div>
            {needsCode && (
              <button type="button" className="btn btn-ghost btn-sm w-full" onClick={() => switchMethod('password')}>
                Use a different account
              </button>
            )}
          </form>

          {install.can && (
            <button type="button" className="btn btn-ghost btn-sm mt-4 w-full lg:hidden" onClick={() => setInstallOpen(true)}>
              <Smartphone className="size-4" /> Install app
            </button>
          )}
          <InstallDialog open={installOpen} onClose={() => setInstallOpen(false)} />

          {import.meta.env.VITE_USE_MOCKS === 'true' && (
            <div className="border-base-300 mt-8 rounded-2xl border border-dashed p-4">
              <p className="text-muted font-mono text-[10px] tracking-widest uppercase">Demo accounts (sample data)</p>
              <div className="mt-3 flex flex-wrap gap-2">
                {/* Keeping the focus where it is stops an "enter your username" message moving the button away mid-click. */}
                {DEMO_ACCOUNTS.map((a) => (
                  <button key={a.username} type="button" className="btn btn-xs btn-secondary rounded-full" onMouseDown={(e) => e.preventDefault()} onClick={() => fillDemo(a)}>
                    {a.name}
                  </button>
                ))}
              </div>
              <p className="text-muted mt-2 text-xs">Then type any 6-digit code.</p>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
