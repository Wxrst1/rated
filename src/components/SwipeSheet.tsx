import { useEffect, type ReactNode } from 'react';
import { AnimatePresence, motion, type PanInfo } from 'framer-motion';
import { X } from 'lucide-react';

interface SwipeSheetProps {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
}

/**
 * #10 Swipe-to-dismiss bottom sheet with #11 interruptible spring physics
 * and #14 safe-area bottom inset.
 */
export default function SwipeSheet({ open, onClose, title, children }: SwipeSheetProps) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const handleDragEnd = (_event: MouseEvent | TouchEvent | PointerEvent, info: PanInfo) => {
    if (info.offset.y > 80 || info.velocity.y > 380) {
      onClose();
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={title}
          className="fixed inset-0 z-[80] flex items-end justify-center md:hidden"
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            onClick={onClose}
            className="absolute inset-0 bg-[var(--rg-n-950)]/75 backdrop-blur-sm"
          />
          <motion.div
            drag="y"
            dragConstraints={{ top: 0, bottom: 0 }}
            dragElastic={{ top: 0.08, bottom: 0.5 }}
            onDragEnd={handleDragEnd}
            initial={{ y: '100%' }}
            animate={{
              y: 0,
              transition: { type: 'spring', stiffness: 420, damping: 36, mass: 0.8 },
            }}
            exit={{ y: '100%', transition: { duration: 0.18, ease: 'easeIn' } }}
            className="rg-safe-bottom relative z-10 w-full max-w-lg rounded-t-2xl border-t border-white/15 bg-[var(--rg-surface)] px-4 pt-2.5 shadow-2xl"
          >
            <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-white/25" aria-hidden="true" />
            <div className="mb-3 flex items-center justify-between border-b border-white/10 pb-2.5">
              <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-[var(--rg-text-2)]">
                {title}
              </span>
              <button
                type="button"
                aria-label="Close menu"
                onClick={onClose}
                className="rg-hit-slop inline-flex cursor-pointer items-center justify-center rounded-md p-1 text-[var(--rg-text-3)] hover:text-white"
              >
                <X size={16} aria-hidden="true" />
              </button>
            </div>
            {children}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
