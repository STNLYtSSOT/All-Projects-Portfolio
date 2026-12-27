import { describe, expect, it } from 'vitest';
import { saveArticle } from '../src/admin/editor/saveArticle';

/** Tiny stand-in for the articles table; `replies` can override an answer. */
function fakeClient(rows, { replies = [], signedIn = true } = {}) {
  const calls = [];
  const from = () => {
    const q = { op: 'select', filters: [] };
    const answer = () => {
      const match = (r) => q.filters.every(([k, v]) => (r[k] ?? null) === v);
      if (q.op !== 'select') {
        calls.push(q);
        const forced = replies.shift();
        if (forced) return forced;
      }
      if (q.op === 'insert') {
        if (rows.some((r) => r.id === q.row.id)) return { error: { code: '23505', message: 'articles_pkey' }, status: 409 };
        if (rows.some((r) => r.slug === q.row.slug)) return { error: { code: '23505', message: 'articles_slug_key' }, status: 409 };
        rows.push({ ...q.row });
        return { data: [q.row], status: 201 };
      }
      const found = rows.filter(match);
      if (q.op === 'update') found.forEach((r) => Object.assign(r, q.row));
      return { data: q.single ? found[0] || null : found.map((r) => ({ ...r })), status: 200 };
    };
    const api = {
      insert: ([row]) => { q.op = 'insert'; q.row = row; return api; },
      update: (row) => { q.op = 'update'; q.row = row; return api; },
      eq: (k, v) => { q.filters.push([k, v]); return api; },
      is: (k, v) => { q.filters.push([k, v]); return api; },
      select: () => api,
      maybeSingle: () => { q.single = true; return api; },
      then: (resolve) => resolve(answer()),
    };
    return api;
  };
  return { from, calls, auth: { getSession: async () => ({ data: { session: signedIn ? {} : null } }) } };
}

const T1 = '2026-01-01T00:00:00.000Z';
const T2 = '2026-01-02T00:00:00.000Z';
const T3 = '2026-01-03T00:00:00.000Z';
const payload = { title: 'New title', slug: 'a' };

describe('saveArticle', () => {
  it('updates the version it was opened from', async () => {
    const rows = [{ id: '1', slug: 'a', title: 'Old', updated_at: T1 }];
    expect((await saveArticle(fakeClient(rows), { id: '1', version: T1, payload, now: T3 })).ok).toBe(true);
    expect(rows[0].title).toBe('New title');
  });

  it('refuses to overwrite a newer version, unless told to', async () => {
    const rows = [{ id: '1', slug: 'a', title: 'Theirs', updated_at: T2 }];
    expect(await saveArticle(fakeClient(rows), { id: '1', version: T1, payload, now: T3 })).toMatchObject({ ok: false, kind: 'conflict' });
    expect(rows[0].title).toBe('Theirs');
    expect((await saveArticle(fakeClient(rows), { id: '1', version: T1, payload, now: T3, force: true })).ok).toBe(true);
  });

  it('recognises its own earlier save when only the reply was lost', async () => {
    const rows = [{ id: '1', slug: 'a', title: 'Mine', updated_at: T2 }];
    expect((await saveArticle(fakeClient(rows), { id: '1', version: T1, lastAttempt: T2, payload, now: T3 })).ok).toBe(true);
  });

  it('does not create a second article when the browser resends the first save', async () => {
    const rows = [{ id: '1', slug: 'a', title: 'New title', updated_at: T3 }];
    expect((await saveArticle(fakeClient(rows), { id: '1', isNew: true, payload, now: T3 })).ok).toBe(true);
    expect(rows).toHaveLength(1);
  });

  it('gives a draft the next free address, but never changes one that was typed', async () => {
    const taken = () => [{ id: '9', slug: 'a' }, { id: '8', slug: 'a-2' }];
    expect((await saveArticle(fakeClient(taken()), { id: '1', isNew: true, payload, autoSlug: true })).row.slug).toBe('a-3');
    expect(await saveArticle(fakeClient(taken()), { id: '1', isNew: true, payload })).toMatchObject({ ok: false, kind: 'slug' });
  });

  it('reports a silently refused update as a sign-in problem', async () => {
    const rows = [{ id: '1', slug: 'a', updated_at: T1 }];
    const client = fakeClient(rows, { replies: [{ data: [], status: 200 }] });
    expect(await saveArticle(client, { id: '1', version: T1, payload, now: T3 })).toMatchObject({ ok: false, kind: 'auth' });
  });

  it('tells a deleted article apart from an expired sign-in', async () => {
    expect(await saveArticle(fakeClient([]), { id: '1', version: T1, payload })).toMatchObject({ kind: 'missing' });
    expect(await saveArticle(fakeClient([], { signedIn: false }), { id: '1', version: T1, payload })).toMatchObject({ kind: 'auth' });
  });
});
