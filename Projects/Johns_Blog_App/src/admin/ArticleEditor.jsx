import { useState, useEffect, useMemo } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { useEditor, EditorContent } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Underline from '@tiptap/extension-underline';
import TextAlign from '@tiptap/extension-text-align';
import Link from '@tiptap/extension-link';
import { Markdown } from 'tiptap-markdown';
import imageCompression from 'browser-image-compression';
import ArticleContent from '../components/ArticleContent';
import ArticleHero from '../components/ArticleHero';
import { sanitizeMarkdown } from '../lib/sanitizeMarkdown';
import './tiptap-editor.css';

function ToolbarButton({ onClick, active, children, label }) {
  return (
    <button
      type="button"
      onMouseDown={(e) => e.preventDefault()} // keep editor selection/focus while clicking
      onClick={onClick}
      aria-label={label}
      title={label}
      className={`px-2 sm:px-3 py-1.5 border-2 border-black text-xs sm:text-sm font-bold transition-colors ${
        active ? 'bg-[#EAF528]' : 'bg-white hover:bg-gray-100'
      }`}
    >
      {children}
    </button>
  );
}

function ToolbarDivider() {
  return <div className="hidden sm:block w-px bg-black/20 mx-1 self-stretch" />;
}

const MenuBar = ({ editor }) => {
  if (!editor) return null;

  const setLink = () => {
    const previousUrl = editor.getAttributes('link').href;
    const url = window.prompt('URL', previousUrl || 'https://');
    if (url === null) return; // cancelled
    if (url === '') {
      editor.chain().focus().extendMarkRange('link').unsetLink().run();
      return;
    }
    editor.chain().focus().extendMarkRange('link').setLink({ href: url }).run();
  };

  return (
    <div className="flex flex-wrap items-center gap-1.5 mb-4 p-2 border-2 border-black bg-gray-50">
      {/* Text style */}
      <ToolbarButton label="Bold" active={editor.isActive('bold')} onClick={() => editor.chain().focus().toggleBold().run()}>
        <span className="font-black">B</span>
      </ToolbarButton>
      <ToolbarButton label="Italic" active={editor.isActive('italic')} onClick={() => editor.chain().focus().toggleItalic().run()}>
        <span className="italic">I</span>
      </ToolbarButton>
      <ToolbarButton label="Underline" active={editor.isActive('underline')} onClick={() => editor.chain().focus().toggleUnderline().run()}>
        <span className="underline">U</span>
      </ToolbarButton>

      <ToolbarDivider />

      {/* Headings */}
      <ToolbarButton label="Heading 1" active={editor.isActive('heading', { level: 1 })} onClick={() => editor.chain().focus().toggleHeading({ level: 1 }).run()}>
        H1
      </ToolbarButton>
      <ToolbarButton label="Heading 2" active={editor.isActive('heading', { level: 2 })} onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}>
        H2
      </ToolbarButton>
      <ToolbarButton label="Heading 3" active={editor.isActive('heading', { level: 3 })} onClick={() => editor.chain().focus().toggleHeading({ level: 3 }).run()}>
        H3
      </ToolbarButton>

      <ToolbarDivider />

      {/* Lists */}
      <ToolbarButton label="Bulleted list" active={editor.isActive('bulletList')} onClick={() => editor.chain().focus().toggleBulletList().run()}>
        • List
      </ToolbarButton>
      <ToolbarButton label="Numbered list" active={editor.isActive('orderedList')} onClick={() => editor.chain().focus().toggleOrderedList().run()}>
        1. List
      </ToolbarButton>

      <ToolbarDivider />

      {/* Alignment */}
      <ToolbarButton label="Align left" active={editor.isActive({ textAlign: 'left' })} onClick={() => editor.chain().focus().setTextAlign('left').run()}>
        ⟸
      </ToolbarButton>
      <ToolbarButton label="Align center" active={editor.isActive({ textAlign: 'center' })} onClick={() => editor.chain().focus().setTextAlign('center').run()}>
        ⟺
      </ToolbarButton>
      <ToolbarButton label="Align right" active={editor.isActive({ textAlign: 'right' })} onClick={() => editor.chain().focus().setTextAlign('right').run()}>
        ⟹
      </ToolbarButton>
      <ToolbarButton label="Justify" active={editor.isActive({ textAlign: 'justify' })} onClick={() => editor.chain().focus().setTextAlign('justify').run()}>
        ☰
      </ToolbarButton>

      <ToolbarDivider />

      {/* Extras */}
      <ToolbarButton label="Quote" active={editor.isActive('blockquote')} onClick={() => editor.chain().focus().toggleBlockquote().run()}>
        " Quote
      </ToolbarButton>
      <ToolbarButton label="Link" active={editor.isActive('link')} onClick={setLink}>
        🔗 Link
      </ToolbarButton>
      <ToolbarButton label="Divider" onClick={() => editor.chain().focus().setHorizontalRule().run()}>
        ― HR
      </ToolbarButton>
    </div>
  );
};

export default function ArticleEditor() {
  const navigate = useNavigate();
  const { id } = useParams();
  const isEditMode = Boolean(id);

  const [loading, setLoading] = useState(false);
  const [fetching, setFetching] = useState(isEditMode);
  const [fetchError, setFetchError] = useState(null);
  const [categories, setCategories] = useState([]);
  const [viewMode, setViewMode] = useState('write'); // 'write' | 'preview'

  // Form State
  const [title, setTitle] = useState('');
  const [slug, setSlug] = useState('');
  const [excerpt, setExcerpt] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [coverImage, setCoverImage] = useState(null);
  const [existingCoverUrl, setExistingCoverUrl] = useState(null);
  const [status, setStatus] = useState('draft');
  const [readTime, setReadTime] = useState('');
  const [featured, setFeatured] = useState(false);
  const [slugError, setSlugError] = useState(null);

  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        heading: { levels: [1, 2, 3] },
      }),
      Underline,
      TextAlign.configure({
        types: ['heading', 'paragraph'],
      }),
      Link.configure({
        openOnClick: false,
        autolink: true,
      }),
      Markdown,
    ],
    content: '<p>Start writing your article here...</p>',
    editorProps: {
      attributes: {
        class: 'tiptap-editor prose max-w-none focus:outline-none min-h-[300px] p-4 border-2 border-black bg-white',
      },
    },
  });

  useEffect(() => {
    async function fetchCategories() {
      const { data } = await supabase.from('categories').select('*').order('display_order');
      if (data) setCategories(data);
    }
    fetchCategories();
  }, []);

  // Edit mode: load the existing article's fields
  useEffect(() => {
    if (!isEditMode) return;

    async function fetchArticle() {
      setFetching(true);
      const { data, error } = await supabase
        .from('articles')
        .select('*')
        .eq('id', id)
        .single();

      if (error || !data) {
        setFetchError('Could not load this article.');
        setFetching(false);
        return;
      }

      setTitle(data.title);
      setSlug(data.slug);
      setExcerpt(data.excerpt || '');
      setCategoryId(data.category_id || '');
      setExistingCoverUrl(data.cover_image_url);
      setStatus(data.status);
      setReadTime(data.read_time || '');
      setFeatured(data.featured || false);
      setFetching(false);
    }
    fetchArticle();
  }, [id, isEditMode]);

  // Once the editor instance exists AND the article has loaded, push the body in
  useEffect(() => {
    if (!isEditMode || !editor || fetching) return;
    let cancelled = false;
    async function loadBody() {
      const { data } = await supabase.from('articles').select('body').eq('id', id).single();
      if (data?.body && !cancelled) {
        editor.commands.setContent(data.body);
      }
    }
    loadBody();
    return () => { cancelled = true; };
  }, [isEditMode, editor, fetching, id]);

  // Cover image preview: a temporary blob URL for a newly-picked file that
  // hasn't been uploaded yet, so the Preview tab can show it immediately.
  const previewCoverUrl = useMemo(() => {
    if (coverImage) return URL.createObjectURL(coverImage);
    return existingCoverUrl;
  }, [coverImage, existingCoverUrl]);

  useEffect(() => {
    return () => {
      if (coverImage && previewCoverUrl) URL.revokeObjectURL(previewCoverUrl);
    };
  }, [coverImage, previewCoverUrl]);

  const generateSlug = (text) => text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)+/g, '');

  const handleTitleChange = (e) => {
    const newTitle = e.target.value;
    setTitle(newTitle);
    if (!isEditMode && (!slug || slug === generateSlug(title))) {
      setSlug(generateSlug(newTitle));
    }
  };

  const handleImageUpload = async (file) => {
    if (!file) return null;

    let uploadFile = file;
    if (file.size > 500 * 1024) {
      try {
        uploadFile = await imageCompression(file, {
          maxSizeMB: 1.5,
          maxWidthOrHeight: 2000,
          useWebWorker: true,
        });
      } catch (err) {
        console.warn('Image compression failed, uploading original file:', err);
      }
    }

    const fileExt = file.name.split('.').pop();
    const fileName = `${crypto.randomUUID()}.${fileExt}`;
    const filePath = `covers/${fileName}`;

    const { error: uploadError } = await supabase.storage
      .from('article-images')
      .upload(filePath, uploadFile);

    if (uploadError) throw uploadError;

    const { data } = supabase.storage.from('article-images').getPublicUrl(filePath);
    return data.publicUrl;
  };

  const calculateReadTime = (bodyMarkdown) => readTime || `${Math.max(1, Math.ceil(bodyMarkdown.split(' ').length / 200))} min read`;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setSlugError(null);

    try {
      let cover_image_url = existingCoverUrl;
      if (coverImage) {
        cover_image_url = await handleImageUpload(coverImage);
      }

      const bodyMarkdown = sanitizeMarkdown(editor.storage.markdown.getMarkdown());
      const calculatedReadTime = calculateReadTime(bodyMarkdown);

      const articleData = {
        title,
        slug,
        excerpt,
        body: bodyMarkdown,
        category_id: categoryId,
        status,
        featured,
        read_time: calculatedReadTime,
        cover_image_url,
      };

      if (status === 'published') {
        if (isEditMode) {
          const { data: existing } = await supabase.from('articles').select('published_at').eq('id', id).single();
          articleData.published_at = existing?.published_at || new Date().toISOString();
        } else {
          articleData.published_at = new Date().toISOString();
        }
      } else if (!isEditMode) {
        articleData.published_at = null;
      }

      if (featured) {
        await supabase
          .from('articles')
          .update({ featured: false })
          .neq('id', id || '00000000-0000-0000-0000-000000000000');
      }

      let error;
      if (isEditMode) {
        ({ error } = await supabase.from('articles').update(articleData).eq('id', id));
      } else {
        ({ error } = await supabase.from('articles').insert([articleData]));
      }

      if (error) {
        if (error.code === '23505') {
          setSlugError('That URL slug is already taken. Try a different one.');
          setLoading(false);
          return;
        }
        throw error;
      }

      navigate('/admin/articles');
    } catch (error) {
      alert(`Error saving article: ${error.message}`);
    } finally {
      setLoading(false);
    }
  };

  if (fetching) {
    return <div className="text-lg font-bold text-slate-800">Loading article…</div>;
  }

  if (fetchError) {
    return <div className="p-6 bg-red-50 border-2 border-red-300 text-red-700 font-bold">{fetchError}</div>;
  }

  // Built fresh on every render so switching to Preview always reflects the
  // latest editor content — no separate sync step needed.
  const previewArticle = {
    title: title || 'Untitled article',
    excerpt,
    body: editor ? sanitizeMarkdown(editor.storage.markdown.getMarkdown()) : '',
    cover_image_url: previewCoverUrl,
    published_at: new Date().toISOString(),
    read_time: calculateReadTime(editor ? sanitizeMarkdown(editor.storage.markdown.getMarkdown()) : ''),
    categories: { name: categories.find(c => c.id === categoryId)?.name || 'Uncategorized' },
  };

  return (
    <div className="max-w-4xl mx-auto">
      <h1 className="text-3xl sm:text-4xl font-black text-slate-900 mb-8 tracking-tight">
        {isEditMode ? 'Edit Article' : 'New Article'}
      </h1>

      <form onSubmit={handleSubmit} className="space-y-6">

        {/* Title & Slug */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div>
            <label className="block text-sm font-bold text-black mb-2 uppercase tracking-wide">Title</label>
            <input
              type="text" required value={title} onChange={handleTitleChange}
              className="w-full px-4 py-3 bg-white border-2 border-black focus:outline-none focus:ring-2 focus:ring-[#EAF528]"
            />
          </div>
          <div>
            <label className="block text-sm font-bold text-black mb-2 uppercase tracking-wide">URL Slug</label>
            <input
              type="text" required value={slug} onChange={(e) => setSlug(e.target.value)}
              className="w-full px-4 py-3 bg-gray-50 border-2 border-black text-gray-500 focus:outline-none focus:ring-2 focus:ring-[#EAF528]"
            />
            {slugError && <p className="text-red-600 text-sm font-bold mt-2">{slugError}</p>}
          </div>
        </div>

        {/* Category & Cover Image */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div>
            <label className="block text-sm font-bold text-black mb-2 uppercase tracking-wide">Category</label>
            <select
              required value={categoryId} onChange={(e) => setCategoryId(e.target.value)}
              className="w-full px-4 py-3 bg-white border-2 border-black focus:outline-none focus:ring-2 focus:ring-[#EAF528]"
            >
              <option value="" disabled>Select a category...</option>
              {categories.map(c => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-sm font-bold text-black mb-2 uppercase tracking-wide">Cover Image</label>
            {existingCoverUrl && !coverImage && (
              <div className="mb-2 flex items-center gap-3">
                <img src={existingCoverUrl} alt="Current cover" className="w-16 h-16 object-cover border-2 border-black" />
                <span className="text-xs text-slate-500 font-medium">Current image — upload a new one to replace it</span>
              </div>
            )}
            <input
              type="file" accept="image/*" onChange={(e) => setCoverImage(e.target.files[0])}
              className="w-full px-4 py-2 bg-white border-2 border-black file:mr-4 file:py-2 file:px-4 file:border-0 file:text-sm file:font-bold file:bg-black file:text-[#EAF528]"
            />
          </div>
        </div>

        {/* Excerpt */}
        <div>
          <label className="block text-sm font-bold text-black mb-2 uppercase tracking-wide">Excerpt (Card & Newsletter Text)</label>
          <textarea
            required rows="3" value={excerpt} onChange={(e) => setExcerpt(e.target.value)}
            className="w-full px-4 py-3 bg-white border-2 border-black focus:outline-none focus:ring-2 focus:ring-[#EAF528]"
          />
        </div>

        {/* Body — Write / Preview */}
        <div>
          <div className="flex items-center justify-between mb-2">
            <label className="block text-sm font-bold text-black uppercase tracking-wide">Body</label>
            <div className="flex border-2 border-black">
              <button
                type="button"
                onClick={() => setViewMode('write')}
                className={`px-4 py-1.5 text-sm font-bold transition-colors ${viewMode === 'write' ? 'bg-black text-[#EAF528]' : 'bg-white text-black hover:bg-gray-100'}`}
              >
                Write
              </button>
              <button
                type="button"
                onClick={() => setViewMode('preview')}
                className={`px-4 py-1.5 text-sm font-bold transition-colors border-l-2 border-black ${viewMode === 'preview' ? 'bg-black text-[#EAF528]' : 'bg-white text-black hover:bg-gray-100'}`}
              >
                Preview
              </button>
            </div>
          </div>

          {viewMode === 'write' ? (
            <>
              <MenuBar editor={editor} />
              <EditorContent editor={editor} />
            </>
          ) : (
            <div className="border-2 border-black bg-white">
              <div className="bg-gray-100 border-b-2 border-black px-4 py-2 text-xs font-bold uppercase tracking-widest text-slate-500">
                Preview — exactly how this looks once published
              </div>
              <ArticleHero article={previewArticle} />
              <ArticleContent article={previewArticle} hideHeader />
            </div>
          )}
        </div>

        {/* Meta / Publishing Controls */}
        <div className="flex flex-wrap gap-4 sm:gap-6 items-center p-4 sm:p-6 bg-gray-50 border-2 border-black">
          <div>
            <label className="block text-sm font-bold text-black mb-2 uppercase tracking-wide">Status</label>
            <select
              value={status} onChange={(e) => setStatus(e.target.value)}
              className="px-4 py-2 bg-white border-2 border-black font-bold focus:outline-none"
            >
              <option value="draft">Draft (Hidden)</option>
              <option value="published">Published (Live)</option>
            </select>
          </div>

          <div>
            <label className="block text-sm font-bold text-black mb-2 uppercase tracking-wide">Read Time Override</label>
            <input
              type="text"
              placeholder="Leave blank to auto-calculate"
              value={readTime}
              onChange={(e) => setReadTime(e.target.value)}
              className="px-4 py-2 w-full sm:w-64 bg-white border-2 border-black focus:outline-none focus:ring-2 focus:ring-[#EAF528] placeholder:text-sm placeholder:font-normal"
            />
          </div>

          <label className="flex items-center gap-3 cursor-pointer mt-6 md:mt-0">
            <input
              type="checkbox" checked={featured} onChange={(e) => setFeatured(e.target.checked)}
              className="w-5 h-5 border-2 border-black accent-black"
            />
            <span className="text-sm font-bold text-black uppercase tracking-wide">Feature in Home Spotlight</span>
          </label>

          <div className="ml-auto w-full md:w-auto mt-6 md:mt-0">
            <button
              type="submit" disabled={loading}
              className="w-full md:w-auto bg-[#EAF528] text-black border-2 border-black px-8 py-4 font-black text-lg hover:bg-black hover:text-[#EAF528] transition-colors disabled:opacity-50 shadow-[4px_4px_0px_0px_rgba(0,0,0,1)] hover:shadow-none hover:translate-y-1 hover:translate-x-1"
            >
              {loading ? 'Saving...' : isEditMode ? 'Update Article' : 'Save Article'}
            </button>
          </div>
        </div>

      </form>
    </div>
  );
}
