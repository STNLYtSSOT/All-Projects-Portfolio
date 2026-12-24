/**
 * The bot check on the sign-in page (Cloudflare Turnstile). It works by itself in the background;
 * only a visitor it is unsure about sees a box to tick. Each try to sign in uses up one token,
 * and the next one is fetched straight away.
 *
 * Switched on by VITE_TURNSTILE_SITE_KEY at build time. When no token can be had, sign-in is
 * still sent without one: the server decides whether to believe that Cloudflare is down.
 */
import { useCallback, useEffect, useRef, useState } from 'react';

const SCRIPT = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
const WAIT_MS = 12_000;
/** Once there is a box to tick, the person gets time to find it. */
const TICK_MS = 120_000;

export interface Turnstile {
  render(el: HTMLElement, options: Record<string, unknown>): string;
  reset(id: string): void;
  remove(id: string): void;
}

let loading: Promise<Turnstile> | null = null;
function loadTurnstile(): Promise<Turnstile> {
  loading ??= new Promise<Turnstile>((resolve, reject) => {
    const el = document.createElement('script');
    const fail = () => {
      el.remove();
      loading = null;
      reject(new Error('The security check could not load'));
    };
    el.src = SCRIPT;
    el.async = true;
    el.onload = () => {
      const t = (window as { turnstile?: Turnstile }).turnstile;
      if (t) resolve(t);
      else fail();
    };
    el.onerror = fail;
    document.head.append(el);
  });
  return loading;
}

export function createBotCheck(el: HTMLElement, siteKey: string, onAsk: (ask: boolean) => void, load: () => Promise<Turnstile> = loadTurnstile) {
  let turnstile: Turnstile | null = null;
  let id: string | null = null;
  let token: string | null = null;
  let failed = false;
  let closed = false;
  let waiter: ((token: string | undefined) => void) | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const settle = (t?: string) => {
    clearTimeout(timer);
    const w = waiter;
    waiter = null;
    w?.(t);
  };
  const giveUpAfter = (ms: number) => {
    clearTimeout(timer);
    timer = setTimeout(() => settle(), ms);
  };
  const again = () => {
    failed = false;
    if (turnstile && id !== null) turnstile.reset(id);
  };

  const start = async () => {
    try {
      const t = await load();
      if (closed || id !== null) return;
      turnstile = t;
      id = t.render(el, {
        sitekey: siteKey,
        theme: 'light',
        appearance: 'interaction-only',
        size: el.clientWidth >= 300 ? 'flexible' : 'compact',
        'response-field': false,
        callback: (value: string) => {
          failed = false;
          onAsk(false);
          if (waiter) {
            settle(value);
            again();
          } else token = value;
        },
        'expired-callback': () => {
          token = null;
        },
        'before-interactive-callback': () => {
          onAsk(true);
          if (waiter) giveUpAfter(TICK_MS);
        },
        'error-callback': () => {
          failed = true;
          settle();
          return true;
        },
        'unsupported-callback': () => {
          failed = true;
          settle();
        },
      });
    } catch {
      failed = true;
      settle();
    }
  };
  void start();

  return {
    /** A fresh token, or undefined when there is none to be had. Each one is handed out once. */
    take(): Promise<string | undefined> {
      if (token) {
        const t = token;
        token = null;
        again();
        return Promise.resolve(t);
      }
      return new Promise((resolve) => {
        settle();
        waiter = resolve;
        giveUpAfter(WAIT_MS);
        if (!failed) return;
        if (id === null) {
          failed = false;
          void start();
        } else again();
      });
    },
    close() {
      closed = true;
      settle();
      if (turnstile && id !== null) turnstile.remove(id);
    },
  };
}

/** `box` goes on an empty div where the tick box may appear; `ask` is true while there is one to tick. */
export function useBotCheck() {
  const siteKey = import.meta.env.VITE_TURNSTILE_SITE_KEY;
  const box = useRef<HTMLDivElement>(null);
  const check = useRef<ReturnType<typeof createBotCheck> | null>(null);
  const [ask, setAsk] = useState(false);
  useEffect(() => {
    if (!siteKey || !box.current) return;
    const c = createBotCheck(box.current, siteKey, setAsk);
    check.current = c;
    return () => {
      check.current = null;
      c.close();
    };
  }, [siteKey]);
  const take = useCallback(() => check.current?.take() ?? Promise.resolve(undefined), []);
  return { box, ask, take };
}
