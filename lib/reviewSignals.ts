/** Experimental review heuristics. These are not calibrated cheat probabilities. */
export const REVIEW_POLICY = {
  version: 1, minimumMatches: 10, minimumDuels: 100, minimumDuelsPerMatch: 5,
  quietPeriodMs: 250, preaimLookbackMs: 80, rapidShotMs: 100, precisePreaimDegrees: 1,
} as const;

export interface ReviewDuel {
  exposureTick: number; shotTick: number; damageTick: number; tickRate: number;
  victim: string; weapon: string; preaimDegrees: number | null;
}
export interface ReviewEvidence {
  version: 1; geometryVerified: boolean; duels: ReviewDuel[];
}
export interface ReviewMatch { id: string; map?: string; reviewEvidence?: unknown }

/** Shared eligibility policy for flags and demo-derived reference models. */
export function eligibleReviewDuels(value: unknown): ReviewDuel[] {
  const evidence = value as Partial<ReviewEvidence> | undefined;
  if (evidence?.version !== 1 || evidence.geometryVerified !== true || !Array.isArray(evidence.duels)) return [];
  const seen = new Set<number>();
  return evidence.duels.filter(duel => {
    if (!duel || ![duel.exposureTick, duel.shotTick, duel.damageTick].every(tick => Number.isSafeInteger(tick) && tick >= 0) ||
      !Number.isFinite(duel.tickRate) || duel.tickRate < 16 || duel.tickRate > 256 ||
      duel.shotTick < duel.exposureTick || duel.damageTick < duel.shotTick ||
      (duel.damageTick - duel.exposureTick) / duel.tickRate >= 1 || !duel.victim || !duel.weapon || seen.has(duel.shotTick) ||
      (duel.preaimDegrees !== null && (!Number.isFinite(duel.preaimDegrees) || duel.preaimDegrees < 0 || duel.preaimDegrees > 180))) return false;
    seen.add(duel.shotTick); return true;
  });
}

/** Do not mix spray-based legacy medians with the new first-duel-shot method. */
export function versionedPreaim(value: unknown, evidence: unknown): number | null {
  const sample = evidence as Partial<ReviewEvidence> | undefined;
  return sample?.version === 1 && sample.geometryVerified === true &&
    typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 180 ? value : null;
}
export interface ReviewFlag {
  code: 'rapid-first-shots' | 'rapid-precise-preaim';
  label: string; explanation: string;
  count: number; sample: number; rate: number; interval: [number, number];
  matches: number;
  examples: { matchId: string; map: string; shotTick: number; reactionMs: number; preaimDegrees: number | null; weapon: string }[];
}

export function wilsonInterval(successes: number, total: number): [number, number] {
  if (!total) return [0, 1];
  const z = 1.96, p = successes / total, denominator = 1 + z * z / total;
  const center = (p + z * z / (2 * total)) / denominator;
  const margin = z * Math.sqrt(p * (1 - p) / total + z * z / (4 * total * total)) / denominator;
  return [Math.max(0, center - margin), Math.min(1, center + margin)];
}

export function evaluateReviewSignals(matches: ReviewMatch[]) {
  const flags: ReviewFlag[] = [];
  const distinctMatches = new Map(matches.map(match => [match.id, match]));
  const eligible: { match: ReviewMatch; duels: ReviewDuel[] }[] = [];
  for (const match of distinctMatches.values()) {
    const duels = eligibleReviewDuels(match.reviewEvidence);
    if (duels.length >= REVIEW_POLICY.minimumDuelsPerMatch) eligible.push({ match, duels });
  }
  const all = eligible.flatMap(({ match, duels }) => duels.map(duel => ({ match, duel, reaction: (duel.shotTick - duel.exposureTick) * 1000 / duel.tickRate })));
  const ready = eligible.length >= REVIEW_POLICY.minimumMatches && all.length >= REVIEW_POLICY.minimumDuels;
  const rapid = all.filter(item => item.reaction < REVIEW_POLICY.rapidShotMs);
  const repeated = (items: typeof all, minimumPerMatch: number) => {
    const counts = new Map<string, number>();
    items.forEach(item => counts.set(item.match.id, (counts.get(item.match.id) ?? 0) + 1));
    return [...counts.values()].filter(count => count >= minimumPerMatch).length;
  };
  const add = (code: ReviewFlag['code'], label: string, explanation: string, items: typeof all, sample: number) => {
    flags.push({ code, label, explanation, count: items.length, sample, rate: items.length / sample,
      interval: wilsonInterval(items.length, sample), matches: new Set(items.map(item => item.match.id)).size,
      examples: items.slice(0, 5).map(({ match, duel, reaction }) => ({ matchId: match.id, map: match.map ?? 'Unknown map', shotTick: duel.shotTick, reactionMs: Math.round(reaction), preaimDegrees: duel.preaimDegrees, weapon: duel.weapon })),
    });
  };
  if (ready && rapid.length >= 30 && repeated(rapid, 3) >= 5 && wilsonInterval(rapid.length, all.length)[0] > .2) {
    add('rapid-first-shots', 'Repeated short onset-to-shot intervals',
      'The frequency of first shots within 100 ms of modelled exposure passes the configured experimental cutoff. Anticipation, sound cues, peeker advantage and replay visibility errors can explain this; inspect the demos.', rapid, all.length);
    const preaimSample = all.filter(item => item.duel.preaimDegrees !== null);
    const combined = rapid.filter(item => item.duel.preaimDegrees !== null && item.duel.preaimDegrees <= REVIEW_POLICY.precisePreaimDegrees);
    if (preaimSample.length >= 50 && combined.length >= 20 && repeated(combined, 2) >= 3 && wilsonInterval(combined.length, preaimSample.length)[0] > .1) {
      add('rapid-precise-preaim', 'Short intervals with precise pre-shot alignment',
        'The timing pattern is accompanied by alignment within 1° about 80 ms before the first shot. This is a correlated supporting signal, not independent proof of cheating.', combined, preaimSample.length);
    }
  }
  return { version: REVIEW_POLICY.version, calibration: 'experimental' as const,
    status: !ready ? 'insufficient-evidence' as const : flags.length ? 'review-needed' as const : 'no-pattern-triggered' as const,
    eligibleMatches: eligible.length, duels: all.length, excludedMatches: distinctMatches.size - eligible.length,
    requiredMatches: REVIEW_POLICY.minimumMatches, requiredDuels: REVIEW_POLICY.minimumDuels,
    flags,
  };
}
export type ReviewReport = ReturnType<typeof evaluateReviewSignals>;
