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

const PISTOL_WEAPONS = ['usp_silencer', 'glock', 'hkp2000', 'deagle', 'p250', 'fiveseven', 'tec9', 'elite', 'cz75a', 'revolver'];
const SMG_WEAPONS = ['mac10', 'mp9', 'mp7', 'mp5sd', 'ump45', 'p90', 'bizon'];
const SNIPER_WEAPONS = ['awp', 'ssg08', 'g3sg1', 'scar20'];

function findKnifeKillRound(roundHistory: ParsedMatch['roundHistory'] | undefined): number | null {
  if (!roundHistory || roundHistory.length === 0) return null;
  for (let i = 0; i < roundHistory.length; i++) {
    const kills = roundHistory[i]?.kills;
    if (!kills) continue;
    for (const k of kills) {
      const w = (k.weapon || '').toLowerCase();
      if (w.includes('knife') || w.includes('bayonet')) {
        return i + 1;
      }
    }
  }
  return null;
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
  const scoreDiff = Math.abs(scoreTeam1 - scoreTeam2);
  const base = appUrl.replace(/\/+$/, '');
  const link = `${base}/match/${encodeURIComponent(matchId)}?player=${encodeURIComponent(player.steamId)}&utm_source=steam-bot&utm_campaign=match_report`;
  const seed = stableHash(`${matchId}:${player.steamId}`);

  const topHighlights: string[] = [];
  const funHighlights: string[] = [];

  // Tier 1: Rare, spicy, brag-worthy moments
  if (player.kills5 > 0) {
    topHighlights.push(`ACE ALERT! You deleted the entire enemy team on ${mapLabel}! Relive the hype here: ${link}`);
  }

  const totalClutches =
    (player.clutch1v1 || 0) +
    (player.clutch1v2 || 0) +
    (player.clutch1v3 || 0) +
    (player.clutch1v4 || 0) +
    (player.clutch1v5 || 0);

  const wonClutch = clutches
    ?.filter((c) => c.steamId === player.steamId && c.won)
    .sort((a, b) => Number(b.situation.replace(/\D/g, '')) - Number(a.situation.replace(/\D/g, '')))[0];

  if (totalClutches >= 2) {
    topHighlights.push(`Ice in your veins! You won ${totalClutches} clutch rounds last match: ${link}`);
  } else if (wonClutch) {
    topHighlights.push(`You won a ${wonClutch.situation} in Round ${wonClutch.round}! Relive the hype here: ${link}`);
  } else if (player.clutch1v5 > 0) {
    topHighlights.push(`UNREAL! You clutched a 1v5 last match! Relive the hype here: ${link}`);
  } else if (player.clutch1v4 > 0) {
    topHighlights.push(`Ice in your veins! You won a 1v4 clutch last match! Relive the hype here: ${link}`);
  } else if (player.clutch1v3 > 0) {
    topHighlights.push(`1v3? Too easy. Relive the hype in 2D replay here: ${link}`);
  } else if (player.clutch1v2 > 0) {
    topHighlights.push(`Clutch gene activated! You won a 1v2 last match — relive it here: ${link}`);
  }

  const knifeRound = findKnifeKillRound(roundHistory);
  if (knifeRound != null) {
    topHighlights.push(`Someone got folded by a knife in Round ${knifeRound}! Check the 2D replay crime scene: ${link}`);
  }

  const zeusKills = getWeaponKillCount(player, ['taser']);
  if (zeusKills > 0) {
    topHighlights.push(`ZAP! You actually Zeus'd someone last match — watch it back in 2D: ${link}`);
  }

  const heKills = getWeaponKillCount(player, ['hegrenade']);
  if (heKills > 0) {
    topHighlights.push(`KOBE! You got ${heKills} HE ${heKills === 1 ? 'Kill' : 'Kills'} last match: ${link}`);
  }

  const mollyKills = getWeaponKillCount(player, ['inferno', 'molotov', 'incgrenade']);
  if (mollyKills > 0) {
    topHighlights.push(`HOT HOT HOT! You cooked ${mollyKills} Molly ${mollyKills === 1 ? 'Kill' : 'Kills'} last match: ${link}`);
  }

  if (player.smokeKills >= 2) {
    topHighlights.push(
      `Your gamesense was on point last match! You got ${player.smokeKills} kills through smoke. ${link}`,
    );
  } else if (player.smokeKills === 1) {
    const smokeLines = [
      `Your gamesense was on point last match! You got 1 kill through smoke. ${link}`,
      `Smokes are just a suggestion to you — 1 smoke kill last match! ${link}`,
    ];
    funHighlights.push(smokeLines[seed % smokeLines.length]);
  }

  if (player.wallbangKills >= 2) {
    topHighlights.push(
      `Who needs line of sight? You hit ${player.wallbangKills} Wallbang Kills last match: ${link}`,
    );
  } else if (player.wallbangKills === 1) {
    funHighlights.push(`Paper walls! You got 1 Wallbang Kill last match: ${link}`);
  }

  if (player.kills4 > 0) {
    topHighlights.push(`Almost the ace! You dropped a 4K on ${mapLabel} — relive it in 2D: ${link}`);
  }

  // Tier 2: Funny, personal playstyle callouts & momentum
  if (player.mvps >= 5) {
    funHighlights.push(`Are you the main character?? You just farmed ${player.mvps} MVP stars! ${link}`);
  }

  if (
    typeof player.premierDelta === 'number' &&
    player.premierDelta > 0 &&
    typeof player.premierRatingAfter === 'number' &&
    player.premierRatingAfter > 0
  ) {
    funHighlights.push(
      `Elo printer goes brrr! +${Math.round(player.premierDelta)} up to ${Math.round(player.premierRatingAfter).toLocaleString()} Premier Rating: ${link}`,
    );
  }

  const pistolKills = getWeaponKillCount(player, PISTOL_WEAPONS);
  if (pistolKills >= 5) {
    funHighlights.push(`It's about the operator, not the tool. You had ${pistolKills} Pistol Kills that match! ${link}`);
  }

  const deagleKills = getWeaponKillCount(player, ['deagle']);
  if (deagleKills >= 3) {
    funHighlights.push(`Juan Deag merchant! You dropped ${deagleKills} Desert Eagle kills last match: ${link}`);
  }

  const smgKills = getWeaponKillCount(player, SMG_WEAPONS);
  if (smgKills >= 4) {
    funHighlights.push(`Nobody could pin you down! You had ${smgKills} SMG Kills last match: ${link}`);
  }

  const sniperKills = getWeaponKillCount(player, SNIPER_WEAPONS);
  if (sniperKills >= 5) {
    funHighlights.push(`Point and click adventure! You racked up ${sniperKills} Sniper Kills last match: ${link}`);
  }

  if (player.rating >= 1.3) {
    funHighlights.push(`You were unstoppable! You dropped a ${player.rating.toFixed(2)} Rated Rating on ${mapLabel}: ${link}`);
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
    funHighlights.push(`Staring into the sun! You flashed ${player.enemiesFlashed} enemies last match: ${link}`);
  }

  if (player.firstKills >= 4) {
    funHighlights.push(`First in, first blood! You won ${player.firstKills} Opening Duels last match: ${link}`);
  }

  if (player.adr >= 100) {
    funHighlights.push(`Nobody could get in your way! You had ${Math.round(player.adr)} ADR last match: ${link}`);
  }

  if (player.hsPercent >= 60 && player.kills >= 10) {
    funHighlights.push(`Magnetized to heads! You hit ${Math.round(player.hsPercent)}% headshots on ${mapLabel}: ${link}`);
  }

  if (player.kills3 >= 2) {
    funHighlights.push(`Multi-kill menace! You dropped ${player.kills3} 3Ks on ${mapLabel}: ${link}`);
  }

  if (player.result === 'WIN' && scoreDiff >= 7) {
    funHighlights.push(`Nice win! See how you pulled off the ${score} stomp on ${mapLabel}: ${link}`);
  }

  const pool = topHighlights.length > 0 ? topHighlights : funHighlights;
  if (pool.length > 0) {
    return pool[seed % pool.length];
  }

  // Tier 3: Funny, personality-packed fallbacks (tailored to Loss vs Win/Tie!)
  if (player.result === 'LOSS') {
    const lossLines = [
      `Hey, sometimes your opponent is just having a really good day. ${link}`,
      `gg go next (after you check the 2D replay I made for you :D) ${link}`,
      `My robot brain has not mastered empathy, but I am really good at tracking stats! ${link}`,
      `We don't talk about that ${score} on ${mapLabel}... unless you need receipts to blame your teammates: ${link}`,
      `Don't focus on short-term results, focus on improving! Here's your ${mapLabel} breakdown: ${link}`,
    ];
    return lossLines[seed % lossLines.length];
  }

  const generalLines = [
    `Match page for you, hot off the presses! ${link}`,
    `Special delivery! Your ${mapLabel} (${score}) stats & 2D replay just landed: ${link}`,
    `It's not about the destination, but the stats we tracked along the way: ${link}`,
    `Got some fresh stats for you here (${mapLabel} ${score}): ${link}`,
    `Your ${mapLabel} 2D replay is cooked and ready to watch: ${link}`,
  ];
  return generalLines[seed % generalLines.length];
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
