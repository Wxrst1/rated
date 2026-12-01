import { Component, lazy, Suspense, useEffect, type ErrorInfo, type ReactNode } from 'react';
/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { BrowserRouter as Router, Routes, Route, Link, useLocation, useNavigationType } from 'react-router-dom';
import { MotionConfig } from 'framer-motion';
import { Theme } from '@astryxdesign/core/theme';
import { ratedTheme } from './lib/astryxTheme';
import { PageSkeleton } from './components/LoadingStates';
import { ToastProvider } from './components/ToastProvider';
import CommandMenu from './components/CommandMenu';
import { useScrollRestoration } from './lib/scrollRestore';
import Home from './pages/Home';
const PlayerProfile = lazy(() => import('./pages/PlayerProfile'));
import Login from './pages/Login';
const Dashboard = lazy(() => import('./pages/Dashboard'));
const MatchDetail = lazy(() => import('./pages/MatchDetail'));
const Leaderboard = lazy(() => import('./pages/Leaderboard'));
const Compare = lazy(() => import('./pages/Compare'));
import Navbar from './components/Navbar';
import Footer from './components/Footer';
const Information = lazy(() => import('./pages/Information'));
const Tools = lazy(() => import('./pages/Tools'));
const SteamRedirect = lazy(() => import('./pages/SteamRedirect'));

interface ErrorBoundaryState {
  hasError: boolean;
}

class RatedErrorBoundary extends Component<{ children: ReactNode }, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('[Rated] Unhandled runtime error:', error, info.componentStack);
  }

  handleReload = () => {
    window.location.reload();
  };

  handleGoHome = () => {
    this.setState({ hasError: false });
    window.location.assign('/');
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="rated-site relative flex min-h-screen flex-col items-center justify-center bg-[var(--rg-bg)] px-4 py-16 text-[var(--rg-text)]">
        <div aria-hidden="true" className="rated-app-backdrop" />
        <section
          role="alert"
          className="cyber-corner cyber-corner-tl cyber-corner-br relative z-10 w-full max-w-lg rounded-2xl border border-[var(--rg-border)] bg-[var(--rg-surface)] p-8 text-center"
        >
          <img
            src="/logo/logo-dark.svg?v=b-slant-2"
            alt="Rated"
            className="mx-auto mb-5 h-7 w-auto"
          />
          <p className="font-mono text-[11px] font-bold uppercase tracking-[0.18em] text-[var(--rg-warn)]">
            Unexpected runtime error
          </p>
          <h1 className="mt-2 font-display text-2xl font-bold text-[var(--rg-text)] sm:text-3xl">
            Something went wrong
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-[var(--rg-text-2)]">
            A rendering error interrupted this view. Reload the page to retry, or return to the Rated home screen.
          </p>
          <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={this.handleReload}
              className="rated-interactive inline-flex min-h-10 cursor-pointer items-center justify-center rounded-lg bg-[var(--rg-accent)] px-5 text-sm font-bold text-[var(--rg-on-accent)] transition-[opacity,transform] duration-150 ease-out hover:opacity-90"
            >
              Reload Page
            </button>
            <button
              type="button"
              onClick={this.handleGoHome}
              className="rated-interactive inline-flex min-h-10 cursor-pointer items-center justify-center rounded-lg border border-[var(--rg-border)] bg-[var(--rg-surface-2)] px-5 text-sm font-semibold text-[var(--rg-text)] transition-[border-color,background-color,transform] duration-150 ease-out hover:border-[var(--rg-border-strong)]"
            >
              Back to Home
            </button>
          </div>
        </section>
      </div>
    );
  }
}

function ScrollToTop() {
  const { pathname, hash } = useLocation();
  const navType = useNavigationType();

  useScrollRestoration();

  useEffect(() => {
    if (!('scrollRestoration' in window.history)) return;
    const previous = window.history.scrollRestoration;
    window.history.scrollRestoration = 'manual';
    return () => {
      window.history.scrollRestoration = previous;
    };
  }, []);

  useEffect(() => {
    if (navType !== 'POP' && !hash) {
      window.scrollTo({ top: 0, left: 0, behavior: 'instant' as ScrollBehavior });
    }
  }, [pathname, hash, navType]);

  return null;
}

function AnalyticsTracker() {
  const { pathname, search } = useLocation();

  useEffect(() => {
    const meta = document.querySelector<HTMLMetaElement>('meta[name="rated-ga-id"]');
    const gaId = meta?.content?.trim();
    if (!gaId) return;

    const win = window as unknown as {
      dataLayer?: unknown[];
      gtag?: (...args: unknown[]) => void;
      __ratedGaInitialized?: boolean;
    };

    if (!win.dataLayer) win.dataLayer = [];
    if (!win.gtag) {
      win.gtag = function gtag(...args: unknown[]) {
        win.dataLayer!.push(args);
      };
    }
    const isGtm = /^GTM-/i.test(gaId);
    if (!win.__ratedGaInitialized) {
      win.__ratedGaInitialized = true;
      if (isGtm) {
        win.dataLayer.push({ 'gtm.start': Date.now(), event: 'gtm.js' });
      }
      win.gtag('js', new Date());
    }
    const pagePath = `${pathname}${search}`;
    if (isGtm) {
      win.dataLayer.push({ event: 'page_view', page_path: pagePath });
    } else {
      win.gtag('config', gaId, { page_path: pagePath });
    }
  }, [pathname, search]);

  return null;
}

export default function App() {
  return (
    <Theme theme={ratedTheme} mode="dark">
    <MotionConfig reducedMotion="user">
    <RatedErrorBoundary>
    <ToastProvider>
    <Router>
      <ScrollToTop />
      <AnalyticsTracker />
      <CommandMenu />
      <div className="rated-site relative min-h-screen flex flex-col bg-background text-text">
        <div aria-hidden="true" className="rated-app-backdrop" />
        <a href="#main-content" className="rated-skip">Skip to content</a>
        <Navbar />
        <main id="main-content" tabIndex={-1} className="relative z-10 min-w-0 flex-grow">
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/tools" element={<Suspense fallback={<PageSkeleton kind="tools" />}><Tools /></Suspense>} />
            {['/methodology', '/privacy', '/terms', '/contact'].map(path => <Route key={path} path={path} element={<Suspense fallback={<PageSkeleton kind="info" />}><Information /></Suspense>} />)}
            <Route path="/player/:steamId" element={<Suspense fallback={<PageSkeleton kind="player" />}><PlayerProfile /></Suspense>} />
            <Route path="/profiles/:steamId" element={<Suspense fallback={<PageSkeleton kind="player" />}><SteamRedirect mode="profile" /></Suspense>} />
            <Route path="/profiles/:steamId/*" element={<Suspense fallback={<PageSkeleton kind="player" />}><SteamRedirect mode="profile" /></Suspense>} />
            <Route path="/id/:vanity" element={<Suspense fallback={<PageSkeleton kind="player" />}><SteamRedirect mode="vanity" /></Suspense>} />
            <Route path="/id/:vanity/*" element={<Suspense fallback={<PageSkeleton kind="player" />}><SteamRedirect mode="vanity" /></Suspense>} />
            <Route path="/lookup" element={<Suspense fallback={<PageSkeleton kind="player" />}><SteamRedirect mode="lookup" /></Suspense>} />
            <Route path="/auth/login" element={<Login />} />
            <Route path="/dashboard" element={<Suspense fallback={<PageSkeleton kind="dashboard" />}><Dashboard /></Suspense>} />
            <Route path="/match/:matchId" element={<Suspense fallback={<PageSkeleton kind="match" />}><MatchDetail /></Suspense>} />
            <Route path="/leaderboard" element={<Suspense fallback={<PageSkeleton kind="leaderboard" />}><Leaderboard /></Suspense>} />
            <Route path="/compare" element={<Suspense fallback={<PageSkeleton kind="compare" />}><Compare /></Suspense>} />
            <Route path="*" element={
              <section className="mx-auto max-w-lg px-6 py-24 text-center">
                <p className="font-mono text-[11px] font-bold uppercase tracking-[0.18em] text-[var(--rg-text-3)]">404</p>
                <h1 className="mt-2 text-4xl text-[var(--rg-text)]">Page not found</h1>
                <p className="mt-3 text-sm text-[var(--rg-text-2)]">The page you requested does not exist or has moved.</p>
                <Link to="/" className="mt-5 inline-block text-sm font-semibold text-[var(--rg-accent)] underline">Back to Home</Link>
              </section>
            } />
          </Routes>
        </main>
        <Footer />
      </div>
    </Router>
    </ToastProvider>
    </RatedErrorBoundary>
    </MotionConfig>
    </Theme>
  );
}
