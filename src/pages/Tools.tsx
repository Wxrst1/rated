import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  ArrowUpRight,
  Bookmark,
  Check,
  Copy,
  GripVertical,
  Link2,
  Puzzle,
  Search,
} from 'lucide-react';
import { InfoTip } from '@astryxdesign/core/InfoTip';
import { Kbd } from '@astryxdesign/core/Kbd';
import { Tooltip } from '@astryxdesign/core/Tooltip';
import { Action, Field, Panel, PageHeading } from '../components/ui';
import LobbyVetoScanner from '../components/Tools/LobbyVetoScanner';
import ScreenshotTools from '../components/Tools/ScreenshotTools';

const STEAM_ID64_RE = /^7656119\d{10}$/;

function buildLookupBookmarklet(origin: string): string {
  const target = new URL(origin);
  if (!['http:', 'https:'].includes(target.protocol)) {
    throw new Error('Invalid site origin');
  }
  const base = `${target.origin}/lookup?q=`;
  return `javascript:(()=>{const h=location.hostname,p=location.pathname;if(/^(www\\.)?steamcommunity\\.com$/i.test(h)&&/^\\/(?:profiles|id)\\/[^/]+/i.test(p)){window.open(${JSON.stringify(base)}+encodeURIComponent(location.href),'_blank','noopener,noreferrer');return;}const q=prompt('Paste a Steam profile URL, custom ID, or SteamID64:');if(q&&q.trim()){window.open(${JSON.stringify(base)}+encodeURIComponent(q.trim()),'_blank','noopener,noreferrer');}})()`;
}

function previewSwappedRoute(input: string): { path: string; kind: 'profiles' | 'id' | 'lookup' } | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  const profileMatch = trimmed.match(/^(?:https?:\/\/)?(?:www\.)?steamcommunity\.com\/profiles\/([^/?#]+)/i);
  if (profileMatch) {
    return { path: `/profiles/${encodeURIComponent(profileMatch[1])}`, kind: 'profiles' };
  }

  const vanityMatch = trimmed.match(/^(?:https?:\/\/)?(?:www\.)?steamcommunity\.com\/id\/([^/?#]+)/i);
  if (vanityMatch) {
    return { path: `/id/${encodeURIComponent(vanityMatch[1])}`, kind: 'id' };
  }

  if (STEAM_ID64_RE.test(trimmed)) {
    return { path: `/profiles/${trimmed}`, kind: 'profiles' };
  }

  return { path: `/lookup?q=${encodeURIComponent(trimmed)}`, kind: 'lookup' };
}

export default function Tools() {
  const [url, setUrl] = useState('');
  const [swapInput, setSwapInput] = useState('https://steamcommunity.com/profiles/76561199225914225');
  const [copiedBookmarklet, setCopiedBookmarklet] = useState(false);
  const [copiedEndpoint, setCopiedEndpoint] = useState(false);
  const [message, setMessage] = useState('');
  const bookmarkletRef = useRef<HTMLAnchorElement>(null);
  const navigate = useNavigate();

  const origin = window.location.origin;
  const displayHost = origin.replace(/^https?:\/\//, '');
  const bookmarkletHref = useMemo(() => buildLookupBookmarklet(origin), [origin]);
  const lookupEndpoint = `${origin}/lookup?q={steamUrl}`;
  const swapPreview = useMemo(() => previewSwappedRoute(swapInput), [swapInput]);

  useEffect(() => {
    if (bookmarkletRef.current) {
      bookmarkletRef.current.setAttribute('href', bookmarkletHref);
    }
  }, [bookmarkletHref]);

  async function copyBookmarklet() {
    try {
      await navigator.clipboard.writeText(bookmarkletHref);
      setCopiedBookmarklet(true);
      setMessage('Copied! Paste it into a new browser bookmark’s URL field.');
      setTimeout(() => setCopiedBookmarklet(false), 3000);
    } catch {
      setMessage('Clipboard unavailable. Expand "View shortcut code" below to copy manually.');
    }
  }

  async function copyEndpoint() {
    try {
      await navigator.clipboard.writeText(`${origin}/lookup?q=`);
      setCopiedEndpoint(true);
      setTimeout(() => setCopiedEndpoint(false), 2500);
    } catch {
      // Clipboard blocked in non-secure context
    }
  }

  return (
    <article className="mx-auto max-w-4xl space-y-6 overflow-x-clip px-5 py-12">
      <PageHeading
        eyebrow="Rated Tools"
        title="Weekly Drop pricer, 5v5 veto intel, and instant Steam lookup."
        description="Paste a screenshot of your CS2 Weekly Care Package for live market prices, scout a 5v5 FACEIT or Steam lobby, or jump straight to any player profile."
      />

      {/* Flagship: Weekly Care Package Screenshot Pricer */}
      <ScreenshotTools />

      {/* Flagship: Premier Season 5 5v5 Lobby & Map Veto Scanner */}
      <LobbyVetoScanner />

      {/* Primary: Direct paste lookup */}
      <Panel className="min-w-0 space-y-4 p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Search size={17} className="text-accent" aria-hidden="true" />
            <h2 className="text-base font-bold text-[var(--rg-text)]">Instant Steam lookup</h2>
            <InfoTip
              size="sm"
              label="Supported Steam formats"
              content="Accepts full steamcommunity.com /profiles/ or /id/ links, vanity names, or 17-digit SteamID64 numbers."
            />
          </div>
          <span className="inline-flex items-center gap-1.5 text-xs text-[var(--rg-text-3)]">
            <span>Paste</span>
            <Kbd keys="mod+v" />
            <span>then</span>
            <Kbd keys="enter" />
          </span>
        </div>
        <p className="text-sm text-[var(--rg-text-2)]">
          Works with any Steam profile link (<code className="font-mono text-xs text-accent">/profiles/…</code> or <code className="font-mono text-xs text-accent">/id/…</code>), custom vanity name, or 17-digit SteamID64.
        </p>
        <form
          className="flex flex-col gap-3 sm:flex-row sm:items-end"
          onSubmit={(event) => {
            event.preventDefault();
            const trimmed = url.trim();
            if (trimmed) navigate(`/lookup?q=${encodeURIComponent(trimmed)}`);
          }}
        >
          <div className="min-w-0 flex-1">
            <Field
              label="Steam profile URL, custom ID, or SteamID64"
              value={url}
              onChange={setUrl}
              autoComplete="off"
              placeholder="https://steamcommunity.com/profiles/76561199225914225"
            />
          </div>
          <Action
            type="submit"
            label="Open profile"
            variant="primary"
            endContent={<ArrowRight size={15} aria-hidden="true" />}
          />
        </form>
      </Panel>

      {/* Secondary: 1-Click Bookmarklet + URL Swap Trick */}
      <div className="grid gap-6 md:grid-cols-2">
        <Panel className="flex min-w-0 flex-col justify-between space-y-4 p-5 sm:p-6">
          <div className="space-y-3.5">
            <div className="flex items-center gap-2">
              <Bookmark size={17} className="text-accent" aria-hidden="true" />
              <h2 className="text-base font-bold text-[var(--rg-text)]">1-Click Bookmarklet</h2>
              <InfoTip
                size="sm"
                label="Bookmarklet privacy note"
                content="Runs only when clicked. On steamcommunity.com it opens the current profile on Rated; elsewhere it prompts for a Steam link or ID. Never reads cookies or accesses your Steam session."
              />
            </div>
            <p className="text-xs leading-relaxed text-[var(--rg-text-2)]">
              Drag the button below straight onto your bookmarks bar, or copy the shortcut manually. Clicking it on any Steam profile opens their Rated page in a new tab; clicking it anywhere else prompts for a Steam link or ID.
            </p>

            {/* Draggable bookmarklet pill (href attached via ref to avoid React javascript: URL warning) */}
            <div className="flex flex-wrap items-center gap-2.5 rounded-xl border border-dashed border-accent/40 bg-accent/5 p-3">
              <a
                ref={bookmarkletRef}
                draggable
                onClick={(event) => {
                  event.preventDefault();
                  setMessage('Drag "Open in Rated" to your bookmarks bar, or click Copy shortcut.');
                }}
                className="inline-flex cursor-grab items-center gap-2 rounded-lg border border-accent/50 bg-accent px-3.5 py-2 text-xs font-semibold text-[var(--rg-on-accent)] shadow-sm transition-[opacity,transform] duration-150 ease-out hover:opacity-95 active:cursor-grabbing active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--rg-surface)]"
              >
                <GripVertical size={14} aria-hidden="true" />
                <span>Open in Rated</span>
              </a>
              <span className="font-mono text-[11px] text-[var(--rg-text-3)]">
                Drag to bookmarks bar
              </span>
            </div>

            <ol className="space-y-2 text-xs text-[var(--rg-text-2)]">
              <li className="flex flex-wrap items-center gap-1.5">
                <span className="font-mono font-bold text-accent">1.</span>
                <span>Show your bookmarks bar with</span>
                <Kbd keys="mod+shift+b" />
                <span>and drag <strong className="text-[var(--rg-text)]">Open in Rated</strong> onto it.</span>
              </li>
              <li className="flex flex-wrap items-center gap-1.5">
                <span className="font-mono font-bold text-accent">2.</span>
                <span>Or click <strong className="text-[var(--rg-text)]">Copy shortcut</strong>, press</span>
                <Kbd keys="mod+d" />
                <span>and paste into the bookmark URL.</span>
              </li>
              <li>
                <span className="font-mono font-bold text-accent">3.</span> Click it on any <code className="font-mono text-[11px] text-[var(--rg-text)]">steamcommunity.com</code> profile to open Rated instantly.
              </li>
            </ol>
          </div>

          <div className="space-y-2.5 pt-2">
            <Tooltip content="Copies the bookmarklet JavaScript URL to your clipboard" placement="above">
              <span className="inline-flex">
                <Action
                  type="button"
                  label={copiedBookmarklet ? 'Copied shortcut' : 'Copy shortcut'}
                  variant="secondary"
                  icon={copiedBookmarklet ? <Check size={15} aria-hidden="true" /> : <Copy size={15} aria-hidden="true" />}
                  onClick={copyBookmarklet}
                />
              </span>
            </Tooltip>
            {message && <p role="status" className="text-xs text-success">{message}</p>}
            <details className="pt-1 text-xs text-[var(--rg-text-3)]">
              <summary className="cursor-pointer rounded transition-colors duration-150 hover:text-[var(--rg-text)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60">View shortcut code &amp; privacy note</summary>
              <pre className="mt-2 overflow-auto whitespace-pre-wrap break-all rounded-md border border-[var(--rg-border)] bg-background/70 p-2.5 font-mono text-[11px] text-[var(--rg-text-2)]">
                {bookmarkletHref}
              </pre>
              <p className="mt-2 leading-relaxed">
                Reads only the current Steam profile URL when clicked (or prompts for one if you are on another site). Never installs anything, reads cookies, or accesses your Steam session.
              </p>
            </details>
          </div>
        </Panel>

        <Panel className="flex min-w-0 flex-col justify-between space-y-4 p-5 sm:p-6">
          <div className="space-y-4">
            <div className="flex items-center gap-2">
              <Link2 size={17} className="text-accent" aria-hidden="true" />
              <h2 className="text-base font-bold text-[var(--rg-text)]">URL Swap Trick</h2>
              <InfoTip
                size="sm"
                label="About URL Swap Trick"
                content="Works in any browser address bar with zero setup. Supports both /profiles/ SteamID64 links and /id/ custom URLs."
              />
            </div>
            <p className="flex flex-wrap items-center gap-1.5 text-xs leading-relaxed text-[var(--rg-text-2)]">
              <span>Focus the address bar with</span>
              <Kbd keys="mod+l" />
              <span>and replace</span>
              <code className="font-mono text-[11px] text-[var(--rg-text)]">steamcommunity.com</code>
              <span>with</span>
              <code className="font-mono text-[11px] text-accent">{displayHost}</code>
              <span>while keeping the path:</span>
            </p>

            <div className="space-y-2">
              <div className="rounded-lg border border-[var(--rg-border)] bg-background/60 p-2.5">
                <p className="font-mono text-[11px] uppercase tracking-wider text-[var(--rg-text-3)]">SteamID64 profile</p>
                <p className="mt-1 overflow-x-auto whitespace-nowrap font-mono text-[11px] text-[var(--rg-text-2)]">
                  steamcommunity.com/profiles/76561199225914225
                </p>
                <p className="mt-1 overflow-x-auto whitespace-nowrap font-mono text-[11px] text-[var(--rg-text)]">
                  <span className="text-accent">→ {displayHost}</span>/profiles/76561199225914225
                </p>
              </div>
              <div className="rounded-lg border border-[var(--rg-border)] bg-background/60 p-2.5">
                <p className="font-mono text-[11px] uppercase tracking-wider text-[var(--rg-text-3)]">Custom vanity URL</p>
                <p className="mt-1 overflow-x-auto whitespace-nowrap font-mono text-[11px] text-[var(--rg-text-2)]">
                  steamcommunity.com/id/your-name
                </p>
                <p className="mt-1 overflow-x-auto whitespace-nowrap font-mono text-[11px] text-[var(--rg-text)]">
                  <span className="text-accent">→ {displayHost}</span>/id/your-name
                </p>
              </div>
            </div>
          </div>

          {/* Live test input for URL Swap */}
          <form
            className="space-y-2.5 border-t border-[var(--rg-border)] pt-4"
            onSubmit={(event) => {
              event.preventDefault();
              if (swapPreview) navigate(swapPreview.path);
            }}
          >
            <Field
              label="Test URL swap live"
              value={swapInput}
              onChange={setSwapInput}
              autoComplete="off"
              placeholder="https://steamcommunity.com/id/username"
            />
            {swapPreview && (
              <div className="flex items-center justify-between gap-2 rounded-lg border border-accent/30 bg-accent/5 px-3 py-2">
                <p className="min-w-0 truncate font-mono text-[11px] text-[var(--rg-text)]">
                  <span className="text-accent">{displayHost}</span>
                  <span>{swapPreview.path}</span>
                </p>
                <button
                  type="submit"
                  className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-md border border-accent/40 bg-accent/15 px-2.5 py-1 font-mono text-[11px] font-semibold text-accent transition-colors duration-150 hover:bg-accent/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
                >
                  <span>Test</span>
                  <ArrowUpRight size={12} aria-hidden="true" />
                </button>
              </div>
            )}
          </form>
        </Panel>
      </div>

      {/* Extension-Ready Endpoint Note */}
      <Panel className="min-w-0 space-y-3 p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Puzzle size={17} className="text-accent" aria-hidden="true" />
            <h2 className="text-base font-bold text-[var(--rg-text)]">Browser extension &amp; overlay ready</h2>
          </div>
          <span className="rounded-full border border-accent/35 bg-accent/10 px-2.5 py-0.5 font-mono text-[11px] font-semibold uppercase tracking-wider text-accent">
            Lookup Endpoint
          </span>
        </div>
        <p className="text-xs leading-relaxed text-[var(--rg-text-2)]">
          Built on a clean redirect endpoint so a future Chrome/Firefox extension, Steam overlay shortcut, or Discord bot can pass any Steam profile URL, vanity name, or SteamID64 directly without client-side parsing:
        </p>
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[var(--rg-border)] bg-background/70 px-3.5 py-2.5">
          <code className="min-w-0 flex-1 overflow-x-auto whitespace-nowrap font-mono text-[11px] text-[var(--rg-text)]">
            {lookupEndpoint}
          </code>
          <button
            type="button"
            onClick={copyEndpoint}
            className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-md border border-[var(--rg-border-strong)] bg-[var(--rg-surface)] px-2.5 py-1 font-mono text-[11px] font-medium text-[var(--rg-text-2)] transition-colors duration-150 hover:border-accent/50 hover:text-[var(--rg-text)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
          >
            {copiedEndpoint ? <Check size={12} aria-hidden="true" className="text-success" /> : <Copy size={12} aria-hidden="true" />}
            <span>{copiedEndpoint ? 'Copied' : 'Copy base URL'}</span>
          </button>
        </div>
      </Panel>
    </article>
  );
}
