import { playerPath } from '../lib/playerPath';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  ArrowLeftRight,
  ChevronDown,
  Command,
  LayoutDashboard,
  LogOut,
  Menu,
  Search,
  Settings,
  Trophy,
  UserRound,
  Wrench,
} from 'lucide-react';
import { Kbd } from '@astryxdesign/core/Kbd';
import { Action, ActionLink, Field } from './ui';
import { AvatarWithBadge, MemberBadge } from './Tactical';
import { openCommandMenu } from './CommandMenu';
import SwipeSheet from './SwipeSheet';
import SearchPreviewDropdown from './SearchPreviewDropdown';
import { preloadRoute } from '../lib/apiCache';
import { useSafeTriangle } from '../lib/useSafeTriangle';

type Account = {
  id?: string;
  steam_id?: string;
  displayName?: string;
  _json?: { avatar?: string; steamid?: string };
};

export default function Navbar() {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [query, setQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [user, setUser] = useState<Account | null>(null);
  const [sessionLoading, setSessionLoading] = useState(true);
  const [logoutFailed, setLogoutFailed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const account = useRef<HTMLDivElement>(null);
  const searchForm = useRef<HTMLFormElement>(null);
  const { recordPointer, isMovingTowardMenu } = useSafeTriangle();

  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/auth/me', { signal: controller.signal })
      .then(response => (response.ok ? response.json() : null))
      .then(data => {
        if (data?.authenticated) setUser(data.user);
      })
      .catch(() => {})
      .finally(() => {
        if (!controller.signal.aborted) setSessionLoading(false);
      });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    setAccountOpen(false);
    setSearchOpen(false);
    setMobileMenuOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!accountOpen) return;
    const handlePointerDown = (event: PointerEvent) => {
      if (account.current && !account.current.contains(event.target as Node)) {
        setAccountOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setAccountOpen(false);
    };
    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [accountOpen]);

  useEffect(() => {
    const isEditableTarget = (target: EventTarget | null): boolean => {
      if (!(target instanceof HTMLElement)) return false;
      const tag = target.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
      return target.isContentEditable;
    };

    const handleGlobalSearchShortcut = (event: KeyboardEvent) => {
      const isSlash = event.key === '/' && !event.ctrlKey && !event.metaKey && !event.altKey;
      const isModK = (event.ctrlKey || event.metaKey) && !event.altKey && event.key.toLowerCase() === 'k';

      if (!isSlash && !isModK) return;
      if (isEditableTarget(event.target)) return;

      const navInput = searchForm.current?.querySelector<HTMLInputElement>('input');
      const fallbackInput = document.querySelector<HTMLInputElement>('.home-search input');
      const input = navInput ?? fallbackInput;
      if (!input) return;

      event.preventDefault();
      event.stopPropagation();
      if (navInput) {
        setSearchOpen(true);
      }
      input.focus();
      input.select();
    };

    window.addEventListener('keydown', handleGlobalSearchShortcut, { capture: true });
    return () => window.removeEventListener('keydown', handleGlobalSearchShortcut, { capture: true });
  }, []);

  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const path = playerPath(query);
    if (!path) return;
    setSearchOpen(false);
    searchForm.current?.querySelector<HTMLInputElement>('input')?.blur();
    navigate(path);
    setQuery('');
  }

  async function logout() {
    setLogoutFailed(false);
    try {
      const response = await fetch('/api/auth/logout', { method: 'POST' });
      if (!response.ok) throw new Error('Sign out failed');
      window.location.assign('/');
    } catch {
      setLogoutFailed(true);
    }
  }

  function closeAccountMenu() {
    setAccountOpen(false);
  }

  const steamId = user?.steam_id || user?.id || user?._json?.steamid;
  const displayName = user?.displayName || 'Account';

  const navPillClass = ({ isActive }: { isActive: boolean }) =>
    [
      'rated-interactive rg-nav-pill',
      isActive ? 'is-active' : '',
    ]
      .filter(Boolean)
      .join(' ');

  return (
    <header className="rated-header sticky top-0 z-[150] backdrop-blur-xl">
      <nav
        aria-label="Main navigation"
        className="site-nav mx-auto flex max-w-[1440px] flex-wrap items-center gap-y-2.5 px-4 py-2.5 sm:px-6"
      >
        <Link to="/" className="group flex shrink-0 items-center">
          <img src="/logo/logo-dark.svg?v=b-slant-2" alt="Rated" className="site-logo w-auto" />
        </Link>

        <span className="site-nav-section">CS2 analytics</span>

        {pathname !== '/' && (
          <form
            ref={searchForm}
            role="search"
            onSubmit={search}
            onFocus={() => setSearchOpen(true)}
            onBlur={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                setSearchOpen(false);
              }
            }}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.preventDefault();
                setSearchOpen(false);
                searchForm.current?.querySelector<HTMLInputElement>('input')?.blur();
              }
            }}
            className="site-nav-search group/search relative"
          >
            <Field
              type="search"
              autoComplete="off"
              label="Find a Steam player"
              isLabelHidden
              placeholder="Find a player or paste a Steam URL"
              value={query}
              onChange={setQuery}
              startIcon={<Search size={15} />}
            />
            {!query && (
              <span
                aria-hidden="true"
                className="pointer-events-none absolute right-[52px] top-1/2 hidden -translate-y-1/2 items-center gap-1 transition-opacity duration-150 ease-out group-focus-within/search:opacity-0 md:inline-flex"
              >
                <Kbd keys="/" />
              </span>
            )}
            <Action type="submit" label="Search players" variant="ghost" isIconOnly icon={<Search size={17} />} />
            <SearchPreviewDropdown
              query={query}
              open={searchOpen}
              onSelectPlayer={(player) => {
                setSearchOpen(false);
                setQuery('');
                navigate(`/player/${encodeURIComponent(player.steamId)}`);
              }}
            />
          </form>
        )}

        <div className="site-nav-actions">
          <button
            type="button"
            onClick={openCommandMenu}
            aria-label="Open command menu"
            className="rated-interactive hidden min-h-9 cursor-pointer items-center gap-2 rounded-lg border border-[var(--rg-border)] bg-[var(--rg-surface)]/80 px-2.5 text-xs font-medium text-[var(--rg-text-2)] transition-[color,border-color,background-color,transform] duration-150 ease-out hover:border-[var(--rg-border-strong)] hover:bg-[var(--rg-surface-2)] hover:text-[var(--rg-text)] lg:inline-flex"
          >
            <Command size={13} aria-hidden="true" className="text-[var(--rg-accent)]" />
            <span>Quick jump</span>
          </button>
          <NavLink
            to="/tools"
            onMouseEnter={() => preloadRoute('/tools')}
            onFocus={() => preloadRoute('/tools')}
            className={navPillClass}
          >
            <Wrench size={15} aria-hidden="true" />
            <span>Tools</span>
          </NavLink>
          <NavLink
            to="/compare"
            onMouseEnter={() => preloadRoute('/compare')}
            onFocus={() => preloadRoute('/compare')}
            className={navPillClass}
          >
            <ArrowLeftRight size={15} aria-hidden="true" />
            <span className="hidden min-[420px]:inline">Compare</span>
            <span className="sr-only min-[420px]:hidden">Compare</span>
          </NavLink>
          <NavLink
            to="/leaderboard"
            onMouseEnter={() => preloadRoute('/leaderboard')}
            onFocus={() => preloadRoute('/leaderboard')}
            className={navPillClass}
          >
            <Trophy size={15} aria-hidden="true" />
            <span className="hidden min-[420px]:inline">Leaderboard</span>
            <span className="sr-only min-[420px]:hidden">Leaderboard</span>
          </NavLink>
          <button
            type="button"
            aria-label="Open navigation sheet"
            onClick={() => setMobileMenuOpen(true)}
            className="rg-hit-slop inline-flex min-h-9 cursor-pointer items-center justify-center rounded-lg border border-[var(--rg-border)] bg-[var(--rg-surface)] px-2 text-[var(--rg-text-2)] transition-colors duration-150 hover:text-[var(--rg-text)] md:hidden"
          >
            <Menu size={16} aria-hidden="true" />
          </button>

          {user ? (
            <div
              ref={account}
              data-open={accountOpen ? 'true' : 'false'}
              className="relative"
              onMouseMove={(e) => recordPointer(e.clientX, e.clientY)}
              onMouseLeave={(e) => {
                if (!accountOpen) return;
                const menu = account.current?.querySelector('[role="menu"]');
                const rect = menu ? menu.getBoundingClientRect() : null;
                if (!isMovingTowardMenu({ x: e.clientX, y: e.clientY }, rect)) {
                  // Keep click-opened menu stable until outside click or Escape
                }
              }}
            >
              <button
                type="button"
                aria-expanded={accountOpen}
                aria-haspopup="menu"
                onMouseEnter={() => preloadRoute('/dashboard')}
                onFocus={() => preloadRoute('/dashboard')}
                onClick={() => setAccountOpen((prev) => !prev)}
                className="rated-interactive flex min-h-10 cursor-pointer items-center gap-2.5 rounded-xl border border-[var(--rg-border)] bg-[var(--rg-surface)] px-2.5 py-1 text-[13px] font-semibold text-[var(--rg-text)] shadow-[var(--rg-inset-specular)] transition-[border-color,background-color] duration-150 ease-out hover:border-[var(--rg-border-strong)] hover:bg-[var(--rg-surface-2)]"
              >
                <AvatarWithBadge src={user._json?.avatar} name={displayName} registered size={26} />
                <span className="hidden max-w-28 truncate sm:inline">{displayName}</span>
                <ChevronDown size={14} aria-hidden="true" className="site-nav-chevron text-[var(--rg-text-3)]" />
              </button>

              {accountOpen && (
                <div role="menu" className="site-nav-popover absolute right-0 top-full mt-2 w-60 rounded-xl p-2">
                  <Link
                    to={steamId ? `/player/${steamId}` : '/dashboard'}
                    onMouseEnter={() => preloadRoute(steamId ? `/player/${steamId}` : '/dashboard')}
                    onFocus={() => preloadRoute(steamId ? `/player/${steamId}` : '/dashboard')}
                    onClick={closeAccountMenu}
                    className="mb-1.5 flex items-center gap-3 rounded-lg border border-[var(--rg-border)] bg-[var(--rg-surface)] px-2.5 py-2.5 transition-colors duration-150 hover:border-[var(--rg-border-strong)] hover:bg-[var(--rg-surface-2)]"
                  >
                    <AvatarWithBadge src={user._json?.avatar} name={displayName} registered size={36} />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[13px] font-bold text-[var(--rg-text)]">{displayName}</div>
                      <div className="mt-1 flex items-center gap-1.5">
                        <MemberBadge compact />
                      </div>
                    </div>
                  </Link>

                  <div className="grid gap-0.5">
                    {steamId && (
                      <Link
                        className="rated-menu-item"
                        to={`/player/${steamId}`}
                        onMouseEnter={() => preloadRoute(`/player/${steamId}`)}
                        onFocus={() => preloadRoute(`/player/${steamId}`)}
                        onClick={closeAccountMenu}
                      >
                        <UserRound size={15} aria-hidden="true" className="text-[var(--rg-text-3)]" />
                        <span>My profile</span>
                      </Link>
                    )}
                    <Link
                      className="rated-menu-item"
                      to="/dashboard"
                      onMouseEnter={() => preloadRoute('/dashboard')}
                      onFocus={() => preloadRoute('/dashboard')}
                      onClick={closeAccountMenu}
                    >
                      <LayoutDashboard size={15} aria-hidden="true" className="text-[var(--rg-text-3)]" />
                      <span>Dashboard</span>
                    </Link>
                    <Link
                      className="rated-menu-item"
                      to="/dashboard?tab=settings"
                      onMouseEnter={() => preloadRoute('/dashboard')}
                      onFocus={() => preloadRoute('/dashboard')}
                      onClick={closeAccountMenu}
                    >
                      <Settings size={15} aria-hidden="true" className="text-[var(--rg-text-3)]" />
                      <span>Sync settings</span>
                    </Link>
                  </div>

                  <div className="my-1.5 h-px bg-[var(--rg-border)]" />

                  <button
                    type="button"
                    onClick={logout}
                    className="rated-menu-item cursor-pointer text-[var(--rg-bad)] hover:text-[var(--rg-bad)]"
                  >
                    <LogOut size={15} aria-hidden="true" />
                    <span>Sign out</span>
                  </button>
                  {logoutFailed && (
                    <p role="alert" className="mt-1 px-2.5 text-xs text-[var(--rg-bad)]">
                      Could not sign out. Try again.
                    </p>
                  )}
                </div>
              )}
            </div>
          ) : sessionLoading ? (
            <span aria-hidden="true" className="rated-skeleton h-9 w-22 rounded-lg" />
          ) : (
            <ActionLink to="/auth/login" label="Sign in" variant="primary" icon={<UserRound size={15} />} />
          )}
        </div>
      </nav>
      <SwipeSheet open={mobileMenuOpen} onClose={() => setMobileMenuOpen(false)} title="Navigation">
        <div className="flex flex-col gap-1.5 pb-4">
          <Link
            to="/"
            onClick={() => setMobileMenuOpen(false)}
            className="flex min-h-11 items-center justify-between rounded-lg px-3 py-2.5 text-sm font-semibold text-[var(--rg-text)] transition-colors duration-150 hover:bg-[var(--rg-surface-2)]"
          >
            <span>Home</span>
          </Link>
          <Link
            to="/leaderboard"
            onMouseEnter={() => preloadRoute('/leaderboard')}
            onFocus={() => preloadRoute('/leaderboard')}
            onClick={() => setMobileMenuOpen(false)}
            className="flex min-h-11 items-center justify-between rounded-lg px-3 py-2.5 text-sm font-semibold text-[var(--rg-text)] transition-colors duration-150 hover:bg-[var(--rg-surface-2)]"
          >
            <span>Leaderboard</span>
            <Trophy size={15} className="text-[var(--rg-accent)]" />
          </Link>
          <Link
            to="/compare"
            onMouseEnter={() => preloadRoute('/compare')}
            onFocus={() => preloadRoute('/compare')}
            onClick={() => setMobileMenuOpen(false)}
            className="flex min-h-11 items-center justify-between rounded-lg px-3 py-2.5 text-sm font-semibold text-[var(--rg-text)] transition-colors duration-150 hover:bg-[var(--rg-surface-2)]"
          >
            <span>Head-to-Head Compare</span>
            <ArrowLeftRight size={15} className="text-[var(--rg-accent)]" />
          </Link>
          <Link
            to="/tools"
            onMouseEnter={() => preloadRoute('/tools')}
            onFocus={() => preloadRoute('/tools')}
            onClick={() => setMobileMenuOpen(false)}
            className="flex min-h-11 items-center justify-between rounded-lg px-3 py-2.5 text-sm font-semibold text-[var(--rg-text)] transition-colors duration-150 hover:bg-[var(--rg-surface-2)]"
          >
            <span>Tools &amp; Veto Scanner</span>
            <Wrench size={15} className="text-[var(--rg-accent)]" />
          </Link>
          {user ? (
            <>
              <div className="my-1 h-px bg-[var(--rg-border)]" />
              {steamId && (
                <Link
                  to={`/player/${steamId}`}
                  onMouseEnter={() => preloadRoute(`/player/${steamId}`)}
                  onFocus={() => preloadRoute(`/player/${steamId}`)}
                  onClick={() => setMobileMenuOpen(false)}
                  className="flex min-h-11 items-center justify-between rounded-lg px-3 py-2.5 text-sm font-semibold text-[var(--rg-text)] transition-colors duration-150 hover:bg-[var(--rg-surface-2)]"
                >
                  <span>My Profile ({displayName})</span>
                  <UserRound size={15} className="text-[var(--rg-accent)]" />
                </Link>
              )}
              <Link
                to="/dashboard"
                onMouseEnter={() => preloadRoute('/dashboard')}
                onFocus={() => preloadRoute('/dashboard')}
                onClick={() => setMobileMenuOpen(false)}
                className="flex min-h-11 items-center justify-between rounded-lg px-3 py-2.5 text-sm font-semibold text-[var(--rg-text)] transition-colors duration-150 hover:bg-[var(--rg-surface-2)]"
              >
                <span>Dashboard &amp; Sync Settings</span>
                <LayoutDashboard size={15} className="text-[var(--rg-accent)]" />
              </Link>
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  void logout();
                }}
                className="flex min-h-11 cursor-pointer items-center justify-between rounded-lg px-3 py-2.5 text-sm font-semibold text-[var(--rg-bad)] transition-colors duration-150 hover:bg-[var(--rg-surface-2)]"
              >
                <span>Sign out</span>
                <LogOut size={15} />
              </button>
            </>
          ) : (
            <Link
              to="/auth/login"
              onClick={() => setMobileMenuOpen(false)}
              className="flex min-h-11 items-center justify-between rounded-lg border border-[var(--rg-accent)]/40 bg-[var(--rg-accent)]/12 px-3 py-2.5 text-sm font-bold text-[var(--rg-accent)]"
            >
              <span>Sign in with Steam</span>
              <UserRound size={15} />
            </Link>
          )}
          <button
            type="button"
            onClick={() => {
              setMobileMenuOpen(false);
              openCommandMenu();
            }}
            className="mt-1 flex min-h-11 cursor-pointer items-center justify-between rounded-lg border border-[var(--rg-border)] bg-[var(--rg-n-950)]/70 px-3 py-2.5 text-sm font-semibold text-[var(--rg-accent)]"
          >
            <span>Quick Search</span>
            <Command size={15} />
          </button>
        </div>
      </SwipeSheet>
    </header>
  );
}
