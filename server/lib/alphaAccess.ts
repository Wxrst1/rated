import crypto from 'crypto';

function parseEnvList(raw?: string): string[] {
  if (!raw) return [];
  return raw
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean);
}

function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export type AlphaEnv = Record<string, string | undefined>;

export function getAlphaInviteCodes(env: AlphaEnv = process.env): string[] {
  return parseEnvList(env.ALPHA_INVITE_CODES).map((code) => code.toUpperCase());
}

export function getAlphaAllowSteamIds(env: AlphaEnv = process.env): string[] {
  return parseEnvList(env.ALPHA_ALLOW_STEAM_IDS);
}

export function isInviteGateEnabled(env: AlphaEnv = process.env): boolean {
  return getAlphaInviteCodes(env).length > 0;
}

export function isValidInviteCode(
  code?: string | null,
  env: AlphaEnv = process.env,
): boolean {
  if (!code || typeof code !== 'string') return false;
  const normalized = code.trim().toUpperCase();
  if (!normalized || normalized.length > 64) return false;
  const codes = getAlphaInviteCodes(env);
  return codes.some((allowed) => safeEqual(normalized, allowed));
}

export function isAllowlistedSteamId(
  steamId?: string | null,
  env: AlphaEnv = process.env,
): boolean {
  if (!steamId || typeof steamId !== 'string') return false;
  const normalized = steamId.trim();
  if (!normalized) return false;
  return getAlphaAllowSteamIds(env).includes(normalized);
}

export function isAlphaAuthorized(options: {
  steamId?: string | null;
  inviteCode?: string | null;
  isAlreadyRegistered?: boolean;
  env?: AlphaEnv;
}): boolean {
  const env = options.env ?? process.env;
  if (!isInviteGateEnabled(env)) return true;
  if (options.isAlreadyRegistered) return true;
  if (isAllowlistedSteamId(options.steamId, env)) return true;
  return isValidInviteCode(options.inviteCode, env);
}
