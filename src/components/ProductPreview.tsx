import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, ArrowUpRight, Layers } from 'lucide-react';
import { ActionLink } from './ui';
import { mapName, MapFallbackTile } from './MatchCard';
import { getMapImage } from '../lib/mapImages';
import DataQuality from './DataQuality';

type MatchPlayerRow = {
  steamId: string;
  name?: string;
  avatar?: string | null;
  kills?: number | null;
  deaths?: number | null;
  assists?: number | null;
  adr?: number | null;
  kast?: number | null;
  rating?: number | null;
  _team: 1 | 2;
};

function clampPct(value: number, max: number): number {
  if (!Number.isFinite(value) || max <= 0) return 0;
  return Math.max(4, Math.min(100, Math.round((value / max) * 100)));
}

export default function ProductPreview({ matchId }: { matchId: string }) {
  const [data, setData] = useState<any>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    setData(null);
    setFailed(false);
    fetch(`/api/matches/${encodeURIComponent(matchId)}`, {
      signal: AbortSignal.any([controller.signal, AbortSignal.timeout(10000)]),
    })
      .then((response) => {
        if (!response.ok) throw new Error();
        return response.json();
      })
      .then((value) => {
        if (!value.match) throw new Error();
        setData(value);
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });
    return () => controller.abort();
  }, [matchId]);

  const players: MatchPlayerRow[] = [
    ...(data?.team1 || []).map((p: any) => ({ ...p, _team: 1 as const })),
    ...(data?.team2 || []).map((p: any) => ({ ...p, _team: 2 as const })),
  ].sort((a, b) => (Number(b.kills) || 0) - (Number(a.kills) || 0));

  const mapImg = data?.match?.map ? getMapImage(data.match.map) : null;
  const sampleEvidence = Object.values(data?.match?.roundHistory?.reviewEvidenceByPlayer || {})[0];
  const score1 = data?.match?.scoreTeam1;
  const score2 = data?.match?.scoreTeam2;
  const playedAt = data?.match?.playedAt || data?.match?.played_at;
  const playedDate = playedAt ? new Date(playedAt) : null;
  const formattedDate =
    playedDate && Number.isFinite(playedDate.getTime())
      ? playedDate.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })
      : null;

  return (
    <section
      aria-labelledby="product-preview-title"
      className="grid items-center gap-8 lg:grid-cols-12 lg:gap-10"
    >
      {/* Left Narrative */}
      <header className="space-y-4 lg:col-span-5">
        <div className="inline-flex items-center gap-2 rounded-full border border-accent/30 bg-accent/10 px-3 py-1 font-mono text-[11px] font-semibold uppercase tracking-widest text-accent">
          <Layers size={13} aria-hidden="true" />
          <span>Inside a real match</span>
        </div>

        <h2
          id="product-preview-title"
          className="font-display text-3xl font-bold leading-[1.1] tracking-tight text-white sm:text-4xl"
        >
          Open the scoreboard. Explore every round.
        </h2>

        <p className="text-sm leading-relaxed text-[var(--rg-text-2)] sm:text-[15px]">
          Every recorded CS2 match breaks down kills, damage per round (ADR), round consistency (KAST), economy, and weapon stats — click any player to jump straight into their full profile.
        </p>

        <dl className="grid grid-cols-3 gap-2.5 pt-1">
          <div className="rounded-xl border border-white/10 bg-[var(--rg-surface)]/80 px-3 py-2.5">
            <dt className="font-mono text-[11px] uppercase tracking-wider text-muted">ADR</dt>
            <dd className="mt-0.5 text-xs font-medium text-[var(--rg-text-2)]">Avg damage / round</dd>
          </div>
          <div className="rounded-xl border border-white/10 bg-[var(--rg-surface)]/80 px-3 py-2.5">
            <dt className="font-mono text-[11px] uppercase tracking-wider text-muted">KAST</dt>
            <dd className="mt-0.5 text-xs font-medium text-[var(--rg-text-2)]">Round contribution</dd>
          </div>
          <div className="rounded-xl border border-white/10 bg-[var(--rg-surface)]/80 px-3 py-2.5">
            <dt className="font-mono text-[11px] uppercase tracking-wider text-muted">Audit</dt>
            <dd className="mt-0.5 text-xs font-medium text-[var(--rg-text-2)]">Demo reconciled</dd>
          </div>
        </dl>

        <div className="pt-2">
          <ActionLink
            to={`/match/${encodeURIComponent(matchId)}`}
            label="Explore this match"
            variant="primary"
            endContent={<ArrowRight size={16} />}
          />
        </div>
      </header>

      {/* Right Dramatic Esports Scoreboard Card */}
      <div className="overflow-hidden rounded-2xl border border-[var(--rg-border-strong)] bg-[var(--rg-surface)] shadow-2xl lg:col-span-7">
        {!data ? (
          <div className="p-6" aria-busy={!failed}>
            {failed ? (
              <p role="status" className="text-sm text-[var(--rg-text-2)]">
                Preview unavailable. You can still open the match directly.
              </p>
            ) : (
              <div className="space-y-4">
                <div className="rated-skeleton h-24 w-full rounded-xl" />
                <div className="space-y-2.5">
                  {[0, 1, 2, 3, 4].map((row) => (
                    <div key={row} className="rated-skeleton h-10 w-full rounded-lg" />
                  ))}
                </div>
                <span role="status" className="sr-only">
                  Loading recorded scoreboard
                </span>
              </div>
            )}
          </div>
        ) : (
          <>
            {/* Full-bleed Map Banner Header */}
            <div className="relative isolate overflow-hidden border-b border-white/10 px-5 py-5 sm:px-6">
              <div className="pointer-events-none absolute inset-0 -z-20" aria-hidden="true">
                {mapImg ? (
                  <img
                    src={mapImg}
                    alt=""
                    className="h-full w-full object-cover object-center opacity-50"
                  />
                ) : (
                  <MapFallbackTile map={data.match.map} />
                )}
              </div>
              <div
                className="pointer-events-none absolute inset-0 -z-10"
                aria-hidden="true"
                style={{
                  background:
                    'linear-gradient(95deg, color-mix(in srgb, var(--rg-n-950) 94%, transparent) 0%, color-mix(in srgb, var(--rg-n-950) 76%, transparent) 52%, color-mix(in srgb, var(--rg-n-950) 88%, transparent) 100%), linear-gradient(0deg, var(--rg-surface) 0%, transparent 65%)',
                }}
              />

              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] font-semibold uppercase tracking-widest text-accent">
                    <span>{data.match.gameMode || 'Match'}</span>
                    {formattedDate && (
                      <>
                        <span className="text-white/30" aria-hidden="true">
                          ·
                        </span>
                        <span className="text-[var(--rg-text-2)]">{formattedDate}</span>
                      </>
                    )}
                  </div>
                  <h3 className="mt-1 font-display text-2xl font-bold capitalize tracking-tight text-white sm:text-[1.75rem]">
                    {mapName(data.match.map)}
                  </h3>
                  <div className="mt-1.5">
                    <DataQuality
                      evidence={sampleEvidence}
                      metrics={data.match.roundHistory?.metricQuality}
                    />
                  </div>
                </div>

                {/* Bold Broadcast Score Pill */}
                <div className="flex items-center gap-3 rounded-xl border border-white/15 bg-[var(--rg-n-950)]/85 px-4 py-2.5 backdrop-blur-md">
                  <div className="text-right">
                    <span className="block font-mono text-[11px] uppercase tracking-wider text-[var(--rg-series-1)]">
                      Team A
                    </span>
                    <span className="font-display text-2xl font-bold leading-none tabular-nums text-white sm:text-3xl">
                      {score1 ?? '—'}
                    </span>
                  </div>
                  <span className="font-mono text-base font-bold text-white/35" aria-hidden="true">
                    :
                  </span>
                  <div className="text-left">
                    <span className="block font-mono text-[11px] uppercase tracking-wider text-[var(--rg-series-2)]">
                      Team B
                    </span>
                    <span className="font-display text-2xl font-bold leading-none tabular-nums text-white sm:text-3xl">
                      {score2 ?? '—'}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* Scoreboard Table */}
            {players.length ? (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[540px] border-collapse text-left">
                  <caption className="sr-only">
                    Recorded match scoreboard preview — top 5 performers
                  </caption>
                  <thead>
                    <tr className="border-b border-white/10 bg-[var(--rg-n-900)]/75 font-mono text-[11px] font-semibold uppercase tracking-wider text-muted">
                      <th scope="col" className="py-2.5 pl-5 pr-3 sm:pl-6">
                        Player
                      </th>
                      <th scope="col" className="px-3 py-2.5 text-right">
                        K / D / A
                      </th>
                      <th scope="col" className="px-3 py-2.5 text-right">
                        ADR
                      </th>
                      <th scope="col" className="px-3 py-2.5 text-right">
                        KAST
                      </th>
                      <th scope="col" className="py-2.5 pl-3 pr-5 text-right sm:pr-6">
                        Rating
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.06] text-xs">
                    {players.slice(0, 5).map((player, index) => {
                      const adrNum = player.adr != null ? Number(player.adr) : null;
                      const kastNum = player.kast != null ? Number(player.kast) : null;
                      const ratingNum = player.rating != null ? Number(player.rating) : null;
                      const displayName = player.name || player.steamId;
                      const teamDotColor =
                        player._team === 1 ? 'bg-[var(--rg-series-1)]' : 'bg-[var(--rg-series-2)]';

                      return (
                        <tr
                          key={player.steamId}
                          className="group transition-colors duration-150 ease-out hover:bg-white/[0.04]"
                        >
                          <th scope="row" className="py-3 pl-5 pr-3 font-medium sm:pl-6">
                            <Link
                              to={`/player/${player.steamId}`}
                              className="flex min-w-0 items-center gap-2.5 text-white transition-colors duration-150 ease-out group-hover:text-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                            >
                              <span className="w-4 shrink-0 font-mono text-[11px] tabular-nums text-muted">
                                {index + 1}
                              </span>
                              <span
                                className={`size-2 shrink-0 rounded-full ${teamDotColor}`}
                                title={player._team === 1 ? 'Team A' : 'Team B'}
                                aria-hidden="true"
                              />
                              <span className="max-w-[11rem] truncate text-[13px] font-semibold">
                                {displayName}
                              </span>
                              <ArrowUpRight
                                size={13}
                                aria-hidden="true"
                                className="shrink-0 text-muted opacity-0 transition-[opacity,transform] duration-150 ease-out group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:opacity-100"
                              />
                            </Link>
                          </th>

                          <td className="px-3 py-3 text-right font-mono tabular-nums whitespace-nowrap">
                            <span className="font-semibold text-white">{player.kills ?? '—'}</span>
                            <span className="text-muted"> / {player.deaths ?? '—'} / {player.assists ?? '—'}</span>
                          </td>

                          <td className="px-3 py-3 text-right font-mono tabular-nums">
                            <div className="ml-auto flex w-16 flex-col items-end gap-1">
                              <span className="text-[var(--rg-text)]">
                                {adrNum != null ? adrNum.toFixed(0) : '—'}
                              </span>
                              <span className="block h-1 w-full overflow-hidden rounded-full bg-white/10" aria-hidden="true">
                                {adrNum != null && (
                                  <span
                                    className="block h-full rounded-full bg-[var(--rg-series-1)]/80"
                                    style={{ width: `${clampPct(adrNum, 130)}%` }}
                                  />
                                )}
                              </span>
                            </div>
                          </td>

                          <td className="px-3 py-3 text-right font-mono tabular-nums">
                            <div className="ml-auto flex w-16 flex-col items-end gap-1">
                              <span className="text-[var(--rg-text)]">
                                {kastNum != null ? `${kastNum.toFixed(0)}%` : '—'}
                              </span>
                              <span className="block h-1 w-full overflow-hidden rounded-full bg-white/10" aria-hidden="true">
                                {kastNum != null && (
                                  <span
                                    className="block h-full rounded-full bg-[var(--rg-series-2)]/85"
                                    style={{ width: `${clampPct(kastNum, 100)}%` }}
                                  />
                                )}
                              </span>
                            </div>
                          </td>

                          <td className="py-3 pl-3 pr-5 text-right font-mono tabular-nums sm:pr-6">
                            <div className="ml-auto flex w-16 flex-col items-end gap-1">
                              <span className="font-bold text-white">
                                {ratingNum != null ? ratingNum.toFixed(2) : '—'}
                              </span>
                              <span className="block h-1 w-full overflow-hidden rounded-full bg-white/10" aria-hidden="true">
                                {ratingNum != null && (
                                  <span
                                    className="block h-full rounded-full bg-[var(--rg-text-2)]/75"
                                    style={{ width: `${clampPct(ratingNum, 2.0)}%` }}
                                  />
                                )}
                              </span>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="px-6 py-5 text-sm text-[var(--rg-text-2)]">
                Player scoreboard unavailable for this match.
              </p>
            )}

            {/* Footer Action Strip */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/10 bg-[var(--rg-n-900)]/70 px-5 py-3 text-xs sm:px-6">
              <div className="flex items-center gap-4 font-mono text-[11px] text-muted">
                <span className="inline-flex items-center gap-1.5">
                  <span className="size-2 rounded-full bg-[var(--rg-series-1)]" aria-hidden="true" />
                  Team A
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="size-2 rounded-full bg-[var(--rg-series-2)]" aria-hidden="true" />
                  Team B
                </span>
              </div>
              <Link
                to={`/match/${encodeURIComponent(matchId)}`}
                className="rated-interactive inline-flex items-center gap-1.5 font-semibold text-accent hover:underline"
              >
                <span>Full scoreboard &amp; round timeline</span>
                <ArrowRight size={14} aria-hidden="true" />
              </Link>
            </div>
          </>
        )}
      </div>
    </section>
  );
}
