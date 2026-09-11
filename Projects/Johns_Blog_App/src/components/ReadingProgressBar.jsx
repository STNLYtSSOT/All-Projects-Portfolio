import { useState, useEffect } from 'react';

/**
 * Tracks scroll progress and renders a thin filled bar.
 *
 * Default (`variant="fixed"`): pinned to the viewport, tracks window scroll —
 * used on the full-page article view.
 *
 * `variant="sticky"` + `targetRef`: pinned to the top of a scrollable
 * container instead, tracking that element's own scroll — used inside the
 * modal panel, where a viewport-fixed bar would visually detach from the
 * panel's rounded, inset edges.
 */
export default function ReadingProgressBar({ targetRef, variant = 'fixed' }) {
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    const el = targetRef?.current || window;

    const getMetrics = () => {
      if (targetRef?.current) {
        const { scrollTop, scrollHeight, clientHeight } = targetRef.current;
        return { scrollTop, scrollable: scrollHeight - clientHeight };
      }
      const scrollTop = window.scrollY;
      const scrollable = document.documentElement.scrollHeight - window.innerHeight;
      return { scrollTop, scrollable };
    };

    const handleScroll = () => {
      const { scrollTop, scrollable } = getMetrics();
      const pct = scrollable > 0 ? Math.min(100, Math.max(0, (scrollTop / scrollable) * 100)) : 0;
      setProgress(pct);
    };

    handleScroll();
    el.addEventListener('scroll', handleScroll, { passive: true });
    return () => el.removeEventListener('scroll', handleScroll);
  }, [targetRef]);

  const positionClass = variant === 'sticky'
    ? 'sticky top-0 left-0 right-0 z-20 h-1 bg-black/5'
    : 'fixed top-0 left-0 right-0 z-[60] h-1 bg-black/5';

  return (
    <div className={positionClass}>
      <div
        className="h-full bg-[#EAF528] transition-[width] duration-150 ease-out"
        style={{ width: `${progress}%` }}
      />
    </div>
  );
}
