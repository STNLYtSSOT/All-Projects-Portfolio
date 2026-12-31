import { useEffect, useState } from 'react';
import { supabase } from '../supabaseClient';
import Icon from './Icon';
import ChangeEmailModal from './ChangeEmailModal';

const LINK_LASTS_MS = 24 * 60 * 60 * 1000;

interface OpenRequest { new_email: string; status: 'unconfirmed' | 'waiting' | 'approved'; expired: boolean }

interface EmailAddressFieldProps {
  email: string;
  /** False on the application form: an applicant's address is the invited one. */
  canChange: boolean;
  labelClass: string;
  inputClass: string;
  triggerToast: (message: string, durationMs?: number) => void;
}

/** The sign-in address, with the steps of a change that is under way. */
export default function EmailAddressField({ email, canChange, labelClass, inputClass, triggerToast }: EmailAddressFieldProps) {
  const [request, setRequest] = useState<OpenRequest | null>(null);
  const [reload, setReload] = useState(0);
  const [isChanging, setIsChanging] = useState(false);
  const [isCancelling, setIsCancelling] = useState(false);

  useEffect(() => {
    if (!canChange) return;
    let cancelled = false;
    const load = async () => {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) return;
      // An Admin can read everyone's requests, so this asks for their own.
      const { data, error } = await supabase
        .from('email_change_requests').select('new_email, status, requested_at')
        .eq('user_id', session.user.id).in('status', ['unconfirmed', 'waiting', 'approved']).maybeSingle();
      if (cancelled) return;
      if (error) console.error('Loading the email change failed:', error);
      setRequest(data ? {
        new_email: data.new_email, status: data.status,
        expired: data.status === 'unconfirmed' && Date.now() - new Date(data.requested_at).getTime() > LINK_LASTS_MS,
      } : null);
    };
    load();
    return () => { cancelled = true; };
  }, [canChange, reload]);

  const cancel = async () => {
    setIsCancelling(true);
    const { error } = await supabase.rpc('cancel_email_change');
    if (error) {
      console.error('Cancelling the email change failed:', error);
      triggerToast('The change could not be cancelled. Try again.', 4000);
    } else {
      triggerToast('The email change is cancelled.');
    }
    setIsCancelling(false);
    setReload(n => n + 1);
  };

  const open = request && !request.expired ? request : null;
  const linkButton = 'font-bold text-indigo-500 hover:underline cursor-pointer disabled:opacity-50';

  return (
    <div className="space-y-1.5">
      <label htmlFor="profile-email" className={labelClass}>Email Address</label>
      <div className="relative">
        <span className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-500"><Icon name="mail" /></span>
        <input id="profile-email" type="email" value={email} className={`${inputClass} opacity-70 ${canChange ? 'pr-20!' : ''}`} readOnly />
        {canChange && !open && (
          <button type="button" onClick={() => setIsChanging(true)} className={`absolute right-4 top-1/2 -translate-y-1/2 text-xs ${linkButton}`}>Change</button>
        )}
      </div>
      {open ? (
        <div className="p-3 rounded-xl bg-raised text-xs text-soft">
          <p>Changing to <span className="font-semibold text-ink break-all">{open.new_email}</span></p>
          <p className="mt-0.5">{open.status === 'unconfirmed' ? 'Open the link we sent there to confirm it.' : 'Confirmed. Waiting for the Admin to approve.'}</p>
          {open.status !== 'approved' && (
            <p className="mt-1.5 flex gap-4">
              {open.status === 'unconfirmed' && <button type="button" onClick={() => setIsChanging(true)} className={linkButton}>Start again</button>}
              <button type="button" onClick={cancel} disabled={isCancelling} className={linkButton}>{isCancelling ? 'Cancelling...' : 'Cancel the change'}</button>
            </p>
          )}
        </div>
      ) : (
        <p className="text-2xs text-slate-500">You sign in with this address, and emails go to it.</p>
      )}
      {isChanging && <ChangeEmailModal currentEmail={email} onClose={() => setIsChanging(false)} onStarted={() => setReload(n => n + 1)} />}
    </div>
  );
}
