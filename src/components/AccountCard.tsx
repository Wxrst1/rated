import { useState } from 'react';
import { ChevronLeft, ChevronRight, Clock, Crown, ExternalLink, GraduationCap, Package, Shield, Smile, Sparkles, UserCheck } from 'lucide-react';
import { InfoTip } from '@astryxdesign/core/InfoTip';
import { Tooltip } from '@astryxdesign/core/Tooltip';
import { getFaceitIcon } from '../lib/ranks';

export interface AccountCardProfile {
  steamid?: string;
  steamId?: string;
  playtime?: number;
  timeCreated?: number | null;
  steamLevel?: number;
  player_level?: number;
  steamStatus?: string;
  faceit?: {
    nickname?: string | null;
    level?: number;
    elo?: number;
    kd?: number;
    winRate?: number;
    matches?: number;
    url?: string;
  } | null;
  computedStats?: {
    inventoryValue?: string;
    inventoryItemCount?: number;
    collectibles?: string;
    collectibleItems?: Array<{ name: string; iconUrl: string; type: string }>;
    featuredSkins?: Array<{ name: string; iconUrl: string; rarity?: string }>;
  };
}

function formatAccountAge(timeCreated?: number | null): string {
  if (!timeCreated || !Number.isFinite(timeCreated)) return 'Private';
  const years = (Date.now() / 1000 - timeCreated) / (60 * 60 * 24 * 365.25);
  if (years < 1) {
    const months = Math.max(1, Math.round(years * 12));
    return `${months} mo`;
  }
  return `${years.toFixed(1)} yrs`;
}

export default function AccountCard({
  profile,
  commends,
}: {
  profile?: AccountCardProfile | null;
  commends?: { friendly?: number; teacher?: number; leader?: number } | null;
}) {
  const [medalPage, setMedalPage] = useState(0);
  const [failedIcons, setFailedIcons] = useState<Record<string, true>>({});
  if (!profile) return null;

  const markIconFailed = (url: string) => {
    setFailedIcons((prev) => (prev[url] ? prev : { ...prev, [url]: true }));
  };

  const steamId = String(profile.steamid || profile.steamId || '');
  const playtime = typeof profile.playtime === 'number' && profile.playtime > 0 ? profile.playtime : null;
  const level = profile.steamLevel || profile.player_level || null;
  const invValue = profile.computedStats?.inventoryValue || 'Private';
  const invCount = profile.computedStats?.inventoryItemCount || 0;
  const collectibleItems = profile.computedStats?.collectibleItems || [];
  const featuredSkins = profile.computedStats?.featuredSkins || [];
  const faceit = profile.faceit && (profile.faceit.elo || profile.faceit.level) ? profile.faceit : null;
  const faceitIcon = faceit?.level ? getFaceitIcon(faceit.level) : undefined;

  const friendly = Number(commends?.friendly || 0);
  const teacher = Number(commends?.teacher || 0);
  const leader = Number(commends?.leader || 0);
  const hasCommends = friendly + teacher + leader > 0;

  const MEDALS_PER_PAGE = 8;
  const totalMedalPages = Math.max(1, Math.ceil(collectibleItems.length / MEDALS_PER_PAGE));
  const safeMedalPage = Math.min(medalPage, totalMedalPages - 1);
  const visibleMedals = collectibleItems.slice(
    safeMedalPage * MEDALS_PER_PAGE,
    safeMedalPage * MEDALS_PER_PAGE + MEDALS_PER_PAGE
  );

  return (
    <section
      aria-labelledby="account-card-heading"
      className="flex h-full min-w-0 flex-col justify-between overflow-hidden rounded-xl border border-[var(--rg-border)] bg-[var(--rg-surface)] p-4"
    >
      <div>
        <header className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-1.5">
            <UserCheck size={14} aria-hidden="true" className="shrink-0 text-[var(--rg-accent)]" />
            <h2
              id="account-card-heading"
              className="truncate font-mono text-[11px] font-bold uppercase tracking-wider text-[var(--rg-text-2)]"
            >
              Account
            </h2>
            <InfoTip
              label="About account details"
              size="xsm"
              content="Public Steam playtime, inventory estimate, account age, service medals, and linked FACEIT CS2 profile."
            />
          </div>
          {level != null && (
            <span className="shrink-0 rounded border border-white/10 bg-[var(--rg-n-900)] px-1.5 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-[var(--rg-text-2)]">
              LVL {level}
            </span>
          )}
        </header>

        {/* Core Account Metrics */}
        <div className="mt-3 grid grid-cols-3 gap-2">
          <div className="min-w-0 rounded-lg border border-white/10 bg-[var(--rg-n-950)]/60 px-2.5 py-2">
            <span className="flex items-center gap-1 truncate font-mono text-[11px] uppercase tracking-wider text-[var(--rg-text-3)]">
              <Clock size={11} aria-hidden="true" className="shrink-0" />
              <span className="truncate">Playtime</span>
            </span>
            <p className="mt-0.5 truncate font-mono text-sm font-bold tabular-nums text-white">
              {playtime !== null ? `${playtime.toLocaleString()} h` : 'Private'}
            </p>
          </div>

          <div className="min-w-0 rounded-lg border border-white/10 bg-[var(--rg-n-950)]/60 px-2.5 py-2">
            <span className="flex items-center gap-1 truncate font-mono text-[11px] uppercase tracking-wider text-[var(--rg-text-3)]">
              <Package size={11} aria-hidden="true" className="shrink-0" />
              <span className="truncate">Inventory</span>
            </span>
            <Tooltip
              content={
                invCount > 0
                  ? `${invCount.toLocaleString()} CS2 items · rough estimate from public Steam inventory`
                  : 'Public Steam inventory is private or hidden'
              }
              delay={100}
            >
              <p className="mt-0.5 truncate font-mono text-sm font-bold tabular-nums text-white">
                {invValue}
              </p>
            </Tooltip>
          </div>

          <div className="min-w-0 rounded-lg border border-white/10 bg-[var(--rg-n-950)]/60 px-2.5 py-2">
            <span className="flex items-center gap-1 truncate font-mono text-[11px] uppercase tracking-wider text-[var(--rg-text-3)]">
              <Shield size={11} aria-hidden="true" className="shrink-0" />
              <span className="truncate">Age</span>
            </span>
            <p className="mt-0.5 truncate font-mono text-sm font-bold tabular-nums text-white">
              {formatAccountAge(profile.timeCreated)}
            </p>
          </div>
        </div>

        {/* FACEIT Linked Strip */}
        {faceit && (
          <div className="mt-2.5 flex items-center justify-between gap-2 rounded-lg border border-white/10 bg-[var(--rg-n-950)]/60 px-3 py-2">
            <div className="flex min-w-0 items-center gap-2">
              {faceitIcon && !failedIcons[faceitIcon] && (
                <img
                  src={faceitIcon}
                  alt={`FACEIT Level ${faceit.level}`}
                  onError={() => markIconFailed(faceitIcon)}
                  className="size-6 shrink-0 object-contain"
                />
              )}
              <div className="min-w-0">
                <p className="truncate font-mono text-xs font-bold tabular-nums text-white">
                  FACEIT · {faceit.elo ? `${faceit.elo.toLocaleString()} ELO` : `LVL ${faceit.level}`}
                </p>
                <p className="truncate font-mono text-[11px] tabular-nums text-[var(--rg-text-3)]">
                  {faceit.matches ? `${faceit.matches}m · ${Math.round(faceit.winRate || 0)}% WR · ${(faceit.kd || 0).toFixed(2)} K/D` : 'CS2 profile linked'}
                </p>
              </div>
            </div>
            {faceit.url && (
              <a
                href={faceit.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex shrink-0 items-center gap-1 rounded border border-white/10 px-2 py-1 font-mono text-[11px] font-semibold text-[var(--rg-text-2)] transition-colors duration-150 hover:border-[var(--rg-accent)]/40 hover:text-[var(--rg-accent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
              >
                Open
                <ExternalLink size={11} aria-hidden="true" />
              </a>
            )}
          </div>
        )}

        {/* CS2 Commendations */}
        {hasCommends && (
          <div className="mt-2.5 grid grid-cols-3 gap-2">
            <Tooltip content="Friendly commendations in CS2" delay={80}>
              <div className="flex items-center justify-center gap-1.5 rounded-lg border border-white/10 bg-[var(--rg-n-950)]/60 py-1.5 font-mono text-xs font-bold text-white tabular-nums">
                <Smile size={13} className="text-[var(--rg-accent)]" aria-hidden="true" />
                <span>{friendly}</span>
              </div>
            </Tooltip>
            <Tooltip content="Teacher commendations in CS2" delay={80}>
              <div className="flex items-center justify-center gap-1.5 rounded-lg border border-white/10 bg-[var(--rg-n-950)]/60 py-1.5 font-mono text-xs font-bold text-white tabular-nums">
                <GraduationCap size={13} className="text-[var(--rg-series-2)]" aria-hidden="true" />
                <span>{teacher}</span>
              </div>
            </Tooltip>
            <Tooltip content="Leader commendations in CS2" delay={80}>
              <div className="flex items-center justify-center gap-1.5 rounded-lg border border-white/10 bg-[var(--rg-n-950)]/60 py-1.5 font-mono text-xs font-bold text-white tabular-nums">
                <Crown size={13} className="text-[var(--rg-warn)]" aria-hidden="true" />
                <span>{leader}</span>
              </div>
            </Tooltip>
          </div>
        )}

        {/* Collectibles / Medals / Pins (paginated shelf) */}
        {collectibleItems.length > 0 && (
          <div className="mt-3">
            <div className="flex items-center justify-between gap-2">
              <p className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--rg-text-3)]">
                Medals &amp; Coins ({collectibleItems.length})
              </p>
              {totalMedalPages > 1 && (
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setMedalPage((p) => Math.max(0, p - 1))}
                    disabled={safeMedalPage === 0}
                    aria-label="Previous medals"
                    className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded border border-white/10 text-[var(--rg-text-2)] transition-colors duration-150 hover:border-white/25 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 disabled:cursor-not-allowed disabled:opacity-30"
                  >
                    <ChevronLeft size={12} aria-hidden="true" />
                  </button>
                  <span className="font-mono text-[11px] text-[var(--rg-text-3)] tabular-nums">
                    {safeMedalPage + 1}/{totalMedalPages}
                  </span>
                  <button
                    type="button"
                    onClick={() => setMedalPage((p) => Math.min(totalMedalPages - 1, p + 1))}
                    disabled={safeMedalPage >= totalMedalPages - 1}
                    aria-label="Next medals"
                    className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded border border-white/10 text-[var(--rg-text-2)] transition-colors duration-150 hover:border-white/25 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 disabled:cursor-not-allowed disabled:opacity-30"
                  >
                    <ChevronRight size={12} aria-hidden="true" />
                  </button>
                </div>
              )}
            </div>
            <div className="mt-1.5 grid grid-cols-4 gap-1.5 sm:grid-cols-8">
              {visibleMedals.map((item) => (
                <Tooltip key={item.name} content={item.name} delay={80}>
                  <span className="flex aspect-square items-center justify-center overflow-hidden rounded-md border border-white/10 bg-[var(--rg-n-950)]/75 p-1 transition-colors duration-150 hover:border-[var(--rg-accent)]/40">
                    {item.iconUrl && !failedIcons[item.iconUrl] ? (
                      <img
                        src={item.iconUrl}
                        alt={item.name}
                        loading="lazy"
                        onError={() => markIconFailed(item.iconUrl)}
                        className="h-full w-full object-contain"
                      />
                    ) : (
                      <Shield size={14} aria-hidden="true" className="text-[var(--rg-text-3)]" />
                    )}
                  </span>
                </Tooltip>
              ))}
            </div>
          </div>
        )}

        {/* Featured Inventory Skins */}
        {featuredSkins.length > 0 && (
          <div className="mt-3">
            <p className="flex items-center gap-1 font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--rg-text-3)]">
              <Sparkles size={11} aria-hidden="true" className="text-[var(--rg-accent)]" />
              Featured Skins
            </p>
            <div className="mt-1.5 grid grid-cols-3 gap-1.5 sm:grid-cols-6">
              {featuredSkins.map((skin) => (
                <Tooltip key={skin.name} content={skin.name} delay={80}>
                  <span className="flex aspect-square items-center justify-center overflow-hidden rounded-md border border-white/10 bg-[var(--rg-n-950)]/75 p-1">
                    {skin.iconUrl && !failedIcons[skin.iconUrl] ? (
                      <img
                        src={skin.iconUrl}
                        alt={skin.name}
                        loading="lazy"
                        onError={() => markIconFailed(skin.iconUrl)}
                        className="h-full w-full object-contain"
                      />
                    ) : (
                      <Package size={14} aria-hidden="true" className="text-[var(--rg-text-3)]" />
                    )}
                  </span>
                </Tooltip>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* External Quick Links */}
      {steamId && (
        <div className="mt-3 flex items-center justify-between gap-2 border-t border-white/10 pt-2.5 font-mono text-[11px]">
          <a
            href={`https://steamcommunity.com/profiles/${encodeURIComponent(steamId)}`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 rounded text-[var(--rg-text-2)] transition-colors duration-150 hover:text-[var(--rg-accent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
          >
            Steam profile
            <ExternalLink size={11} aria-hidden="true" />
          </a>
          <a
            href={`https://steamcommunity.com/profiles/${encodeURIComponent(steamId)}/inventory/#730`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 rounded text-[var(--rg-text-2)] transition-colors duration-150 hover:text-[var(--rg-accent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
          >
            CS2 inventory
            <ExternalLink size={11} aria-hidden="true" />
          </a>
        </div>
      )}
    </section>
  );
}
