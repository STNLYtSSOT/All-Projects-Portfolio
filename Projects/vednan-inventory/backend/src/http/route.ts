/**
 * Registers every endpoint in the shared contract on Fastify, so the server,
 * the web app and the mocks can never disagree:
 * - params, query and body are parsed with the contract's Zod schemas (400 with field errors)
 * - access is checked from the contract (public, any session, or role permissions)
 * - until a new account is set up (new PIN/password, 2FA for Admin/Manager) only setup endpoints work
 * - the response is parsed with the contract's schema before it leaves, which also drops
 *   any field the schema does not list (no hash or secret can leak by accident)
 * Endpoints not built yet answer 501.
 */
import { API_PREFIX, canAny, contract, type EndpointName, type ResponseOf } from '@vednan/shared';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import type { Config } from '../config.ts';
import type { Db } from '../db/client.ts';
import { AppError, forbidden } from '../lib/errors.ts';
import type { Mailer } from '../lib/mail.ts';
import type { Push } from '../lib/push.ts';
import { CHANGES_NOTHING, SHARED, shareAnswersOf } from '../lib/shared-answers.ts';
import { gzipped, squeeze } from './gzip.ts';
import type { Auth } from './session.ts';

export interface Ctx {
  db: Db;
  config: Config;
  mail: Mailer;
  push: Push;
  auth: Auth | null;
  req: FastifyRequest;
  reply: FastifyReply;
  now: Date;
  ip: string | null;
  /** Short device description for the audit log, e.g. "Chrome on Windows". */
  device: string | null;
}

type E = typeof contract;
type Out<S> = S extends z.ZodType ? z.output<S> : undefined;
export interface Input<N extends EndpointName> {
  params: Out<E[N] extends { params: infer P } ? P : undefined>;
  query: Out<E[N] extends { query: infer Q } ? Q : undefined>;
  body: Out<E[N] extends { body: infer B } ? B : undefined>;
  ctx: Ctx;
}
/** A handler returns the response data; a signed-in user is guaranteed unless the endpoint is public. */
export type Handler<N extends EndpointName> = (input: Input<N>) => Promise<ResponseOf<N> | z.input<E[N]['response']>>;
export type Handlers = { [N in EndpointName]?: Handler<N> };

/** What a user may still do while their account setup is unfinished. */
const SETUP_ALLOWED = new Set<EndpointName>(['login', 'logout', 'me', 'changePin', 'changePassword', 'startMfaSetup', 'confirmMfaSetup']);

export function fieldErrors(err: z.ZodError): Record<string, string[]> {
  const fields: Record<string, string[]> = {};
  for (const issue of err.issues) (fields[issue.path.join('.') || '_'] ??= []).push(issue.message);
  return fields;
}

function parse<S extends z.ZodType>(schema: S | undefined, value: unknown, where: string) {
  if (!schema) return undefined;
  const r = schema.safeParse(value ?? (where === 'body' ? {} : value));
  if (!r.success) throw new AppError('VALIDATION_FAILED', 400, 'Some fields need fixing', fieldErrors(r.error));
  return r.data;
}

/** "Chrome on Windows" from a User-Agent header; good enough to recognise a device in a list. */
export function describeDevice(ua: string | undefined): string | null {
  if (!ua) return null;
  const browser = /Edg\//.test(ua) ? 'Edge' : /OPR\//.test(ua) ? 'Opera' : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : 'Browser';
  const os = /Android/.test(ua) ? 'Android' : /iPhone|iPad/.test(ua) ? 'iPhone/iPad' : /Windows/.test(ua) ? 'Windows' : /Mac OS X/.test(ua) ? 'Mac' : /Linux/.test(ua) ? 'Linux' : 'unknown system';
  return `${browser} on ${os}`;
}

export function registerContract(app: FastifyInstance, deps: { db: Db; config: Config; mail: Mailer; push: Push; handlers: Handlers; onChange?: () => void }) {
  const shared = shareAnswersOf(deps.db, deps.config.sharedAnswerSeconds * 1000);
  for (const name of Object.keys(contract) as EndpointName[]) {
    const e = contract[name] as E[EndpointName];
    const handler = deps.handlers[name] as Handler<EndpointName> | undefined;
    const url = API_PREFIX + e.path;
    app.route({
      method: e.method,
      url,
      // Sign-in is the target of password guessing: few tries a minute per address,
      // on top of the per-account lock after 5 wrong tries.
      config: name === 'login' ? { endpoint: name, rateLimit: { max: deps.config.loginLimitPerMinute, timeWindow: '1 minute', keyGenerator: (req: FastifyRequest) => `ip:${req.ip}` } } : { endpoint: name },
      handler: async (req, reply) => {
        if (!handler) throw new AppError('INTERNAL', 501, 'This part of the system is not built yet');
        const auth = req.auth;
        if (e.access !== 'public') {
          if (!auth) throw new AppError('UNAUTHENTICATED', 401, 'Please sign in');
          if (auth.setupNeeded.length > 0 && !SETUP_ALLOWED.has(name)) throw forbidden('Finish setting up your account first');
          if (e.access !== 'session' && !canAny(auth.user.role, e.access)) throw forbidden();
        }
        const input = {
          params: parse('params' in e ? e.params : undefined, req.params, 'params'),
          query: parse('query' in e ? e.query : undefined, req.query, 'query'),
          body: parse('body' in e ? e.body : undefined, req.body, 'body'),
          ctx: {
            db: deps.db,
            config: deps.config,
            mail: deps.mail,
            push: deps.push,
            auth,
            req,
            reply,
            now: new Date(),
            ip: req.ip ?? null,
            device: describeDevice(req.headers['user-agent']),
          },
        } as Input<EndpointName>;
        const checked = (result: unknown) => {
          const out = e.response.safeParse(result);
          if (out.success) return out;
          req.log.error({ endpoint: name, issues: out.error.issues }, 'response does not match the contract');
          throw new AppError('INTERNAL', 500, 'Something went wrong on the server');
        };
        if (auth && SHARED.has(name)) {
          const key = JSON.stringify([name, auth.user.role, input.ctx.now.toISOString().slice(0, 10), input.params, input.query]);
          const answer = (await shared.get(key, async () => {
            const json = JSON.stringify(checked(await handler(input)).data);
            return { json, gz: await squeeze(json) };
          })) as { json: string; gz: Buffer | null };
          reply.type('application/json; charset=utf-8');
          return answer.gz && gzipped(req, reply) ? reply.send(answer.gz) : reply.send(answer.json);
        }
        let result;
        try {
          result = await handler(input);
        } finally {
          if (e.method !== 'GET' && !CHANGES_NOTHING.has(name)) {
            shared.forget();
            deps.onChange?.();
          }
        }
        if (reply.sent) return reply;
        const out = checked(result);
        return reply.status('status' in e && e.status ? e.status : 200).send(out.data);
      },
    });
  }
}

declare module 'fastify' {
  interface FastifyContextConfig {
    endpoint?: EndpointName;
  }
}
