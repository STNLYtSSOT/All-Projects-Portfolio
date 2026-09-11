import { useState, useEffect } from 'react';
import { useEditor, EditorContent } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { Markdown } from 'tiptap-markdown';
import imageCompression from 'browser-image-compression';
import { supabase } from '../lib/supabase';
import { useSiteSettings } from '../hooks/useSiteSettings';
import { sanitizeMarkdown } from '../lib/sanitizeMarkdown';
import { ABOUT_ICONS, ABOUT_ICON_OPTIONS } from '../lib/aboutIcons';
import './tiptap-editor.css';

function MiniMenuBar({ editor }) {
  if (!editor) return null;
  return (
    <div className="flex gap-1.5 mb-2 p-2 border-2 border-black bg-gray-50">
      <button
        type="button"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => editor.chain().focus().toggleBold().run()}
        className={`px-3 py-1 border-2 border-black text-sm font-bold ${editor.isActive('bold') ? 'bg-[#EAF528]' : 'bg-white'}`}
      >
        B
      </button>
      <button
        type="button"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => editor.chain().focus().toggleItalic().run()}
        className={`px-3 py-1 border-2 border-black text-sm italic font-bold ${editor.isActive('italic') ? 'bg-[#EAF528]' : 'bg-white'}`}
      >
        I
      </button>
    </div>
  );
}

function IconPicker({ value, onChange }) {
  return (
    <div className="grid grid-cols-5 sm:grid-cols-9 gap-2">
      {ABOUT_ICON_OPTIONS.map(opt => (
        <button
          key={opt.key}
          type="button"
          onClick={() => onChange(opt.key)}
          title={opt.label}
          aria-label={opt.label}
          className={`aspect-square flex items-center justify-center border-2 rounded-lg transition-colors ${
            value === opt.key ? 'border-black bg-[#EAF528]' : 'border-gray-200 bg-white hover:border-black'
          }`}
        >
          <div className="w-6 h-6 text-slate-700">{ABOUT_ICONS[opt.key]}</div>
        </button>
      ))}
    </div>
  );
}

export default function AboutPageManager() {
  const { settings, loading: settingsLoading, error: settingsError, refetch } = useSiteSettings();
  const [values, setValues] = useState([]);
  const [valuesLoading, setValuesLoading] = useState(true);

  const [storyName, setStoryName] = useState('');
  const [quote, setQuote] = useState('');
  const [portraitFile, setPortraitFile] = useState(null);
  const [existingPortraitUrl, setExistingPortraitUrl] = useState(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  
  // Track previous settings to initialize local state without a useEffect
  const [prevSettings, setPrevSettings] = useState(null);

  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        heading: false,
        bulletList: false,
        orderedList: false,
        blockquote: false,
        codeBlock: false,
        horizontalRule: false,
      }),
      Markdown,
    ],
    content: '<p></p>',
    editorProps: {
      attributes: { class: 'tiptap-editor prose max-w-none focus:outline-none min-h-40 p-4 border-2 border-black bg-white' },
    },
  });

  // Render-phase state update (replaces the problematic useEffect)
  if (settings && settings !== prevSettings) {
    setPrevSettings(settings);
    setStoryName(settings.about_story_name || '');
    setQuote(settings.about_quote || '');
    setExistingPortraitUrl(settings.about_portrait_url || null);
  }

  // Push the saved story body into the editor once both it and the
  // settings row are ready — mirrors the pattern used in ArticleEditor.
  useEffect(() => {
    if (settings && editor) {
      editor.commands.setContent(settings.about_story_body || '<p></p>');
    }
    
  }, [settings, editor]);

  useEffect(() => {
    async function fetchValues() {
      setValuesLoading(true);
      const { data } = await supabase.from('about_values').select('*').order('display_order');
      setValues(data || []);
      setValuesLoading(false);
    }
    fetchValues();
  }, []);

  const updateValue = (id, key, val) => {
    setValues(prev => prev.map(v => v.id === id ? { ...v, [key]: val } : v));
  };

  async function handlePortraitUpload(file) {
    let uploadFile = file;
    if (file.size > 500 * 1024) {
      try {
        uploadFile = await imageCompression(file, { maxSizeMB: 1.5, maxWidthOrHeight: 1600, useWebWorker: true });
      } catch (err) {
        console.warn('Portrait compression failed, uploading original:', err);
      }
    }
    const fileExt = file.name.split('.').pop();
    const fileName = `${crypto.randomUUID()}.${fileExt}`;
    const filePath = `about/${fileName}`;
    const { error: uploadError } = await supabase.storage.from('article-images').upload(filePath, uploadFile);
    if (uploadError) throw uploadError;
    const { data } = supabase.storage.from('article-images').getPublicUrl(filePath);
    return data.publicUrl;
  }

  async function handleSave(e) {
    e.preventDefault();
    setSaving(true);
    setSaved(false);

    try {
      let about_portrait_url = existingPortraitUrl;
      if (portraitFile) {
        about_portrait_url = await handlePortraitUpload(portraitFile);
      }

      const about_story_body = sanitizeMarkdown(editor.storage.markdown.getMarkdown());

      const { error: settingsUpdateError } = await supabase
        .from('site_settings')
        .update({ about_story_name: storyName, about_story_body, about_quote: quote, about_portrait_url })
        .eq('id', settings.id);

      if (settingsUpdateError) throw settingsUpdateError;

      const valueUpdates = values.map(v =>
        supabase.from('about_values').update({ title: v.title, body: v.body, icon_key: v.icon_key }).eq('id', v.id)
      );
      const results = await Promise.all(valueUpdates);
      if (results.some(r => r.error)) throw new Error('One or more values could not be saved.');

      setSaved(true);
      refetch();
      setTimeout(() => setSaved(false), 3000);
    } catch (err) {
      alert(`Could not save: ${err.message}`);
    } finally {
      setSaving(false);
    }
  }

  if (settingsLoading || valuesLoading) return <div className="text-lg font-bold text-slate-800">Loading…</div>;
  if (settingsError) return <div className="p-6 bg-red-50 border-2 border-red-300 text-red-700 font-bold">Could not load About page content.</div>;

  const labelClass = "block text-sm font-bold text-black mb-2 uppercase tracking-wide";
  const inputClass = "w-full px-4 py-3 bg-white border-2 border-black focus:outline-none focus:ring-2 focus:ring-[#EAF528]";

  return (
    <div className="max-w-3xl mx-auto">
      <h1 className="text-3xl sm:text-4xl font-black text-slate-900 mb-8 tracking-tight">About Page</h1>

      <form onSubmit={handleSave} className="space-y-10">

        <section>
          <h2 className="text-lg font-black text-slate-900 mb-4 border-b-2 border-black pb-2">Portrait</h2>
          {existingPortraitUrl && !portraitFile && (
            <div className="mb-3 flex items-center gap-3">
              <img src={existingPortraitUrl} alt="Current portrait" className="w-20 h-20 object-cover border-2 border-black rounded-lg" />
              <span className="text-xs text-slate-500 font-medium">Current portrait — upload a new one to replace it</span>
            </div>
          )}
          <input
            type="file" accept="image/*" onChange={(e) => setPortraitFile(e.target.files[0])}
            className="w-full px-4 py-2 bg-white border-2 border-black file:mr-4 file:py-2 file:px-4 file:border-0 file:text-sm file:font-bold file:bg-black file:text-[#EAF528]"
          />
        </section>

        <section>
          <h2 className="text-lg font-black text-slate-900 mb-4 border-b-2 border-black pb-2">My Story</h2>
          <div className="mb-4">
            <label className={labelClass}>Name</label>
            <input type="text" value={storyName} onChange={(e) => setStoryName(e.target.value)} className={inputClass} />
          </div>
          <div>
            <label className={labelClass}>Story</label>
            <MiniMenuBar editor={editor} />
            <EditorContent editor={editor} />
          </div>
        </section>

        <section>
          <h2 className="text-lg font-black text-slate-900 mb-4 border-b-2 border-black pb-2">Quote</h2>
          <textarea rows="3" value={quote} onChange={(e) => setQuote(e.target.value)} className={inputClass} />
        </section>

        <section>
          <h2 className="text-lg font-black text-slate-900 mb-4 border-b-2 border-black pb-2">My Values</h2>
          <div className="space-y-6">
            {values.map((v, i) => (
              <div key={v.id} className="p-4 border-2 border-black bg-gray-50">
                <p className="text-xs font-bold uppercase tracking-widest text-slate-500 mb-3">Value {i + 1}</p>
                <div className="mb-3">
                  <label className={labelClass}>Icon</label>
                  <IconPicker value={v.icon_key} onChange={(key) => updateValue(v.id, 'icon_key', key)} />
                </div>
                <div className="mb-3">
                  <label className={labelClass}>Title</label>
                  <input type="text" value={v.title} onChange={(e) => updateValue(v.id, 'title', e.target.value)} className={inputClass} />
                </div>
                <div>
                  <label className={labelClass}>Body</label>
                  <textarea rows="2" value={v.body} onChange={(e) => updateValue(v.id, 'body', e.target.value)} className={inputClass} />
                </div>
              </div>
            ))}
          </div>
        </section>

        <div className="flex items-center gap-4">
          <button
            type="submit"
            disabled={saving}
            className="bg-[#EAF528] text-black border-2 border-black px-8 py-3 font-black hover:bg-black hover:text-[#EAF528] transition-colors disabled:opacity-50 shadow-[4px_4px_0px_0px_rgba(0,0,0,1)]"
          >
            {saving ? 'Saving…' : 'Save About Page'}
          </button>
          {saved && <span className="text-green-700 font-bold text-sm">Saved!</span>}
        </div>
      </form>
    </div>
  );
}