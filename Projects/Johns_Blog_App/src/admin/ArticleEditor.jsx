import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { Link, useBlocker, useLocation, useNavigate, useParams } from 'react-router-dom';
import { EditorContent, useEditor } from '@tiptap/react';
import {
  AlertTriangle, ArrowLeft, Check, CloudOff, ExternalLink, Eye, ImagePlus, Loader2, Pencil, Star, Trash2,
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import ArticleContent from '../components/ArticleContent';
import ArticleHero from '../components/ArticleHero';
import ConfirmDialog from './ConfirmDialog';
import { EditorToolbar, SelectionToolbar } from './editor/EditorToolbar';
import { articleExtensions, getMarkdown } from './editor/extensions';
import {
  autoReadTime, clearBackup, countWords, formFromArticle, hasContent, isAutoSlug, missingForPublish, readBackup,
  slugify, snapshot, toPayload, writeBackup,
} from './editor/articleDraft';
import { clearOtherSpotlights, saveArticle } from './editor/saveArticle';
import { uploadImage } from './editor/uploadImage';
import './editor/article-editor.css';

const AUTOSAVE_DELAY = 2000;
const RETRY_DELAY = 15000;

const labelClass = 'block text-xs font-bold text-black mb-1.5 uppercase tracking-wide';
const inputClass = 'w-full px-3 py-2.5 bg-white border-2 border-black rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-[#EAF528]';

/**
 * Loads the article, and only then shows the editor. An article that is still
 * loading, or that failed to load, has no form on screen and so can't be saved
 * over.
 */
export default function ArticleEditor() {
  const { id } = useParams();
  const location = useLocation();
  // A new article gets its own address after its first save. Carrying the key
  // along keeps the same editor (cursor, undo history) on screen.
  const editorKey = location.state?.editorKey || id || `new-${location.key}`;
  return <ArticleLoader key={editorKey} id={id} editorKey={editorKey} />;
}

function ArticleLoader({ id, editorKey }) {
  // The id to load. It doesn't follow the address when a new article gets its
  // first save, because that article is already on screen.
  const [loadId, setLoadId] = useState(id);
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState(id ? null : { article: null });

  useEffect(() => {
    if (!loadId) return undefined;
    let cancelled = false;
    supabase.from('articles').select('*').eq('id', loadId).maybeSingle().then(({ data, error }) => {
      if (cancelled) return;
      if (error) setResult({ problem: 'This article could not be loaded. Nothing has been changed.' });
      else if (!data) setResult({ problem: 'This article was not found. It may have been deleted, or your sign-in may have expired.' });
      else setResult({ article: data });
    });
    return () => { cancelled = true; };
  }, [loadId, attempt]);

  const reload = () => { setLoadId(id); setResult(null); setAttempt((n) => n + 1); };

  if (!result) {
    return (
      <div role="status" className="max-w-3xl mx-auto animate-pulse" aria-label="Loading article">
        <div className="h-10 bg-gray-200 rounded w-2/3 mb-8" />
        {[100, 95, 98, 60].map((w) => <div key={w} className="h-4 bg-gray-200 rounded mb-4" style={{ width: `${w}%` }} />)}
      </div>
    );
  }
  if (result.problem) {
    return (
      <div role="alert" className="max-w-xl mx-auto p-6 bg-white border-2 border-black rounded-lg">
        <p className="font-bold text-slate-900 mb-4">{result.problem}</p>
        <div className="flex gap-3">
          <button type="button" onClick={reload} className="px-4 py-2 font-bold bg-[#EAF528] border-2 border-black rounded-md">Try again</button>
          <Link to="/admin/articles" className="px-4 py-2 font-bold bg-white border-2 border-black rounded-md">Back to articles</Link>
        </div>
      </div>
    );
  }
  return <EditorForm key={attempt} article={result.article} editorKey={editorKey} onReload={reload} />;
}

function SaveIndicator({ save, dirty, isLive, hasTitle }) {
  let icon = <Check size={16} />;
  let text = save.at ? `Saved ${new Date(save.at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}` : 'All changes saved';
  let tone = 'text-slate-500';

  if (save.state === 'saving') {
    icon = <Loader2 size={16} className="animate-spin" />;
    text = 'Saving…';
  } else if (save.state === 'error') {
    icon = <CloudOff size={16} />;
    text = 'Not saved';
    tone = 'text-red-700';
  } else if (dirty) {
    icon = <Pencil size={16} />;
    tone = 'text-amber-700';
    if (isLive) text = 'Changes not live yet';
    else text = hasTitle ? 'Unsaved changes' : 'Add a title to save';
  } else if (!save.at && !hasTitle) {
    icon = null;
    text = 'New article';
  }
  return <span role="status" className={`flex items-center gap-1.5 text-xs font-bold ${tone}`}>{icon}{text}</span>;
}

function EditorForm({ article, editorKey, onReload }) {
  const navigate = useNavigate();
  const [articleId] = useState(() => article?.id || crypto.randomUUID());
  const [server, setServer] = useState(article); // the row as last read from, or written to, the database
  const [form, setForm] = useState(() => formFromArticle(article));
  const [body, setBody] = useState(article?.body || '');
  const [savedSnapshot, setSavedSnapshot] = useState(() => snapshot(formFromArticle(article), article?.body || ''));
  const [save, setSave] = useState({ state: 'idle' });
  const [backup, setBackup] = useState(() => {
    const found = readBackup(article?.id);
    if (!found) return null;
    return snapshot(found.form, found.body) === snapshot(formFromArticle(article), article?.body || '') ? null : found;
  });
  const [categories, setCategories] = useState([]);
  const [view, setView] = useState('write');
  const [linkOpen, setLinkOpen] = useState(false);
  const [slugUnlocked, setSlugUnlocked] = useState(false);
  const [showMissing, setShowMissing] = useState(false);
  const [published, setPublished] = useState(null); // 'published' | 'updated': shows the success strip
  const [notice, setNotice] = useState(null);
  const [confirmUnpublish, setConfirmUnpublish] = useState(false);
  const [uploads, setUploads] = useState(0);

  const originalBody = useRef(article?.body || '');
  const baseline = useRef(null); // how the editor itself writes the untouched body
  const saveQueue = useRef(Promise.resolve());
  const lastAttempt = useRef(null);
  const latest = useRef(null); // newest saved row + snapshot, readable by queued saves
  const imageInput = useRef(null);
  const coverInput = useRef(null);

  const isLive = server?.status === 'published';
  const dirty = snapshot(form, body) !== savedSnapshot;
  const missing = missingForPublish(toPayload(form, body));

  const setField = (key, value) => setForm((prev) => ({ ...prev, [key]: value }));

  /** Unless the text was really edited, the stored body is kept exactly as it was. */
  const readBody = (instance) => {
    const markdown = getMarkdown(instance);
    return markdown === baseline.current ? originalBody.current : markdown;
  };

  async function insertImages(instance, files, at) {
    let position = at;
    const follow = ({ transaction }) => { position = transaction.mapping.map(position); };
    instance.on('transaction', follow);
    setUploads((n) => n + 1);
    setNotice(null);
    try {
      for (const file of files) {
        const src = await uploadImage(file, 'articles');
        if (instance.isDestroyed) return;
        instance.commands.insertContentAt(position, { type: 'image', attrs: { src, alt: '' } });
      }
    } catch (err) {
      setNotice(err.message);
    } finally {
      instance.off('transaction', follow);
      setUploads((n) => n - 1);
    }
  }

  const bodyTimer = useRef(null);
  const [extensions] = useState(articleExtensions);
  const editorRef = useRef(null);
  const editor = useEditor({
    extensions,
    content: article?.body || '',
    editorProps: {
      attributes: {
        'aria-label': 'Article text',
        class: 'article-canvas prose prose-lg md:prose-xl max-w-none font-serif text-slate-800 leading-relaxed marker:text-black prose-a:text-blue-600 prose-headings:font-black prose-headings:text-slate-900 prose-img:rounded-md',
      },
      handlePaste: (_view, event) => {
        const files = [...(event.clipboardData?.files || [])].filter((f) => f.type.startsWith('image/'));
        // Word and Google Docs put a picture of the text on the clipboard too: prefer the text.
        const html = event.clipboardData?.getData('text/html') || '';
        if (!files.length || html.replace(/<[^>]+>/g, '').trim()) return false;
        insertImages(editorRef.current, files, editorRef.current.state.selection.to);
        return true;
      },
      handleDrop: (viewInstance, event, _slice, moved) => {
        const files = [...(event.dataTransfer?.files || [])].filter((f) => f.type.startsWith('image/'));
        if (moved || !files.length) return false;
        event.preventDefault();
        const at = viewInstance.posAtCoords({ left: event.clientX, top: event.clientY })?.pos;
        insertImages(editorRef.current, files, at ?? viewInstance.state.selection.to);
        return true;
      },
    },
    onCreate: ({ editor: instance }) => {
      editorRef.current = instance;
      baseline.current = getMarkdown(instance);
    },
    onUpdate: ({ editor: instance }) => {
      clearTimeout(bodyTimer.current);
      bodyTimer.current = setTimeout(() => setBody(readBody(instance)), 200);
    },
  });

  useEffect(() => () => clearTimeout(bodyTimer.current), []);

  /** The text as it is this instant, including keystrokes from the last moment. */
  const currentBody = () => (editor && baseline.current !== null ? readBody(editor) : body);

  useEffect(() => {
    supabase.from('categories').select('*').order('display_order').then(({ data, error }) => {
      if (error) setNotice('Categories could not be loaded. Reload the page before publishing.');
      else setCategories(data);
    });
  }, []);

  async function writeArticle({ status, force = false, silent = false }) {
    const known = latest.current || { row: server, snapshot: savedSnapshot };
    const text = currentBody();
    const sent = snapshot(form, text);
    const nextStatus = status || known.row?.status || 'draft';
    if (sent === known.snapshot && nextStatus === known.row?.status && !force) return true;

    const payload = { ...toPayload(form, text), status: nextStatus };
    if (nextStatus === 'published' && !known.row?.published_at) payload.published_at = new Date().toISOString();

    setSave((prev) => ({ ...prev, state: 'saving' }));
    const now = new Date().toISOString();
    let result;
    try {
      result = await saveArticle(supabase, {
        id: articleId,
        isNew: !known.row,
        version: known.row?.updated_at,
        lastAttempt: lastAttempt.current,
        payload,
        autoSlug: !known.row?.published_at && isAutoSlug(form.slug, form.title),
        force,
        now,
      });
    } catch (err) {
      result = { ok: false, kind: 'network', message: err.message };
    }

    if (!result.ok) {
      if (result.kind === 'network') lastAttempt.current = now;
      const kept = writeBackup(known.row?.id, form, text);
      setSave((prev) => ({ ...prev, state: 'error', kind: result.kind, message: result.message, kept, wanted: status, silent }));
      return false;
    }

    const { row } = result;
    const savedForm = { ...form, slug: row.slug };
    // A slug the database made unique (-2) is shown, unless it was edited meanwhile.
    setForm((prev) => (prev.slug === form.slug ? { ...prev, slug: row.slug } : prev));
    latest.current = { row, snapshot: snapshot(savedForm, text) };
    lastAttempt.current = null;
    setServer(row);
    setBody(currentBody()); // may already be ahead of what was sent
    setSavedSnapshot(latest.current.snapshot);
    setSave({ state: 'idle', at: Date.now() });
    clearBackup(known.row?.id);

    if (row.status === 'published' && row.featured) {
      const { error } = await clearOtherSpotlights(supabase, articleId);
      if (error) setNotice('Saved, but the previous spotlight article could not be cleared. You can change it on the Articles page.');
    }
    if (!known.row) {
      navigate(`/admin/editor/${articleId}`, { replace: true, state: { editorKey } });
    }
    return true;
  }

  // Saves run one after another, each with the newest text.
  const runSave = useEffectEvent((options) => writeArticle(options));
  const queueSave = (options) => {
    const next = saveQueue.current.then(() => saveRunner.current(options));
    saveQueue.current = next.catch(() => {});
    return next;
  };
  const saveRunner = useRef(null);
  useEffect(() => { saveRunner.current = (options) => runSave(options); }, []);

  async function publish() {
    setShowMissing(true);
    setPublished(null);
    if (missingForPublish(toPayload(form, currentBody())).length || uploads) return;
    if (await queueSave({ status: 'published' })) {
      setShowMissing(false);
      setSlugUnlocked(false);
      setPublished(isLive ? 'updated' : 'published');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }

  async function unpublish() {
    await queueSave({ status: 'draft' });
    setConfirmUnpublish(false);
    setPublished(null);
  }

  /* ---- Keeping work safe ---- */

  const blocked = save.state === 'error' && save.kind !== 'network';
  // Text that vanished completely is never autosaved over a stored article.
  const wiped = hasContent(server?.body) && !hasContent(body);

  const keepSafe = useEffectEvent(() => {
    const text = currentBody();
    if (snapshot(form, text) !== savedSnapshot) writeBackup(server?.id, form, text);
  });
  const autosave = useEffectEvent(() => { queueSave({ silent: true }); });

  useEffect(() => {
    if (!dirty) return undefined;
    const timer = setTimeout(() => keepSafe(), 500);
    return () => clearTimeout(timer);
  }, [dirty, form, body]);

  // Drafts save themselves. A live article only changes when "Update" is pressed.
  const canAutosave = dirty && !isLive && form.title.trim() !== '' && !blocked && !wiped && save.state !== 'saving';
  const retrying = save.state === 'error';
  useEffect(() => {
    if (!canAutosave) return undefined;
    const timer = setTimeout(() => autosave(), retrying ? RETRY_DELAY : AUTOSAVE_DELAY);
    return () => clearTimeout(timer);
  }, [canAutosave, retrying, form, body]);

  const onKeyDown = useEffectEvent((event) => {
    if (!(event.ctrlKey || event.metaKey) || event.altKey) return;
    const key = event.key.toLowerCase();
    if (key === 's') {
      event.preventDefault();
      if (isLive) {
        keepSafe();
        setNotice('Your changes are kept in this browser. Press "Update live article" when you want readers to see them.');
      } else if (form.title.trim()) queueSave({});
    } else if (key === 'k' && view === 'write' && editor?.isFocused) {
      event.preventDefault();
      setLinkOpen(true);
    }
  });
  const onBeforeUnload = useEffectEvent((event) => {
    if (snapshot(form, currentBody()) === savedSnapshot) return;
    keepSafe();
    event.preventDefault();
  });
  useEffect(() => {
    const keydown = (e) => onKeyDown(e);
    const beforeunload = (e) => onBeforeUnload(e);
    const hidden = () => { if (document.visibilityState === 'hidden') keepSafe(); };
    window.addEventListener('keydown', keydown);
    window.addEventListener('beforeunload', beforeunload);
    document.addEventListener('visibilitychange', hidden);
    return () => {
      window.removeEventListener('keydown', keydown);
      window.removeEventListener('beforeunload', beforeunload);
      document.removeEventListener('visibilitychange', hidden);
    };
  }, []);

  const blocker = useBlocker(({ currentLocation, nextLocation }) => (
    nextLocation.state?.editorKey !== editorKey
    && currentLocation.pathname !== nextLocation.pathname
    && snapshot(form, currentBody()) !== savedSnapshot
  ));
  const [askLeave, setAskLeave] = useState(false);
  const onBlocked = useEffectEvent(async () => {
    keepSafe();
    // Leaving a draft just saves it. Only ask when that isn't possible.
    if (!isLive && form.title.trim() && !blocked && !wiped && await queueSave({ silent: true })) blocker.proceed();
    else setAskLeave(true);
  });
  useEffect(() => {
    if (blocker.state !== 'blocked') return undefined;
    const timer = setTimeout(() => onBlocked(), 0);
    return () => clearTimeout(timer);
  }, [blocker.state]);

  function restoreBackup() {
    setForm(backup.form);
    editor.commands.setContent(backup.body);
    setBackup(null);
  }
  function discardBackup() {
    if (!dirty) clearBackup(server?.id);
    setBackup(null);
  }
  function loadOtherVersion() {
    writeBackup(server?.id, form, currentBody());
    onReload();
  }

  /* ---- Fields ---- */

  function changeTitle(value) {
    const title = value.replace(/\n/g, ' ');
    setForm((prev) => ({
      ...prev,
      title,
      slug: !server?.published_at && isAutoSlug(prev.slug, prev.title) ? slugify(title) : prev.slug,
    }));
  }

  async function changeCover(file) {
    if (!file) return;
    setUploads((n) => n + 1);
    setNotice(null);
    try {
      setField('coverUrl', await uploadImage(file, 'covers'));
    } catch (err) {
      setNotice(err.message);
    } finally {
      setUploads((n) => n - 1);
    }
  }

  const words = countWords(body);
  const slugLocked = isLive && !slugUnlocked;
  const saving = save.state === 'saving';
  const liveUrl = `/articles/${server?.slug}`;
  const preview = {
    ...toPayload(form, body),
    published_at: server?.published_at || server?.created_at,
    categories: { name: categories.find((c) => c.id === form.categoryId)?.name || 'Uncategorized' },
  };

  if (!editor) return null;

  return (
    <div className="max-w-6xl mx-auto">
      {/* ACTIONS + TOOLBAR: always within reach, however long the article */}
      <div className="sticky top-15 md:top-0 z-30 -mx-4 sm:-mx-6 px-4 sm:px-6 py-3 bg-[#f6fafe]/95 backdrop-blur-sm space-y-3">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <Link to="/admin/articles" className="flex items-center gap-1 text-sm font-bold text-slate-600 hover:text-black">
            <ArrowLeft size={16} /> Articles
          </Link>
          <span className={`text-xs font-bold px-2 py-1 uppercase tracking-wide border rounded ${isLive ? 'bg-green-100 border-green-300 text-green-800' : 'bg-gray-100 border-gray-300 text-gray-700'}`}>
            {isLive ? 'Live' : 'Draft'}
          </span>
          <SaveIndicator save={save} dirty={dirty} isLive={isLive} hasTitle={Boolean(form.title.trim())} />

          <div className="flex items-center gap-2 ml-auto">
            <button
              type="button"
              onClick={() => setView(view === 'write' ? 'preview' : 'write')}
              className="flex items-center gap-1.5 px-3 py-2 text-sm font-bold bg-white border-2 border-black rounded-md hover:bg-gray-100 transition-colors"
            >
              {view === 'write' ? <><Eye size={16} /> Preview</> : <><Pencil size={16} /> Write</>}
            </button>
            {!isLive && (
              <button
                type="button"
                onClick={() => queueSave({})}
                disabled={saving || !dirty || !form.title.trim()}
                className="px-3 py-2 text-sm font-bold bg-white border-2 border-black rounded-md hover:bg-gray-100 transition-colors disabled:opacity-40"
              >
                Save draft
              </button>
            )}
            <button
              type="button"
              onClick={publish}
              disabled={saving || uploads > 0 || (isLive && !dirty)}
              className="px-4 py-2 text-sm font-black bg-[#EAF528] text-black border-2 border-black rounded-md hover:bg-black hover:text-[#EAF528] transition-colors disabled:opacity-40 disabled:pointer-events-none"
            >
              {isLive ? 'Update live article' : 'Publish'}
            </button>
          </div>
        </div>
        {view === 'write' && (
          <EditorToolbar
            editor={editor} linkOpen={linkOpen} setLinkOpen={setLinkOpen}
            onPickImage={() => imageInput.current?.click()}
          />
        )}
      </div>

      {/* MESSAGES */}
      <div className="space-y-3 my-4 empty:hidden">
        {published && (
          <div role="status" className="flex flex-wrap items-center gap-x-5 gap-y-2 p-4 bg-green-50 border-2 border-green-700 rounded-lg text-sm font-bold text-green-900">
            <span>{published === 'published' ? 'Your article is live.' : 'The live article is updated.'}</span>
            <a href={liveUrl} target="_blank" rel="noreferrer" className="flex items-center gap-1 underline">View it <ExternalLink size={14} /></a>
            <button type="button" className="underline" onClick={() => navigator.clipboard.writeText(window.location.origin + liveUrl).then(() => setNotice('Link copied.'), () => setNotice(window.location.origin + liveUrl))}>
              Copy link
            </button>
            {published === 'published' && <Link to="/admin/subscribers" className="underline">Email subscribers</Link>}
          </div>
        )}
        {save.state === 'error' && (
          <div role="alert" className="p-4 bg-red-50 border-2 border-red-700 rounded-lg text-sm text-red-900">
            <p className="font-bold">{save.message}</p>
            <p className="mt-1">
              {save.kept ? 'Your work is kept safely in this browser.' : 'Copy your text somewhere safe before closing this page.'}
              {save.kind === 'network' && !isLive && ' It will be tried again automatically.'}
            </p>
            <div className="flex flex-wrap gap-4 mt-3 font-bold">
              {save.kind === 'conflict' ? (
                <>
                  <button type="button" className="underline" onClick={loadOtherVersion}>Open the other version</button>
                  <button type="button" className="underline" onClick={() => queueSave({ status: save.wanted, force: true })}>Replace it with mine</button>
                </>
              ) : (
                <button type="button" className="underline" onClick={() => queueSave({ status: save.wanted })}>Try again</button>
              )}
              {save.kind === 'auth' && <a href="/admin/login" target="_blank" rel="noreferrer" className="underline">Sign in</a>}
            </div>
          </div>
        )}
        {backup && (
          <div role="status" className="flex flex-wrap items-center gap-x-5 gap-y-2 p-4 bg-[#EAF528]/30 border-2 border-black rounded-lg text-sm font-bold">
            <span>Unsaved work from {new Date(backup.savedAt).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })} was found in this browser.</span>
            <button type="button" className="underline" onClick={restoreBackup}>Bring it back</button>
            <button type="button" className="underline" onClick={discardBackup}>Discard it</button>
          </div>
        )}
        {showMissing && missing.length > 0 && (
          <div role="alert" className="flex items-start gap-2 p-4 bg-amber-50 border-2 border-amber-600 rounded-lg text-sm font-bold text-amber-900">
            <AlertTriangle size={18} className="shrink-0" />
            <span>{isLive ? 'Before updating' : 'Before publishing'}, add {new Intl.ListFormat('en').format(missing)}.</span>
          </div>
        )}
        {uploads > 0 && (
          <p role="status" className="flex items-center gap-2 text-sm font-bold text-slate-600"><Loader2 size={16} className="animate-spin" /> Uploading image…</p>
        )}
        {notice && (
          <div role="status" className="flex items-start justify-between gap-4 p-4 bg-white border-2 border-black rounded-lg text-sm font-bold">
            <span>{notice}</span>
            <button type="button" className="underline shrink-0" onClick={() => setNotice(null)}>Close</button>
          </div>
        )}
      </div>

      <input ref={imageInput} type="file" accept="image/*" hidden data-testid="body-image" onChange={(e) => {
        const files = [...e.target.files];
        e.target.value = '';
        if (files.length) insertImages(editor, files, editor.state.selection.to);
      }} />
      <input ref={coverInput} type="file" accept="image/*" hidden data-testid="cover-image" onChange={(e) => {
        const [file] = e.target.files;
        e.target.value = '';
        changeCover(file);
      }} />

      {view === 'preview' && (
        <div className="border-2 border-black rounded-lg overflow-hidden bg-white">
          <ArticleHero article={preview} />
          <ArticleContent article={preview} hideHeader />
        </div>
      )}

      <div className={view === 'preview' ? 'hidden' : 'grid gap-6 xl:grid-cols-[minmax(0,1fr)_19rem] items-start'}>
        {/* THE PAGE */}
        <div className="bg-white border-2 border-black rounded-lg">
          <div className="px-5 sm:px-10 pt-8 sm:pt-10">
            <textarea
              rows={1}
              aria-label="Title"
              placeholder="Article title"
              value={form.title}
              onChange={(e) => changeTitle(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  editor.commands.setTextSelection(0);
                  editor.view.focus(); // at once, so the next keystroke already lands in the text
                }
              }}
              className="article-title w-full text-3xl sm:text-5xl font-black tracking-tight leading-[1.1] text-slate-900 placeholder:text-slate-300 focus:outline-none"
            />
          </div>
          <div className="px-5 sm:px-10 pt-6 pb-10 cursor-text" onClick={(e) => { if (e.target === e.currentTarget) editor.commands.focus('end'); }}>
            <SelectionToolbar editor={editor} onLink={() => setLinkOpen(true)} />
            <EditorContent editor={editor} />
          </div>
          <div className="flex justify-between px-5 sm:px-10 py-3 border-t border-black/10 text-xs font-bold text-slate-500">
            <span>{words.toLocaleString()} {words === 1 ? 'word' : 'words'}</span>
            <span>{form.readTime || autoReadTime(body)}</span>
          </div>
        </div>

        {/* DETAILS */}
        <aside aria-label="Article details" className="space-y-5 p-5 bg-white border-2 border-black rounded-lg">
          <div>
            <span className={labelClass}>Cover image</span>
            {form.coverUrl ? (
              <div className="relative">
                <img src={form.coverUrl} alt="Cover" className="w-full max-w-md aspect-video object-cover rounded-md border-2 border-black" />
                <div className="flex gap-4 mt-2 text-xs font-bold">
                  <button type="button" className="underline" onClick={() => coverInput.current?.click()}>Replace</button>
                  <button type="button" className="flex items-center gap-1 text-red-700 underline" onClick={() => setField('coverUrl', '')}><Trash2 size={12} /> Remove</button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => coverInput.current?.click()}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => { e.preventDefault(); changeCover(e.dataTransfer.files[0]); }}
                className="w-full aspect-video max-h-48 flex flex-col items-center justify-center gap-2 text-sm font-bold text-slate-500 border-2 border-dashed border-black/40 rounded-md hover:border-black hover:text-black transition-colors"
              >
                <ImagePlus size={22} /> Choose or drop an image
              </button>
            )}
          </div>

          <div>
            <label htmlFor="category" className={labelClass}>Category</label>
            <select id="category" value={form.categoryId} onChange={(e) => setField('categoryId', e.target.value)} className={inputClass}>
              <option value="" disabled>Select a category…</option>
              {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </div>

          <div>
            <label htmlFor="excerpt" className={labelClass}>Excerpt</label>
            <textarea
              id="excerpt" rows={4} value={form.excerpt} onChange={(e) => setField('excerpt', e.target.value)}
              placeholder="One or two sentences for cards, search results and the newsletter"
              className={inputClass}
            />
          </div>

          <div>
            <label htmlFor="slug" className={labelClass}>Web address</label>
            <input
              id="slug" type="text" value={form.slug} readOnly={slugLocked}
              onChange={(e) => setField('slug', e.target.value)}
              onBlur={() => setField('slug', slugify(form.slug) || slugify(form.title))}
              className={`${inputClass} ${slugLocked ? 'bg-gray-100 text-slate-500' : ''}`}
            />
            {slugLocked ? (
              <button type="button" className="mt-1.5 text-xs font-bold underline" onClick={() => setSlugUnlocked(true)}>Change address</button>
            ) : (
              <p className={`mt-1.5 text-xs ${isLive ? 'font-bold text-amber-800' : 'text-slate-500'}`}>
                {isLive ? 'Links people already have to this article will stop working.' : `/articles/${form.slug || '…'}`}
              </p>
            )}
          </div>

          <div>
            <label htmlFor="read-time" className={labelClass}>Read time</label>
            <input
              id="read-time" type="text" value={form.readTime} onChange={(e) => setField('readTime', e.target.value)}
              placeholder={`${autoReadTime(body)} (automatic)`} className={inputClass}
            />
          </div>

          <label className="flex items-center gap-2.5 cursor-pointer text-sm font-bold">
            <input type="checkbox" checked={form.featured} onChange={(e) => setField('featured', e.target.checked)} className="w-4 h-4 accent-black" />
            <Star size={16} aria-hidden="true" /> Homepage spotlight
          </label>

          {isLive && (
            <button type="button" onClick={() => setConfirmUnpublish(true)} className="text-xs font-bold text-red-700 underline">
              Take offline (back to draft)
            </button>
          )}
        </aside>
      </div>

      <ConfirmDialog
        open={confirmUnpublish}
        title="Take this article offline?"
        message="Readers will no longer be able to open it. It stays here as a draft, and you can publish it again at any time."
        confirmLabel="Take offline"
        danger
        loading={saving}
        onConfirm={unpublish}
        onCancel={() => setConfirmUnpublish(false)}
      />
      <ConfirmDialog
        open={askLeave && blocker.state === 'blocked'}
        title="Leave without saving?"
        message={isLive
          ? 'Your changes are not live yet. They will be kept in this browser, so you can pick them up again here.'
          : 'This draft has not been saved. It will be kept in this browser, so you can pick it up again here.'}
        confirmLabel="Leave"
        cancelLabel="Stay"
        onConfirm={() => { setAskLeave(false); blocker.proceed(); }}
        onCancel={() => { setAskLeave(false); blocker.reset(); }}
      />
    </div>
  );
}
