/**
 * Builds MSW handlers straight from the shared contract. Each mock route:
 * - matches the contract's method and path under /api/v1
 * - enforces the same access rules (session + role permissions) as the API
 * - validates params, query and body with the contract's Zod schemas (400 on failure)
 * - validates its own response against the contract (500 if a mock drifts)
 */
import { DEMO_JOURNAL_KEY } from '../lib/demo.ts';
import { delay, http, HttpResponse } from 'msw';
import { z } from 'zod';
import {
  API_PREFIX,
  canAny,
  contract,
  type ApiError,
  type Endpoint,
  type EndpointName,
  type ErrorCode,
  type ParsedBodyOf,
  type ParsedQueryOf,
  type ResponseOf,
} from '@vednan/shared';
import { idTape, MockApiError, type Ctx } from './ops.ts';
import { createSeedDb } from './seed.ts';
import type { MockDb, UserRow } from './store.ts';

let db: MockDb | null = null;
export const mockOptions = { latencyMs: 0 };

const SESSION_KEY = 'vednan-mock-session';
const storage = () => (typeof sessionStorage === 'undefined' ? null : sessionStorage);

/**
 * The real API keeps the session in a cookie; the demo keeps the signed-in username
 * in sessionStorage so a page reload does not sign you out.
 */
export function rememberSession(username: string | null) {
  if (username) storage()?.setItem(SESSION_KEY, username);
  else storage()?.removeItem(SESSION_KEY);
}

/*
 * Demo changes survive a page reload: the seed is the same every time, so instead of
 * saving ~7 MB of data we keep a short journal of the changes made in this browser tab
 * and replay them (with the same ids) when the page loads.
 */
const JOURNAL_KEY = DEMO_JOURNAL_KEY;
interface JournalEntry {
  name: EndpointName;
  params: Record<string, string>;
  body: unknown;
  userId: string | null;
  now: string;
  ids: string[];
}
const NOT_JOURNALLED = new Set<EndpointName>(['login', 'logout']);
const resolvers = new Map<EndpointName, (args: RouteArgs<EndpointName>) => unknown>();

function readJournal(): JournalEntry[] {
  try {
    return JSON.parse(storage()?.getItem(JOURNAL_KEY) ?? '[]') as JournalEntry[];
  } catch {
    return [];
  }
}

function replay(store: MockDb) {
  for (const entry of readJournal()) {
    const resolve = resolvers.get(entry.name);
    const e = contract[entry.name] as Endpoint;
    if (!resolve) continue;
    const user = store.users.find((u) => u.id === entry.userId) ?? null;
    idTape.replay = [...entry.ids];
    try {
      void resolve({
        db: store,
        user,
        ctx: { db: store, userId: entry.userId, now: entry.now },
        params: (e.params ? e.params.parse(entry.params) : {}) as never,
        query: undefined as never,
        body: (e.body ? e.body.parse(entry.body) : undefined) as never,
        request: new Request('http://replay.local'),
      });
    } catch {
      /* a change that no longer applies is skipped */
    }
    idTape.replay = [];
  }
}

export function getDb(): MockDb {
  if (!db) {
    db = createSeedDb();
    replay(db);
    const username = storage()?.getItem(SESSION_KEY);
    db.sessionUserId = db.users.find((u) => u.username === username && u.isActive)?.id ?? null;
  }
  return db;
}

/** Fresh demo data (tests call this between cases; the demo's "Reset demo data" too). */
export function resetDb(today?: string): MockDb {
  storage()?.removeItem(JOURNAL_KEY);
  db = createSeedDb(today);
  return db;
}

type ParamsOut<N extends EndpointName> = (typeof contract)[N] extends { params: infer P extends z.ZodType }
  ? z.output<P>
  : Record<string, never>;

export interface RouteArgs<N extends EndpointName> {
  db: MockDb;
  user: UserRow | null;
  ctx: Ctx;
  params: ParamsOut<N>;
  query: ParsedQueryOf<N>;
  body: ParsedBodyOf<N>;
  request: Request;
}

export function errorResponse(code: ErrorCode, status: number, message: string, fields?: Record<string, string[]>) {
  const body: ApiError = { error: { code, message, ...(fields ? { fields } : {}) } };
  return HttpResponse.json(body, { status });
}

function zodFields(err: z.ZodError): Record<string, string[]> {
  const fields: Record<string, string[]> = {};
  for (const issue of err.issues) {
    const key = issue.path.join('.') || '_';
    (fields[key] ??= []).push(issue.message);
  }
  return fields;
}

function readQuery(url: URL): Record<string, string | string[]> {
  const out: Record<string, string | string[]> = {};
  for (const key of new Set(url.searchParams.keys())) {
    const all = url.searchParams.getAll(key);
    out[key] = all.length > 1 ? all : (all[0] as string);
  }
  return out;
}

export function route<N extends EndpointName>(
  name: N,
  resolve: (args: RouteArgs<N>) => ResponseOf<N> | Response | Promise<ResponseOf<N> | Response>,
) {
  const e = contract[name] as Endpoint;
  const method = e.method.toLowerCase() as 'get' | 'post' | 'patch' | 'delete';
  resolvers.set(name, resolve as never);
  return http[method](`*${API_PREFIX}${e.path}`, async ({ request, params }) => {
    if (mockOptions.latencyMs) await delay(mockOptions.latencyMs);
    const store = getDb();
    const user = store.users.find((u) => u.id === store.sessionUserId && u.isActive) ?? null;

    if (e.access !== 'public') {
      if (!user) return errorResponse('UNAUTHENTICATED', 401, 'Please sign in');
      if (Array.isArray(e.access) && !canAny(user.role, e.access))
        return errorResponse('FORBIDDEN', 403, 'Your role cannot do this');
    }

    try {
      const parsedParams = e.params ? e.params.parse(params) : {};
      const parsedQuery = e.query ? e.query.parse(readQuery(new URL(request.url))) : undefined;
      let parsedBody: unknown;
      if (e.body) {
        const raw = await request.json().catch(() => {
          throw new MockApiError('VALIDATION_FAILED', 400, 'Body must be JSON');
        });
        parsedBody = e.body.parse(raw);
      }
      const ctx: Ctx = { db: store, userId: user?.id ?? null, now: new Date().toISOString() };
      const journalled = e.method !== 'GET' && !NOT_JOURNALLED.has(name) && storage();
      idTape.record = journalled ? [] : null;
      const result = await resolve({
        db: store,
        user,
        ctx,
        params: parsedParams as ParamsOut<N>,
        query: parsedQuery as ParsedQueryOf<N>,
        body: parsedBody as ParsedBodyOf<N>,
        request,
      });
      const ids = idTape.record ?? [];
      idTape.record = null;
      if (result instanceof Response) return result;
      if (journalled) {
        const entry: JournalEntry = { name, params: { ...(params as Record<string, string>) }, body: parsedBody, userId: ctx.userId, now: ctx.now, ids };
        try {
          storage()?.setItem(JOURNAL_KEY, JSON.stringify([...readJournal(), entry]));
        } catch {
          /* storage full: the change still applies until the page reloads */
        }
      }

      const checked = e.response.safeParse(result);
      if (!checked.success) {
        const msg = `Mock for ${name} does not match the contract: ${JSON.stringify(zodFields(checked.error))}`;
        console.error(msg);
        return errorResponse('INTERNAL', 500, msg);
      }
      return HttpResponse.json(checked.data as never, { status: e.status ?? 200 });
    } catch (err) {
      idTape.record = null;
      if (err instanceof z.ZodError)
        return errorResponse('VALIDATION_FAILED', 400, 'Some fields need attention', zodFields(err));
      if (err instanceof MockApiError) return errorResponse(err.code, err.status, err.message, err.fields);
      console.error(err);
      return errorResponse('INTERNAL', 500, err instanceof Error ? err.message : 'Unexpected error');
    }
  });
}

/* ---------- List helpers shared by handlers ---------- */

export interface PageInput {
  page: number;
  limit: number;
  q?: string | undefined;
  sort?: string | undefined;
}

/** Text search, sort (?sort=field or -field) and paging, like the API. */
export function paginate<T>(rows: T[], query: PageInput, text?: (row: T) => string, defaultSort?: string) {
  let out = rows;
  const q = query.q?.toLowerCase();
  if (q && text) out = out.filter((r) => text(r).toLowerCase().includes(q));
  const sort = query.sort ?? defaultSort;
  if (sort) {
    const desc = sort.startsWith('-');
    const key = (desc ? sort.slice(1) : sort) as keyof T;
    out = [...out].sort((a, b) => {
      const av = a[key] as unknown;
      const bv = b[key] as unknown;
      const cmp =
        typeof av === 'number' && typeof bv === 'number'
          ? av - bv
          : /^-?\d+(\.\d+)?$/.test(String(av)) && /^-?\d+(\.\d+)?$/.test(String(bv))
            ? Number(av) - Number(bv)
            : String(av ?? '').localeCompare(String(bv ?? ''));
      return desc ? -cmp : cmp;
    });
  }
  const start = (query.page - 1) * query.limit;
  return { data: out.slice(start, start + query.limit), page: query.page, limit: query.limit, total: out.length };
}

/** Inclusive YYYY-MM-DD range filter. */
export function inRange(date: string, from?: string, to?: string) {
  const d = date.slice(0, 10);
  return (!from || d >= from) && (!to || d <= to);
}
