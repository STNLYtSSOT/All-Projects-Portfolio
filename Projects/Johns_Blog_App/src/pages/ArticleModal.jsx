import { useEffect, useRef } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { useArticleBySlug } from '../hooks/useArticleBySlug';
import ArticleContent from '../components/ArticleContent';
import ReadingProgressBar from '../components/ReadingProgressBar';

/**
 * Rendered on top of Home/Articles when an article link was clicked
 * in-app (see App.jsx's background-location routing). A direct hit on
 * /articles/:slug — no background location present — renders the full
 * ArticleDetail page instead; this component is never reached that way.
 */
export default function ArticleModal() {
  const { slug } = useParams();
  const navigate = useNavigate();
  const { article, loading, notFound, error } = useArticleBySlug(slug);
  const scrollRef = useRef(null);

  const handleClose = () => navigate(-1);

  // Lock background scroll while the modal is open
  useEffect(() => {
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = 'unset'; };
  }, []);

  // Close on Escape
  useEffect(() => {
    const onKeyDown = (e) => { if (e.key === 'Escape') handleClose(); };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-70 flex items-center justify-center p-0 sm:p-4 md:p-6">

        {/* Backdrop — leads the entrance, trails the exit slightly behind the panel */}
        <motion.div
          className="absolute inset-0 bg-black/50 sm:backdrop-blur-md cursor-pointer"
          onClick={handleClose}
          aria-hidden="true"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
        />

        {/* Panel — full-screen on mobile (no room to "float" a panel there), a proper inset floating card from sm up */}
        <motion.div
          role="dialog"
          aria-modal="true"
          aria-label={article?.title || 'Article'}
          className="relative w-full h-full sm:h-auto max-w-3xl max-h-full sm:max-h-[88vh] bg-white rounded-none sm:rounded-2xl shadow-2xl overflow-hidden flex flex-col"
          initial={{ opacity: 0, scale: 0.95 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0, scale: 0.96 }}
          transition={{
            duration: 0.22,
            delay: 0.08,
            ease: [0.22, 1, 0.36, 1],
          }}
        >
          {/* Close button */}
          <button
            onClick={handleClose}
            aria-label="Close article"
            className="absolute top-3 right-3 sm:top-4 sm:right-4 z-30 w-10 h-10 bg-white/90 backdrop-blur-sm border border-gray-200 rounded-full flex items-center justify-center text-black hover:bg-gray-100 hover:scale-105 transition-all shadow-sm"
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <line x1="18" y1="6" x2="6" y2="18"></line>
              <line x1="6" y1="6" x2="18" y2="18"></line>
            </svg>
          </button>

          {/* Scrollable content */}
          <div ref={scrollRef} className="overflow-y-auto">
            <ReadingProgressBar targetRef={scrollRef} variant="sticky" />

            {loading && (
              <div className="p-16 text-center font-bold text-slate-500">Loading…</div>
            )}
            {error && (
              <div className="p-16 text-center">
                <p className="font-bold text-slate-900 mb-2">We couldn't load this article.</p>
                <p className="text-slate-500 text-sm">Please try again in a moment.</p>
              </div>
            )}
            {notFound && (
              <div className="p-16 text-center font-bold text-slate-500">Article not found.</div>
            )}
            {article && <ArticleContent article={article} />}
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
}
