/**
 * The switch at the foot of the bell: get these alerts as notifications on this phone or
 * computer, also when the app is closed. Each person sets it once on each device.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { BellOff, BellRing } from 'lucide-react';
import type { ReactNode } from 'react';
import { IS_DEMO } from '../../lib/demo.ts';
import { deviceName, readPhoneAlerts, sendTestAlert, turnOffPhoneAlerts, turnOnPhoneAlerts, type PhoneAlerts } from '../../lib/phone-alerts.ts';

const KEY = ['phone-alerts'];

/** The bell's panel is open while something in it has the focus. Call this before the pressed button disappears. */
const keepPanelOpen = () => (document.activeElement?.closest('.dropdown-content') as HTMLElement | null)?.focus();

function Row({ title, children, action, off }: { title: string; children: ReactNode; action?: ReactNode; off?: boolean }) {
  const Icon = off ? BellOff : BellRing;
  return (
    <div className="border-base-300 bg-base-200 -mx-2 mt-2 -mb-2 flex items-center gap-3 rounded-b-2xl border-t px-4 py-3">
      <Icon className="size-5 shrink-0" strokeWidth={1.6} />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold">{title}</p>
        <div className="text-muted mt-px text-xs">{children}</div>
      </div>
      {action}
    </div>
  );
}

function Switch({ now }: { now: Extract<PhoneAlerts, { state: 'on' | 'off' }> }) {
  const qc = useQueryClient();
  const device = deviceName();
  const on = now.state === 'on';
  const test = useMutation({ mutationFn: sendTestAlert, onError: () => void qc.invalidateQueries({ queryKey: KEY }) });
  const change = useMutation({
    mutationFn: (asked: Promise<NotificationPermission> | null) => (asked ? turnOnPhoneAlerts(now.publicKey, asked) : turnOffPhoneAlerts(now.publicKey)),
    onMutate: () => test.reset(),
    onSuccess: (next) => {
      if (next.state !== 'on' && next.state !== 'off') keepPanelOpen();
      qc.setQueryData(KEY, next);
    },
  });
  const failed = change.error ?? test.error;
  return (
    <Row
      title={on ? `On for this ${device}` : `Get these on this ${device}`}
      action={
        // Not disabled while it works: that would take the focus away and close the panel.
        <input
          type="checkbox"
          className={`toggle toggle-sm shrink-0 ${change.isPending ? 'opacity-50' : ''}`}
          aria-label={`Get these alerts on this ${device}`}
          aria-busy={change.isPending}
          checked={change.isPending ? !on : on}
          onChange={() => !change.isPending && change.mutate(on ? null : Notification.requestPermission())}
        />
      }
    >
      <div role="status">
        {failed ? (
          <span className="text-error">{failed.message}</span>
        ) : test.isSuccess ? (
          `Sent. If nothing arrives, allow notifications in the ${device}’s settings.`
        ) : !on ? (
          'Also when Vednan is closed'
        ) : (
          <button
            type="button"
            className="underline underline-offset-2"
            onClick={() => {
              keepPanelOpen();
              if (!test.isPending) test.mutate();
            }}
          >
            {test.isPending ? 'Sending…' : 'Send a test'}
          </button>
        )}
      </div>
    </Row>
  );
}

export function PhoneAlertsRow({ onInstall }: { onInstall: () => void }) {
  // Only the real, built app has the part that receives notifications while it is closed (public/sw.js).
  const works = !IS_DEMO && import.meta.env.PROD;
  // Asked again on return to the app, because permission is given or taken in the phone's settings.
  const now = useQuery({ queryKey: KEY, queryFn: readPhoneAlerts, enabled: works, refetchOnWindowFocus: 'always' });
  if (!now.data) return null;
  const device = deviceName();
  switch (now.data.state) {
    case 'install-first':
      return (
        <Row
          title={`Get these on this ${device}`}
          action={
            <button type="button" className="btn btn-neutral btn-sm shrink-0" onClick={onInstall}>
              Show me how
            </button>
          }
        >
          Apple asks you to install Vednan first
        </Row>
      );
    case 'blocked':
      return (
        <Row off title={`Notifications are blocked on this ${device}`}>
          To get these alerts here, allow notifications for Vednan in the {device === 'computer' ? 'browser’s' : `${device}’s`} settings, then come back.
        </Row>
      );
    case 'unsupported':
      return (
        <Row off title="This browser cannot show notifications">
          {device === 'iPhone' || device === 'iPad' ? 'Update it to iOS 16.4 or newer to get these alerts here.' : 'Open Vednan in Chrome, Edge or Firefox to get these alerts here.'}
        </Row>
      );
    default:
      return <Switch now={now.data} />;
  }
}
