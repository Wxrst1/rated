import { useEffect, useState, type FormEvent } from 'react';
import { Navigate, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { AlertCircle, ArrowRight, Loader2, RefreshCw, Search, Wrench } from 'lucide-react';
import { Action, ActionLink, Field, Panel } from '../components/ui';

export type SteamRedirectMode = 'profile' | 'vanity' | 'lookup';

const STEAM_ID64_RE = /^7656119\d{10}$/;
const VANITY_RE = /^[a-zA-Z0-9_-]{2,64}$/;

type ParsedLookup =
  | { kind: 'steamId'; value: string }
  | { kind: 'vanity'; value: string }
  | { kind: 'empty' }
  | { kind: 'invalid'; message: string };

function safeDecode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

function parseLookupInput(raw: string): ParsedLookup {
  const input = raw.trim();
  if (!input) return { kind: 'empty' };

  if (STEAM_ID64_RE.test(input)) {
    return { kind: 'steamId', value: input };
  }

  const profileUrlMatch = input.match(
    /^(?:https?:\/\/)?(?:www\.)?steamcommunity\.com\/profiles\/([^/?#]+)/i,
  );
  if (profileUrlMatch) {
    const candidate = safeDecode(profileUrlMatch[1]).trim();
    if (STEAM_ID64_RE.test(candidate)) {
      return { kind: 'steamId', value: candidate };
    }
    return {
      kind: 'invalid',
      message: 'Steam /profiles/ links must contain a valid 17-digit SteamID64 starting with 7656119.',
    };
  }

  const vanityUrlMatch = input.match(
    /^(?:https?:\/\/)?(?:www\.)?steamcommunity\.com\/id\/([^/?#]+)/i,
  );
  if (vanityUrlMatch) {
    const candidate = safeDecode(vanityUrlMatch[1]).trim();
    if (STEAM_ID64_RE.test(candidate)) {
      return { kind: 'steamId', value: candidate };
    }
    if (VANITY_RE.test(candidate)) {
      return { kind: 'vanity', value: candidate };
    }
    return {
      kind: 'invalid',
      message: 'That Steam custom URL contains unsupported characters.',
    };
  }

  const localProfileMatch = input.match(/^\/?profiles\/([^/?#]+)/i);
  if (localProfileMatch) {
    const candidate = safeDecode(localProfileMatch[1]).trim();
    if (STEAM_ID64_RE.test(candidate)) {
      return { kind: 'steamId', value: candidate };
    }
    return {
      kind: 'invalid',
      message: 'Expected a 17-digit SteamID64 starting with 7656119 after /profiles/.',
    };
  }

  const localVanityMatch = input.match(/^\/?id\/([^/?#]+)/i);
  if (localVanityMatch) {
    const candidate = safeDecode(localVanityMatch[1]).trim();
    if (VANITY_RE.test(candidate)) {
      return { kind: 'vanity', value: candidate };
    }
    return {
      kind: 'invalid',
      message: 'Expected a valid Steam custom ID after /id/.',
    };
  }

  if (VANITY_RE.test(input)) {
    return { kind: 'vanity', value: input };
  }

  return {
    kind: 'invalid',
    message: 'Enter a Steam community URL (/profiles/ or /id/), a custom ID, or a 17-digit SteamID64.',
  };
}

export default function SteamRedirect({ mode }: { mode: SteamRedirectMode }) {
  const { steamId, vanity } = useParams();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();

  const rawQuery =
    mode === 'profile'
      ? steamId || ''
      : mode === 'vanity'
        ? vanity || ''
        : searchParams.get('q') || '';

  const parsed: ParsedLookup = (() => {
    if (mode === 'profile') {
      const candidate = safeDecode(rawQuery).trim();
      if (STEAM_ID64_RE.test(candidate)) {
        return { kind: 'steamId', value: candidate };
      }
      return {
        kind: 'invalid',
        message: 'Invalid SteamID64. Steam /profiles/ links must use a 17-digit ID starting with 7656119.',
      };
    }

    if (mode === 'vanity') {
      const candidate = safeDecode(rawQuery).trim();
      if (STEAM_ID64_RE.test(candidate)) {
        return { kind: 'steamId', value: candidate };
      }
      if (VANITY_RE.test(candidate)) {
        return { kind: 'vanity', value: candidate };
      }
      return {
        kind: 'invalid',
        message: 'Invalid Steam custom URL. Check the spelling or paste the full profile link below.',
      };
    }

    return parseLookupInput(rawQuery);
  })();

  const vanityTarget = parsed.kind === 'vanity' ? parsed.value : null;

  const [manualInput, setManualInput] = useState(rawQuery);
  const [resolveError, setResolveError] = useState<string | null>(null);
  const [retryCount, setRetryCount] = useState(0);

  useEffect(() => {
    setManualInput(rawQuery);
  }, [rawQuery]);

  useEffect(() => {
    if (!vanityTarget) {
      setResolveError(null);
      return;
    }

    let cancelled = false;
    const controller = new AbortController();
    setResolveError(null);

    async function resolveVanity(target: string) {
      try {
        const res = await fetch(`/api/player/${encodeURIComponent(target)}`, {
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(12_000)]),
        });

        if (cancelled) return;

        if (res.status === 404) {
          setResolveError(`No Steam profile was found for "${target}". Check the custom ID or try a 17-digit SteamID64.`);
          return;
        }

        if (!res.ok) {
          setResolveError('Could not reach Steam profile resolution right now. Please try again in a moment.');
          return;
        }

        const data = await res.json();
        if (cancelled) return;

        const resolvedId = String(data?.profile?.steamid || data?.profile?.steamId || '').trim();
        if (STEAM_ID64_RE.test(resolvedId)) {
          navigate(`/player/${encodeURIComponent(resolvedId)}`, { replace: true });
          return;
        }

        setResolveError(`Steam did not return a valid SteamID64 for "${target}".`);
      } catch (err: unknown) {
        if (cancelled || (err instanceof DOMException && err.name === 'AbortError')) return;
        setResolveError('Lookup timed out while resolving that Steam profile. Try again or paste the SteamID64 directly.');
      }
    }

    void resolveVanity(vanityTarget);

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [vanityTarget, retryCount, navigate]);

  // Immediate redirect for valid SteamID64 without flashing a loading screen
  if (parsed.kind === 'steamId') {
    return <Navigate to={`/player/${encodeURIComponent(parsed.value)}`} replace />;
  }

  function handleLookupSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = manualInput.trim();
    if (!trimmed) return;
    navigate(`/lookup?q=${encodeURIComponent(trimmed)}`);
  }

  // Loading state while resolving vanity URL via backend
  if (vanityTarget && !resolveError) {
    return (
      <section className="mx-auto max-w-lg px-5 py-20 sm:py-24">
        <Panel className="space-y-4 p-6 text-center sm:p-8">
          <div className="mx-auto inline-flex size-12 items-center justify-center rounded-full border border-accent/35 bg-accent/10 text-accent">
            <Loader2 size={22} className="animate-spin" aria-hidden="true" />
          </div>
          <div className="space-y-2" role="status" aria-live="polite">
            <p className="font-mono text-[11px] font-semibold uppercase tracking-widest text-accent">
              Steam Quick Lookup
            </p>
            <h1 className="font-display text-2xl font-bold text-[var(--rg-text)]">
              Resolving Steam profile…
            </h1>
            <p className="text-sm text-[var(--rg-text-2)]">
              Matching{' '}
              <code className="rounded border border-[var(--rg-border)] bg-[var(--rg-n-900)] px-1.5 py-0.5 font-mono text-xs text-[var(--rg-text)]">
                {vanityTarget}
              </code>{' '}
              to its SteamID64 and opening CS2 telemetry.
            </p>
          </div>
        </Panel>
      </section>
    );
  }

  const isEmpty = parsed.kind === 'empty';
  const errorText = resolveError || (parsed.kind === 'invalid' ? parsed.message : null);

  return (
    <section className="mx-auto max-w-xl px-5 py-16 sm:py-24">
      <Panel className="space-y-5 p-6 sm:p-8">
        <div className="flex items-start gap-3.5">
          <div
            className={`mt-0.5 inline-flex size-10 shrink-0 items-center justify-center rounded-xl border ${
              isEmpty
                ? 'border-accent/35 bg-accent/10 text-accent'
                : 'border-[var(--rg-danger)]/35 bg-[var(--rg-danger-soft)] text-[var(--rg-danger)]'
            }`}
          >
            {isEmpty ? (
              <Search size={18} aria-hidden="true" />
            ) : (
              <AlertCircle size={18} aria-hidden="true" />
            )}
          </div>
          <div className="min-w-0 space-y-1.5">
            <p className="font-mono text-[11px] font-semibold uppercase tracking-widest text-accent">
              Steam Quick Lookup
            </p>
            <h1 className="font-display text-2xl font-bold text-[var(--rg-text)]">
              {isEmpty ? 'Look up any Steam player' : 'Could not open Steam profile'}
            </h1>
            <p className="text-sm leading-relaxed text-[var(--rg-text-2)]">
              {isEmpty
                ? 'Paste a Steam community URL (/profiles/ or /id/), a custom vanity name, or a 17-digit SteamID64 to jump straight to their CS2 stats.'
                : errorText}
            </p>
          </div>
        </div>

        <form onSubmit={handleLookupSubmit} className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <div className="min-w-0 flex-1">
            <Field
              label="Steam profile URL, custom ID, or SteamID64"
              value={manualInput}
              onChange={setManualInput}
              autoComplete="off"
              placeholder="https://steamcommunity.com/id/username"
            />
          </div>
          <Action
            type="submit"
            label="Look up"
            variant="primary"
            endContent={<ArrowRight size={15} aria-hidden="true" />}
          />
        </form>

        <div className="flex flex-wrap items-center gap-2.5 border-t border-[var(--rg-border)] pt-4">
          {vanityTarget && resolveError && (
            <Action
              type="button"
              label="Retry lookup"
              variant="secondary"
              icon={<RefreshCw size={15} aria-hidden="true" />}
              onClick={() => setRetryCount((n) => n + 1)}
            />
          )}
          <ActionLink
            to="/tools"
            label="Shortcut & bookmarklet"
            variant="secondary"
            icon={<Wrench size={15} aria-hidden="true" />}
          />
          <ActionLink to="/" label="Back to home" variant="secondary" />
        </div>
      </Panel>
    </section>
  );
}
