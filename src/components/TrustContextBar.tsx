import { AlertTriangle, CheckCircle2, Clock } from 'lucide-react';
import {
  getCompRankIcon,
  getCompRankName,
  getFaceitIcon,
  getPremierBadge,
  getPremierColor,
  getWingmanRankIcon,
  getWingmanRankName,
} from '../lib/ranks';
import { cn } from '../lib/utils';
import { FloatingTooltip } from './PlayerSignals';

interface TrustContextBarProps {
  premierRating?: number | null;
  wingmanRank?: number | null;
  perMapRanks?: Array<{ map: number | string; rank: number; wins?: number }>;
  faceit?: { level?: number; elo?: number } | null;
  matches: Array<{
    gameMode?: string;
    game_mode?: string;
    time?: number;
    played_at?: string;
    source?: string;
  }>;
  encounters: Array<{
    vacBanned?: boolean;
    gameBans?: number;
    faceitBans?: Array<{ reason?: string }>;
    matches?: number;
    together?: number;
  }>;
  steamLevel?: number | null;
  cs2Hours?: number | null;
  accountStatus?: string;
  isRegistered?: boolean;
}

function daysIdle(tsSec: number | null): string {
  if (!tsSec || !Number.isFinite(tsSec)) return 'No recent data';
  const days = Math.max(0, Math.floor((Date.now() / 1000 - tsSec) / 86400));
  if (days === 0) return 'Active today';
  return `${days}d idle`;
}

function matchTsSec(m: { time?: number; played_at?: string }): number | null {
  if (typeof m.time === 'number' && Number.isFinite(m.time) && m.time > 0) {
    return m.time > 1e12 ? Math.floor(m.time / 1000) : m.time;
  }
  if (m.played_at) {
    const ms = Date.parse(m.played_at);
    if (Number.isFinite(ms)) return Math.floor(ms / 1000);
  }
  return null;
}

export default function TrustContextBar({
  premierRating,
  wingmanRank,
  perMapRanks,
  faceit,
  matches,
  encounters,
  steamLevel,
  cs2Hours,
  accountStatus,
  isRegistered,
}: TrustContextBarProps) {
  const validPremier = typeof premierRating === 'number' && premierRating > 100 ? premierRating : null;
  const validWingman = typeof wingmanRank === 'number' && wingmanRank >= 1 && wingmanRank <= 18 ? Math.round(wingmanRank) : null;
  const topCompRank = (perMapRanks || []).reduce<number | null>((best, r) => {
    const val = Number(r?.rank);
    if (!Number.isFinite(val) || val < 1 || val > 18) return best;
    return best === null || val > best ? Math.round(val) : best;
  }, null);

  const lastPremierTs = matches
    .filter((m) => String(m.gameMode ?? m.game_mode ?? '').toLowerCase() === 'premier')
    .map(matchTsSec)
    .filter((t): t is number => t !== null)
    .sort((a, b) => b - a)[0] ?? null;

  const lastCompTs = matches
    .filter((m) => String(m.gameMode ?? m.game_mode ?? '').toLowerCase() === 'competitive')
    .map(matchTsSec)
    .filter((t): t is number => t !== null)
    .sort((a, b) => b - a)[0] ?? null;

  const lastWingmanTs = matches
    .filter((m) => String(m.gameMode ?? m.game_mode ?? '').toLowerCase() === 'wingman')
    .map(matchTsSec)
    .filter((t): t is number => t !== null)
    .sort((a, b) => b - a)[0] ?? null;

  const scannedEncounters = encounters.length;
  const flaggedEncounters = encounters.filter(
    (e) => Boolean(e.vacBanned) || Number(e.gameBans || 0) > 0 || (Array.isArray(e.faceitBans) && e.faceitBans.length > 0)
  ).length;
  const flaggedRatio = scannedEncounters > 0 ? Math.round((flaggedEncounters / scannedEncounters) * 100) : 0;
  const lobbyTone: 'good' | 'warn' | 'neutral' =
    scannedEncounters < 10 ? 'neutral' : flaggedRatio >= 15 ? 'warn' : 'good';
  const lobbyLabel =
    scannedEncounters < 10 ? 'Building Sample' : flaggedRatio >= 15 ? 'Elevated Flags' : 'No Impact';

  const verifiedDemos = matches.filter((m) => m.source === 'INTERNAL').length;
  const repeatPartners = encounters.filter((e) => (e.together ?? 0) >= 3).length;
  const matchTone: 'good' | 'neutral' = verifiedDemos >= 5 ? 'good' : 'neutral';
  const matchLabel = verifiedDemos >= 5 ? 'No Impact' : 'Limited Sample';

  const hasBan = accountStatus === 'BAN_RECORDED';
  const accountTone: 'good' | 'warn' = hasBan ? 'warn' : 'good';
  const accountLabel = hasBan ? 'Ban Recorded' : 'No Impact';

  const rankSubline = [
    validPremier ? `${Math.round(validPremier).toLocaleString()} Premier` : null,
    faceit?.level ? `FACEIT L${faceit.level}` : null,
  ]
    .filter(Boolean)
    .join(' · ') || 'No active rank recorded';

  const lobbySubline =
    scannedEncounters > 0
      ? `${flaggedEncounters}/${scannedEncounters} flagged (${flaggedRatio}%)`
      : 'Awaiting lobby scans';

  const matchSubline = `${verifiedDemos} demos · ${repeatPartners} regular${repeatPartners === 1 ? '' : 's'}`;

  const accountSubline = [
    steamLevel != null ? `LVL ${steamLevel}` : null,
    cs2Hours != null && cs2Hours > 0 ? `${Math.round(cs2Hours).toLocaleString()}h` : null,
    isRegistered ? 'Member' : 'Indexed',
  ]
    .filter(Boolean)
    .join(' · ');

  const renderCard = (
    title: string,
    tone: 'good' | 'warn' | 'neutral',
    status: string,
    subline: string
  ) => {
    const Icon = tone === 'warn' ? AlertTriangle : tone === 'neutral' ? Clock : CheckCircle2;
    return (
      <div
        tabIndex={0}
        className="flex h-full w-full cursor-default flex-col justify-between rounded-lg border border-white/10 bg-[var(--rg-bg)]/55 px-3.5 py-2.5 transition-colors duration-150 hover:border-white/20 hover:bg-[var(--rg-bg)]/80 focus-visible:outline-2 focus-visible:outline-[var(--rg-accent)]"
      >
        <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--rg-text-3)]">
          {title}
        </span>
        <span
          className={cn(
            'mt-1 inline-flex items-center gap-1.5 text-xs font-semibold',
            tone === 'good'
              ? 'text-[var(--rg-good)]'
              : tone === 'warn'
                ? 'text-[var(--rg-warn)]'
                : 'text-[var(--rg-text-2)]'
          )}
        >
          <Icon size={13} aria-hidden="true" />
          {status}
        </span>
        <span className="mt-1 truncate font-mono text-[11px] text-[var(--rg-text-3)] tabular-nums">
          {subline}
        </span>
      </div>
    );
  };

  return (
    <div className="border-t border-white/10 px-4 py-3.5 sm:px-5">
      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 xl:grid-cols-4">
        {/* 1. Rank Context */}
        <FloatingTooltip
          fullWidth
          align="left"
          trigger={renderCard('Rank Context', 'good', 'No Impact', rankSubline)}
          content={
            <div className="w-[300px] overflow-hidden rounded-xl border border-white/15 bg-[var(--rg-n-950)] text-left shadow-2xl">
              <div className="flex items-center justify-between border-b border-white/10 bg-white/[0.03] px-3.5 py-2 font-mono text-[11px] font-bold uppercase tracking-wider">
                <span className="text-[var(--rg-text-2)]">Rank Context</span>
                <span className="text-[var(--rg-good)]">No Impact</span>
              </div>
              <div className="space-y-2 p-3.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    {validPremier ? (
                      <span className="relative inline-flex h-5 w-[60px] items-center justify-center">
                        {getPremierBadge(validPremier) && (
                          <img src={getPremierBadge(validPremier)} alt="" className="h-full w-full object-contain" />
                        )}
                        <span
                          className="absolute inset-0 flex items-center justify-center pl-1.5 font-mono text-[11px] font-bold italic tabular-nums"
                          style={{ color: getPremierColor(validPremier) }}
                        >
                          {Math.round(validPremier).toLocaleString()}
                        </span>
                      </span>
                    ) : (
                      <span className="inline-flex h-5 w-[60px] items-center justify-center rounded border border-white/15 bg-white/[0.04] font-mono text-[11px] text-[var(--rg-text-3)]">
                        ---
                      </span>
                    )}
                    <span className="font-mono text-[11px] uppercase tracking-wider text-[var(--rg-text-2)]">Premier</span>
                  </div>
                  <span className="font-mono text-[11px] text-[var(--rg-text-3)]">
                    {validPremier ? daysIdle(lastPremierTs) : 'Not ranked'}
                  </span>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    {topCompRank ? (
                      <img src={getCompRankIcon(topCompRank)} alt={getCompRankName(topCompRank)} className="h-5 w-[60px] object-contain" />
                    ) : (
                      <span className="inline-flex h-5 w-[60px] items-center justify-center rounded border border-white/10 bg-white/[0.04] font-mono text-[11px] text-[var(--rg-text-3)]">
                        ?
                      </span>
                    )}
                    <span className="font-mono text-[11px] uppercase tracking-wider text-[var(--rg-text-2)]">Competitive</span>
                  </div>
                  <span className="font-mono text-[11px] text-[var(--rg-text-3)]">
                    {topCompRank ? daysIdle(lastCompTs) : 'Not ranked'}
                  </span>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <img
                      src={getWingmanRankIcon(validWingman ?? 0)}
                      alt={validWingman ? getWingmanRankName(validWingman) : 'Unranked'}
                      className={cn('h-5 w-[60px] object-contain', !validWingman && 'opacity-45')}
                    />
                    <span className="font-mono text-[11px] uppercase tracking-wider text-[var(--rg-text-2)]">Wingman</span>
                  </div>
                  <span className="font-mono text-[11px] text-[var(--rg-text-3)]">
                    {validWingman ? daysIdle(lastWingmanTs) : 'Not ranked'}
                  </span>
                </div>

                <div className="flex items-center justify-between gap-2 border-t border-white/10 pt-2">
                  <div className="flex items-center gap-2.5">
                    <span className="inline-flex w-[60px] items-center gap-1.5 font-mono text-xs font-bold text-white tabular-nums">
                      {faceit?.level ? (
                        <img src={getFaceitIcon(faceit.level)} alt="" className="size-4 shrink-0 object-contain" />
                      ) : null}
                      <span>{faceit?.elo ? faceit.elo.toLocaleString() : '—'}</span>
                    </span>
                    <span className="font-mono text-[11px] uppercase tracking-wider text-[var(--rg-text-2)]">FACEIT</span>
                  </div>
                  <span className="font-mono text-[11px] text-[var(--rg-text-3)]">
                    {faceit?.elo ? `Level ${faceit.level ?? '—'}` : 'Not linked'}
                  </span>
                </div>
              </div>
              <div className="border-t border-white/10 bg-white/[0.02] px-3.5 py-2 text-[11px] leading-relaxed text-[var(--rg-text-3)]">
                Cross-checked across Premier, Competitive, Wingman, and FACEIT standing.
              </div>
            </div>
          }
        />

        {/* 2. Lobby Environment */}
        <FloatingTooltip
          fullWidth
          trigger={renderCard('Lobby Environment', lobbyTone, lobbyLabel, lobbySubline)}
          content={
            <div className="w-[280px] overflow-hidden rounded-xl border border-white/15 bg-[var(--rg-n-950)] text-left shadow-2xl">
              <div className="flex items-center justify-between border-b border-white/10 bg-white/[0.03] px-3.5 py-2 font-mono text-[11px] font-bold uppercase tracking-wider">
                <span className="text-[var(--rg-text-2)]">Lobby Environment</span>
                <span className={lobbyTone === 'warn' ? 'text-[var(--rg-warn)]' : lobbyTone === 'good' ? 'text-[var(--rg-good)]' : 'text-[var(--rg-text-2)]'}>
                  {lobbyLabel}
                </span>
              </div>
              <div className="space-y-2 p-3.5 font-mono text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-[var(--rg-text-3)]">Players scanned</span>
                  <span className="font-bold text-white tabular-nums">{scannedEncounters}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-[var(--rg-text-3)]">Accounts with bans</span>
                  <span className={cn('font-bold tabular-nums', flaggedEncounters > 0 ? 'text-[var(--rg-warn)]' : 'text-[var(--rg-good)]')}>
                    {flaggedEncounters} ({flaggedRatio}%)
                  </span>
                </div>
              </div>
              <div className="border-t border-white/10 bg-white/[0.02] px-3.5 py-2 text-[11px] leading-relaxed text-[var(--rg-text-3)]">
                Share of encountered players in recent verified demos carrying VAC, Game, or FACEIT bans.
              </div>
            </div>
          }
        />

        {/* 3. Match Integrity */}
        <FloatingTooltip
          fullWidth
          trigger={renderCard('Match Integrity', matchTone, matchLabel, matchSubline)}
          content={
            <div className="w-[280px] overflow-hidden rounded-xl border border-white/15 bg-[var(--rg-n-950)] text-left shadow-2xl">
              <div className="flex items-center justify-between border-b border-white/10 bg-white/[0.03] px-3.5 py-2 font-mono text-[11px] font-bold uppercase tracking-wider">
                <span className="text-[var(--rg-text-2)]">Match Integrity</span>
                <span className={matchTone === 'good' ? 'text-[var(--rg-good)]' : 'text-[var(--rg-text-2)]'}>
                  {matchLabel}
                </span>
              </div>
              <div className="space-y-2 p-3.5 font-mono text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-[var(--rg-text-3)]">Verified demos</span>
                  <span className="font-bold text-white tabular-nums">{verifiedDemos}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-[var(--rg-text-3)]">Recurring squadmates</span>
                  <span className="font-bold text-white tabular-nums">{repeatPartners}</span>
                </div>
              </div>
              <div className="border-t border-white/10 bg-white/[0.02] px-3.5 py-2 text-[11px] leading-relaxed text-[var(--rg-text-3)]">
                Tracks verified demo depth, party repetition, and match recency across analyzed games.
              </div>
            </div>
          }
        />

        {/* 4. Account Maturity */}
        <FloatingTooltip
          fullWidth
          align="right"
          trigger={renderCard('Account Maturity', accountTone, accountLabel, accountSubline)}
          content={
            <div className="w-[280px] overflow-hidden rounded-xl border border-white/15 bg-[var(--rg-n-950)] text-left shadow-2xl">
              <div className="flex items-center justify-between border-b border-white/10 bg-white/[0.03] px-3.5 py-2 font-mono text-[11px] font-bold uppercase tracking-wider">
                <span className="text-[var(--rg-text-2)]">Account Maturity</span>
                <span className={accountTone === 'warn' ? 'text-[var(--rg-warn)]' : 'text-[var(--rg-good)]'}>
                  {accountLabel}
                </span>
              </div>
              <div className="space-y-2 p-3.5 font-mono text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-[var(--rg-text-3)]">Steam Level</span>
                  <span className="font-bold text-white tabular-nums">{steamLevel != null ? `LVL ${steamLevel}` : 'Private'}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-[var(--rg-text-3)]">CS2 Playtime</span>
                  <span className="font-bold text-white tabular-nums">{cs2Hours != null && cs2Hours > 0 ? `${Math.round(cs2Hours).toLocaleString()}h` : 'Private'}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-[var(--rg-text-3)]">Rated Membership</span>
                  <span className={cn('font-bold', isRegistered ? 'text-[var(--rg-accent)]' : 'text-[var(--rg-text-3)]')}>
                    {isRegistered ? 'Verified' : 'Indexed'}
                  </span>
                </div>
              </div>
              <div className="border-t border-white/10 bg-white/[0.02] px-3.5 py-2 text-[11px] leading-relaxed text-[var(--rg-text-3)]">
                Combines Steam level, CS2 playtime, ban record, and verified Rated account status.
              </div>
            </div>
          }
        />
      </div>
    </div>
  );
}
