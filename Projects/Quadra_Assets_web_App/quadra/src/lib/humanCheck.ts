/**
 * Cloudflare Turnstile's public site key. It is meant to be seen in the
 * browser; the matching secret key lives only in the Supabase dashboard.
 * While this is empty, the check is switched off and nothing is shown.
 */
export const HUMAN_CHECK_SITE_KEY: string = '0x4AAAAAAHI5PjlEV_bIsvK6';

/**
 * off: no site key. waiting: no answer yet. passed: ready to submit.
 * failed: the check could not load, so the form is let through and the
 * server decides.
 */
export type HumanCheckState =
  | { status: 'off' | 'waiting' | 'failed'; token?: undefined }
  | { status: 'passed'; token: string };

export const INITIAL_HUMAN_CHECK: HumanCheckState = { status: HUMAN_CHECK_SITE_KEY ? 'waiting' : 'off' };

const SCRIPT_URL = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';

export interface Turnstile {
  render(container: HTMLElement, options: {
    sitekey: string;
    theme: 'light' | 'dark';
    size: 'flexible';
    callback: (token: string) => void;
    'expired-callback': () => void;
    'error-callback': () => boolean;
  }): string | undefined;
  remove(widgetId: string): void;
}

declare global {
  interface Window { turnstile?: Turnstile }
}

let loading: Promise<Turnstile> | null = null;

export function loadTurnstile(): Promise<Turnstile> {
  if (window.turnstile) return Promise.resolve(window.turnstile);
  loading ??= new Promise<Turnstile>((resolve, reject) => {
    const script = document.createElement('script');
    const fail = () => {
      loading = null; // let the next attempt load it again
      script.remove();
      reject(new Error('The human check could not load.'));
    };
    script.src = SCRIPT_URL;
    script.async = true;
    script.onload = () => (window.turnstile ? resolve(window.turnstile) : fail());
    script.onerror = fail;
    document.head.appendChild(script);
  });
  return loading;
}

/** Plain wording for a refused check; any other sign-in error is kept as it is. */
export function describeAuthError(error: { code?: string; message: string }): string {
  return error.code === 'captcha_failed'
    ? 'We could not confirm that you are human. Reload the page and try again. If it keeps happening, turn off any ad blocker or VPN for this site.'
    : error.message;
}
