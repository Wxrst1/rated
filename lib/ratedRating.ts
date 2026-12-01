import { createHash } from 'node:crypto';

/**
 * Rated Rating v2:
 * - Uses verified per-round ADR and verified per-round KAST (no hardcoded 50% KAST fallback).
 * - Requires all inputs (rounds > 0, finite non-negative kills/deaths/assists, verified ADR and KAST);
 *   returns null whenever required evidence is missing or partial.
 * - Independent of HLTV / Leetify; represents Rated.gg's transparent v2 formula.
 */
export const RATED_RATING_VERSION = 2;

export interface RatedRatingInput {
  kills: number;
  deaths: number;
  assists: number;
  rounds: number;
  adr: number | null | undefined;
  kast: number | null | undefined;
}

export function calculateRatedRating(input: RatedRatingInput): number | null {
  const { kills, deaths, assists, rounds, adr, kast } = input;
  if (!Number.isFinite(rounds) || rounds <= 0) return null;
  if (!Number.isFinite(kills) || kills < 0) return null;
  if (!Number.isFinite(deaths) || deaths < 0) return null;
  if (!Number.isFinite(assists) || assists < 0) return null;
  if (adr == null || !Number.isFinite(adr) || adr < 0) return null;
  if (kast == null || !Number.isFinite(kast) || kast < 0 || kast > 100) return null;

  const kpr = kills / rounds;
  const dpr = deaths / rounds;
  const apr = assists / rounds;
  const impact = 2.13 * kpr + 0.42 * apr - 0.41;
  const raw =
    0.0073 * kast +
    0.3591 * kpr -
    0.5329 * dpr +
    0.2372 * impact +
    0.0032 * adr +
    0.1587;

  return Math.round(Math.max(0, raw) * 1000) / 1000;
}

/**
 * Deterministic 16-char hash of metric inputs + rating version so AI report caches
 * automatically invalidate after any reprocessing or metric publication.
 */
export function buildMetricsCacheFingerprint(payload: Record<string, unknown>): string {
  const normalized = Object.keys(payload)
    .sort()
    .map((k) => [k, payload[k] ?? null]);
  return createHash('sha256')
    .update(JSON.stringify({ ratingVersion: RATED_RATING_VERSION, data: normalized }))
    .digest('hex')
    .slice(0, 16);
}
