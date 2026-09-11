import { motion } from 'framer-motion';

/**
 * Fade + slight rise as an element enters the viewport. Deliberately plain —
 * used on larger blocks (a whole card, a whole section) rather than every
 * paragraph individually, so scrolling through content stays calm rather
 * than busy.
 *
 * `once: true` — plays a single time per element, doesn't re-trigger on
 * scroll-back-up, since re-animating content someone's already read reads
 * as gimmicky rather than polished.
 */
export default function Reveal({ children, delay = 0, y = 16, className }) {
  return (
    <motion.div
      className={className}
      initial={{ opacity: 0, y }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: '-80px' }}
      transition={{ duration: 0.5, delay, ease: [0.22, 1, 0.36, 1] }}
    >
      {children}
    </motion.div>
  );
}
