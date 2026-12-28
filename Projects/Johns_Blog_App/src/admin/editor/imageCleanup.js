import { getSessionClaims } from '../../lib/jwtClaims';
import { allBackups } from './articleDraft';

const BUCKET = 'article-images';
const FOLDERS = ['articles', 'covers', 'about'];
const PAGE = 100;
// A fresh upload may belong to an article that hasn't been saved yet.
const GRACE = 24 * 60 * 60 * 1000;

const fileName = (path) => path.split('/').pop();

async function listFiles(client) {
  const files = [];
  for (const folder of FOLDERS) {
    for (let offset = 0; ; offset += PAGE) {
      const { data, error } = await client.storage.from(BUCKET)
        .list(folder, { limit: PAGE, offset, sortBy: { column: 'name', order: 'asc' } });
      if (error) throw error;
      // Entries without an id are folders, not files.
      files.push(...data.filter((f) => f.id && !f.name.startsWith('.')).map((f) => ({
        path: `${folder}/${f.name}`, createdAt: f.created_at, size: f.metadata?.size || 0,
      })));
      if (data.length < PAGE) break;
    }
  }
  return files;
}

/** Everything the site stores that could mention an image, as one text. */
async function readAllContent(client) {
  const parts = [];
  for (const table of ['articles', 'site_settings', 'about_values', 'categories']) {
    const { data, count, error } = await client.from(table).select('*', { count: 'exact' });
    if (error) throw error;
    // A partial answer would make images that are in use look unused.
    if (count !== data.length) throw new Error(`Only part of ${table} could be read.`);
    if (table === 'site_settings' && !data.length) throw new Error('The site settings could not be read.');
    parts.push(JSON.stringify(data));
  }
  return parts.join('\n');
}

/** Without the full admin sign-in drafts are invisible, and their images would look unused. */
async function isVerifiedAdmin(client) {
  const { data } = await client.auth.getSession();
  return Boolean(getSessionClaims(data?.session).otp_verified);
}

async function sweep(client, { deletedArticle, now }) {
  if (!await isVerifiedAdmin(client)) return { removed: 0, bytes: 0 };

  // Files first, content second: an image saved in between is then seen as used.
  const files = await listFiles(client);
  const content = `${await readAllContent(client)}\n${allBackups()}`;
  const released = deletedArticle ? JSON.stringify(deletedArticle) : '';

  const unused = files.filter(({ path, createdAt }) => {
    if (content.includes(fileName(path))) return false;
    return released.includes(fileName(path)) || now - new Date(createdAt).getTime() > GRACE;
  });
  if (!unused.length || !await isVerifiedAdmin(client)) return { removed: 0, bytes: 0 };

  const { data, error } = await client.storage.from(BUCKET).remove(unused.map((f) => f.path));
  if (error) throw error;
  const gone = new Set((data || []).map((f) => f.name));
  const removed = unused.filter((f) => gone.has(f.path));
  return { removed: removed.length, bytes: removed.reduce((sum, f) => sum + f.size, 0) };
}

let queue = Promise.resolve();

/**
 * Deletes stored images that nothing on the site uses any more. If anything
 * can't be read with certainty, nothing is deleted. Never throws: tidying up
 * must not get in the way of the page that asked for it.
 */
export function cleanUpImages(client, { deletedArticle = null, now = Date.now() } = {}) {
  const run = queue.then(() => sweep(client, { deletedArticle, now })).catch((err) => {
    console.warn('Image clean-up skipped:', err);
    return { removed: 0, bytes: 0 };
  });
  queue = run;
  return run;
}
