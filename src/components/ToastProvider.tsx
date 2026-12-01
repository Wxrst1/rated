import { createContext, useCallback, useContext, useState, type ReactNode } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { CheckCircle2, Info, RotateCcw, X, AlertTriangle } from 'lucide-react';

export interface ToastOptions {
  message: string;
  tone?: 'info' | 'good' | 'warn' | 'bad';
  undoLabel?: string;
  onUndo?: () => void;
  durationMs?: number;
}

interface ToastItem extends ToastOptions {
  id: string;
}

interface ToastContextValue {
  showToast: (opts: ToastOptions) => void;
}

const ToastContext = createContext<ToastContextValue>({ showToast: () => {} });

export function useRatedToast() {
  return useContext(ToastContext);
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const dismiss = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const showToast = useCallback(
    (opts: ToastOptions) => {
      const id = `t-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      setToasts((prev) => [...prev.slice(-2), { ...opts, id }]);
      const duration = opts.durationMs ?? (opts.onUndo ? 5500 : 3200);
      window.setTimeout(() => dismiss(id), duration);
    },
    [dismiss]
  );

  return (
    <ToastContext.Provider value={{ showToast }}>
      {children}
      <div
        aria-live="polite"
        aria-atomic="false"
        className="rg-safe-bottom pointer-events-none fixed bottom-4 right-4 z-[90] flex w-[calc(100vw-2rem)] max-w-sm flex-col gap-2"
      >
        <AnimatePresence initial={false}>
          {toasts.map((toast) => {
            const Icon =
              toast.tone === 'good'
                ? CheckCircle2
                : toast.tone === 'warn' || toast.tone === 'bad'
                  ? AlertTriangle
                  : Info;
            const iconClass =
              toast.tone === 'good'
                ? 'text-[var(--rg-good)]'
                : toast.tone === 'bad'
                  ? 'text-[var(--rg-bad)]'
                  : toast.tone === 'warn'
                    ? 'text-[var(--rg-warn)]'
                    : 'text-[var(--rg-accent)]';
            return (
              <motion.div
                key={toast.id}
                role="status"
                initial={{ opacity: 0, y: 16, scale: 0.96 }}
                animate={{
                  opacity: 1,
                  y: 0,
                  scale: 1,
                  transition: { type: 'spring', stiffness: 460, damping: 32 },
                }}
                exit={{ opacity: 0, y: 10, scale: 0.96, transition: { duration: 0.14 } }}
                className="pointer-events-auto flex items-center justify-between gap-3 rounded-xl border border-white/15 bg-[var(--rg-n-900)]/95 px-3.5 py-2.5 text-xs text-white shadow-2xl backdrop-blur-xl"
              >
                <div className="flex min-w-0 items-center gap-2">
                  <Icon size={14} aria-hidden="true" className={`shrink-0 ${iconClass}`} />
                  <span className="truncate font-medium">{toast.message}</span>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  {toast.onUndo && (
                    <button
                      type="button"
                      onClick={() => {
                        toast.onUndo?.();
                        dismiss(toast.id);
                      }}
                      className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-[var(--rg-accent)]/40 bg-[color-mix(in_srgb,var(--rg-accent)_12%,transparent)] px-2 py-1 font-mono text-[11px] font-bold text-[var(--rg-accent)] transition-colors duration-150 hover:bg-[color-mix(in_srgb,var(--rg-accent)_22%,transparent)]"
                    >
                      <RotateCcw size={11} aria-hidden="true" />
                      {toast.undoLabel || 'Undo'}
                    </button>
                  )}
                  <button
                    type="button"
                    aria-label="Dismiss notification"
                    onClick={() => dismiss(toast.id)}
                    className="rg-hit-slop inline-flex cursor-pointer items-center justify-center rounded p-1 text-[var(--rg-text-3)] hover:text-white"
                  >
                    <X size={13} aria-hidden="true" />
                  </button>
                </div>
              </motion.div>
            );
          })}
        </AnimatePresence>
      </div>
    </ToastContext.Provider>
  );
}
