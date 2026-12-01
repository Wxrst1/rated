import { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Lock, Zap, Key, ShieldCheck, ArrowRight, Eye, Ticket } from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import { cn } from '../lib/utils';
import { Action, Field } from '../components/ui';

const CyberCorner = ({ position = 'top-left' }: { position?: 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right' }) => {
  const styles = {
    'top-left': 'top-[-2px] left-[-2px] border-t-2 border-l-2',
    'top-right': 'top-[-2px] right-[-2px] border-t-2 border-r-2',
    'bottom-left': 'bottom-[-2px] left-[-2px] border-b-2 border-l-2',
    'bottom-right': 'bottom-[-2px] right-[-2px] border-b-2 border-r-2',
  };
  return <div className={cn('absolute h-4 w-4 border-accent opacity-60', styles[position])} />;
};

export default function Login() {
  const [params] = useSearchParams();
  const initialInvite = params.get('invite') || '';
  const errorParam = params.get('error');
  const [inviteCode, setInviteCode] = useState(initialInvite);
  const [inviteRequired, setInviteRequired] = useState(Boolean(initialInvite || errorParam === 'invite'));
  const [isConnecting, setIsConnecting] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/auth/me', { signal: controller.signal })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.inviteRequired) setInviteRequired(true);
      })
      .catch(() => {});
    return () => controller.abort();
  }, []);

  const handleLogin = () => {
    setIsConnecting(true);
    const trimmed = inviteCode.trim();
    const target = trimmed
      ? `/api/auth/steam?invite=${encodeURIComponent(trimmed)}`
      : '/api/auth/steam';
    window.location.href = target;
  };

  return (
    <div className="login-page relative flex min-h-[82vh] flex-col items-center justify-center overflow-hidden bg-transparent p-6">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute top-1/2 left-1/2 h-[640px] w-[640px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-accent/10 blur-[140px]"
      />

      {errorParam === 'steam' && (
        <p
          role="alert"
          className="relative z-10 mb-6 rounded-xl border border-danger/40 bg-danger/15 px-5 py-3 text-sm font-medium text-white backdrop-blur-md"
        >
          Steam sign-in could not be completed. Please try again.
        </p>
      )}

      {errorParam === 'invite' && (
        <p
          role="alert"
          className="relative z-10 mb-6 max-w-md rounded-xl border border-[var(--rg-warn)]/40 bg-[var(--rg-warn-soft)] px-5 py-3 text-center text-sm font-medium text-white backdrop-blur-md"
        >
          Closed Alpha invite required. Enter a valid invite code below to register (returning testers can sign in directly).
        </p>
      )}

      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.28, ease: [0.23, 1, 0.32, 1] }}
        className="relative z-10 w-full max-w-md"
      >
        <div className="rated-glow-card relative overflow-hidden rounded-2xl border border-white/15 bg-surface/90 p-8 shadow-2xl backdrop-blur-md sm:p-10">
          <CyberCorner position="top-left" />
          <CyberCorner position="top-right" />
          <CyberCorner position="bottom-left" />
          <CyberCorner position="bottom-right" />

          <div className="mb-8 flex flex-col items-center text-center">
            <div className="relative mb-6 flex h-16 w-16 items-center justify-center rounded-2xl border border-accent/40 bg-background/80 shadow-[0_0_24px_var(--color-accent-soft)]">
              <ShieldCheck size={32} className="text-accent" aria-hidden="true" />
            </div>

            <h1 className="text-4xl font-display font-black tracking-tight text-white uppercase sm:text-5xl">
              Sign in to <span className="rated-text-glow">Rated</span>
            </h1>
            <p className="mt-3 max-w-xs text-sm leading-relaxed text-white/75">
              Authenticate via official Steam OpenID. We never see or store your Steam password.
            </p>
          </div>

          <div className="space-y-6">
            {inviteRequired && (
              <div className="space-y-2 rounded-xl border border-[var(--rg-accent)]/25 bg-[var(--rg-n-950)]/70 p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 font-mono text-[11px] font-bold uppercase tracking-wider text-accent">
                    <Ticket size={13} aria-hidden="true" />
                    Closed Alpha Invite
                  </span>
                  <span className="font-mono text-[11px] text-muted">First-time sign-in</span>
                </div>
                <Field
                  label="Invite code"
                  isLabelHidden
                  placeholder="Enter invite code (e.g. RATED-SQUAD)"
                  autoComplete="one-time-code"
                  value={inviteCode}
                  onChange={setInviteCode}
                />
                <p className="font-mono text-[11px] text-muted">
                  Already approved? You can leave this blank and sign in directly.
                </p>
              </div>
            )}

            <AnimatePresence mode="wait">
              {!isConnecting ? (
                <motion.div key="login-btn" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
                  <Action label="Continue with Steam" variant="primary" width="100%" onClick={handleLogin} icon={<Key size={18}/>} endContent={<ArrowRight size={16}/>}/>
                </motion.div>
              ) : (
                <motion.div
                  key="connecting"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  className="flex w-full flex-col items-center gap-4 py-3"
                >
                  <div className="flex items-center gap-2">
                    {[0, 1, 2].map((i) => (
                      <motion.div
                        key={i}
                        animate={{ transform: ['scaleY(0.4)', 'scaleY(1)', 'scaleY(0.4)'], opacity: [0.35, 1, 0.35] }}
                        transition={{ repeat: Infinity, duration: 0.9, delay: i * 0.16, ease: 'easeInOut' }}
                        className="h-6 w-1.5 origin-center rounded-full bg-accent"
                      />
                    ))}
                  </div>
                  <p className="font-mono text-xs uppercase tracking-widest text-accent">
                    Redirecting to Steam…
                  </p>
                </motion.div>
              )}
            </AnimatePresence>

            <div className="grid grid-cols-3 gap-3 border-t border-white/10 pt-6 text-center">
              <div className="flex flex-col items-center gap-1.5">
                <Lock size={15} className="text-accent/80" aria-hidden="true" />
                <span className="text-xs font-medium text-muted">Steam OpenID</span>
              </div>
              <div className="flex flex-col items-center gap-1.5">
                <Eye size={15} className="text-ct" aria-hidden="true" />
                <span className="text-xs font-medium text-muted">Read-Only</span>
              </div>
              <div className="flex flex-col items-center gap-1.5">
                <Zap size={15} className="text-success" aria-hidden="true" />
                <span className="text-xs font-medium text-muted">Auto Sync</span>
              </div>
            </div>
          </div>
        </div>

        <p className="mt-6 text-center text-xs text-muted">
          Powered by Steam Web API. Not affiliated with Valve Corporation.
        </p>
      </motion.div>
    </div>
  );
}
