import { Link } from 'react-router-dom';
import FeedbackButton from './FeedbackButton';

const PRODUCT_LINKS = [
  { to: '/', label: 'Home' },
  { to: '/leaderboard', label: 'Leaderboard' },
  { to: '/compare', label: 'Compare' },
  { to: '/dashboard', label: 'Dashboard' },
  { to: '/auth/login', label: 'Sign in' },
];

const METHODOLOGY_LINKS = [
  { to: '/methodology', label: 'How we calculate' },
  { to: '/tools', label: 'Steam shortcut' },
  { to: '/contact', label: 'Contact' },
];

const LEGAL_LINKS = [
  { to: '/privacy', label: 'Privacy policy' },
  { to: '/terms', label: 'Terms of service' },
];

export default function Footer() {
  return (
    <footer className="site-footer relative z-10 border-t px-4 py-12 sm:px-6">
      <div className="mx-auto max-w-[1440px]">
        <div className="grid grid-cols-1 gap-10 sm:grid-cols-2 lg:grid-cols-12 lg:gap-8">
          {/* Brand & Status */}
          <div className="sm:col-span-2 lg:col-span-5">
            <div className="flex flex-wrap items-center gap-3">
              <Link to="/" className="inline-flex items-center">
                <img src="/logo/logo-dark.svg?v=b-slant-2" alt="Rated" className="h-7 w-auto" />
              </Link>
              <span className="ui-quiet-label">CS2 ANALYTICS</span>
            </div>
            <p className="mt-3 max-w-sm text-[13px] leading-relaxed text-[var(--rg-text-2)]">
              Your matches, in perspective. Built for Counter-Strike 2 players who care about real demo telemetry.
            </p>
            <div className="mt-4 inline-flex items-center gap-2.5 rounded-full border border-[var(--rg-border)] bg-[var(--rg-surface)] px-3 py-1.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]">
              <span className="rated-live-dot text-[var(--rg-good)]" aria-hidden="true" />
              <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--rg-text-2)]">
                CS2 Telemetry · Operational
              </span>
            </div>
          </div>

          {/* Product */}
          <nav aria-label="Product links" className="lg:col-span-2">
            <h2 className="font-mono text-[11px] font-bold uppercase tracking-[0.14em] text-[var(--rg-text-3)]">
              Product
            </h2>
            <ul className="mt-3.5 space-y-2.5">
              {PRODUCT_LINKS.map(item => (
                <li key={item.to}>
                  <Link
                    to={item.to}
                    className="text-[13px] font-medium text-[var(--rg-text-2)] transition-colors duration-150 ease-out hover:text-[var(--rg-accent)]"
                  >
                    {item.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>

          {/* Methodology & Tools */}
          <nav aria-label="Methodology and tools links" className="lg:col-span-3">
            <h2 className="font-mono text-[11px] font-bold uppercase tracking-[0.14em] text-[var(--rg-text-3)]">
              Methodology &amp; Tools
            </h2>
            <ul className="mt-3.5 space-y-2.5">
              {METHODOLOGY_LINKS.map(item => (
                <li key={item.to}>
                  <Link
                    to={item.to}
                    className="text-[13px] font-medium text-[var(--rg-text-2)] transition-colors duration-150 ease-out hover:text-[var(--rg-accent)]"
                  >
                    {item.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>

          {/* Legal & Attribution */}
          <nav aria-label="Legal links" className="lg:col-span-2">
            <h2 className="font-mono text-[11px] font-bold uppercase tracking-[0.14em] text-[var(--rg-text-3)]">
              Legal
            </h2>
            <ul className="mt-3.5 space-y-2.5">
              {LEGAL_LINKS.map(item => (
                <li key={item.to}>
                  <Link
                    to={item.to}
                    className="text-[13px] font-medium text-[var(--rg-text-2)] transition-colors duration-150 ease-out hover:text-[var(--rg-accent)]"
                  >
                    {item.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        </div>

        {/* Bottom Attribution Bar */}
        <div className="footer-note mt-10 flex flex-col gap-3 border-t border-[var(--rg-border)] pt-6 text-xs text-[var(--rg-text-3)] sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-3">
            <span>Powered by Steam Web API &amp; CS2 Game Coordinator.</span>
            <FeedbackButton />
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <span>Independent of Valve Corporation.</span>
            <span>Map artwork © Valve and respective authors.</span>
          </div>
        </div>
      </div>
    </footer>
  );
}
