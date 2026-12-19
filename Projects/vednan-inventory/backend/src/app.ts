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
import { registerContract, type Handlers } from './http/route.ts';
import { SESSION_COOKIE, sessionPlugin } from './http/session.ts';
import { sha256 } from './lib/crypto.ts';
import { AppError } from './lib/errors.ts';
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

export const handlers: Handlers = { ...authHandlers, ...userHandlers, ...auditHandlers, ...referenceHandlers, ...catalogueHandlers, ...purchasingHandlers, ...movementHandlers, ...paymentHandlers, ...alertHandlers, ...countHandlers, ...insightHandlers };

export async function buildApp(opts: { db: Db; config: Config; logger?: boolean; extraHandlers?: Handlers }) {
  const { db, config } = opts;
  const app = Fastify({
    logger: opts.logger ?? config.env !== 'test' ? { level: config.env === 'production' ? 'info' : 'debug', redact: ['req.headers.cookie', 'req.headers.authorization'] } : false,
    trustProxy: config.trustProxy,
    bodyLimit: 1_000_000,
  });

  await app.register(helmet, { contentSecurityPolicy: { directives: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] } } });
  await app.register(cors, { origin: config.webOrigins, credentials: true, methods: ['GET', 'POST', 'PATCH', 'DELETE'] });
  await app.register(cookie);
  await app.register(rateLimit, {
    // Counted per signed-in session, not per address: the whole clinic usually shares one
    // internet address, so a per-address limit would let one busy screen block everyone.
    // Signed-out requests are counted per address. Sign-in has its own, stricter limit.
    max: config.requestLimitPerMinute,
    timeWindow: '1 minute',
    keyGenerator: (req) => {
      const session = req.cookies[SESSION_COOKIE];
      return session ? `s:${sha256(session)}` : `ip:${req.ip}`;
    },
    errorResponseBuilder: () => ({ statusCode: 429, error: { code: 'RATE_LIMITED', message: 'Too many requests. Wait a minute and try again.' } }),
  });

  // Cross-site request forgery guard: a browser always sends Origin on POST/PATCH/DELETE;
  // only the web app's own address may change anything.
  app.addHook('onRequest', async (req) => {
    if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') return;
    const origin = req.headers.origin;
    if (origin && !config.webOrigins.includes(origin)) throw new AppError('FORBIDDEN', 403, 'Request from an unknown site');
  });

  sessionPlugin(app, { db, config });

  registerContract(app, { db, config, handlers: { ...handlers, ...opts.extraHandlers } });

  app.get('/health', async () => ({ ok: true }));

  app.setNotFoundHandler((req, reply) => reply.status(404).send({ error: { code: 'NOT_FOUND', message: `No such endpoint: ${req.method} ${req.url.split('?')[0]}` } }));

  app.setErrorHandler((err: FastifyError | AppError, req, reply) => {
    if (err instanceof AppError) {
      return reply.status(err.status).send({ error: { code: err.code, message: err.message, ...(err.fields ? { fields: err.fields } : {}) } });
    }
    if ((err as FastifyError).statusCode === 429) return reply.status(429).send({ error: { code: 'RATE_LIMITED', message: 'Too many requests. Wait a minute and try again.' } });
    if ((err as FastifyError).validation || (err as FastifyError).statusCode === 400)
      return reply.status(400).send({ error: { code: 'VALIDATION_FAILED', message: 'The request could not be read' } });
    // Database rules (triggers in 0001_rules.sql) explain themselves; pass their message on.
    const pg = (err as { cause?: { code?: string; message?: string } }).cause ?? (err as { code?: string; message?: string });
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
