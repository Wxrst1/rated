import type { Variants } from 'framer-motion';

/**
 * Interruptible physics-based spring transition for panels & tabs.
 * Mid-flight tab switches or exits smoothly reverse velocity without snapping.
 */
export const panelMotion = {
  initial: 'enter',
  animate: 'visible',
  exit: 'leave',
  variants: {
    enter: { opacity: 0, y: 10 },
    visible: {
      opacity: 1,
      y: 0,
      transition: { type: 'spring', stiffness: 420, damping: 34, mass: 0.7 },
    },
    leave: {
      opacity: 0,
      y: -4,
      transition: { duration: 0.12, ease: 'easeOut' },
    },
  } satisfies Variants,
};
