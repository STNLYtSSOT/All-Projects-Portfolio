/**
 * Settings read from the environment once at start-up. A missing or weak value
 * stops the server with a clear message instead of failing later.
 */
import { z } from 'zod';

const Env = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().default(3000),
  HOST: z.string().default('0.0.0.0'),
  /** postgres://… (Render) or pglite://./.data/dev for a local database with no install. */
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
  /**
   * How many proxies stand in front of the server ("true" means 1; Render has 2). Each adds
   * the address it saw to the end of X-Forwarded-For; anything before that was sent by the
   * visitor and can be made up, so only this many are believed.
   */
  TRUST_PROXY: z
    .union([z.enum(['true', 'false']), z.coerce.number().int().min(1).max(5)])
    .default('false')
    .transform((v) => (v === 'true' ? 1 : v === 'false' ? false : v)),
  /** A session ends after this long even if it is in use. */
  SESSION_MAX_HOURS: z.coerce.number().int().min(1).max(24).default(12),
  /** Sign-in attempts allowed per minute from one address. */
  LOGIN_LIMIT_PER_MINUTE: z.coerce.number().int().min(1).default(10),
  /** API requests allowed per minute for one signed-in session (or one address when signed out). */
  REQUEST_LIMIT_PER_MINUTE: z.coerce.number().int().min(60).default(600),
  /** How long people who open the same screen share one answer (any change ends it at once). 0 turns sharing off. */
  SHARED_ANSWER_SECONDS: z.coerce.number().int().min(0).max(300).default(20),
  /** Connections to the database. Each one takes several MB there, so a 256 MB database wants few. */
  DATABASE_CONNECTIONS: z.coerce.number().int().min(2).max(50).default(4),
  /** Optional. Sends the account-lock and daily alert emails through Resend (resend.com, free for 100 a day). */
  RESEND_API_KEY: z.string().optional(),
  /** The sender, on a domain verified with Resend. */
  MAIL_FROM: z.string().default('Vednan Stock <alerts@example.com>'),
  /** Optional. Secret key of the Cloudflare Turnstile widget on the sign-in page; the web app is built with its site key. */
  TURNSTILE_SECRET_KEY: z.string().optional(),
  /** The test site only: "true" fills an empty database with made-up records. Never set it on the live server. */
  SAMPLE_DATA: z.enum(['true', 'false']).default('false').transform((v) => v === 'true'),
  /** With SAMPLE_DATA: the first password of the three made-up administrators. */
  SAMPLE_PASSWORD: z.string().optional(),
  /** Hour of the day (UTC, which is Ghana time) after which the daily alert email goes out. */
  DIGEST_HOUR: z.coerce.number().int().min(0).max(23).default(7),
  /** Nightly backups: hour (UTC) after which the day's backup is taken. Set to "off" to stop them. */
  BACKUP_HOUR: z.union([z.literal('off'), z.coerce.number().int().min(0).max(23)]).default(1),
  /** Folder for backup files on the server. */
  BACKUP_DIR: z.string().default('./backups'),
  /** How many backup files to keep in BACKUP_DIR (the bucket has its own rules). */
  BACKUP_KEEP: z.coerce.number().int().min(1).max(365).default(14),
  /** Optional off-site copy: an S3 or Cloudflare R2 bucket address, e.g. https://<account>.r2.cloudflarestorage.com/vednan-backups */
  BACKUP_S3_URL: z.string().url().optional(),
  BACKUP_S3_KEY_ID: z.string().optional(),
  BACKUP_S3_SECRET: z.string().optional(),
  /** "auto" for R2; the bucket's region for AWS S3. */
  BACKUP_S3_REGION: z.string().default('auto'),
});

export type Config = {
  env: 'development' | 'test' | 'production';
  port: number;
  host: string;
  databaseUrl: string;
  appKey: Buffer;
  webOrigins: string[];
  cookieSecure: boolean;
  trustProxy: number | false;
  sessionMaxHours: number;
  loginLimitPerMinute: number;
  /** A refused sign-in is never answered sooner than this, so the time it takes tells nothing about the username. */
  signInRefusalMs: number;
  requestLimitPerMinute: number;
  sharedAnswerSeconds: number;
  databaseConnections: number;
  resendApiKey: string | null;
  mailFrom: string;
  turnstileSecret: string | null;
  digestHour: number;
  /** First password of the sample administrators; null when there is to be no sample data. */
  samplePassword: string | null;
  backup: {
    hour: number | null;
    dir: string;
    keep: number;
    s3: { url: string; keyId: string; secret: string; region: string } | null;
  };
};

export function loadConfig(source: Record<string, string | undefined> = process.env): Config {
  const parsed = Env.safeParse(source);
  if (!parsed.success) {
    const lines = parsed.error.issues.map((i) => `  ${i.path.join('.')}: ${i.message}`);
    throw new Error(`Server settings are not valid:\n${lines.join('\n')}`);
  }
  const e = parsed.data;
  if (e.BACKUP_S3_URL && (!e.BACKUP_S3_KEY_ID || !e.BACKUP_S3_SECRET)) throw new Error('Server settings are not valid:\n  BACKUP_S3_KEY_ID and BACKUP_S3_SECRET are needed with BACKUP_S3_URL');
  const webOrigins = e.WEB_ORIGIN.split(',').map((s) => s.trim()).filter(Boolean);
  if (e.NODE_ENV === 'production' && (!webOrigins.length || webOrigins.some((o) => !o.startsWith('https://'))))
    throw new Error("Server settings are not valid:\n  WEB_ORIGIN must be the web app's https:// address in production");
  if (e.NODE_ENV === 'production' && e.RESEND_API_KEY && e.MAIL_FROM.includes('@example.com'))
    throw new Error('Server settings are not valid:\n  MAIL_FROM must be an address on your own domain when RESEND_API_KEY is set');
  // Cloudflare's published test keys let everyone, or no one, through.
  if (e.NODE_ENV === 'production' && /^[123]x0{10,}/.test(e.TURNSTILE_SECRET_KEY?.trim() ?? ''))
    throw new Error('Server settings are not valid:\n  TURNSTILE_SECRET_KEY is a test key; use the real one from Cloudflare');
  if (e.SAMPLE_DATA && (e.SAMPLE_PASSWORD?.length ?? 0) < 12) throw new Error('Server settings are not valid:\n  SAMPLE_PASSWORD of at least 12 characters is needed with SAMPLE_DATA');
  return {
    env: e.NODE_ENV,
    port: e.PORT,
    host: e.HOST,
    databaseUrl: e.DATABASE_URL,
    appKey: Buffer.from(e.APP_KEY, 'base64'),
    webOrigins,
    cookieSecure: e.COOKIE_SECURE ?? (e.NODE_ENV === 'production' || webOrigins.some((o) => o.startsWith('https://'))),
    trustProxy: e.TRUST_PROXY,
    sessionMaxHours: e.SESSION_MAX_HOURS,
    loginLimitPerMinute: e.LOGIN_LIMIT_PER_MINUTE,
    signInRefusalMs: e.NODE_ENV === 'production' ? 400 : 0,
    requestLimitPerMinute: e.REQUEST_LIMIT_PER_MINUTE,
    sharedAnswerSeconds: e.SHARED_ANSWER_SECONDS,
    databaseConnections: e.DATABASE_CONNECTIONS,
    resendApiKey: e.RESEND_API_KEY || null,
    mailFrom: e.MAIL_FROM,
    turnstileSecret: e.TURNSTILE_SECRET_KEY?.trim() || null,
    digestHour: e.DIGEST_HOUR,
    samplePassword: e.SAMPLE_DATA ? (e.SAMPLE_PASSWORD ?? null) : null,
    backup: {
      hour: e.BACKUP_HOUR === 'off' ? null : e.BACKUP_HOUR,
      dir: e.BACKUP_DIR,
      keep: e.BACKUP_KEEP,
      s3: e.BACKUP_S3_URL ? { url: e.BACKUP_S3_URL.replace(/\/+$/, ''), keyId: e.BACKUP_S3_KEY_ID ?? '', secret: e.BACKUP_S3_SECRET ?? '', region: e.BACKUP_S3_REGION } : null,
    },
  };
}
