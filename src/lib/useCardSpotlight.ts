import { useCallback, useEffect, useRef, type PointerEvent as ReactPointerEvent } from 'react';

/**
 * Lightweight, zero-layout-thrash cursor spotlight hook for `.rated-glow-card` surfaces.
 * Updates `--rg-mx`, `--rg-my`, and `--rg-spotlight` CSS custom properties inside
 * requestAnimationFrame using a cached DOMRect captured on pointerenter.
 * Automatically disabled on touch devices and under `prefers-reduced-motion: reduce`.
 */
export function useCardSpotlight() {
  const rectsRef = useRef<WeakMap<HTMLElement, DOMRect>>(new WeakMap());
  const rafRef = useRef<number | null>(null);
  const pendingRef = useRef<{ el: HTMLElement; x: number; y: number } | null>(null);

  const canTrack = useCallback(() => {
    if (typeof window === 'undefined') return false;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return false;
    if (!window.matchMedia('(hover: hover) and (pointer: fine)').matches) return false;
    return true;
  }, []);

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, []);

  const onPointerEnter = useCallback(
    (event: ReactPointerEvent<HTMLElement>) => {
      if (!canTrack()) return;
      const el = event.currentTarget;
      const rect = el.getBoundingClientRect();
      rectsRef.current.set(el, rect);
      const x = event.clientX - rect.left;
      const y = event.clientY - rect.top;
      el.style.setProperty('--rg-mx', `${x.toFixed(1)}px`);
      el.style.setProperty('--rg-my', `${y.toFixed(1)}px`);
      el.style.setProperty('--rg-spotlight', '1');
    },
    [canTrack],
  );

  const onPointerMove = useCallback(
    (event: ReactPointerEvent<HTMLElement>) => {
      if (!canTrack()) return;
      const el = event.currentTarget;
      let rect = rectsRef.current.get(el);
      if (!rect) {
        rect = el.getBoundingClientRect();
        rectsRef.current.set(el, rect);
      }
      pendingRef.current = {
        el,
        x: event.clientX - rect.left,
        y: event.clientY - rect.top,
      };
      if (rafRef.current === null) {
        rafRef.current = requestAnimationFrame(() => {
          rafRef.current = null;
          const next = pendingRef.current;
          if (!next) return;
          next.el.style.setProperty('--rg-mx', `${next.x.toFixed(1)}px`);
          next.el.style.setProperty('--rg-my', `${next.y.toFixed(1)}px`);
          next.el.style.setProperty('--rg-spotlight', '1');
        });
      }
    },
    [canTrack],
  );

  const onPointerLeave = useCallback((event: ReactPointerEvent<HTMLElement>) => {
    const el = event.currentTarget;
    rectsRef.current.delete(el);
    if (pendingRef.current?.el === el) {
      pendingRef.current = null;
    }
    el.style.setProperty('--rg-spotlight', '0');
  }, []);

  return {
    onPointerEnter,
    onPointerMove,
    onPointerLeave,
  };
}
