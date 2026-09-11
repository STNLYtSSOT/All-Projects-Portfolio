import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';

/**
 * Scrolls to top on route change. Accepts an optional pathname override —
 * App.jsx passes the *effective* (background) location rather than the raw
 * one, so opening the article modal over Home/Articles doesn't yank the
 * underlying page's scroll position back to the top.
 */
export default function ScrollToTop({ pathname: pathnameProp } = {}) {
  const { pathname: routerPathname } = useLocation();
  const pathname = pathnameProp ?? routerPathname;

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);

  return null;
}
