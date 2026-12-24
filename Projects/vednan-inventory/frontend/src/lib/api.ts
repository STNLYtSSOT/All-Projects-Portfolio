/**
 * Typed API client built on the shared contract. Every call names a contract
 * endpoint, so the path, method and request/response types always agree with
 * the server (and with the MSW mocks during days 2–7).
 */
import {
  API_PREFIX,
  ApiError,
  buildPath,
  contract,
  type BodyOf,
  type EndpointName,
  type ErrorCode,
  type ParamsOf,
  type QueryOf,
  type ResponseOf,
} from '@vednan/shared';

const BASE = import.meta.env.VITE_API_URL ?? API_PREFIX;

export class ApiClientError extends Error {
  constructor(
    public status: number,
    public code: ErrorCode,
    message: string,
    public fields: Record<string, string[]> = {},
  ) {
    super(message);
    this.name = 'ApiClientError';
  }
}

type Opts<N extends EndpointName> = ([ParamsOf<N>] extends [never] ? { params?: never } : { params: ParamsOf<N> }) &
  ([QueryOf<N>] extends [never] ? { query?: never } : { query?: Partial<QueryOf<N>> }) &
  ([BodyOf<N>] extends [never] ? { body?: never } : { body: BodyOf<N> }) & { signal?: AbortSignal };

function toSearch(query?: Record<string, unknown>): string {
  if (!query) return '';
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(query)) if (v !== undefined && v !== null && v !== '') sp.set(k, String(v));
  const s = sp.toString();
  return s ? `?${s}` : '';
}

/** Params or a body make the options argument required. */
type NeedsOpts<N extends EndpointName> = [ParamsOf<N>] extends [never] ? ([BodyOf<N>] extends [never] ? false : true) : true;

export async function api<N extends EndpointName>(name: N, ...[opts]: NeedsOpts<N> extends true ? [Opts<N>] : [Opts<N>?]): Promise<ResponseOf<N>> {
  const e = contract[name];
  const o = (opts ?? {}) as { params?: Record<string, string>; query?: Record<string, unknown>; body?: unknown; signal?: AbortSignal };
  const url = `${BASE}${buildPath(e.path, o.params)}${toSearch(o.query)}`;
  let res: Response;
  try {
    res = await fetch(url, {
      method: e.method,
      credentials: 'include',
      headers: o.body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
      body: o.body !== undefined ? JSON.stringify(o.body) : undefined,
      signal: o.signal,
    });
  } catch {
    throw new ApiClientError(0, 'INTERNAL', 'Cannot reach the server. Check the connection and try again.');
  }
  // While the server restarts, the host answers with a page of its own instead of ours.
  const text = await res.text().catch(() => '');
  let json: unknown = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    throw new ApiClientError(res.status, 'INTERNAL', 'The server is not ready. Wait a minute and try again.');
  }
  if (!res.ok) {
    const parsed = ApiError.safeParse(json);
    if (parsed.success) throw new ApiClientError(res.status, parsed.data.error.code, parsed.data.error.message, parsed.data.error.fields);
    throw new ApiClientError(res.status, 'INTERNAL', `The server could not answer (${res.status}). Wait a minute and try again.`);
  }
  return json as ResponseOf<N>;
}

export function isApiError(err: unknown, code?: ErrorCode): err is ApiClientError {
  return err instanceof ApiClientError && (!code || err.code === code);
}
