/**
 * The reminder to renew the clinic's web address by hand: a notice on the dashboard, then
 * a red one on every page for the last days, and the settings panel with the expiry date.
 * Only entering a new date takes the notice away.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { daysUntil, expiryDateProblem, RENEWAL_NOTICE_DAYS, renewalStage, WEB_ADDRESS, type Settings } from '@vednan/shared';
import { CalendarClock, CheckCircle2, ExternalLink, Globe } from 'lucide-react';
import { useEffect, useState } from 'react';
import { api, isApiError } from '../lib/api.ts';
import { formatLongDate, plural, todayIso } from '../lib/format.ts';
import { useCan } from '../lib/session.tsx';
import { Field } from './ui/form.tsx';
import { Panel } from './ui/list.tsx';
import { PopUp } from './ui/PopUp.tsx';

const NAMECHEAP = 'https://ap.www.namecheap.com/domains/list/';

const remindersStart = (expiresOn: string) => new Date(Date.parse(`${expiresOn}T00:00:00Z`) - RENEWAL_NOTICE_DAYS * 86_400_000).toISOString().slice(0, 10);

function useExpiry() {
  const { can } = useCan();
  const settings = useQuery({ queryKey: ['settings'], queryFn: () => api('getSettings'), enabled: can('settings.manage'), staleTime: 60_000 });
  return can('settings.manage') ? settings.data?.webAddressExpiresOn : undefined;
}

/** `renewed`: the new date must be later. Otherwise it corrects a date that was typed wrong. */
function ExpiryPopUp({ current, renewed, onClose, onSaved }: { current: string; renewed?: boolean; onClose: () => void; onSaved: (date: string) => void }) {
  const qc = useQueryClient();
  // Empty on purpose: a date filled in for them could be saved without renewing.
  const [date, setDate] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const save = useMutation({
    mutationFn: () => api('updateSettings', { body: { webAddressExpiresOn: date } }),
    onSuccess: (s: Settings) => {
      qc.setQueryData(['settings'], s);
      onSaved(s.webAddressExpiresOn);
    },
  });
  const check = () => {
    if (!date) return 'Enter the date Namecheap shows';
    if (renewed && date <= current) return 'This must be later than the current expiry date';
    return expiryDateProblem(date, todayIso());
  };
  const fields = isApiError(save.error) ? save.error.fields : {};
  return (
    <PopUp
      open
      compact
      onClose={onClose}
      title={renewed ? 'Web address renewed' : 'Change the expiry date'}
      sub={WEB_ADDRESS}
      footer={
        <div className="flex justify-end gap-2 pt-3">
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" form="web-address" className="btn btn-neutral" disabled={save.isPending}>
            {save.isPending && <span className="loading loading-spinner loading-xs" />}
            Save new date
          </button>
        </div>
      }
    >
      <form
        id="web-address"
        noValidate
        className="space-y-4 p-4 sm:p-6"
        onSubmit={(e) => {
          e.preventDefault();
          const wrong = check();
          setProblem(wrong);
          if (!wrong) save.mutate();
        }}
      >
        {save.isError && !fields.webAddressExpiresOn && (
          <div role="alert" className="alert alert-error alert-soft">
            {save.error.message}
          </div>
        )}
        <p className="text-sm">Copy the new expiry date from Namecheap’s Domain List. The reminder then goes away for all admins until {RENEWAL_NOTICE_DAYS} days before that date.</p>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Current expiry date">
            <input className="input w-full" disabled value={formatLongDate(current)} />
          </Field>
          <Field label="New expiry date" error={problem ?? fields.webAddressExpiresOn?.[0]}>
            <input
              type="date"
              className="input w-full"
              value={date}
              onChange={(e) => {
                setDate(e.target.value);
                setProblem(null);
              }}
            />
          </Field>
        </div>
        <p className="border-base-300 bg-base-200 rounded-xl border px-4 py-3 text-sm">Namecheap shows two dates, one for the web address and one for Domain Privacy. Renew both. If they are different, enter the earlier one.</p>
      </form>
    </PopUp>
  );
}

function SavedToast({ date, onDone }: { date: string; onDone: () => void }) {
  useEffect(() => {
    const t = setTimeout(onDone, 8_000);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [date]);
  const start = remindersStart(date);
  return (
    <div className="toast toast-center bottom-20 z-20 lg:bottom-4">
      <div role="status" className="alert alert-success shadow-lg">
        <CheckCircle2 className="size-5" />
        <span className="whitespace-normal">
          Saved. The web address now expires on {formatLongDate(date)}.{start > todayIso() && ` The next reminder is on ${formatLongDate(start)}.`}
        </span>
      </div>
    </div>
  );
}

function wording(stage: 'soon' | 'urgent' | 'expired', left: number, date: string) {
  if (stage === 'expired') return { title: `The web address ran out on ${date}`, text: `Renew ${WEB_ADDRESS} at Namecheap today. People may not be able to open the app, and its emails may have stopped.` };
  if (stage === 'soon') return { title: `Renew the web address: ${left} days left`, text: `${WEB_ADDRESS} runs out on ${date}. It does not renew by itself.` };
  return { title: `Renew the web address now: ${left === 0 ? 'last day' : `${plural(left, 'day')} left`}`, text: `${WEB_ADDRESS} stops on ${date}. After that, nobody can open the app at this address.` };
}

/** `where` is the dashboard for the early notice, and every page for the urgent one: only one of them shows. */
export function RenewalNotice({ where }: { where: 'dashboard' | 'every-page' }) {
  const expiresOn = useExpiry();
  const [open, setOpen] = useState(false);
  const [saved, setSaved] = useState<string | null>(null);
  if (!expiresOn) return null;
  const today = todayIso();
  const stage = renewalStage(expiresOn, today);
  const urgent = stage !== 'soon';
  const show = stage !== 'none' && urgent === (where === 'every-page');
  const { title, text } = stage === 'none' ? { title: '', text: '' } : wording(stage, daysUntil(expiresOn, today), formatLongDate(expiresOn));
  return (
    <>
      {show && (
        <div className={urgent ? 'mx-auto mb-4 max-w-6xl sm:mb-6' : 'mt-4 sm:mt-6'}>
          <section aria-label="Web address renewal" className={`flex flex-wrap items-center gap-x-4 gap-y-3 rounded-2xl border px-4 py-3 text-sm sm:px-5 ${urgent ? 'border-error/40 bg-error/10' : 'border-warning/50 bg-warning/10'}`}>
            <Globe className={`size-5 shrink-0 max-sm:hidden ${urgent ? 'text-error' : 'text-warning'}`} strokeWidth={1.7} />
            <div className="min-w-0 flex-1 basis-72">
              <p className="font-semibold">{title}</p>
              <p className="mt-0.5">{text}</p>
            </div>
            <div className="flex gap-2 max-sm:w-full max-sm:*:flex-1">
              <a className="btn btn-sm bg-base-100 border-base-300" href={NAMECHEAP} target="_blank" rel="noreferrer">
                Open Namecheap <ExternalLink className="size-3.5" />
              </a>
              <button type="button" className="btn btn-neutral btn-sm" onClick={() => setOpen(true)}>
                I’ve renewed it
              </button>
            </div>
          </section>
        </div>
      )}
      {open && (
        <ExpiryPopUp
          renewed
          current={expiresOn}
          onClose={() => setOpen(false)}
          onSaved={(d) => {
            setOpen(false);
            setSaved(d);
          }}
        />
      )}
      {saved && <SavedToast date={saved} onDone={() => setSaved(null)} />}
    </>
  );
}

/** Under Clinic & alerts: the date all year round, to correct it or enter an early renewal. */
export function WebAddressPanel() {
  const expiresOn = useExpiry();
  const [open, setOpen] = useState(false);
  const [saved, setSaved] = useState<string | null>(null);
  if (!expiresOn) return null;
  const start = remindersStart(expiresOn);
  const today = todayIso();
  return (
    <Panel title="Web address" className="mt-6">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3 text-sm">
        <CalendarClock className="text-accent size-5 max-sm:hidden" strokeWidth={1.7} />
        <div className="min-w-0 flex-1 basis-72">
          <p className="font-semibold">{WEB_ADDRESS}</p>
          <p className="text-muted mt-0.5">
            {expiresOn < today ? 'Expired' : 'Expires'} on {formatLongDate(expiresOn)}. Reminders {start > today ? 'start' : 'started'} on {formatLongDate(start)}.
          </p>
        </div>
        <button type="button" className="btn btn-sm" onClick={() => setOpen(true)}>
          Change date
        </button>
      </div>
      {open && (
        <ExpiryPopUp
          current={expiresOn}
          onClose={() => setOpen(false)}
          onSaved={(d) => {
            setOpen(false);
            setSaved(d);
          }}
        />
      )}
      {saved && <SavedToast date={saved} onDone={() => setSaved(null)} />}
    </Panel>
  );
}
