import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { useEditor, EditorContent } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { Markdown } from 'tiptap-markdown';

const MenuBar = ({ editor }) => {
  if (!editor) return null;

  return (
    <div className="flex flex-wrap gap-2 mb-4 p-2 border-2 border-black bg-gray-50">
      <button
        onClick={(e) => { e.preventDefault(); editor.chain().focus().toggleBold().run(); }}
        className={`px-3 py-1 border-2 border-black font-bold ${editor.isActive('bold') ? 'bg-[#EAF528]' : 'bg-white'}`}
      >
        B
      </button>
      <button
        onClick={(e) => { e.preventDefault(); editor.chain().focus().toggleItalic().run(); }}
        className={`px-3 py-1 border-2 border-black italic ${editor.isActive('italic') ? 'bg-[#EAF528]' : 'bg-white'}`}
      >
        I
      </button>
      <button
        onClick={(e) => { e.preventDefault(); editor.chain().focus().toggleHeading({ level: 2 }).run(); }}
        className={`px-3 py-1 border-2 border-black font-bold ${editor.isActive('heading', { level: 2 }) ? 'bg-[#EAF528]' : 'bg-white'}`}
      >
        H2
      </button>
      <button
        onClick={(e) => { e.preventDefault(); editor.chain().focus().toggleBulletList().run(); }}
        className={`px-3 py-1 border-2 border-black font-bold ${editor.isActive('bulletList') ? 'bg-[#EAF528]' : 'bg-white'}`}
      >
        List
      </button>
      <button
        onClick={(e) => { e.preventDefault(); editor.chain().focus().toggleBlockquote().run(); }}
        className={`px-3 py-1 border-2 border-black font-bold ${editor.isActive('blockquote') ? 'bg-[#EAF528]' : 'bg-white'}`}
      >
        Quote
      </button>
    </div>
  );
};

export default function ArticleEditor() {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(false);
  const [categories, setCategories] = useState([]);
  
  // Form State
  const [title, setTitle] = useState('');
  const [slug, setSlug] = useState('');
  const [excerpt, setExcerpt] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [coverImage, setCoverImage] = useState(null);
  const [status, setStatus] = useState('draft');
  const [readTime, setReadTime] = useState('');
  const [featured, setFeatured] = useState(false);

  const editor = useEditor({
    extensions: [StarterKit, Markdown],
    content: '<p>Start writing your article here...</p>',
    editorProps: {
      attributes: {
        className: 'prose max-w-none focus:outline-none min-h-[300px] p-4 border-2 border-black bg-white',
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

  const generateSlug = (text) => {
    return text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)+/g, '');
  };

  const handleTitleChange = (e) => {
    setTitle(e.target.value);
    if (!slug || slug === generateSlug(title)) {
      setSlug(generateSlug(e.target.value));
    }
  };

  const handleImageUpload = async (file) => {
    if (!file) return null;
    const fileExt = file.name.split('.').pop();
    const fileName = `${Math.random()}.${fileExt}`;
    const filePath = `covers/${fileName}`;

    const { error: uploadError } = await supabase.storage
      .from('article-images')
      .upload(filePath, file);

    if (uploadError) throw uploadError;

    const { data } = supabase.storage.from('article-images').getPublicUrl(filePath);
    return data.publicUrl;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);

    try {
      let cover_image_url = null;
      if (coverImage) {
        cover_image_url = await handleImageUpload(coverImage);
      }

      const bodyMarkdown = editor.storage.markdown.getMarkdown();
      
      // Auto-estimate read time if left blank (approx 200 words/min)
      const calculatedReadTime = readTime || `${Math.ceil(bodyMarkdown.split(' ').length / 200)} min read`;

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
        published_at: status === 'published' ? new Date().toISOString() : null,
      };

      const { error } = await supabase.from('articles').insert([articleData]);

      if (error) throw error;
      
      navigate('/admin');
    } catch (error) {
      alert(`Error saving article: ${error.message}`);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="max-w-4xl mx-auto">
      <h1 className="text-4xl font-black text-slate-900 mb-8 tracking-tight">New Article</h1>
      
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

        {/* Rich Text Editor */}
        <div>
          <label className="block text-sm font-bold text-black mb-2 uppercase tracking-wide">Body</label>
          <MenuBar editor={editor} />
          <EditorContent editor={editor} />
        </div>

        {/* Meta / Publishing Controls */}
        <div className="flex flex-wrap gap-6 items-center p-6 bg-gray-50 border-2 border-black">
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

          {/* This is the missing input field that fixes the error */}
          <div>
            <label className="block text-sm font-bold text-black mb-2 uppercase tracking-wide">Read Time Override</label>
            <input 
              type="text" 
              placeholder="Leave blank to auto-calculate"
              value={readTime} 
              onChange={(e) => setReadTime(e.target.value)}
              className="px-4 py-2 w-64 bg-white border-2 border-black focus:outline-none focus:ring-2 focus:ring-[#EAF528] placeholder:text-sm placeholder:font-normal"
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
              {loading ? 'Saving...' : 'Save Article'}
            </button>
          </div>
        </div>

      </form>
    </div>
  );
}