// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { cleanUpImages } from '../src/admin/editor/imageCleanup';
import { writeBackup } from '../src/admin/editor/articleDraft';

const NOW = Date.parse('2026-12-27T12:00:00Z');
const OLD = '2026-12-01T00:00:00Z';
const FRESH = '2026-12-27T11:00:00Z';
const url = (path) => `https://x.supabase.co/storage/v1/object/public/article-images/${path}`;
const token = (claims) => `e30.${btoa(JSON.stringify(claims))}.x`;

function site({ files, articles = [], settings = [{ id: 1 }], broken, partial, verified = true }) {
  const stored = new Map(files);
  const tables = { articles, site_settings: settings, about_values: [], categories: [] };
  return {
    stored,
    auth: { getSession: async () => ({ data: { session: { access_token: token({ otp_verified: verified }) } } }) },
    from: (table) => ({
      select: async () => (table === broken
        ? { error: new Error('down') }
        : { data: tables[table], count: tables[table].length + (table === partial ? 1 : 0) }),
    }),
    storage: {
      from: () => ({
        list: async (folder, { limit, offset }) => ({
          data: [...stored].filter(([p]) => p.startsWith(`${folder}/`)).slice(offset, offset + limit)
            .map(([p, at]) => ({ id: p, name: p.split('/')[1], created_at: at, metadata: { size: 10 } })),
        }),
        remove: async (paths) => {
          paths.forEach((p) => stored.delete(p));
          return { data: paths.map((name) => ({ name })) };
        },
      }),
    },
  };
}
const left = (s) => [...s.stored.keys()];

describe('cleanUpImages', () => {
  beforeEach(() => localStorage.clear());

  it('deletes only what nothing uses', async () => {
    const s = site({
      files: [['covers/a.png', OLD], ['articles/b.webp', OLD], ['about/c.png', OLD], ['covers/gone.png', OLD], ['about/gone2.png', OLD]],
      articles: [{ cover_image_url: url('covers/a.png'), status: 'draft', body: `Text\n\n![](${url('articles/b.webp')})` }],
      settings: [{ about_portrait_url: url('about/c.png') }],
    });
    expect(await cleanUpImages(s, { now: NOW })).toEqual({ removed: 2, bytes: 20 });
    expect(left(s)).toEqual(['covers/a.png', 'articles/b.webp', 'about/c.png']);
  });

  it("deletes a deleted article's fresh images at once, except shared ones", async () => {
    const s = site({
      files: [['articles/mine.webp', FRESH], ['articles/shared.webp', FRESH], ['articles/other-upload.webp', FRESH]],
      articles: [{ body: url('articles/shared.webp') }],
    });
    const deletedArticle = { body: `${url('articles/mine.webp')} ${url('articles/shared.webp')}` };
    await cleanUpImages(s, { deletedArticle, now: NOW });
    expect(left(s)).toEqual(['articles/shared.webp', 'articles/other-upload.webp']);
  });

  it('keeps images in unsaved work kept by this browser', async () => {
    writeBackup('1', { title: 'x', coverUrl: url('covers/k.png') }, url('articles/k2.webp'));
    const s = site({ files: [['covers/k.png', OLD], ['articles/k2.webp', OLD]] });
    await cleanUpImages(s, { now: NOW });
    expect(left(s)).toHaveLength(2);
  });

  it.each([
    ['a table cannot be read', { broken: 'articles' }],
    ['settings cannot be read', { broken: 'site_settings' }],
    ['only part of the articles arrives', { partial: 'articles' }],
    ['settings come back empty', { settings: [] }],
    ['the sign-in is not fully verified', { verified: false }],
  ])('deletes nothing when %s', async (_name, options) => {
    const s = site({ files: [['covers/a.png', OLD]], ...options });
    expect((await cleanUpImages(s, { now: NOW })).removed).toBe(0);
    expect(left(s)).toHaveLength(1);
  });

  it('looks through more than one page of files', async () => {
    const s = site({ files: Array.from({ length: 250 }, (_, i) => [`covers/${i}.png`, OLD]) });
    expect((await cleanUpImages(s, { now: NOW })).removed).toBe(250);
  });
});
