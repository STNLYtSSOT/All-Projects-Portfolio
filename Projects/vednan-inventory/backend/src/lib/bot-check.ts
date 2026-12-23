/**
 * The bot check on sign-in (Cloudflare Turnstile). The page gets a one-time token from
 * Cloudflare; here the server asks Cloudflare whether that token is real.
 *
 * It is an extra lock on top of the account lock, the limit per address and the phone code, so
 * trouble at Cloudflare must not close the clinic's only way in: when Cloudflare cannot answer,
 * sign-in goes on without it. A page that sends no token is only believed if this server sees
 * for itself that Cloudflare is down; otherwise any robot could just leave the token out.
 *
 * Off when TURNSTILE_SECRET_KEY is not set. Taking that setting away also switches it off in an emergency.
 */
import type { Config } from '../config.ts';
import { AppError } from './errors.ts';

const HOST = 'https://challenges.cloudflare.com/turnstile/v0';
const WAIT_MS = 4_000;
/** How long one look at whether Cloudflare is up is trusted. */
const LOOK_MS = 30_000;

type Log = { warn: (obj: object, msg: string) => void; error: (obj: object, msg: string) => void };
type Verdict = 'human' | 'refused' | 'unavailable' | 'bad_setup';

async function verify(secret: string, token: string): Promise<Verdict> {
  try {
    const res = await fetch(`${HOST}/siteverify`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ secret, response: token }),
      signal: AbortSignal.timeout(WAIT_MS),
    });
    const out = (await res.json()) as { success?: boolean; 'error-codes'?: string[] };
    if (out.success === true) return 'human';
    const codes = out['error-codes'] ?? [];
    if (codes.includes('invalid-input-secret') || codes.includes('missing-input-secret')) return 'bad_setup';
    if (res.status >= 500 || out.success !== false || codes.includes('internal-error')) return 'unavailable';
    return 'refused';
  } catch {
    return 'unavailable';
  }
}

let looked: { at: number; up: Promise<boolean> } | null = null;

/** Can visitors get the check at all right now? Both the page's script and the answers must work. */
function cloudflareIsUp(secret: string): Promise<boolean> {
  if (!looked || Date.now() - looked.at > LOOK_MS) {
    const script = fetch(`${HOST}/api.js`, { signal: AbortSignal.timeout(WAIT_MS) }).then(
      async (r) => {
        await r.body?.cancel();
        return r.ok;
      },
      () => false,
    );
    // Any clear answer will do; Cloudflare's test key says yes to everything.
    const up = Promise.all([script, verify(secret, 'none')]).then(([a, b]) => a && (b === 'refused' || b === 'human'));
    looked = { at: Date.now(), up };
  }
  return looked.up;
}

/** For the tests. */
export const forgetLook = () => {
  looked = null;
};

/** Passes, or throws BOT_CHECK. Called before the account is looked at, so a robot cannot even lock one. */
export async function requireHuman(config: Config, token: string | undefined, log: Log): Promise<void> {
  const secret = config.turnstileSecret;
  if (!secret) return;
  if (token) {
    const verdict = await verify(secret, token);
    if (verdict === 'human') return;
    if (verdict === 'bad_setup') return log.error({}, 'Bot check is OFF: Cloudflare does not accept TURNSTILE_SECRET_KEY');
    if (verdict === 'unavailable') return log.warn({}, 'Bot check skipped: Cloudflare did not answer');
    throw new AppError('BOT_CHECK', 403, 'The security check ran out. Try again.');
  }
  if (!(await cloudflareIsUp(secret))) return log.warn({}, 'Bot check skipped: Cloudflare is not reachable or TURNSTILE_SECRET_KEY is wrong');
  throw new AppError('BOT_CHECK', 403, 'The security check did not load. Reload the page and try again.');
}
