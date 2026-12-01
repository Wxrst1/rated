/**
 * Pure data-integrity helpers for CS2 player metrics, rank separation, and kill accounting.
 *
 * Core invariants:
 * 1. Premier vs Competitive rank separation: CS2 competitive/wingman rank IDs are 1..18;
 *    Premier CS Ratings are strictly > 100 and only valid on Premier-mode rows.
 * 2. Missing vs genuine zero: null / undefined / NaN / Infinity / '' stay null (never fake 0),
 *    while genuine finite 0 values are preserved where physically valid.
 * 3. Enemy kills only (BRAND.md): team kills, suicides, and world/unknown-team deaths
 *    never count as kills.
 */

export const MIN_VALID_PREMIER_RATING = 101;
export const MAX_COMPETITIVE_RANK_ID = 18;

/** Parse a finite number or return null. Rejects null, undefined, '', NaN, Infinity, booleans. */
export function finiteNumberOrNull(value: unknown): number | null {
  if (value == null || value === '' || typeof value === 'boolean') return null;
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) ? n : null;
}

/** Parse a finite non-negative number (>= 0) or return null. Preserves genuine 0. */
export function finiteNonNegativeOrNull(value: unknown): number | null {
  const n = finiteNumberOrNull(value);
  return n !== null && n >= 0 ? n : null;
}

/** Parse a finite strictly-positive number (> 0) or return null (for TTD, reaction time, etc.). */
export function finitePositiveOrNull(value: unknown): number | null {
  const n = finiteNumberOrNull(value);
  return n !== null && n > 0 ? n : null;
}

/** Parse a bounded percentage in [0, 100] or return null. Preserves genuine 0%. */
export function finitePercentOrNull(value: unknown): number | null {
  const n = finiteNumberOrNull(value);
  return n !== null && n >= 0 && n <= 100 ? n : null;
}

/**
 * Validate a Premier CS Rating (> 100 safe integer).
 * Rejects competitive/wingman rank IDs (1..18), 0, negatives, NaN, and Infinity.
 */
export function validPremierRatingOrNull(value: unknown): number | null {
  if (value == null || value === '' || typeof value === 'boolean') return null;
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isSafeInteger(n) && n >= MIN_VALID_PREMIER_RATING ? n : null;
}

/**
 * Validate a Competitive/Wingman rank ID (integer 1..18).
 */
export function validCompetitiveRankOrNull(value: unknown): number | null {
  if (value == null || value === '' || typeof value === 'boolean') return null;
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isSafeInteger(n) && n >= 1 && n <= MAX_COMPETITIVE_RANK_ID ? n : null;
}

/**
 * Resolve a Premier rating only when the match mode is explicitly 'premier'
 * AND the rating is a valid Premier CS Rating (> 100).
 */
export function modeSafePremierRating(mode: string | null | undefined, value: unknown): number | null {
  if (String(mode || '').trim().toLowerCase() !== 'premier') return null;
  return validPremierRatingOrNull(value);
}

/**
 * Return the first valid finite non-negative value from candidates, preserving genuine 0.
 * Returns null if all candidates are missing/invalid.
 */
export function firstFiniteNonNegative(...values: unknown[]): number | null {
  for (const v of values) {
    const n = finiteNonNegativeOrNull(v);
    if (n !== null) return n;
  }
  return null;
}

/**
 * Return the first valid finite strictly-positive value from candidates, or null.
 */
export function firstFinitePositive(...values: unknown[]): number | null {
  for (const v of values) {
    const n = finitePositiveOrNull(v);
    if (n !== null) return n;
  }
  return null;
}

/**
 * Safe ratio (numerator / denominator) returning null when denominator <= 0 or inputs non-finite.
 * Never returns NaN or Infinity.
 */
export function safeRatio(numerator: unknown, denominator: unknown): number | null {
  const num = finiteNumberOrNull(numerator);
  const den = finiteNumberOrNull(denominator);
  if (num === null || den === null || den <= 0) return null;
  const result = num / den;
  return Number.isFinite(result) ? result : null;
}

/**
 * BRAND.md kill definition:
 * kills = enemy kills only. Team kills, suicides, and world/unknown-side deaths
 * NEVER count as kills.
 */
export function isEnemyKill(input: {
  attackerSid?: string | null;
  victimSid?: string | null;
  attackerTeam?: number | null;
  victimTeam?: number | null;
}): boolean {
  const { attackerSid, victimSid, attackerTeam, victimTeam } = input;
  if (!attackerSid || attackerSid === '0' || !victimSid || victimSid === '0') return false;
  if (attackerSid === victimSid) return false;
  if ((attackerTeam !== 2 && attackerTeam !== 3) || (victimTeam !== 2 && victimTeam !== 3)) return false;
  return attackerTeam !== victimTeam;
}

/**
 * Parse a timestamp (ISO string or Date) into Unix seconds, or return 0 if invalid.
 * Never returns NaN.
 */
export function safeUnixSeconds(value: unknown): number {
  if (value == null || value === '') return 0;
  const ms = value instanceof Date ? value.getTime() : Date.parse(String(value));
  return Number.isFinite(ms) ? ms / 1000 : 0;
}
