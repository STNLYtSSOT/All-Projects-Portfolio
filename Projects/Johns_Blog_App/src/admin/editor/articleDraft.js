/** Plain functions behind the article editor: no React, no network. */

export const slugify = (text) => (text || '')
  .normalize('NFKD')
  .replace(/[\u0300-\u036f]/g, '')
  .toLowerCase()
  .replace(/[^a-z0-9]+/g, '-')
  .replace(/^-+|-+$/g, '');

/** True while the slug is still the one made from the title (with or without a -2). */
export function isAutoSlug(slug, title) {
  if (!slug) return true;
  const base = slugify(title);
  return slug === base || (base !== '' && slug.startsWith(`${base}-`) && /^\d+$/.test(slug.slice(base.length + 1)));
}

export function countWords(markdown) {
  const text = (markdown || '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\]\([^)]*\)/g, ' ');
  return text.split(/\s+/).filter((word) => /[\p{L}\p{N}]/u.test(word)).length;
}

export const autoReadTime = (markdown) => `${Math.max(1, Math.ceil(countWords(markdown) / 200))} min read`;

export function hasContent(markdown) {
  return countWords(markdown) > 0 || /!\[[^\]]*\]\([^)]+\)/.test(markdown || '');
}

export function formFromArticle(article) {
  const readTime = article?.read_time || '';
  return {
    title: article?.title || '',
    slug: article?.slug || '',
    excerpt: article?.excerpt || '',
    categoryId: article?.category_id || '',
    coverUrl: article?.cover_image_url || '',
    // An automatic value must stay automatic, or it goes stale as the article grows.
    readTime: /^\d+ min read$/.test(readTime) ? '' : readTime,
    featured: Boolean(article?.featured),
  };
}

export function toPayload(form, body) {
  return {
    title: form.title.trim(),
    slug: slugify(form.slug) || slugify(form.title),
    excerpt: form.excerpt.trim(),
    body,
    category_id: form.categoryId || null,
    cover_image_url: form.coverUrl || null,
    featured: form.featured,
    read_time: form.readTime.trim() || autoReadTime(body),
  };
}

/** What still has to be filled in before an article row can go live. */
export function missingForPublish(row) {
  return [
    !row.title?.trim() && 'a title',
    !row.slug && 'a web address',
    !hasContent(row.body) && 'some article text',
    !row.excerpt?.trim() && 'an excerpt',
    !row.category_id && 'a category',
  ].filter(Boolean);
}

export const snapshot = (form, body) => JSON.stringify([
  form.title, form.slug, form.excerpt, form.categoryId, form.coverUrl, form.readTime, form.featured, body,
]);

/* Copy of unsaved work kept in this browser. Storage can be full or blocked,
   and that must never get in the way of writing. */
const backupKey = (id) => `article-backup:${id || 'new'}`;

export function writeBackup(id, form, body) {
  try {
    localStorage.setItem(backupKey(id), JSON.stringify({ form, body, savedAt: Date.now() }));
    return true;
  } catch {
    return false;
  }
}

export function readBackup(id) {
  try {
    const backup = JSON.parse(localStorage.getItem(backupKey(id)));
    if (!backup?.form || typeof backup.body !== 'string') return null;
    return { ...backup, form: { ...formFromArticle(null), ...backup.form } };
  } catch {
    return null;
  }
}

export function clearBackup(id) {
  try {
    localStorage.removeItem(backupKey(id));
  } catch { /* nothing to clear */ }
}

/** All unsaved work in this browser as one text, to see which images it still uses. */
export function allBackups() {
  if (typeof localStorage === 'undefined') return '';
  return Object.keys(localStorage)
    .filter((key) => key.startsWith('article-backup:'))
    .map((key) => localStorage.getItem(key))
    .join('\n');
}
