import type { ParsedMatch, ParsedPlayerStats } from './demoParser';
import { renderMatchOgPng } from './ogCardRenderer';

const notifiedMatches = new Set<string>();

export interface PlayerNotificationPreference {
  steamId: string;
  discordWebhookUrl?: string | null;
  steamDmEnabled?: boolean | null;
}

function formatMapLabel(raw?: string | null): string {
  if (!raw) return 'CS2';
  const clean = raw.replace(/^(de_|cs_|ar_)/i, '');
  if (clean.toLowerCase() === 'dust2') return 'Dust II';
  return clean.charAt(0).toUpperCase() + clean.slice(1);
}

export function isValidDiscordWebhook(url?: string | null): boolean {
  if (!url) return false;
  return /^https:\/\/(?:(?:ptb|canary)\.)?(?:discord|discordapp)\.com\/api(?:\/v\d+)?\/webhooks\/\d+\/[A-Za-z0-9_.-]+\/?(?:\?thread_id=\d+)?$/.test(url.trim());
}

function getWeaponKillCount(player: ParsedPlayerStats, names: string[]): number {
  const ws = player.weaponStats;
  if (!ws) return 0;
  let total = 0;
  for (const [k, v] of Object.entries(ws)) {
    const clean = k.toLowerCase().replace(/^weapon_/, '');
    if (names.includes(clean) && typeof v?.kills === 'number' && Number.isFinite(v.kills)) {
      total += v.kills;
    }
  }
  return total;
}

function getBestTeamWinStreak(
  rounds: ParsedMatch['roundHistory'] | undefined,
  teamGroup?: number,
): number {
  if (!rounds || rounds.length === 0 || typeof teamGroup !== 'number') return 0;
  let best = 0;
  let cur = 0;
  for (const r of rounds) {
    if (r.winnerGroup === teamGroup) {
      cur += 1;
      if (cur > best) best = cur;
    } else {
      cur = 0;
    }
  }
  return best;
}

function stableHash(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

export function buildSteamMatchDm(params: {
  matchId: string;
  map: string;
  scoreTeam1: number;
  scoreTeam2: number;
  player: ParsedPlayerStats;
  roundHistory?: ParsedMatch['roundHistory'];
  clutches?: ParsedMatch['clutches'];
  appUrl: string;
}): string {
  const { matchId, map, scoreTeam1, scoreTeam2, player, roundHistory, clutches, appUrl } = params;
  const mapLabel = formatMapLabel(map);
  const score = `${scoreTeam1}-${scoreTeam2}`;
  const base = appUrl.replace(/\/+$/, '');
  const link = `${base}/match/${encodeURIComponent(matchId)}?player=${encodeURIComponent(player.steamId)}&utm_source=steam-bot&utm_campaign=match_report`;

  const topHighlights: string[] = [];
  const funHighlights: string[] = [];

  // Tier 1: Rare / hype moments
  if (player.kills5 > 0) {
    topHighlights.push(`ACE! You wiped the entire team on ${mapLabel}! Relive the hype here: ${link}`);
  }
  const wonClutch = clutches
    ?.filter((c) => c.steamId === player.steamId && c.won)
    .sort((a, b) => Number(b.situation.replace(/\D/g, '')) - Number(a.situation.replace(/\D/g, '')))[0];
  if (wonClutch) {
    topHighlights.push(
      `You won a ${wonClutch.situation} in Round ${wonClutch.round}! Relive the hype here: ${link}`,
    );
  } else if (player.clutch1v5 > 0) {
    topHighlights.push(`UNREAL! You won a 1v5 clutch last match! Relive the hype here: ${link}`);
  } else if (player.clutch1v4 > 0) {
    topHighlights.push(`Ice in your veins! You won a 1v4 clutch last match! Relive the hype here: ${link}`);
  } else if (player.clutch1v3 > 0) {
    topHighlights.push(`Clutch gene! You won a 1v3 last match! Relive the hype here: ${link}`);
  } else if (player.clutch1v2 > 0) {
    topHighlights.push(`You won a 1v2 last match! Relive the hype here: ${link}`);
  } else if (player.clutch1v1 > 0) {
    topHighlights.push(`Cool under pressure! You won a 1v1 clutch last match: ${link}`);
  }

  const heKills = getWeaponKillCount(player, ['hegrenade']);
  if (heKills > 0) {
    topHighlights.push(`KOBE! You got ${heKills} HE ${heKills === 1 ? 'Kill' : 'Kills'} last match: ${link}`);
  }
  const mollyKills = getWeaponKillCount(player, ['inferno', 'molotov', 'incgrenade']);
  if (mollyKills > 0) {
    topHighlights.push(`HOT HOT HOT! You got ${mollyKills} Molly ${mollyKills === 1 ? 'Kill' : 'Kills'} last match: ${link}`);
  }
  if (player.smokeKills > 0) {
    topHighlights.push(
      `Your gamesense was on point last match! You got ${player.smokeKills} ${player.smokeKills === 1 ? 'kill' : 'kills'} through smoke. ${link}`,
    );
  }
  if (player.wallbangKills > 0) {
    topHighlights.push(
      `Walls couldn't stop you! You got ${player.wallbangKills} Wallbang ${player.wallbangKills === 1 ? 'Kill' : 'Kills'} last match: ${link}`,
    );
  }
  if (player.kills4 > 0) {
    topHighlights.push(`Quad kill! You dropped a 4K on ${mapLabel}! Relive the hype here: ${link}`);
  }

  // Tier 2: Strong match stats & team moments
  if (player.rating >= 1.3) {
    funHighlights.push(
      `You were unstoppable! You had a ${player.rating.toFixed(2)} Rated Rating match on ${mapLabel}: ${link}`,
    );
  }
  const winStreak = getBestTeamWinStreak(roundHistory, player.group);
  if (winStreak >= 5) {
    funHighlights.push(`You were on a roll! Your team won ${winStreak} Rounds in a row: ${link}`);
  }
  if (player.assists >= 7) {
    funHighlights.push(`You helped out your teammates a lot that match, with ${player.assists} Assists! ${link}`);
  }
  if (player.tradeDeaths >= 3) {
    funHighlights.push(
      `Your teammates had your back! You had ${player.tradeDeaths} Traded ${player.tradeDeaths === 1 ? 'Death' : 'Deaths'} that match: ${link}`,
    );
  }
  if (player.utilityDamage >= 120) {
    funHighlights.push(`Utility diff! You dealt ${Math.round(player.utilityDamage)} Utility Damage that match, nice work! ${link}`);
  }
  if (player.enemiesFlashed >= 10) {
    funHighlights.push(`Blind 'em all! You flashed ${player.enemiesFlashed} enemies last match: ${link}`);
  }
  if (player.firstKills >= 4) {
    funHighlights.push(`Entry machine! You won ${player.firstKills} Opening Duels last match: ${link}`);
  }
  if (player.adr >= 100) {
    funHighlights.push(`Heavy hitter! You averaged ${Math.round(player.adr)} ADR on ${mapLabel}: ${link}`);
  }
  if (player.hsPercent >= 60 && player.kills >= 10) {
    funHighlights.push(`All headshots! You finished with ${Math.round(player.hsPercent)}% HS on ${mapLabel}: ${link}`);
  }
  if (player.kills3 >= 2) {
    funHighlights.push(`Multi-kill menace! You dropped ${player.kills3} 3Ks on ${mapLabel}: ${link}`);
  }

  const pool = topHighlights.length > 0 ? topHighlights : funHighlights;
  if (pool.length > 0) {
    const idx = stableHash(`${matchId}:${player.steamId}`) % pool.length;
    return pool[idx];
  }

  const rtg = player.rating > 0 ? ` (${player.rating.toFixed(2)} Rating)` : '';
  return `Match page for you, hot off the presses! ${mapLabel} ${score} · ${player.result}${rtg}: ${link}`;
}

export const DISCORD_EMBED_COLORS = {
  WIN: 0x14b8a6, // Teal
  LOSS: 0xef4444, // Red
  TIE: 0x64748b, // Neutral slate
} as const;

export type DiscordMatchResult = keyof typeof DISCORD_EMBED_COLORS;

function isFinitePositive(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0;
}

function isFiniteNonNegative(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

function formatHighlightTag(player: ParsedPlayerStats): string {
  if (isFinitePositive(player.kills5)) return ' 🔥 ACE';
  const bigClutches =
    (isFiniteNonNegative(player.clutch1v3) ? player.clutch1v3 : 0) +
    (isFiniteNonNegative(player.clutch1v4) ? player.clutch1v4 : 0) +
    (isFiniteNonNegative(player.clutch1v5) ? player.clutch1v5 : 0);
  if (bigClutches > 0) return ' 🏆 CLUTCH';
  return '';
}

function formatPlayerMetricLine(player: ParsedPlayerStats): string {
  const parts: string[] = [];

  if (isFiniteNonNegative(player.kills) && isFiniteNonNegative(player.deaths)) {
    const kda = isFiniteNonNegative(player.assists)
      ? `${player.kills}/${player.deaths}/${player.assists}`
      : `${player.kills}/${player.deaths}`;
    parts.push(`\`${kda}\``);
  }
  if (isFinitePositive(player.adr)) {
    parts.push(`${Math.round(player.adr)} ADR`);
  }
  if (isFinitePositive(player.hsPercent)) {
    parts.push(`${Math.round(player.hsPercent)}% HS`);
  }
  if (isFinitePositive(player.rating)) {
    parts.push(`**${player.rating.toFixed(2)}** Rating`);
  }

  return parts.join(' · ');
}

function resolveCardResult(
  parsed: ParsedMatch,
  tracked: ParsedPlayerStats[]
): DiscordMatchResult | null {
  if (tracked.length > 0) {
    const results = new Set(
      tracked
        .map((p) => p.result)
        .filter((r): r is DiscordMatchResult => r === 'WIN' || r === 'LOSS' || r === 'TIE')
    );
    if (results.size === 1) {
      return [...results][0];
    }
    return null;
  }
  if (parsed.scoreTeam1 === parsed.scoreTeam2) {
    return 'TIE';
  }
  return null;
}

function formatSquadSummary(
  players: ParsedPlayerStats[],
  tracked: ParsedPlayerStats[],
  registeredSteamIds: Set<string>
): string {
  const lobbyCount = players.length;
  if (tracked.length === 0) {
    return `${lobbyCount} ${lobbyCount === 1 ? 'player' : 'players'} in lobby`;
  }

  const trackedTeams = new Set(
    tracked
      .map((p) => p.teamNumber)
      .filter((t): t is number => typeof t === 'number' && Number.isFinite(t))
  );

  if (trackedTeams.size === 1) {
    const teamNumber = [...trackedTeams][0];
    const teammates = players.filter(
      (p) => p.teamNumber === teamNumber && !registeredSteamIds.has(p.steamId)
    );
    const trackedLabel = `${tracked.length} Rated`;
    if (teammates.length > 0) {
      return `${trackedLabel} · ${teammates.length} ${teammates.length === 1 ? 'teammate' : 'teammates'} (${lobbyCount} in lobby)`;
    }
    return `${trackedLabel} · ${lobbyCount} in lobby`;
  }

  return `${tracked.length} Rated · ${lobbyCount} in lobby`;
}

export function buildDiscordMatchEmbed(params: {
  matchId: string;
  parsed: ParsedMatch;
  registeredSteamIds: Set<string>;
  appUrl: string;
}) {
  const { matchId, parsed, registeredSteamIds, appUrl } = params;
  const mapLabel = formatMapLabel(parsed.map);
  const modeLabel = (parsed.gameMode || 'Premier').toUpperCase();
  const base = appUrl.replace(/\/+$/, '');
  const matchUrl = `${base}/match/${encodeURIComponent(matchId)}`;
  const replayUrl = `${matchUrl}#replay`;

  const hasRatings = parsed.players.some((p) => isFinitePositive(p.rating));
  const sorted = [...parsed.players].sort((a, b) => {
    if (hasRatings) {
      const ratingDiff = (isFinitePositive(b.rating) ? b.rating : -1) - (isFinitePositive(a.rating) ? a.rating : -1);
      if (ratingDiff !== 0) return ratingDiff;
    }
    const killDiff = (isFiniteNonNegative(b.kills) ? b.kills : -1) - (isFiniteNonNegative(a.kills) ? a.kills : -1);
    if (killDiff !== 0) return killDiff;
    return (isFinitePositive(b.adr) ? b.adr : -1) - (isFinitePositive(a.adr) ? a.adr : -1);
  });

  const mvp = sorted[0];
  const tracked = sorted.filter((p) => registeredSteamIds.has(p.steamId));
  const spotlight = (tracked.length > 0 ? tracked : sorted.slice(0, 3)).slice(0, 5);

  const cardResult = resolveCardResult(parsed, tracked);
  const color = cardResult ? DISCORD_EMBED_COLORS[cardResult] : DISCORD_EMBED_COLORS.TIE;

  const playerLines = spotlight.map((p) => {
    const metrics = formatPlayerMetricLine(p);
    const tag = formatHighlightTag(p);
    const resultTag = p.result ? ` (${p.result})` : '';
    return metrics
      ? `• **${p.name}**${resultTag} — ${metrics}${tag}`
      : `• **${p.name}**${resultTag}${tag}`;
  });

  const leadNames = spotlight.slice(0, 3).map((p) => `**${p.name}**`).join(', ');
  const leadHighlights = spotlight.map(formatHighlightTag).find(Boolean) || '';
  const description =
    spotlight.length > 0
      ? `${cardResult ? `**${cardResult}** · ` : ''}Verified CS2 match card for ${leadNames}${leadHighlights}`
      : 'Verified CS2 match telemetry ready to inspect.';

  const fields: Array<{ name: string; value: string; inline: boolean }> = [
    {
      name: 'Score & Map',
      value: `**${mapLabel}** · \`${parsed.scoreTeam1}–${parsed.scoreTeam2}\`${cardResult ? ` · **${cardResult}**` : ''} (${modeLabel})`,
      inline: true,
    },
  ];

  if (parsed.players.length > 0) {
    fields.push({
      name: 'Squad',
      value: formatSquadSummary(parsed.players, tracked, registeredSteamIds),
      inline: true,
    });
  }

  if (mvp) {
    const mvpMetrics = formatPlayerMetricLine(mvp);
    fields.push({
      name: hasRatings ? '★ Match MVP' : '★ Top Fragger',
      value: mvpMetrics ? `**${mvp.name}** — ${mvpMetrics}` : `**${mvp.name}**`,
      inline: true,
    });
  }

  if (playerLines.length > 0) {
    fields.push({
      name: playerLines.length === 1 ? 'Player Line' : 'Player Lines',
      value: playerLines.join('\n'),
      inline: true,
    });
  }

  fields.push({
    name: 'Match & 2D Replay',
    value: `[Match Page](${matchUrl}) · [2D Replay](${replayUrl})`,
    inline: true,
  });

  const timestamp =
    parsed.playedAt instanceof Date && !Number.isNaN(parsed.playedAt.getTime())
      ? parsed.playedAt.toISOString()
      : new Date().toISOString();

  return {
    author: {
      name: 'Rated · Verified Match',
      url: matchUrl,
    },
    title: `${mapLabel} · ${parsed.scoreTeam1}–${parsed.scoreTeam2} (${modeLabel})`,
    url: matchUrl,
    color,
    description,
    fields,
    footer: { text: 'Played in this lobby? Claim your verified CS2 telemetry on Rated.' },
    timestamp,
  };
}

export async function notifyMatchAnalyzed(params: {
  dbMatchId: string;
  parsed: ParsedMatch;
  registeredSteamIds?: Set<string>;
  playerPreferences?: PlayerNotificationPreference[];
  appUrl?: string;
  webhookUrl?: string;
  attachPng?: boolean;
  enableSteamDm?: boolean;
  sendSteamDm?: (steamId: string, message: string) => boolean;
  fetchImpl?: typeof fetch;
}): Promise<{ discordSent: boolean; discordWebhooksSent: number; steamDmsSent: number }> {
  const {
    dbMatchId,
    parsed,
    playerPreferences,
    appUrl = process.env.APP_URL || 'http://localhost:3000',
    webhookUrl,
    attachPng = true,
    enableSteamDm = process.env.ENABLE_STEAM_MATCH_DM !== 'false',
    sendSteamDm,
    fetchImpl = fetch,
  } = params;

  if (!dbMatchId || notifiedMatches.has(dbMatchId)) {
    return { discordSent: false, discordWebhooksSent: 0, steamDmsSent: 0 };
  }
  notifiedMatches.add(dbMatchId);
  if (notifiedMatches.size > 500) {
    const first = notifiedMatches.values().next().value;
    if (first) notifiedMatches.delete(first);
  }

  // Build effective preferences map from playerPreferences or legacy registeredSteamIds
  const prefsBySteamId = new Map<string, PlayerNotificationPreference>();
  if (playerPreferences && playerPreferences.length > 0) {
    for (const pref of playerPreferences) {
      if (pref.steamId) prefsBySteamId.set(pref.steamId, pref);
    }
  } else if (params.registeredSteamIds) {
    for (const sid of params.registeredSteamIds) {
      prefsBySteamId.set(sid, { steamId: sid, steamDmEnabled: true });
    }
  }

  // Group per-player Discord webhooks by URL so shared squad channels receive 1 embed, not duplicates
  const webhookTargets = new Map<string, Set<string>>();
  for (const player of parsed.players) {
    const pref = prefsBySteamId.get(player.steamId);
    const url = pref?.discordWebhookUrl?.trim();
    if (url && isValidDiscordWebhook(url)) {
      if (!webhookTargets.has(url)) webhookTargets.set(url, new Set());
      webhookTargets.get(url)!.add(player.steamId);
    }
  }
  // Optional explicit override webhook (e.g. if caller explicitly passes one)
  if (webhookUrl && isValidDiscordWebhook(webhookUrl)) {
    const clean = webhookUrl.trim();
    if (!webhookTargets.has(clean)) {
      webhookTargets.set(clean, new Set(prefsBySteamId.keys()));
    }
  }

  let discordWebhooksSent = 0;
  for (const [targetUrl, targetSteamIds] of webhookTargets.entries()) {
    try {
      const embed = buildDiscordMatchEmbed({
        matchId: dbMatchId,
        parsed,
        registeredSteamIds: targetSteamIds,
        appUrl,
      });

      let pngBuffer: Buffer | null = null;
      if (attachPng && fetchImpl === fetch) {
        try {
          const trackedForCard = parsed.players.filter((p) => targetSteamIds.has(p.steamId));
          const cardRes = resolveCardResult(parsed, trackedForCard);
          const rankedPlayers = [...parsed.players]
            .sort((a, b) => (b.rating || -1) - (a.rating || -1) || b.kills - a.kills)
            .slice(0, 5)
            .map((p) => ({
              name: p.name,
              kills: p.kills,
              deaths: p.deaths,
              adr: p.adr > 0 ? p.adr : null,
              rating: p.rating > 0 ? p.rating : null,
              result: p.result,
            }));
          pngBuffer = renderMatchOgPng({
            map: parsed.map,
            gameMode: parsed.gameMode,
            scoreTeam1: parsed.scoreTeam1,
            scoreTeam2: parsed.scoreTeam2,
            result: cardRes,
            players: rankedPlayers,
          });
        } catch {
          pngBuffer = null;
        }
      }

      let resp: Response;
      if (pngBuffer) {
        const form = new FormData();
        const embedWithImg = {
          ...embed,
          image: { url: 'attachment://rated-match-card.png' },
        };
        form.append('payload_json', JSON.stringify({ embeds: [embedWithImg] }));
        form.append('files[0]', new Blob([new Uint8Array(pngBuffer)], { type: 'image/png' }), 'rated-match-card.png');
        resp = await fetchImpl(targetUrl, {
          method: 'POST',
          headers: { 'User-Agent': 'Rated/1.0' },
          body: form,
          signal: AbortSignal.timeout(10000),
        });
      } else {
        resp = await fetchImpl(targetUrl, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'User-Agent': 'Rated/1.0',
          },
          body: JSON.stringify({ embeds: [embed] }),
          signal: AbortSignal.timeout(8000),
        });
      }
      if (resp.ok) {
        discordWebhooksSent++;
      } else {
        console.warn(`[Notify] Discord match webhook returned HTTP ${resp.status}`);
      }
    } catch (err: any) {
      console.warn('[Notify] Discord match webhook failed:', err?.message || err);
    }
  }

  let steamDmsSent = 0;
  if (enableSteamDm && sendSteamDm) {
    for (const player of parsed.players) {
      const pref = prefsBySteamId.get(player.steamId);
      if (!pref) continue;
      if (pref.steamDmEnabled === false) continue;
      try {
        const msg = buildSteamMatchDm({
          matchId: dbMatchId,
          map: parsed.map,
          scoreTeam1: parsed.scoreTeam1,
          scoreTeam2: parsed.scoreTeam2,
          player,
          roundHistory: parsed.roundHistory,
          clutches: parsed.clutches,
          appUrl,
        });
        if (sendSteamDm(player.steamId, msg)) {
          steamDmsSent++;
        }
      } catch (err: any) {
        console.warn(`[Notify] Steam DM failed for ${player.steamId}:`, err?.message || err);
      }
    }
  }

  return {
    discordSent: discordWebhooksSent > 0,
    discordWebhooksSent,
    steamDmsSent,
  };
}

export function resetNotifiedMatchesForTests() {
  notifiedMatches.clear();
}
