import ReactMarkdown from 'react-markdown';
import rehypeRaw from 'rehype-raw';
import Reveal from './Reveal';


export default function ArticleContent({ article, hideHeader = false }) {
  if (!article) return null;

  return (
    <div className="max-w-4xl mx-auto px-4 md:px-8 py-12 w-full">

      {!hideHeader && (
        <>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs font-bold uppercase tracking-widest text-slate-500 mb-6">
            {article.categories?.name && (
              <span className="text-black border border-gray-200 px-3 py-1 rounded-full bg-gray-50">
                {article.categories.name}
              </span>
            )}
            {article.published_at && (
              <span>
                {new Date(article.published_at).toLocaleDateString('en-US', {
                  year: 'numeric',
                  month: 'long',
                  day: 'numeric',
                })}
              </span>
            )}
            {article.read_time && (
              <>
                <span>•</span>
                <span>{article.read_time}</span>
              </>
            )}
          </div>

          <h1 className="text-4xl sm:text-5xl md:text-6xl font-black text-slate-900 tracking-tight leading-[1.1] mb-12">
            {article.title || 'Untitled article'}
          </h1>

          {article.cover_image_url && (
            <div className="w-full aspect-video mb-12 bg-gray-100 rounded-sm overflow-hidden">
              <img src={article.cover_image_url} alt={article.title} className="w-full h-full object-cover" />
            </div>
          )}
        </>
      )}

      <Reveal className="prose prose-lg md:prose-xl max-w-none font-serif text-slate-800 leading-relaxed marker:text-black prose-a:text-blue-600 prose-headings:font-black prose-headings:text-slate-900 prose-img:rounded-md border-t-2 border-black/10 pt-12">
        
        <ReactMarkdown rehypePlugins={[rehypeRaw]}>{article.body || '*Nothing written yet.*'}</ReactMarkdown>
      </Reveal>

    </div>
  );
}
