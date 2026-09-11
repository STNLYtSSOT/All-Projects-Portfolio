import { motion } from 'framer-motion';

/**
 * The article hero — full-bleed cover image with the title/meta overlaid at
 * the bottom, or a textured fallback band when there's no cover image.
 *
 * Used by BOTH the real full-page ArticleDetail AND the ArticleEditor's
 * Preview tab, so "how it'll look once published" is never a simplified
 * approximation — it's the literal same component. The in-app reading
 * modal deliberately does NOT use this (it keeps ArticleContent's more
 * compact inline header instead) since a full-bleed hero doesn't suit a
 * floating panel the way it suits a full page.
 */
export default function ArticleHero({ article }) {
  if (!article) return null;

  const hasImage = Boolean(article.cover_image_url);

  // Plays once on mount (hero is always above the fold — no scroll trigger
  // needed) — badge/meta arrive first, title follows just after.
  const container = {
    hidden: {},
    show: { transition: { staggerChildren: 0.1, delayChildren: 0.1 } },
  };
  const item = {
    hidden: { opacity: 0, y: 14 },
    show: { opacity: 1, y: 0, transition: { duration: 0.55, ease: [0.22, 1, 0.36, 1] } },
  };

  const metaRow = (
    <motion.div variants={item} className="flex flex-wrap items-center gap-4 text-xs font-bold uppercase tracking-widest mb-4">
      {article.categories?.name && (
        <span className={hasImage
          ? 'text-black bg-[#EAF528] px-3 py-1 rounded-full'
          : 'text-black border border-gray-200 px-3 py-1 rounded-full bg-white'}
        >
          {article.categories.name}
        </span>
      )}
      {article.published_at && (
        <span className={hasImage ? 'text-white/80' : 'text-slate-500'}>
          {new Date(article.published_at).toLocaleDateString('en-US', {
            year: 'numeric', month: 'long', day: 'numeric',
          })}
        </span>
      )}
      {article.read_time && (
        <>
          <span className={hasImage ? 'text-white/80' : 'text-slate-500'}>•</span>
          <span className={hasImage ? 'text-white/80' : 'text-slate-500'}>{article.read_time}</span>
        </>
      )}
    </motion.div>
  );

  if (hasImage) {
    return (
      <div className="relative w-full h-[55vh] min-h-80 max-h-160">
        <img src={article.cover_image_url} alt={article.title} className="w-full h-full object-cover" />
        <div className="absolute inset-0 bg-linear-to-t from-black/80 via-black/20 to-black/10" />
        <div className="absolute inset-x-0 bottom-0 px-4 md:px-8 pb-10 pt-24">
          <motion.div className="max-w-4xl mx-auto" variants={container} initial="hidden" animate="show">
            {metaRow}
            <motion.h1 variants={item} className="text-3xl sm:text-4xl md:text-6xl font-black text-white tracking-tight leading-[1.1] drop-shadow-md">
              {article.title || 'Untitled article'}
            </motion.h1>
          </motion.div>
        </div>
      </div>
    );
  }

  return (
    <div
      className="w-full pt-28 pb-16 px-4 md:px-8 bg-cover bg-center"
      style={{ backgroundImage: "url('/Gradient background.png')" }}
    >
      <div className="max-w-4xl mx-auto">
        <motion.div variants={container} initial="hidden" animate="show">
          {metaRow}
          <motion.h1 variants={item} className="text-3xl sm:text-4xl md:text-6xl font-black text-slate-900 tracking-tight leading-[1.1]">
            {article.title || 'Untitled article'}
          </motion.h1>
        </motion.div>
      </div>
    </div>
  );
}
