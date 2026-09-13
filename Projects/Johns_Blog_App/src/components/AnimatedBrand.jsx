import './animated-brand.css';

/**
 * The animated symbol-then-wordmark brand, shared by the public site's nav
 * and both hero panels on the sign-in screen (desktop split panel, mobile
 * full-screen). One shared component so the timing can't drift apart
 * between the three places it appears — the actual timing lives in
 * animated-brand.css.
 */
export default function AnimatedBrand({ symbolClassName = 'w-7 h-7', textClassName = '', className = '' }) {
  return (
    <span className={`inline-flex items-center gap-2 ${className}`}>
      <img src="/Adinkrahene Symbol.svg" alt="" className={`shrink-0 ${symbolClassName}`} />
      <span className={`brand-reveal-text whitespace-nowrap ${textClassName}`}>
        John Newman's Blog
      </span>
    </span>
  );
}
