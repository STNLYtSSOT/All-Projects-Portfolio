import { afterEach, describe, expect, it, vi } from 'vitest';
import { api } from '../src/lib/api.ts';
import { allProducts } from '../src/lib/lists.ts';

afterEach(() => vi.unstubAllGlobals());

describe('answers from the server', () => {
  it('that are not ours, such as the host’s own page during a restart, are explained', async () => {
    vi.stubGlobal('fetch', async () => new Response('<!doctype html><h1>502 Bad Gateway</h1>', { status: 502 }));
    await expect(api('me')).rejects.toMatchObject({ name: 'ApiClientError', status: 502, message: 'The server is not ready. Wait a minute and try again.' });
  });
});

describe('whole lists', () => {
  const server = (total: number) => {
    const asked: string[] = [];
    vi.stubGlobal('fetch', async (url: string) => {
      const q = new URL(url, 'http://x').searchParams;
      const [page, limit] = [Number(q.get('page')), Number(q.get('limit'))];
      asked.push(`${page}/${limit}`);
      const data = Array.from({ length: total }, (_, i) => ({ id: `p${i}` })).slice((page - 1) * limit, page * limit);
      return new Response(JSON.stringify({ data, page, limit, total }));
    });
    return asked;
  };

  it('take one question while they are short', async () => {
    const asked = server(100);
    expect((await allProducts()).data).toHaveLength(100);
    expect(asked).toEqual(['1/100']);
  });

  it('hold every record when they are long', async () => {
    const asked = server(1203);
    const all = await allProducts({ active: 'true' });
    expect(new Set(all.data.map((p) => p.id)).size).toBe(1203);
    expect(asked).toEqual(['1/100', '1/500', '2/500', '3/500']);
  });
});
