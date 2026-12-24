/**
 * Builds the API server. Kept separate from server.ts so tests can run the
 * whole app in-process against PGlite with app.inject().
 */
import cookie from '@fastify/cookie';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import { API_PREFIX } from '@vednan/shared';
import Fastify, { type FastifyError } from 'fastify';
import type { Config } from './config.ts';
import type { Db } from './db/client.ts';
import { gzipAnswers } from './http/gzip.ts';
import { registerContract, type Handlers } from './http/route.ts';
import { sessionCookie, sessionPlugin } from './http/session.ts';
import { sha256 } from './lib/crypto.ts';
import { AppError } from './lib/errors.ts';
import { mailerFor, type Mailer } from './lib/mail.ts';
import { pusherFor, type Push } from './lib/push.ts';
import { auditHandlers } from './modules/audit.ts';
import { authHandlers } from './modules/auth.ts';
import { catalogueHandlers } from './modules/catalogue.ts';
import { purchasingHandlers } from './modules/purchasing.ts';
import { movementHandlers } from './modules/movements.ts';
import { paymentHandlers } from './modules/payments.ts';
import { alertHandlers } from './modules/alerts.ts';
import { countHandlers } from './modules/counts.ts';
import { insightHandlers } from './modules/insights.ts';
import { referenceHandlers } from './modules/reference.ts';
import { userHandlers } from './modules/users.ts';
import { deletionHandlers } from './modules/deletions.ts';
import { phoneAlertHandlers } from './modules/phone-alerts.ts';

export const handlers: Handlers = { ...authHandlers, ...userHandlers, ...auditHandlers, ...referenceHandlers, ...catalogueHandlers, ...purchasingHandlers, ...movementHandlers, ...paymentHandlers, ...alertHandlers, ...phoneAlertHandlers, ...countHandlers, ...insightHandlers, ...deletionHandlers };

/** Loopback, private and carrier-grade ranges: where a host's own proxy connects from. */
const PRIVATE = /^(::ffff:)?(127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.)|^::1$|^f[cd]/i;

/**
 * Believe only the last `count` addresses of X-Forwarded-For, and only when the connection
 * itself comes from the host's private network. A visitor who reaches the server directly,
 * or adds made-up addresses in front, is still counted and logged under their real one.
 */
function trustedProxies(count: number | false) {
  return count ? (address: string, hop: number) => hop < count && (hop > 0 || PRIVATE.test(address)) : false;
}

/**
 * What Postgres says when a value has no place in it: a number out of range, a date that does not
 * exist, or a character it does not store (such as the zero character some programs copy along).
 */
const UNSTORABLE = new Set(['22003', '22007', '22008', '22021', '22P02', '22P05']);

interface Options {
  db: Db;
  config: Config;
  logger?: boolean;
  extraHandlers?: Handlers;
  mail?: Mailer;
  push?: Push;
  /** Called after every request that may have changed a record. */
  onChange?: () => void;
}

export async function buildApp(opts: Options) {
  const { db, config } = opts;
  const app = Fastify({
    logger: opts.logger ?? config.env !== 'test' ? { level: config.env === 'production' ? 'info' : 'debug', redact: ['req.headers.cookie', 'req.headers.authorization'] } : false,
    trustProxy: trustedProxies(config.trustProxy),
    bodyLimit: 1_000_000,
  });

  const liveSessions = new Set<string>();

  await app.register(helmet, { contentSecurityPolicy: { directives: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] } } });
  await app.register(cors, { origin: config.webOrigins, credentials: true, methods: ['GET', 'POST', 'PATCH', 'DELETE'] });
  await app.register(cookie);
  await app.register(rateLimit, {
    // Counted per signed-in session, not per address: the whole clinic usually shares one
    // internet address, so a per-address limit would let one busy screen block everyone.
    // Signed-out requests are counted per address, and so is any session cookie the server has
    // not confirmed: a made-up one must not get its own allowance. Sign-in has its own,
    // stricter limit, always per address (see registerContract).
    max: config.requestLimitPerMinute,
    timeWindow: '1 minute',
    keyGenerator: (req) => {
      const session = req.cookies[sessionCookie(config)];
      const key = session ? sha256(session) : null;
      return key && liveSessions.has(key) ? `s:${key}` : `ip:${req.ip}`;
    },
    errorResponseBuilder: () => ({ statusCode: 429, error: { code: 'RATE_LIMITED', message: 'Too many requests. Wait a minute and try again.' } }),
  });

  // Cross-site request forgery guard: a browser always sends Origin on POST/PATCH/DELETE;
  // only the web app's own address may change anything, and a request that does not say where
  // it comes from may not either.
  app.addHook('onRequest', async (req) => {
    if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') return;
    if (!config.webOrigins.includes(req.headers.origin ?? '')) throw new AppError('FORBIDDEN', 403, 'Request from an unknown site');
  });

  // Nobody's browser or phone may keep a copy of the clinic's records or of a sign-in, and no search engine may list them.
  app.addHook('onRequest', async (_req, reply) => {
    reply.header('Cache-Control', 'no-store');
    reply.header('X-Robots-Tag', 'noindex, nofollow');
  });

  gzipAnswers(app);
  sessionPlugin(app, { db, config, liveSessions });

  registerContract(app, {
    db,
    config,
    mail: opts.mail ?? mailerFor(config, (msg) => app.log.info(msg)),
    push: opts.push ?? pusherFor(config, (msg) => app.log.warn(msg)),
    handlers: { ...handlers, ...opts.extraHandlers },
    onChange: opts.onChange,
  });

  app.get('/health', async () => ({ ok: true }));

  app.setNotFoundHandler((req, reply) => reply.status(404).send({ error: { code: 'NOT_FOUND', message: `No such endpoint: ${req.method} ${req.url.split('?')[0]}` } }));

  app.setErrorHandler((err: FastifyError | AppError, req, reply) => {
    if (err instanceof AppError) {
      return reply.status(err.status).send({ error: { code: err.code, message: err.message, ...(err.fields ? { fields: err.fields } : {}) } });
    }
    if ((err as FastifyError).statusCode === 429) return reply.status(429).send({ error: { code: 'RATE_LIMITED', message: 'Too many requests. Wait a minute and try again.' } });
    if ((err as FastifyError).validation || (err as FastifyError).statusCode === 400)
      return reply.status(400).send({ error: { code: 'VALIDATION_FAILED', message: 'The request could not be read' } });
    // Too big, or not JSON: the sender's mistake, not a fault of the server.
    const refused = (err as FastifyError).statusCode;
    if (refused === 413 || refused === 415) return reply.status(refused).send({ error: { code: 'VALIDATION_FAILED', message: refused === 413 ? 'This is too much to send at once' : 'The request could not be read' } });
    const pg = (err as { cause?: { code?: string; message?: string } }).cause ?? (err as { code?: string; message?: string });
    if (UNSTORABLE.has(pg?.code ?? '')) return reply.status(400).send({ error: { code: 'VALIDATION_FAILED', message: 'Something here cannot be saved: a number that is too big, or a sign the system does not know. Check what you typed.' } });
    // Database rules (triggers in 0001_rules.sql) explain themselves; pass their message on.
    if (pg?.code === '23514' && pg.message) {
      const m = /^(INVALID_STATE|INSUFFICIENT_STOCK): (.*)$/s.exec(pg.message);
      if (m) return reply.status(409).send({ error: { code: m[1], message: m[2]!.charAt(0).toUpperCase() + m[2]!.slice(1) } });
    }
    if (pg?.code === 'P0001') return reply.status(409).send({ error: { code: 'INVALID_STATE', message: pg.message ?? 'Not allowed' } });
    if (pg?.code === '23505') return reply.status(409).send({ error: { code: 'CONFLICT', message: 'That already exists' } });
    req.log.error({ err }, 'unhandled error');
    return reply.status(500).send({ error: { code: 'INTERNAL', message: 'Something went wrong on the server' } });
  });

  return app;
}

export { API_PREFIX };
