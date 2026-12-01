import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowRight,
  GitCompareArrows,
  Home,
  LayoutDashboard,
  Search,
  Trophy,
  Wrench,
  X,
} from 'lucide-react';
import { useHotkeys } from '@astryxdesign/core/hooks';
import { Kbd } from '@astryxdesign/core/Kbd';
import { playerPath } from '../lib/playerPath';
import { preloadRoute } from '../lib/apiCache';
import { runViewTransition } from '../lib/viewTransitions';

interface CommandItem {
  id: string;
  label: string;
  hint: string;
  path: string;
  shortcut?: string;
  icon: typeof Home;
}

const STATIC_COMMANDS: CommandItem[] = [
  { id: 'home', label: 'Home', hint: 'Overview & live telemetry', path: '/', shortcut: 'g+h', icon: Home },
  { id: 'leaderboard', label: 'Leaderboard', hint: 'Premier, Competitive & Wingman ranks', path: '/leaderboard', shortcut: 'g+l', icon: Trophy },
  { id: 'compare', label: 'Head-to-Head Compare', hint: 'Compare any two CS2 Steam profiles', path: '/compare', shortcut: 'g+c', icon: GitCompareArrows },
  { id: 'tools', label: 'Steam Quick Lookup', hint: '1-click bookmarklet & URL swap', path: '/tools', shortcut: 'g+t', icon: Wrench },
  { id: 'dashboard', label: 'Account Settings', hint: 'Sync codes & preferences', path: '/dashboard', icon: LayoutDashboard },
];

export function openCommandMenu() {
  window.dispatchEvent(new CustomEvent('rg:open-command-menu'));
}

export default function CommandMenu() {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const navigate = useNavigate();

  useHotkeys([
    {
      keys: 'mod+k',
      onPress: () => setOpen((prev) => !prev),
    },
  ]);

  useEffect(() => {
    const handler = () => setOpen(true);
    window.addEventListener('rg:open-command-menu', handler);
    return () => window.removeEventListener('rg:open-command-menu', handler);
  }, []);

  useEffect(() => {
    if (open) {
      setQuery('');
      setActiveIndex(0);
      requestAnimationFrame(() => inputRef.current?.focus());
    }
  }, [open]);

  const items = useMemo<CommandItem[]>(() => {
    const trimmed = query.trim();
    const q = trimmed.toLowerCase();
    const filtered = STATIC_COMMANDS.filter(
      (item) => !q || item.label.toLowerCase().includes(q) || item.hint.toLowerCase().includes(q)
    );
    const directPlayer = trimmed ? playerPath(trimmed) : null;
    if (directPlayer) {
      return [
        {
          id: 'player-direct',
          label: `Open player "${trimmed}"`,
          hint: 'Jump straight to CS2 profile & demo telemetry',
          path: directPlayer,
          icon: Search,
        },
        ...filtered,
      ];
    }
    return filtered;
  }, [query]);

  const go = (path: string) => {
    setOpen(false);
    runViewTransition(() => navigate(path));
  };

  return (
    <AnimatePresence>
      {open && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Command menu"
          className="fixed inset-0 z-[85] flex items-start justify-center px-4 pt-[12vh]"
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.14 }}
            onClick={() => setOpen(false)}
            className="absolute inset-0 bg-[var(--rg-n-950)]/75 backdrop-blur-sm"
          />

          <motion.div
            initial={{ opacity: 0, y: -12, scale: 0.98 }}
            animate={{
              opacity: 1,
              y: 0,
              scale: 1,
              transition: { type: 'spring', stiffness: 480, damping: 34 },
            }}
            exit={{ opacity: 0, y: -8, scale: 0.98, transition: { duration: 0.12 } }}
            className="relative z-10 w-full max-w-xl overflow-hidden rounded-2xl border border-white/15 bg-[var(--rg-surface)] shadow-2xl"
          >
            <div className="flex items-center gap-2.5 border-b border-white/10 px-4 py-3">
              <Search size={16} aria-hidden="true" className="shrink-0 text-[var(--rg-accent)]" />
              <input
                ref={inputRef}
                type="text"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setActiveIndex(0);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    e.preventDefault();
                    setOpen(false);
                  } else if (e.key === 'ArrowDown') {
                    e.preventDefault();
                    setActiveIndex((i) => (items.length ? (i + 1) % items.length : 0));
                  } else if (e.key === 'ArrowUp') {
                    e.preventDefault();
                    setActiveIndex((i) => (items.length ? (i - 1 + items.length) % items.length : 0));
                  } else if (e.key === 'Enter' && items[activeIndex]) {
                    e.preventDefault();
                    go(items[activeIndex].path);
                  }
                }}
                placeholder="Search Steam player, URL, or jump to page..."
                aria-label="Command menu search"
                className="w-full bg-transparent text-sm text-white placeholder:text-[var(--rg-text-3)] focus:outline-none"
              />
              <Kbd keys="esc" />
              <button
                type="button"
                aria-label="Close command menu"
                onClick={() => setOpen(false)}
                className="rg-hit-slop inline-flex cursor-pointer items-center justify-center rounded p-1 text-[var(--rg-text-3)] hover:text-white"
              >
                <X size={15} aria-hidden="true" />
              </button>
            </div>

            <ul role="listbox" className="max-h-80 overflow-y-auto p-2">
              {items.map((item, idx) => {
                const Icon = item.icon;
                const active = idx === activeIndex;
                return (
                  <li key={item.id} role="option" aria-selected={active}>
                    <button
                      type="button"
                      onMouseEnter={() => {
                        setActiveIndex(idx);
                        preloadRoute(item.path);
                      }}
                      onFocus={() => preloadRoute(item.path)}
                      onClick={() => go(item.path)}
                      className={`flex w-full cursor-pointer items-center justify-between gap-3 rounded-lg px-3 py-2.5 text-left transition-colors duration-100 ${
                        active
                          ? 'bg-[color-mix(in_srgb,var(--rg-accent)_12%,transparent)] text-white'
                          : 'text-[var(--rg-text-2)] hover:bg-white/[0.04]'
                      }`}
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <Icon
                          size={15}
                          aria-hidden="true"
                          className={active ? 'shrink-0 text-[var(--rg-accent)]' : 'shrink-0 text-[var(--rg-text-3)]'}
                        />
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-white">{item.label}</p>
                          <p className="truncate text-xs text-[var(--rg-text-3)]">{item.hint}</p>
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        {item.shortcut && <Kbd keys={item.shortcut} />}
                        <ArrowRight
                          size={13}
                          aria-hidden="true"
                          className={active ? 'text-[var(--rg-accent)]' : 'opacity-30'}
                        />
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>

            <div className="flex items-center justify-between border-t border-white/10 bg-[var(--rg-n-950)]/60 px-4 py-2 font-mono text-[11px] text-[var(--rg-text-3)]">
              <span className="flex items-center gap-2">
                <Kbd keys="up" /> <Kbd keys="down" /> navigate · <Kbd keys="enter" /> open
              </span>
              <span className="flex items-center gap-1.5">
                <Kbd keys="mod+k" /> toggle
              </span>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
