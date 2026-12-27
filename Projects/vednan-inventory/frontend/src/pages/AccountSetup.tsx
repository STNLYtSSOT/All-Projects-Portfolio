/**
 * First sign-in (or after an administrator reset): choose your own PIN or
 * password, then Admin and Manager scan a QR code into an authenticator app and
 * keep their recovery codes. Nothing else in the app works until this is done
 * (the API enforces it too).
 */
import { useLightOnly } from '../lib/theme.ts';
import { useQueryClient } from '@tanstack/react-query';
import { PASSWORD_ROLES, type MfaSetupResponse, type Session } from '@vednan/shared';
import { Check, Copy, KeyRound, LogOut, ShieldCheck, Smartphone } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Field } from '../components/ui/form.tsx';
import { Logo } from '../components/ui/Logo.tsx';
import { api, isApiError } from '../lib/api.ts';
import { firstName } from '../lib/names.ts';
import { sessionKey, useLogout } from '../lib/session.tsx';

function Card({ step, total, title, text, icon, children }: { step: number; total: number; title: string; text: string; icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="card border-base-300 bg-base-100 w-full max-w-md border p-6 shadow-sm sm:p-8">
      <p className="text-muted font-mono text-[10px] tracking-widest uppercase">
        Step {step} of {total}
      </p>
      <div className="mt-3 flex items-center gap-3">
        <span className="bg-primary/30 grid size-10 place-items-center rounded-full">{icon}</span>
        <h1 className="font-display text-2xl font-semibold">{title}</h1>
      </div>
      <p className="text-muted mt-2 text-sm">{text}</p>
      <div className="mt-6">{children}</div>
    </div>
  );
}

const errorText = (err: unknown) => (isApiError(err) ? err.message : 'Something went wrong. Please try again.');

function ChangeSecret({ session, step, total }: { session: Session; step: number; total: number }) {
  const qc = useQueryClient();
  const password = PASSWORD_ROLES.includes(session.user.role);
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [again, setAgain] = useState('');
  const [fields, setFields] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const clean = (v: string) => (password ? v : v.replace(/\D/g, '').slice(0, 6));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const f: Record<string, string> = {};
    if (!current) f.current = password ? 'Enter the password you were given' : 'Enter the one-time PIN you were given';
    if (password ? next.length < 12 : !/^\d{6}$/.test(next)) f.next = password ? 'At least 12 characters' : '6 digits';
    if (next !== again) f.again = password ? 'The passwords do not match' : 'The PINs do not match';
    setFields(f);
    if (Object.keys(f).length) return;
    setBusy(true);
    try {
      if (password) await api('changePassword', { body: { currentPassword: current, newPassword: next } });
      else await api('changePin', { body: { currentPin: current, newPin: next } });
      await qc.invalidateQueries({ queryKey: sessionKey });
    } catch (err) {
      const server = isApiError(err) ? err.fields : {};
      setFields({
        current: server.currentPin?.[0] ?? server.currentPassword?.[0] ?? '',
        next: server.newPin?.[0] ?? server.newPassword?.[0] ?? '',
        form: Object.keys(server).length ? '' : errorText(err),
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card
      step={step}
      total={total}
      icon={<KeyRound className="size-5" />}
      title={password ? 'Choose your password' : 'Choose your PIN'}
      text={`Welcome, ${firstName(session.user.name)}. Replace the ${password ? 'password' : 'PIN'} you were given with one only you know.`}
    >
      <form className="space-y-4" onSubmit={(e) => void submit(e)} noValidate>
        {fields.form && <p className="alert alert-error alert-soft text-sm">{fields.form}</p>}
        <Field label={password ? 'Old password' : 'One-time PIN'} hint={password ? 'The one you were given' : undefined} error={fields.current || undefined}>
          <input className="input w-full" type="password" autoComplete="current-password" inputMode={password ? undefined : 'numeric'} value={current} onChange={(e) => setCurrent(clean(e.target.value))} />
        </Field>
        <Field label={password ? 'New password' : 'New PIN'} error={fields.next || undefined} hint={password ? 'At least 12 characters. A short sentence is easy to remember.' : '6 digits. Not 123456 or the same digit six times.'}>
          <input className="input w-full" type="password" autoComplete="new-password" inputMode={password ? undefined : 'numeric'} value={next} onChange={(e) => setNext(clean(e.target.value))} />
        </Field>
        <Field label={password ? 'Confirm new password' : 'New PIN again'} error={fields.again || undefined}>
          <input className="input w-full" type="password" autoComplete="new-password" inputMode={password ? undefined : 'numeric'} value={again} onChange={(e) => setAgain(clean(e.target.value))} />
        </Field>
        <button type="submit" className="btn btn-neutral w-full" disabled={busy}>
          {busy && <span className="loading loading-spinner loading-xs" />}
          Save and continue
        </button>
      </form>
    </Card>
  );
}

function SetUpAuthenticator({ step, total, onCodes }: { step: number; total: number; onCodes: (codes: string[]) => void }) {
  const [setup, setSetup] = useState<MfaSetupResponse | null>(null);
  const [qr, setQr] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    api('startMfaSetup')
      .then(async (s) => {
        if (!live) return;
        setSetup(s);
        const QR = await import('qrcode');
        setQr(await QR.toDataURL(s.otpauthUrl, { margin: 1, width: 220 }));
      })
      .catch((err) => live && setError(errorText(err)));
    return () => {
      live = false;
    };
  }, []);

  const confirm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!/^\d{6}$/.test(code)) return setError('Enter the 6-digit code your app shows now.');
    setBusy(true);
    setError(null);
    try {
      const r = await api('confirmMfaSetup', { body: { code } });
      onCodes(r.recoveryCodes);
    } catch (err) {
      setError(isApiError(err) && err.fields.code ? err.fields.code[0]! : errorText(err));
      setCode('');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card
      step={step}
      total={total}
      icon={<Smartphone className="size-5" />}
      title="Turn on two-step sign-in"
      text="Admin and Manager accounts need a code from your phone as well as the password. Use Google Authenticator, Microsoft Authenticator or any similar app."
    >
      <ol className="text-sm">
        <li className="mb-3">1. In the app, add an account and scan this code.</li>
      </ol>
      <div className="bg-base-200 grid min-h-56 place-items-center rounded-2xl p-4">
        {qr ? <img src={qr} alt="QR code to scan with your authenticator app" className="rounded-lg bg-white p-2" width={220} height={220} /> : <span className="loading loading-dots" />}
      </div>
      {setup && (
        <details className="mt-2 text-xs">
          <summary className="text-muted cursor-pointer">Cannot scan? Type this key instead</summary>
          <p className="bg-base-200 mt-2 rounded-lg p-2 font-mono tracking-wider break-all">{setup.secret.match(/.{1,4}/g)?.join(' ')}</p>
        </details>
      )}
      <form className="mt-5 space-y-3" onSubmit={(e) => void confirm(e)} noValidate>
        <Field label="2. Enter the 6-digit code it shows" error={error ?? undefined}>
          <input className="input w-full font-mono text-lg tracking-[0.4em]" inputMode="numeric" autoComplete="one-time-code" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))} />
        </Field>
        <button type="submit" className="btn btn-neutral w-full" disabled={busy || !setup}>
          {busy && <span className="loading loading-spinner loading-xs" />}
          Turn on
        </button>
      </form>
    </Card>
  );
}

function RecoveryCodes({ codes, onDone }: { codes: string[]; onDone: () => void }) {
  const [copied, setCopied] = useState(false);
  const [kept, setKept] = useState(false);
  return (
    <Card step={3} total={3} icon={<ShieldCheck className="size-5" />} title="Keep your recovery codes" text="If you lose your phone, each of these lets you sign in once. They are shown only now. Print them or write them down and keep them somewhere safe.">
      <ul className="bg-base-200 grid grid-cols-2 gap-2 rounded-2xl p-4 font-mono text-sm">
        {codes.map((c) => (
          <li key={c}>{c}</li>
        ))}
      </ul>
      <div className="mt-3 flex gap-2">
        <button
          type="button"
          className="btn btn-sm"
          onClick={() => {
            void navigator.clipboard?.writeText(codes.join('\n'));
            setCopied(true);
          }}
        >
          {copied ? <Check className="size-4" /> : <Copy className="size-4" />} {copied ? 'Copied' : 'Copy'}
        </button>
        <button type="button" className="btn btn-sm" onClick={() => window.print()}>
          Print
        </button>
      </div>
      <label className="mt-5 flex cursor-pointer items-center gap-2 text-sm">
        <input type="checkbox" className="checkbox checkbox-sm" checked={kept} onChange={(e) => setKept(e.target.checked)} /> I have kept these codes somewhere safe
      </label>
      <button type="button" className="btn btn-neutral mt-4 w-full" disabled={!kept} onClick={onDone}>
        Go to the app
      </button>
    </Card>
  );
}

export function AccountSetup({ session }: { session: Session }) {
  const qc = useQueryClient();
  const logout = useLogout();
  useLightOnly();
  const [codes, setCodes] = useState<string[] | null>(null);
  const needsMfa = PASSWORD_ROLES.includes(session.user.role);
  const total = needsMfa ? 3 : 1;
  const step = session.setupNeeded.includes('change_secret') ? 'secret' : codes ? 'codes' : 'mfa';

  return (
    <div className="page-backdrop flex min-h-dvh flex-col items-center px-4 py-10">
      <div className="mb-8 flex w-full max-w-md items-center justify-between">
        <Logo />
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => logout.mutate()}>
          <LogOut className="size-4" /> Sign out
        </button>
      </div>
      {step === 'secret' && <ChangeSecret session={session} step={1} total={total} />}
      {step === 'mfa' && <SetUpAuthenticator step={2} total={total} onCodes={setCodes} />}
      {step === 'codes' && codes && <RecoveryCodes codes={codes} onDone={() => void qc.invalidateQueries({ queryKey: sessionKey })} />}
    </div>
  );
}
