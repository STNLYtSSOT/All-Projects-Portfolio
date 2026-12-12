/**
 * Settings read from the environment once at start-up. A missing or weak value
 * stops the server with a clear message instead of failing later.
 */
import { z } from 'zod';

const Env = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().default(3000),
  HOST: z.string().default('0.0.0.0'),
  /** postgres://… (Neon) or pglite://./.data/dev for a local database with no install. */
  DATABASE_URL: z.string().min(1, 'DATABASE_URL is not set'),
  /** 32 random bytes, base64. Encrypts authenticator secrets at rest. Generate: openssl rand -base64 32 */
  APP_KEY: z
    .string()
    .refine((v) => Buffer.from(v, 'base64').length === 32, 'APP_KEY must be 32 random bytes in base64 (openssl rand -base64 32)'),
  /** The web app's address, for CORS. Several can be given, comma separated. */
  WEB_ORIGIN: z.string().default('http://localhost:5173'),
  /** Cookies need HTTPS in production. */
  COOKIE_SECURE: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => (v === undefined ? undefined : v === 'true')),
  /** Behind Render/Railway/Cloudflare the client IP comes from X-Forwarded-For. */
  TRUST_PROXY: z.enum(['true', 'false']).default('false').transform((v) => v === 'true'),
  /** A session ends after this long even if it is in use. */
  SESSION_MAX_HOURS: z.coerce.number().int().min(1).max(24).default(12),
  /** Sign-in attempts allowed per minute from one address. */
  LOGIN_LIMIT_PER_MINUTE: z.coerce.number().int().min(1).default(10),
  /** Optional. Sends the daily alert email through Resend (resend.com, free for 100 a day). */
  RESEND_API_KEY: z.string().optional(),
  /** The sender, on a domain verified with Resend. */
  MAIL_FROM: z.string().default('Vednan Stock <alerts@example.com>'),
  /** Hour of the day (UTC, which is Ghana time) after which the daily alert email goes out. */
  DIGEST_HOUR: z.coerce.number().int().min(0).max(23).default(7),
});

export type Config = {
  env: 'development' | 'test' | 'production';
  port: number;
  host: string;
  databaseUrl: string;
  appKey: Buffer;
  webOrigins: string[];
  cookieSecure: boolean;
  trustProxy: boolean;
  sessionMaxHours: number;
  loginLimitPerMinute: number;
  resendApiKey: string | null;
  mailFrom: string;
  digestHour: number;
};

export function loadConfig(source: Record<string, string | undefined> = process.env): Config {
  const parsed = Env.safeParse(source);
  if (!parsed.success) {
    const lines = parsed.error.issues.map((i) => `  ${i.path.join('.')}: ${i.message}`);
    throw new Error(`Server settings are not valid:\n${lines.join('\n')}`);
  }
  const e = parsed.data;
  return {
    env: e.NODE_ENV,
    port: e.PORT,
    host: e.HOST,
    databaseUrl: e.DATABASE_URL,
    appKey: Buffer.from(e.APP_KEY, 'base64'),
    webOrigins: e.WEB_ORIGIN.split(',').map((s) => s.trim()).filter(Boolean),
    cookieSecure: e.COOKIE_SECURE ?? e.NODE_ENV === 'production',
    trustProxy: e.TRUST_PROXY,
    sessionMaxHours: e.SESSION_MAX_HOURS,
    loginLimitPerMinute: e.LOGIN_LIMIT_PER_MINUTE,
    resendApiKey: e.RESEND_API_KEY || null,
    mailFrom: e.MAIL_FROM,
    digestHour: e.DIGEST_HOUR,
  };
}
