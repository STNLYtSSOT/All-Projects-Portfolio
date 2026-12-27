import { slugify } from './articleDraft';

const sameTime = (a, b) => Boolean(a && b) && new Date(a).getTime() === new Date(b).getTime();

function classify(error, status) {
  const text = `${error.message || ''} ${error.details || ''}`;
  if (error.code === '23505') return /pkey/.test(text) ? 'exists' : 'slug';
  if (error.code === '42501' || /^PGRST30/.test(error.code || '') || status === 401 || status === 403) return 'auth';
  if (!error.code && (!status || /fetch|network|abort|timeout/i.test(text))) return 'network';
  return 'other';
}

const MESSAGES = {
  slug: 'That web address is already used by another article. Try a different one.',
  auth: 'Your sign-in has expired. Sign in again in another tab, then save once more.',
  network: "The website's database can't be reached right now.",
  conflict: 'This article was changed somewhere else since you opened it.',
  missing: 'This article no longer exists. It may have been deleted.',
};

const failure = (kind, error, extra) => ({
  ok: false, kind, message: MESSAGES[kind] || error?.message || 'Something went wrong.', ...extra,
});

/**
 * Writes one article and reports what really happened.
 *
 * - `version` is the updated_at this editor last saw. The update only applies
 *   if the row still has it, so a second tab can't be silently overwritten.
 * - A new article's id is chosen by the browser, so retrying after a lost
 *   reply can't create the article twice.
 * - `lastAttempt` is the updated_at of the previous try. If the row carries it,
 *   that try did arrive and only its reply was lost: not a conflict.
 * - The database answers a refused update with "0 rows", not an error, so the
 *   saved row is always read back.
 */
export async function saveArticle(client, {
  id, isNew, version, lastAttempt, payload, autoSlug = false, force = false, now = new Date().toISOString(),
}) {
  const row = { ...payload, updated_at: now };
  let creating = isNew;
  let expected = version;
  let overwrite = force;
  let suffix = 1;

  for (let attempt = 0; attempt < 12; attempt += 1) {
    let request;
    if (creating) {
      request = client.from('articles').insert([{ ...row, id }]);
    } else {
      request = client.from('articles').update(row).eq('id', id);
      if (!overwrite) request = expected ? request.eq('updated_at', expected) : request.is('updated_at', null);
    }
    const { data, error, status } = await request.select();

    if (error) {
      const kind = classify(error, status);
      if (kind === 'slug' && autoSlug && suffix < 9) {
        suffix += 1;
        row.slug = `${slugify(payload.slug)}-${suffix}`;
        continue;
      }
      if (kind === 'exists' && creating) {
        creating = false;
        expected = lastAttempt || now;
        continue;
      }
      return failure(kind, error);
    }
    if (data?.length) return { ok: true, row: data[0] };

    // Nothing was written. Find out why.
    const current = await client.from('articles').select('*').eq('id', id).maybeSingle();
    if (current.error) return failure(classify(current.error, current.status), current.error);
    if (!current.data) {
      const { data: auth } = await client.auth.getSession();
      return failure(auth?.session ? 'missing' : 'auth');
    }
    if (overwrite || current.data.updated_at === expected) return failure('auth');
    // Browsers may resend a request whose connection dropped, so this very save
    // can already be in place.
    if (sameTime(current.data.updated_at, now)) return { ok: true, row: current.data };
    if (sameTime(current.data.updated_at, lastAttempt)) {
      expected = current.data.updated_at;
      continue;
    }
    return failure('conflict', null, { current: current.data });
  }
  return failure('other');
}

/** Only one article is in the spotlight. Called after the new one is safely saved. */
export function clearOtherSpotlights(client, id) {
  return client.from('articles').update({ featured: false }).eq('featured', true).neq('id', id);
}
