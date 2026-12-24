/**
 * Sends the bigger answers compressed, about a tenth of the size: faster on a phone, and the
 * host charges for data above a monthly allowance. Sign-in answers are left as they are, and
 * so are PDF and Excel files, which are compressed already.
 */
import { promisify } from 'node:util';
import { gzip } from 'node:zlib';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';

const pack = promisify(gzip);
/** Below this, compressing does not pay. */
const WORTH_IT = 1_400;

export const squeeze = async (text: string) => (text.length < WORTH_IT ? null : pack(text, { level: 5 }));

/** Marks the reply as compressed, if this browser takes that. */
export function gzipped(req: FastifyRequest, reply: FastifyReply): boolean {
  const vary = String(reply.getHeader('vary') ?? '');
  if (!/accept-encoding/i.test(vary)) reply.header('Vary', [vary, 'Accept-Encoding'].filter(Boolean).join(', '));
  if (!/\bgzip\b/.test(String(req.headers['accept-encoding'] ?? ''))) return false;
  reply.header('Content-Encoding', 'gzip');
  return true;
}

export function gzipAnswers(app: FastifyInstance) {
  app.addHook('onSend', async (req, reply, payload) => {
    if (typeof payload !== 'string' || reply.hasHeader('content-encoding') || req.url.includes('/auth/')) return payload;
    const small = await squeeze(payload);
    if (!small || !gzipped(req, reply)) return payload;
    reply.removeHeader('content-length');
    return small;
  });
}
