import { useEffect } from 'react';
import { useLocation, useNavigationType } from 'react-router-dom';

const SCROLL_STORAGE_PREFIX = 'rg:scroll:';

/**
 * Restores scroll position cleanly on POP (back/forward) navigations
 * and resets to top on new PUSH navigations, giving predictive-back continuity.
 */
export function useScrollRestoration() {
  const location = useLocation();
  const navType = useNavigationType();
  const routeKey = `${SCROLL_STORAGE_PREFIX}${location.pathname}${location.search}`;

  useEffect(() => {
    const saveScroll = () => {
      try {
        sessionStorage.setItem(routeKey, String(Math.round(window.scrollY)));
      } catch {
        // Ignore storage quota errors
      }
    };

    window.addEventListener('scroll', saveScroll, { passive: true });
    return () => {
      saveScroll();
      window.removeEventListener('scroll', saveScroll);
    };
  }, [routeKey]);

  useEffect(() => {
    if (navType === 'POP') {
      try {
        const saved = Number(sessionStorage.getItem(routeKey));
        if (Number.isFinite(saved) && saved > 0) {
          requestAnimationFrame(() => window.scrollTo({ top: saved, behavior: 'instant' as ScrollBehavior }));
          return;
        }
      } catch {
        // Ignore
      }
    } else if (!location.hash) {
      window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
    }
  }, [routeKey, navType, location.hash]);
}
