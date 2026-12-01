import { eligibleReviewDuels, REVIEW_POLICY } from './reviewSignals';

export const REFERENCE_MINIMUM = { matches: 50, players: 30, duels: 2000 };
export interface ReferenceMatch { id: string; map: string; evidenceByPlayer: Record<string, unknown> }
export function trainDemoReference(input: ReferenceMatch[], generatedAt = new Date().toISOString()) {
  const players = new Set<string>(), matches = new Set<string>();
  const reaction: number[] = [], preaim: number[] = [];
  const seen = new Set<string>();
  for (const match of input) for (const [player, evidence] of Object.entries(match.evidenceByPlayer || {})) {
    const key = `${match.id}:${player}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const duels = eligibleReviewDuels(evidence);
    if (duels.length < REVIEW_POLICY.minimumDuelsPerMatch) continue;
    players.add(player); matches.add(match.id);
    for (const duel of duels) {
      reaction.push((duel.shotTick - duel.exposureTick) * 1000 / duel.tickRate);
      if (duel.preaimDegrees !== null) preaim.push(duel.preaimDegrees);
    }
  }
  const summarize = (values: number[]) => {
    const sorted = [...values].sort((a, b) => a - b);
    const q = (p: number) => sorted.length ? sorted[Math.floor((sorted.length - 1) * p)] : null;
    return { samples: sorted.length, p10: q(.1), median: q(.5), p90: q(.9) };
  };
  const coverage = { matches: matches.size, players: players.size, duels: reaction.length };
  return {
    version: 1, generatedAt, evidenceVersion: 1, policyVersion: REVIEW_POLICY.version,
    status: coverage.matches >= REFERENCE_MINIMUM.matches && coverage.players >= REFERENCE_MINIMUM.players && coverage.duels >= REFERENCE_MINIMUM.duels ? 'reference-ready' : 'insufficient-evidence',
    coverage, minimum: REFERENCE_MINIMUM, reactionMs: summarize(reaction), preaimDegrees: summarize(preaim),
    calibration: 'unlabelled-experimental', independentlyValidated: false,
    limitations: ['Not a cheat classifier or probability', 'Rank/map/skill differences are not controlled', 'Includes the indexed cohort; not an independent benchmark', 'Geometry and visibility are parser approximations'],
  };
}
