import { modeSafePremierRating } from './playerMetrics';

export function resolveMatchTeam(
  player: { teamGroup?: number | null; result?: string | null },
  score1: number | null,
  score2: number | null,
): 0 | 1 | null {
  if (player.teamGroup === 0 || player.teamGroup === 1) return player.teamGroup;
  if (score1 == null || score2 == null || score1 === score2) return null;
  if (player.result !== 'WIN' && player.result !== 'LOSS') return null;
  return (score1 > score2) === (player.result === 'WIN') ? 0 : 1;
}

export function matchPremierRating(mode: string | null | undefined, value: unknown): number | null {
  return modeSafePremierRating(mode, value);
}
