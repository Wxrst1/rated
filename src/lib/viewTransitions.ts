/**
 * Progressive-enhancement View Transitions API wrapper.
 * Falls back synchronously when unsupported or when the user prefers reduced motion.
 */
export function runViewTransition(update: () => void): void {
  if (typeof document === 'undefined') {
    update();
    return;
  }
  const reducedMotion =
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const start = (document as Document & { startViewTransition?: (cb: () => void) => unknown })
    .startViewTransition;

  if (typeof start === 'function' && !reducedMotion) {
    try {
      start.call(document, update);
      return;
    } catch {
      // Fallback to direct update if a transition is already active
    }
  }
  update();
}
