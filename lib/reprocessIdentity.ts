import type { ParsedMatch } from './demoParser';

export function verifiedReplayReservation(sourceUrl: string | undefined, outcomeId: unknown) {
  if (!sourceUrl || typeof outcomeId !== 'string' || !/^\d+$/.test(outcomeId)) return false;
  try {
    const url = new URL(sourceUrl);
    const file = url.pathname.match(/^\/730\/(\d+)_\d+\.dem(?:\.bz2)?$/);
    return BigInt(outcomeId) > 0n && ['http:', 'https:'].includes(url.protocol) && /^replay\d+\.valve\.net$/.test(url.hostname) &&
      !url.username && !url.password && !url.port && !!file && BigInt(file[1]) === BigInt(outcomeId);
  } catch { return false; }
}

export function replayMatchesSaved(parsed: Pick<ParsedMatch, 'map' | 'scoreTeam1' | 'scoreTeam2' | 'players'>,
  saved: { map: string; score_team1: number; score_team2: number; outcome_id?: unknown },
  roster: { steam_id: string; team_group: number | null; kills: number; deaths: number }[], sourceUrl?: string) {
  if (parsed.map !== saved.map || !parsed.players.length || parsed.players.length !== roster.length ||
      new Set(parsed.players.map(player => player.steamId)).size !== roster.length ||
      new Set(roster.map(player => player.steam_id)).size !== roster.length) return false;
  const byPlayer = new Map(roster.map(player => [player.steam_id, player]));
  const reservationVerified = verifiedReplayReservation(sourceUrl, saved.outcome_id);
  return [false, true].some(reversed =>
    parsed.scoreTeam1 === (reversed ? saved.score_team2 : saved.score_team1) &&
    parsed.scoreTeam2 === (reversed ? saved.score_team1 : saved.score_team2) &&
    parsed.players.every(player => {
      const row = byPlayer.get(player.steamId);
      return row && (player.group === 0 || player.group === 1) &&
        row.team_group === (reversed ? 1 - player.group : player.group) &&
        (reservationVerified || (row.kills === player.kills && row.deaths === player.deaths));
    }));
}
