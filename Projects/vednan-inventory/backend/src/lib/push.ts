/**
 * Notifications on phones and computers (Web Push), without an app store or an account anywhere.
 * The browser gives us an address at its maker (Google, Apple, Mozilla or Microsoft); what we
 * send there is encrypted, so only that browser can read it, and signed, so nobody else can
 * send to it. The signing key is made from APP_KEY: there is nothing extra to set up or keep.
 */
import { createECDH, hkdfSync } from 'node:crypto';
import { generateRequestDetails } from 'web-push';
import type { Config } from '../config.ts';

export interface Note {
  title: string;
  body: string;
  /** The page that "View now" opens. */
  url: string;
  /** A note with the same tag takes the place of the one before it. */
  tag?: string;
}
export interface Subscription {
  endpoint: string;
  p256dh: string;
  auth: string;
}
/** 'gone': the browser no longer takes messages (notifications blocked, app removed), so it can be forgotten. */
export type PushResult = 'sent' | 'gone' | 'failed';
export interface Push {
  publicKey: string;
  send: (to: Subscription, note: Note, now?: Date) => Promise<PushResult>;
}
/** Delivers one request and answers with the HTTP status. The tests put their own here. */
export type Post = (url: string, headers: Record<string, string>, body: Uint8Array<ArrayBuffer>) => Promise<number>;

/** A phone that is off or has no internet gets it when it is back, up to this long after. */
const KEEP_SECONDS = 3 * 24 * 3600;

/** The makers of browsers. The server must never be sent to any other address, such as one inside its own network. */
const MAKERS = [/^fcm\.googleapis\.com$/, /(^|\.)push\.apple\.com$/, /(^|\.)push\.services\.mozilla\.com$/, /(^|\.)notify\.windows\.com$/];

export function isPushAddress(endpoint: string): boolean {
  if (!URL.canParse(endpoint)) return false;
  const u = new URL(endpoint);
  return u.protocol === 'https:' && !u.port && !u.username && !u.password && MAKERS.some((m) => m.test(u.hostname));
}

/** Whether a message can be encrypted for this key: it has to be a real point on the curve. */
export function isPushKey(p256dh: string): boolean {
  const mine = createECDH('prime256v1');
  mine.generateKeys();
  try {
    mine.computeSecret(Buffer.from(p256dh, 'base64url'));
    return true;
  } catch {
    return false;
  }
}

/** The number of points on the P-256 curve: a private key is any number from 1 up to one less. */
const P256_ORDER = 0xffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551n;

function keysFrom(appKey: Buffer) {
  const seed = Buffer.from(hkdfSync('sha256', appKey, '', 'vednan-push-v1', 48));
  const d = (BigInt(`0x${seed.toString('hex')}`) % (P256_ORDER - 1n)) + 1n;
  const secret = Buffer.from(d.toString(16).padStart(64, '0'), 'hex');
  const pair = createECDH('prime256v1');
  pair.setPrivateKey(secret);
  return { publicKey: pair.getPublicKey().toString('base64url'), privateKey: secret.toString('base64url') };
}

const overTheInternet: Post = async (url, headers, body) => {
  const res = await fetch(url, { method: 'POST', headers, body, redirect: 'error', signal: AbortSignal.timeout(15_000) });
  await res.body?.cancel();
  return res.status;
};

export function pusherFor(config: Config, log: (msg: string) => void, { post = overTheInternet, pausesMs = [2_000, 10_000] }: { post?: Post; pausesMs?: number[] } = {}): Push {
  const keys = keysFrom(config.appKey);
  // Who to contact about these messages; the makers ask for it, and Apple refuses a made-up one.
  const subject = config.webOrigins.find((o) => o.startsWith('https://')) ?? 'mailto:alerts@example.com';
  return {
    publicKey: keys.publicKey,
    async send(to, note, now = new Date()) {
      if (!isPushAddress(to.endpoint)) return 'gone';
      for (let attempt = 0; ; attempt++) {
        let status = 0;
        try {
          const { headers, body } = generateRequestDetails({ endpoint: to.endpoint, keys: { p256dh: to.p256dh, auth: to.auth } }, JSON.stringify({ ...note, at: now.getTime() }), {
            vapidDetails: { subject, ...keys },
            TTL: KEEP_SECONDS,
            // Otherwise a phone lying on a table only hears of it when it next wakes up.
            urgency: 'high',
          });
          delete headers['Content-Length'];
          status = await post(to.endpoint, Object.fromEntries(Object.entries(headers).map(([k, v]) => [k, String(v)])), new Uint8Array(body));
        } catch (err) {
          log(`Notification not delivered to ${new URL(to.endpoint).hostname}: ${err instanceof Error ? err.message : String(err)}`);
        }
        if (status >= 200 && status < 300) return 'sent';
        if (status === 404 || status === 410) return 'gone';
        const busy = status === 0 || status === 429 || status >= 500;
        if (!busy) log(`Notification refused by ${new URL(to.endpoint).hostname}: ${status}`);
        const pause = pausesMs[attempt];
        if (!busy || pause === undefined) return 'failed';
        await new Promise((r) => setTimeout(r, pause));
      }
    },
  };
}
