export type HitGroupKey =
  | 'head'
  | 'chest'
  | 'stomach'
  | 'leftArm'
  | 'rightArm'
  | 'leftLeg'
  | 'rightLeg'
  | 'neck';

const NUMERIC_HITGROUP: Record<number, HitGroupKey> = {
  1: 'head',
  2: 'chest',
  3: 'stomach',
  4: 'leftArm',
  5: 'rightArm',
  6: 'leftLeg',
  7: 'rightLeg',
  8: 'neck',
};

const STRING_HITGROUP: Record<string, HitGroupKey> = {
  head: 'head',
  chest: 'chest',
  stomach: 'stomach',
  left_arm: 'leftArm',
  leftarm: 'leftArm',
  right_arm: 'rightArm',
  rightarm: 'rightArm',
  left_leg: 'leftLeg',
  leftleg: 'leftLeg',
  right_leg: 'rightLeg',
  rightleg: 'rightLeg',
  neck: 'neck',
};

/**
 * Normalize hitgroup from either @laihoe/demoparser2 (strings like "head", "stomach", "generic")
 * or cs2parser (integers 0..8). Generic (0 / "generic") and gear return null — never "head".
 */
export function normalizeHitGroup(raw: unknown): HitGroupKey | null {
  if (raw == null || raw === '') return null;
  if (typeof raw === 'number') {
    return NUMERIC_HITGROUP[raw] ?? null;
  }
  const s = String(raw).trim().toLowerCase();
  if (!s || s === '0' || s === 'generic' || s === 'gear') return null;
  if (/^\d+$/.test(s)) return NUMERIC_HITGROUP[Number(s)] ?? null;
  return STRING_HITGROUP[s] ?? null;
}

/**
 * An assist counts only on an enemy kill where the assister is a distinct teammate of the attacker.
 * Excludes opponent flash assists (flashing a teammate who is then killed by an enemy),
 * self-assists, and assists on team kills or suicides.
 */
export function isValidFriendlyAssist(input: {
  attackerSid?: string | null;
  victimSid?: string | null;
  assisterSid?: string | null;
  attackerTeam: number;
  victimTeam: number;
  assisterTeam: number;
}): boolean {
  const { attackerSid, victimSid, assisterSid, attackerTeam, victimTeam, assisterTeam } = input;
  if (!attackerSid || attackerSid === '0' || !victimSid || victimSid === '0') return false;
  if (!assisterSid || assisterSid === '0') return false;
  if (attackerSid === victimSid || assisterSid === attackerSid || assisterSid === victimSid) return false;
  if ((attackerTeam !== 2 && attackerTeam !== 3) || (victimTeam !== 2 && victimTeam !== 3)) return false;
  if (attackerTeam === victimTeam) return false;
  if (assisterTeam !== attackerTeam) return false;
  return true;
}

/**
 * Compute effective health removed (no overkill) for weapon & utility damage tracking.
 */
export function computeEffectiveDamage(
  previousHealth: number,
  reportedDamage: unknown,
  remainingHealth: unknown,
): { effective: number; nextHealth: number } {
  const prev = Number.isFinite(previousHealth) ? Math.max(0, Math.min(100, Math.round(previousHealth))) : 100;
  const reported = Number.isFinite(Number(reportedDamage)) ? Math.max(0, Math.round(Number(reportedDamage))) : 0;
  const remNum = Number(remainingHealth);
  if (remainingHealth != null && remainingHealth !== '' && Number.isInteger(remNum) && remNum >= 0 && remNum <= 100) {
    if (remNum <= prev) {
      return { effective: prev - remNum, nextHealth: remNum };
    }
    // Health increased unexpectedly (e.g. reconnect respawn): clamp to 100 - remNum or reported
    return { effective: Math.min(reported, Math.max(0, 100 - remNum)), nextHealth: remNum };
  }
  const effective = Math.min(reported, prev);
  return { effective, nextHealth: Math.max(0, prev - effective) };
}
