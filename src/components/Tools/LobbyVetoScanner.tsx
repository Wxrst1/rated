import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowUpRight,
  Ban,
  Crosshair,
  Loader2,
  Radar,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  ShieldQuestion,
  Target,
  Users,
} from 'lucide-react';
import { InfoTip } from '@astryxdesign/core/InfoTip';
import { Kbd } from '@astryxdesign/core/Kbd';
import { Action, Panel } from '../ui';
import { getFaceitIcon, getPremierBadge, getPremierColor } from '../../lib/ranks';
import { getMapThumbnail } from '../../lib/mapImages';

const STEAM_ID64_BASE = 76561197960265728n;
const STEAM_ID64_VALID_RE = /^7656119\d{10}$/;
const MAX_LOBBY_PLAYERS = 10;

export const PREMIER_S5_MAP_POOL = [
  { key: 'de_mirage', label: 'Mirage' },
  { key: 'de_inferno', label: 'Inferno' },
  { key: 'de_dust2', label: 'Dust II' },
  { key: 'de_nuke', label: 'Nuke' },
  { key: 'de_ancient', label: 'Ancient' },
  { key: 'de_anubis', label: 'Anubis' },
  { key: 'de_overpass', label: 'Overpass' },
  { key: 'de_train', label: 'Train' },
  { key: 'de_cache', label: 'Cache' },
] as const;

const MAP_LABELS: Record<string, string> = Object.fromEntries(
  PREMIER_S5_MAP_POOL.map((m) => [m.key, m.label]),
);

export interface LobbyMapStat {
  map: string;
  matches: number;
  wins: number;
  losses: number;
  ties: number;
  winRate: number | null;
  avgRating: number | null;
}

export interface LobbyPlayer {
  steamId: string;
  name: string;
  avatar: string | null;
  status: string;
  statusTone: 'ingame' | 'online' | 'offline';
  registered: boolean;
  premierRating: number | null;
  faceitElo: number | null;
  faceitLevel: number | null;
  bans: {
    checked: boolean;
    vacBanned: boolean;
    vacBans: number;
    gameBans: number;
    daysSinceLastBan: number;
  };
  indexedMatches: number;
  topMap: LobbyMapStat | null;
  weakestMap: LobbyMapStat | null;
  maps: LobbyMapStat[];
}

type VetoAction = 'PRIORITY_BAN' | 'TARGET_PICK' | 'CONTESTED' | 'NO_DATA';

interface VetoMapInsight {
  key: string;
  label: string;
  thumbnail?: string;
  matches: number;
  wins: number;
  losses: number;
  decided: number;
  playersWithData: number;
  winRate: number | null;
  avgRating: number | null;
  action: VetoAction;
}

function formatMapLabel(mapKey: string): string {
  const lower = mapKey.toLowerCase();
  if (MAP_LABELS[lower]) return MAP_LABELS[lower];
  const stripped = lower.replace(/^(?:de_|cs_)/, '');
  return stripped.charAt(0).toUpperCase() + stripped.slice(1);
}

/**
 * Extracts either a FACEIT match room ID OR up to 10 unique Steam targets
 * (`7656119...` SteamID64 or `id:<vanity>` from steamcommunity.com/id/...) from:
 * - FACEIT match room URLs (`faceit.com/.../room/1-...`)
 * - `steamcommunity.com/profiles/7656119...` and `steamcommunity.com/id/<vanity>` URLs
 * - Raw SteamID64, `[U:1:Z]`, and `STEAM_1:X:Y` (community/scrim `status` dumps)
 */
export function extractSteamIdsFromInput(raw: string): {
  faceitRoom: string | null;
  ids: string[];
  vanities: string[];
  totalFound: number;
  truncated: boolean;
} {
  if (!raw.trim()) {
    return { faceitRoom: null, ids: [], vanities: [], totalFound: 0, truncated: false };
  }

  const faceitRoomMatch =
    /faceit\.com\/[^\s]*\/room\/(1-[0-9a-zA-Z_-]{8,64})/i.exec(raw) ||
    /\b(1-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\b/i.exec(raw);
  const faceitRoom = faceitRoomMatch ? faceitRoomMatch[1] : null;

  const tokenRe =
    /steamcommunity\.com\/id\/([a-zA-Z0-9_-]{2,64})|7656119\d{10}|STEAM_[0-5]:([01]):(\d+)|\[U:1:(\d+)\]/gi;
  const seen = new Set<string>();
  const ordered: string[] = [];
  const vanities: string[] = [];

  for (const match of raw.matchAll(tokenRe)) {
    let token: string | null = null;

    if (match[1] !== undefined) {
      const vanity = match[1].trim();
      if (vanity) {
        token = `id:${vanity}`;
        if (!seen.has(token.toLowerCase())) {
          vanities.push(vanity);
        }
      }
    } else if (match[2] !== undefined && match[3] !== undefined) {
      try {
        const x = BigInt(match[2]);
        const y = BigInt(match[3]);
        const computed = (STEAM_ID64_BASE + y * 2n + x).toString();
        if (STEAM_ID64_VALID_RE.test(computed)) token = computed;
      } catch {
        token = null;
      }
    } else if (match[4] !== undefined) {
      try {
        const z = BigInt(match[4]);
        const computed = (STEAM_ID64_BASE + z).toString();
        if (STEAM_ID64_VALID_RE.test(computed)) token = computed;
      } catch {
        token = null;
      }
    } else if (STEAM_ID64_VALID_RE.test(match[0])) {
      token = match[0];
    }

    const dedupeKey = token ? token.toLowerCase() : null;
    if (token && dedupeKey && !seen.has(dedupeKey)) {
      seen.add(dedupeKey);
      ordered.push(token);
    }
  }

  return {
    faceitRoom,
    ids: ordered.slice(0, MAX_LOBBY_PLAYERS),
    vanities,
    totalFound: ordered.length,
    truncated: ordered.length > MAX_LOBBY_PLAYERS,
  };
}

function computePremierS5Veto(players: LobbyPlayer[]): VetoMapInsight[] {
  return PREMIER_S5_MAP_POOL.map(({ key, label }) => {
    let matches = 0;
    let wins = 0;
    let losses = 0;
    let playersWithData = 0;
    let ratingWeightedSum = 0;
    let ratingWeight = 0;

    for (const p of players) {
      const m = p.maps.find((entry) => entry.map.toLowerCase() === key);
      if (!m || m.matches <= 0) continue;
      playersWithData += 1;
      matches += m.matches;
      wins += m.wins;
      losses += m.losses;
      if (m.avgRating !== null && m.avgRating > 0) {
        ratingWeightedSum += m.avgRating * m.matches;
        ratingWeight += m.matches;
      }
    }

    const decided = wins + losses;
    const winRate = decided > 0 ? Math.round((wins / decided) * 100) : null;
    const avgRating = ratingWeight > 0 ? Math.round((ratingWeightedSum / ratingWeight) * 100) / 100 : null;

    let action: VetoAction = 'NO_DATA';
    if (decided >= 2 && winRate !== null) {
      if ((decided >= 3 && winRate >= 58) || winRate >= 65) {
        action = 'PRIORITY_BAN';
      } else if ((decided >= 3 && winRate <= 44) || winRate <= 35) {
        action = 'TARGET_PICK';
      } else {
        action = 'CONTESTED';
      }
    }

    return {
      key,
      label,
      thumbnail: getMapThumbnail(key),
      matches,
      wins,
      losses,
      decided,
      playersWithData,
      winRate,
      avgRating,
      action,
    };
  });
}

function BanStandingBadge({ bans }: { bans: LobbyPlayer['bans'] }) {
  const totalBans = bans.vacBans + bans.gameBans;
  if (bans.vacBanned || totalBans > 0) {
    const parts: string[] = [];
    if (bans.vacBanned || bans.vacBans > 0) {
      parts.push(bans.vacBans > 1 ? `${bans.vacBans} VAC` : 'VAC Ban');
    }
    if (bans.gameBans > 0) {
      parts.push(bans.gameBans > 1 ? `${bans.gameBans} Game` : 'Game Ban');
    }
    const label = parts.join(' · ');
    return (
      <span
        className="inline-flex items-center gap-1 rounded-md border border-[var(--rg-bad)]/40 bg-[var(--rg-bad)]/12 px-2 py-0.5 font-mono text-[11px] font-semibold text-[var(--rg-bad)]"
        title={
          bans.daysSinceLastBan > 0
            ? `Steam API record: ${label} (${bans.daysSinceLastBan} days since last ban)`
            : `Steam API record: ${label}`
        }
      >
        <ShieldAlert size={12} aria-hidden="true" />
        <span>{label}</span>
        {bans.daysSinceLastBan > 0 && (
          <span className="opacity-80">({bans.daysSinceLastBan}d)</span>
        )}
      </span>
    );
  }

  if (bans.checked) {
    return (
      <span className="inline-flex items-center gap-1 rounded-md border border-[var(--rg-good)]/35 bg-[var(--rg-good)]/10 px-2 py-0.5 font-mono text-[11px] font-medium text-[var(--rg-good)]">
        <ShieldCheck size={12} aria-hidden="true" />
        <span>No Steam bans</span>
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1 rounded-md border border-[var(--rg-border)] bg-[var(--rg-surface)] px-2 py-0.5 font-mono text-[11px] font-medium text-[var(--rg-text-3)]">
      <ShieldQuestion size={12} aria-hidden="true" />
      <span>Bans unchecked</span>
    </span>
  );
}

function VetoBadge({ action }: { action: VetoAction }) {
  if (action === 'PRIORITY_BAN') {
    return (
      <span className="inline-flex items-center gap-1 rounded-md border border-[var(--rg-bad)]/45 bg-[var(--rg-bad)]/15 px-2 py-0.5 font-mono text-[11px] font-bold uppercase tracking-wider text-[var(--rg-bad)]">
        <Ban size={11} aria-hidden="true" />
        <span>Priority Ban</span>
      </span>
    );
  }
  if (action === 'TARGET_PICK') {
    return (
      <span className="inline-flex items-center gap-1 rounded-md border border-[var(--rg-good)]/45 bg-[var(--rg-good)]/15 px-2 py-0.5 font-mono text-[11px] font-bold uppercase tracking-wider text-[var(--rg-good)]">
        <Target size={11} aria-hidden="true" />
        <span>Target Pick</span>
      </span>
    );
  }
  if (action === 'CONTESTED') {
    return (
      <span className="inline-flex items-center gap-1 rounded-md border border-[var(--rg-warn)]/40 bg-[var(--rg-warn)]/12 px-2 py-0.5 font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--rg-warn)]">
        <Crosshair size={11} aria-hidden="true" />
        <span>Contested</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-md border border-[var(--rg-border)] bg-[var(--rg-surface)] px-2 py-0.5 font-mono text-[11px] font-medium uppercase tracking-wider text-[var(--rg-text-3)]">
      <span>Low Sample</span>
    </span>
  );
}

export default function LobbyVetoScanner() {
  const [rawInput, setRawInput] = useState('');
  const [players, setPlayers] = useState<LobbyPlayer[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const parsed = useMemo(() => extractSteamIdsFromInput(rawInput), [rawInput]);
  const vetoPool = useMemo(() => (players ? computePremierS5Veto(players) : []), [players]);

  const summary = useMemo(() => {
    if (!players || players.length === 0) return null;
    const premiers = players
      .map((p) => p.premierRating)
      .filter((v): v is number => typeof v === 'number' && v > 100);
    const faceits = players
      .map((p) => p.faceitElo)
      .filter((v): v is number => typeof v === 'number' && v > 0);
    const bannedCount = players.filter((p) => p.bans.vacBanned || p.bans.gameBans > 0).length;
    const indexedPlayers = players.filter((p) => p.indexedMatches > 0).length;

    return {
      count: players.length,
      avgPremier: premiers.length > 0 ? Math.round(premiers.reduce((a, b) => a + b, 0) / premiers.length) : null,
      premierCount: premiers.length,
      avgFaceit: faceits.length > 0 ? Math.round(faceits.reduce((a, b) => a + b, 0) / faceits.length) : null,
      faceitCount: faceits.length,
      bannedCount,
      indexedPlayers,
    };
  }, [players]);

  const priorityBans = useMemo(
    () =>
      vetoPool
        .filter((m) => m.action === 'PRIORITY_BAN')
        .sort((a, b) => (b.winRate ?? 0) - (a.winRate ?? 0) || b.decided - a.decided),
    [vetoPool],
  );

  const targetPicks = useMemo(
    () =>
      vetoPool
        .filter((m) => m.action === 'TARGET_PICK')
        .sort((a, b) => (a.winRate ?? 100) - (b.winRate ?? 100) || b.decided - a.decided),
    [vetoPool],
  );

  const canScan = Boolean(parsed.faceitRoom || parsed.ids.length > 0);

  async function handleScan() {
    if (!canScan || loading) return;
    setLoading(true);
    setError(null);
    try {
      const url = parsed.faceitRoom
        ? `/api/search/preview?faceitRoom=${encodeURIComponent(parsed.faceitRoom)}`
        : `/api/search/preview?batch=${encodeURIComponent(parsed.ids.join(','))}`;
      const res = await fetch(url);
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(data?.error || `Scan request failed (${res.status})`);
      }
      if (!data || !Array.isArray(data.players)) {
        throw new Error('Unexpected response format from lobby scanner.');
      }
      if (data.players.length === 0) {
        throw new Error('No valid Steam profiles could be resolved from your input.');
      }
      setPlayers(data.players);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Unable to scan lobby right now.';
      setError(msg);
    } finally {
      setLoading(false);
    }
  }

  function handleReset() {
    setRawInput('');
    setPlayers(null);
    setError(null);
  }

  return (
    <section aria-labelledby="lobby-veto-scanner-heading" className="space-y-5">
      <Panel className="space-y-4 p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <Radar size={18} className="text-[var(--rg-accent)]" aria-hidden="true" />
              <h2 id="lobby-veto-scanner-heading" className="text-base font-bold text-[var(--rg-text)] sm:text-lg">
                Premier Season 5 Lobby &amp; Veto Scanner
              </h2>
              <span className="rounded-full border border-[var(--rg-accent)]/35 bg-[var(--rg-accent)]/10 px-2.5 py-0.5 font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--rg-accent)]">
                5v5 Intel
              </span>
              <InfoTip
                size="sm"
                label="Supported lobby formats"
                content="Paste a FACEIT match room URL to auto-import all 10 players, or paste up to 10 Steam profile URLs (/profiles/... or /id/...), SteamID64s, [U:1:Z], or STEAM_1:X:Y. Note: Valve hides SteamIDs in CS2 console 'status' on official Premier servers — use Steam Overlay -> View Players or profile links for Premier."
              />
            </div>
            <p className="text-xs leading-relaxed text-[var(--rg-text-2)] sm:text-sm">
              Paste a <strong className="text-[var(--rg-text)]">FACEIT match room URL</strong> to auto-import all 10 players, or paste <strong className="text-[var(--rg-text)]">Steam profile links</strong> (<code className="font-mono text-xs text-[var(--rg-accent)]">/profiles/</code> or <code className="font-mono text-xs text-[var(--rg-accent)]">/id/</code>) &amp; SteamIDs to generate a Premier Season 5 veto plan.
            </p>
            <p className="font-mono text-[11px] text-[var(--rg-text-3)]">
              Note: Valve removes SteamIDs from console <code className="text-[var(--rg-text-2)]">status</code> on official CS2 Premier servers — copy profile links from Steam Overlay → View Players for Premier, or paste a FACEIT room link for instant 10-player lookup.
            </p>
          </div>
        </div>

        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label htmlFor="lobby-status-input" className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--rg-text-3)]">
              FACEIT Room URL / Steam Profile Links / SteamIDs
            </label>
            <div className="flex items-center gap-2">
              {parsed.faceitRoom ? (
                <span className="inline-flex items-center gap-1.5 rounded-md border border-[var(--rg-accent)]/40 bg-[var(--rg-accent)]/12 px-2 py-0.5 font-mono text-[11px] font-semibold text-[var(--rg-accent)]">
                  <Users size={11} aria-hidden="true" />
                  <span>FACEIT Room detected (auto-imports 10 players)</span>
                </span>
              ) : parsed.totalFound > 0 ? (
                <span className="inline-flex items-center gap-1.5 rounded-md border border-[var(--rg-accent)]/35 bg-[var(--rg-accent)]/10 px-2 py-0.5 font-mono text-[11px] font-semibold text-[var(--rg-accent)] tabular-nums">
                  <Users size={11} aria-hidden="true" />
                  <span>
                    {parsed.ids.length} / {MAX_LOBBY_PLAYERS} player{parsed.ids.length === 1 ? '' : 's'} detected
                  </span>
                </span>
              ) : (
                <span className="font-mono text-[11px] text-[var(--rg-text-3)]">
                  FACEIT room URL, /profiles/…, /id/…, SteamID64, [U:1:Z]
                </span>
              )}
            </div>
          </div>

          <textarea
            id="lobby-status-input"
            value={rawInput}
            onChange={(e) => setRawInput(e.target.value)}
            onKeyDown={(e) => {
              if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                e.preventDefault();
                void handleScan();
              }
            }}
            rows={5}
            spellCheck={false}
            placeholder={'Paste a FACEIT match room URL or Steam profile links, e.g.\nhttps://www.faceit.com/en/cs2/room/1-xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx\nhttps://steamcommunity.com/id/customname\nhttps://steamcommunity.com/profiles/76561199225914225'}
            className="w-full resize-y rounded-xl border border-[var(--rg-border)] bg-[var(--rg-bg)]/80 px-3.5 py-3 font-mono text-xs leading-relaxed text-[var(--rg-text)] placeholder:text-[var(--rg-text-3)] transition-colors duration-150 focus:border-[var(--rg-accent)] focus:outline-none"
          />

          {parsed.truncated && !parsed.faceitRoom && (
            <p className="font-mono text-[11px] text-[var(--rg-warn)]">
              Detected {parsed.totalFound} unique targets — scanning the first {MAX_LOBBY_PLAYERS} players.
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="flex flex-wrap items-center gap-2">
            <Action
              type="button"
              variant="primary"
              label={
                loading
                  ? 'Scanning lobby…'
                  : parsed.faceitRoom
                    ? 'Scan FACEIT room'
                    : parsed.ids.length > 0
                      ? `Scan ${parsed.ids.length} player${parsed.ids.length === 1 ? '' : 's'}`
                      : 'Scan lobby'
              }
              isDisabled={!canScan || loading}
              icon={loading ? <Loader2 size={15} className="animate-spin" aria-hidden="true" /> : <Radar size={15} aria-hidden="true" />}
              onClick={() => void handleScan()}
            />
            {(rawInput.length > 0 || players !== null) && (
              <Action
                type="button"
                variant="secondary"
                label="Clear"
                icon={<RotateCcw size={14} aria-hidden="true" />}
                onClick={handleReset}
              />
            )}
          </div>
          <span className="hidden items-center gap-1.5 text-xs text-[var(--rg-text-3)] sm:inline-flex">
            <span>Quick scan</span>
            <Kbd keys="mod+enter" />
          </span>
        </div>

        {error && (
          <div
            role="alert"
            className="rounded-lg border border-[var(--rg-bad)]/40 bg-[var(--rg-bad)]/10 px-3.5 py-2.5 text-xs font-medium text-[var(--rg-bad)]"
          >
            {error}
          </div>
        )}
      </Panel>

      {/* Results: KPI Strip + Premier Season 5 Veto Plan + Lobby Roster Grid */}
      {players && summary && (
        <div className="space-y-5">
          {/* Lobby Summary Strip */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Panel className="p-3.5">
              <p className="font-mono text-[11px] uppercase tracking-wider text-[var(--rg-text-3)]">Players Scanned</p>
              <p className="mt-1 font-mono text-lg font-bold text-[var(--rg-text)] tabular-nums">
                {summary.count}
                <span className="ml-1.5 text-xs font-medium text-[var(--rg-text-3)]">
                  ({summary.indexedPlayers} indexed)
                </span>
              </p>
            </Panel>
            <Panel className="p-3.5">
              <p className="font-mono text-[11px] uppercase tracking-wider text-[var(--rg-text-3)]">Avg Premier</p>
              <p className="mt-1 font-mono text-lg font-bold text-[var(--rg-text)] tabular-nums">
                {summary.avgPremier !== null ? summary.avgPremier.toLocaleString('en-US') : '—'}
              </p>
            </Panel>
            <Panel className="p-3.5">
              <p className="font-mono text-[11px] uppercase tracking-wider text-[var(--rg-text-3)]">Avg FACEIT ELO</p>
              <p className="mt-1 font-mono text-lg font-bold text-[var(--rg-text)] tabular-nums">
                {summary.avgFaceit !== null ? summary.avgFaceit.toLocaleString('en-US') : '—'}
              </p>
            </Panel>
            <Panel className="p-3.5">
              <p className="font-mono text-[11px] uppercase tracking-wider text-[var(--rg-text-3)]">Steam Bans on Record</p>
              <p
                className={`mt-1 font-mono text-lg font-bold tabular-nums ${
                  summary.bannedCount > 0 ? 'text-[var(--rg-bad)]' : 'text-[var(--rg-good)]'
                }`}
              >
                {summary.bannedCount}
                <span className="ml-1.5 text-xs font-medium text-[var(--rg-text-3)]">
                  {summary.bannedCount === 1 ? 'account' : 'accounts'}
                </span>
              </p>
            </Panel>
          </div>

          {/* Premier Season 5 Veto Recommendation */}
          <Panel className="space-y-4 p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Target size={17} className="text-[var(--rg-accent)]" aria-hidden="true" />
                <h3 className="text-base font-bold text-[var(--rg-text)]">
                  Premier Season 5 Veto Plan
                </h3>
                <InfoTip
                  size="sm"
                  label="How veto recommendations work"
                  content="Aggregates indexed Rated demo winrates across the scanned players on the Active Duty pool. Maps where this lobby wins >= 58% (min 3 decided) are flagged Priority Ban; maps where they win <= 44% are flagged Target Pick."
                />
              </div>
              <span className="font-mono text-[11px] text-[var(--rg-text-3)]">
                Active Duty Pool ({PREMIER_S5_MAP_POOL.length} maps)
              </span>
            </div>

            {summary.indexedPlayers === 0 ? (
              <div className="rounded-xl border border-dashed border-[var(--rg-border)] bg-[var(--rg-bg)]/50 px-4 py-5 text-center">
                <p className="text-xs font-medium text-[var(--rg-text-2)]">
                  No demos yet for these players in Rated. Open any profile below to sync match history and unlock map veto intel.
                </p>
              </div>
            ) : (
              <>
                {/* Actionable Callouts */}
                <div className="grid gap-3 md:grid-cols-2">
                  <div className="rounded-xl border border-[var(--rg-bad)]/35 bg-[var(--rg-bad)]/8 p-3.5">
                    <div className="flex items-center gap-1.5 font-mono text-[11px] font-bold uppercase tracking-wider text-[var(--rg-bad)]">
                      <Ban size={13} aria-hidden="true" />
                      <span>Priority Bans (Lobby Dominates)</span>
                    </div>
                    {priorityBans.length > 0 ? (
                      <div className="mt-2 flex flex-wrap gap-2">
                        {priorityBans.slice(0, 3).map((m) => (
                          <span
                            key={m.key}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--rg-bad)]/40 bg-[var(--rg-surface)] px-2.5 py-1 font-mono text-xs font-semibold text-[var(--rg-text)] tabular-nums"
                          >
                            <span>{m.label}</span>
                            <span className="text-[var(--rg-bad)]">▲ {m.winRate}%</span>
                            <span className="text-[11px] text-[var(--rg-text-3)]">
                              ({m.wins}W–{m.losses}L)
                            </span>
                          </span>
                        ))}
                      </div>
                    ) : (
                      <p className="mt-1.5 text-xs text-[var(--rg-text-2)]">
                        No dominant high-winrate map detected yet across this lobby.
                      </p>
                    )}
                  </div>

                  <div className="rounded-xl border border-[var(--rg-good)]/35 bg-[var(--rg-good)]/8 p-3.5">
                    <div className="flex items-center gap-1.5 font-mono text-[11px] font-bold uppercase tracking-wider text-[var(--rg-good)]">
                      <Target size={13} aria-hidden="true" />
                      <span>Target Picks (Lobby Struggles)</span>
                    </div>
                    {targetPicks.length > 0 ? (
                      <div className="mt-2 flex flex-wrap gap-2">
                        {targetPicks.slice(0, 3).map((m) => (
                          <span
                            key={m.key}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--rg-good)]/40 bg-[var(--rg-surface)] px-2.5 py-1 font-mono text-xs font-semibold text-[var(--rg-text)] tabular-nums"
                          >
                            <span>{m.label}</span>
                            <span className="text-[var(--rg-good)]">▼ {m.winRate}%</span>
                            <span className="text-[11px] text-[var(--rg-text-3)]">
                              ({m.wins}W–{m.losses}L)
                            </span>
                          </span>
                        ))}
                      </div>
                    ) : (
                      <p className="mt-1.5 text-xs text-[var(--rg-text-2)]">
                        No clear low-winrate weakness detected yet across this lobby.
                      </p>
                    )}
                  </div>
                </div>

                {/* 9-Map Active Duty Pool Grid */}
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {vetoPool.map((m) => {
                    const barColor =
                      m.action === 'PRIORITY_BAN'
                        ? 'bg-[var(--rg-bad)]'
                        : m.action === 'TARGET_PICK'
                          ? 'bg-[var(--rg-good)]'
                          : m.action === 'CONTESTED'
                            ? 'bg-[var(--rg-warn)]'
                            : 'bg-[var(--rg-text-3)]';

                    return (
                      <div
                        key={m.key}
                        className="relative overflow-hidden rounded-xl border border-[var(--rg-border)] bg-[var(--rg-bg)]/70 p-3.5"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-2.5">
                            {m.thumbnail ? (
                              <img
                                src={m.thumbnail}
                                alt=""
                                loading="lazy"
                                className="h-9 w-12 shrink-0 rounded-md border border-[var(--rg-border)] object-cover"
                              />
                            ) : (
                              <span className="flex h-9 w-12 shrink-0 items-center justify-center rounded-md border border-[var(--rg-border)] bg-[var(--rg-surface)] font-mono text-[11px] font-bold text-[var(--rg-text-3)]">
                                {m.label.slice(0, 3).toUpperCase()}
                              </span>
                            )}
                            <div>
                              <p className="text-sm font-bold text-[var(--rg-text)] leading-tight">{m.label}</p>
                              <p className="mt-0.5 font-mono text-[11px] text-[var(--rg-text-3)] tabular-nums">
                                {m.decided > 0
                                  ? `${m.wins}W–${m.losses}L · ${m.playersWithData}p`
                                  : 'No demos yet'}
                              </p>
                            </div>
                          </div>
                          <VetoBadge action={m.action} />
                        </div>

                        <div className="mt-3 space-y-1">
                          <div className="flex items-center justify-between font-mono text-[11px] tabular-nums">
                            <span className="text-[var(--rg-text-3)]">Lobby Winrate</span>
                            <span className="font-bold text-[var(--rg-text)]">
                              {m.winRate !== null ? `${m.winRate}%` : '—'}
                            </span>
                          </div>
                          <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--rg-surface)]">
                            <div
                              className={`h-full rounded-full ${barColor}`}
                              style={{ width: `${m.winRate !== null ? Math.max(4, m.winRate) : 0}%` }}
                            />
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </>
            )}
          </Panel>

          {/* Lobby Roster Grid */}
          <Panel className="space-y-4 p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Users size={17} className="text-[var(--rg-accent)]" aria-hidden="true" />
                <h3 className="text-base font-bold text-[var(--rg-text)]">Lobby Roster</h3>
              </div>
              <span className="font-mono text-[11px] text-[var(--rg-text-3)]">
                Click any player to inspect full Rated profile
              </span>
            </div>

            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {players.map((player) => {
                const statusDot =
                  player.statusTone === 'ingame'
                    ? 'bg-[var(--rg-good)]'
                    : player.statusTone === 'online'
                      ? 'bg-[var(--rg-info)]'
                      : 'bg-[var(--rg-text-3)]';
                const premier =
                  typeof player.premierRating === 'number' && player.premierRating > 100
                    ? player.premierRating
                    : null;
                const faceitElo =
                  typeof player.faceitElo === 'number' && player.faceitElo > 0
                    ? player.faceitElo
                    : null;
                const faceitLvl =
                  typeof player.faceitLevel === 'number' && player.faceitLevel > 0
                    ? player.faceitLevel
                    : null;

                return (
                  <div
                    key={player.steamId}
                    className="flex flex-col justify-between gap-3 rounded-xl border border-[var(--rg-border)] bg-[var(--rg-bg)]/70 p-3.5 transition-colors duration-150 hover:border-[var(--rg-accent)]/50"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex min-w-0 items-center gap-3">
                        <div className="relative h-10 w-10 shrink-0">
                          {player.avatar ? (
                            <img
                              src={player.avatar}
                              alt=""
                              loading="lazy"
                              className="h-10 w-10 rounded-lg border border-[var(--rg-border)] object-cover"
                            />
                          ) : (
                            <span className="flex h-10 w-10 items-center justify-center rounded-lg border border-[var(--rg-border)] bg-[var(--rg-surface)] font-mono text-xs font-bold text-[var(--rg-text-3)]">
                              {player.name.slice(0, 1).toUpperCase()}
                            </span>
                          )}
                          <span
                            className={`absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full ring-2 ring-[var(--rg-bg)] ${statusDot}`}
                            aria-hidden="true"
                          />
                        </div>

                        <div className="min-w-0">
                          <Link
                            to={`/player/${player.steamId}`}
                            className="inline-flex max-w-full items-center gap-1 truncate text-sm font-bold text-[var(--rg-text)] transition-colors duration-150 hover:text-[var(--rg-accent)]"
                          >
                            <span className="truncate">{player.name}</span>
                            <ArrowUpRight size={13} className="shrink-0 opacity-70" aria-hidden="true" />
                          </Link>
                          <p className="truncate font-mono text-[11px] text-[var(--rg-text-3)] tabular-nums">
                            {player.steamId}
                          </p>
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-2">
                        {premier !== null && (
                          <span className="relative inline-flex items-center justify-center">
                            <img
                              src={getPremierBadge(premier)}
                              alt={`Premier ${premier}`}
                              className="h-6 w-auto"
                            />
                            <span
                              className="absolute inset-0 flex items-center justify-center pl-2.5 font-mono text-[11px] font-bold tabular-nums leading-none"
                              style={{ color: getPremierColor(premier) }}
                            >
                              {premier.toLocaleString('en-US')}
                            </span>
                          </span>
                        )}
                        {faceitElo !== null && (
                          <span className="inline-flex items-center gap-1 rounded-md border border-[var(--rg-border)] bg-[var(--rg-surface)] px-2 py-0.5 font-mono text-xs font-bold text-[var(--rg-text)] tabular-nums">
                            {faceitLvl !== null && (
                              <img
                                src={getFaceitIcon(faceitLvl)}
                                alt={`FACEIT Level ${faceitLvl}`}
                                className="h-4 w-4 shrink-0 object-contain"
                              />
                            )}
                            <span>{faceitElo}</span>
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--rg-border)] pt-2.5">
                      <BanStandingBadge bans={player.bans} />

                      {player.indexedMatches === 0 ? (
                        <span className="font-mono text-[11px] text-[var(--rg-text-3)]">
                          No demos yet
                        </span>
                      ) : player.topMap ? (
                        <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] tabular-nums">
                          <span className="text-[var(--rg-text-2)]">
                            Top:{' '}
                            <strong className="text-[var(--rg-text)]">
                              {formatMapLabel(player.topMap.map)}
                            </strong>{' '}
                            <span className="text-[var(--rg-good)]">
                              {player.topMap.winRate !== null ? `${player.topMap.winRate}%` : '—'}
                            </span>
                            <span className="text-[var(--rg-text-3)]">
                              {' '}
                              ({player.topMap.wins}W–{player.topMap.losses}L)
                            </span>
                          </span>
                          {player.weakestMap && player.weakestMap.winRate !== null && (
                            <span className="text-[var(--rg-text-3)]">
                              · Weak: {formatMapLabel(player.weakestMap.map)} {player.weakestMap.winRate}%
                            </span>
                          )}
                        </div>
                      ) : (
                        <span className="font-mono text-[11px] text-[var(--rg-text-3)] tabular-nums">
                          {player.indexedMatches} {player.indexedMatches === 1 ? 'demo' : 'demos'} indexed
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </Panel>
        </div>
      )}
    </section>
  );
}
