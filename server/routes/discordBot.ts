import crypto from 'node:crypto';
import express, { type Express } from 'express';
import type { ServerDependencies } from '../types';
import { isValidSteamId64, sanitizePostgrestFilterValue } from '../middleware';
import { fetchEncounterBans } from '../profile/encounters';
import { validPremierRatingOrNull } from '../../lib/playerMetrics';

const DISCORD_INTERACTION_PING = 1;
const DISCORD_INTERACTION_APP_COMMAND = 2;
const DISCORD_RESPONSE_PONG = 1;
const DISCORD_RESPONSE_CHANNEL_MESSAGE = 4;
const DISCORD_RESPONSE_DEFERRED = 5;

async function sendDeferredFollowup(applicationId: string, token: string, payload: { content?: string; embeds?: any[] }) {
  const url = `https://discord.com/api/v10/webhooks/${encodeURIComponent(applicationId)}/${encodeURIComponent(token)}/messages/@original`;
  const resp = await fetch(url, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', 'User-Agent': 'Rated/1.0' },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(10000),
  });
  if (!resp.ok) {
    const errText = await resp.text().catch(() => '');
    console.warn(`[DiscordBot] Follow-up PATCH failed (${resp.status}):`, errText);
  }
}

const ACTIVE_DUTY_S5 = [
  'de_mirage',
  'de_inferno',
  'de_dust2',
  'de_nuke',
  'de_ancient',
  'de_anubis',
  'de_overpass',
  'de_train',
  'de_cache',
];

export function verifyDiscordEd25519Signature(params: {
  publicKeyHex: string;
  signatureHex: string;
  timestamp: string;
  rawBody: Buffer;
}): boolean {
  try {
    const pubBytes = Buffer.from(params.publicKeyHex.trim(), 'hex');
    const sigBytes = Buffer.from(params.signatureHex.trim(), 'hex');
    if (pubBytes.length !== 32 || sigBytes.length !== 64) return false;
    // Wrap raw 32-byte Ed25519 key in standard SubjectPublicKeyInfo ASN.1 DER prefix
    const spkiPrefix = Buffer.from('302a300506032b6570032100', 'hex');
    const publicKey = crypto.createPublicKey({
      key: Buffer.concat([spkiPrefix, pubBytes]),
      format: 'der',
      type: 'spki',
    });
    const message = Buffer.concat([Buffer.from(params.timestamp, 'utf8'), params.rawBody]);
    return crypto.verify(null, message, publicKey, sigBytes);
  } catch {
    return false;
  }
}

function formatMapTitle(raw: string): string {
  const clean = raw.replace(/^(de_|cs_)/i, '');
  if (clean.toLowerCase() === 'dust2') return 'Dust II';
  return clean.charAt(0).toUpperCase() + clean.slice(1);
}

export function registerDiscordBot(
  app: Express,
  { supabase, getSteamPlayer, resolveVanityName }: Pick<ServerDependencies, 'supabase' | 'getSteamPlayer' | 'resolveVanityName'>
) {
  app.post('/discord/interactions', express.raw({ type: 'application/json', limit: '256kb' }), async (req, res) => {
    const publicKey = process.env.DISCORD_PUBLIC_KEY?.trim();
    if (!publicKey) {
      return res.status(503).json({ error: 'Discord Bot interactions are not configured (missing DISCORD_PUBLIC_KEY).' });
    }

    const signature = String(req.get('X-Signature-Ed25519') || '');
    const timestamp = String(req.get('X-Signature-Timestamp') || '');
    const rawBody = Buffer.isBuffer(req.body) ? req.body : Buffer.from(String(req.body || ''), 'utf8');

    if (!signature || !timestamp || !verifyDiscordEd25519Signature({ publicKeyHex: publicKey, signatureHex: signature, timestamp, rawBody })) {
      console.warn('[DiscordBot] Rejected request: invalid Ed25519 signature');
      return res.status(401).send('Invalid request signature');
    }

    let interaction: any;
    try {
      interaction = JSON.parse(rawBody.toString('utf8'));
    } catch {
      return res.status(400).json({ error: 'Invalid JSON payload' });
    }

    console.log(`[DiscordBot] Verified interaction type=${interaction?.type} cmd=${interaction?.data?.name ?? '-'}`);

    if (interaction?.type === DISCORD_INTERACTION_PING) {
      return res.json({ type: DISCORD_RESPONSE_PONG });
    }

    if (interaction?.type !== DISCORD_INTERACTION_APP_COMMAND) {
      return res.json({
        type: DISCORD_RESPONSE_CHANNEL_MESSAGE,
        data: { content: 'Unsupported interaction type.' },
      });
    }

    const appUrl = (process.env.APP_URL || 'http://localhost:3000').replace(/\/+$/, '');
    const options: any[] = Array.isArray(interaction?.data?.options) ? interaction.data.options : [];
    const sub = options[0];
    const subName = String(sub?.name || '').toLowerCase();
    const subOpts: any[] = Array.isArray(sub?.options) ? sub.options : [];
    const queryVal = String(subOpts[0]?.value || '').trim();

    if (!queryVal) {
      return res.json({
        type: DISCORD_RESPONSE_CHANNEL_MESSAGE,
        data: { content: 'Please provide a Steam link, SteamID64, FACEIT room URL, or player name.' },
      });
    }

    const appId = String(interaction?.application_id || process.env.DISCORD_APPLICATION_ID || '').trim();
    const interactionToken = String(interaction?.token || '').trim();
    if (!appId || !interactionToken) {
      return res.json({
        type: DISCORD_RESPONSE_CHANNEL_MESSAGE,
        data: { content: 'Missing Discord interaction metadata.' },
      });
    }

    // Acknowledge immediately (<50ms) with DEFERRED response so Discord never hits its 3-second timeout!
    res.json({ type: DISCORD_RESPONSE_DEFERRED });

    void (async () => {
    try {
      // /rated lookup <player>
      if (subName === 'lookup') {
        const profileMatch = /steamcommunity\.com\/profiles\/(7656119\d{10})/i.exec(queryVal);
        const vanityMatch = /steamcommunity\.com\/id\/([a-zA-Z0-9_-]{2,64})/i.exec(queryVal);
        let steamId: string | null = profileMatch?.[1] || (isValidSteamId64(queryVal) ? queryVal : null);

        if (!steamId && vanityMatch?.[1]) {
          steamId = await resolveVanityName(vanityMatch[1]).catch(() => null);
        }
        if (!steamId) {
          const resolved = await getSteamPlayer(queryVal).catch(() => null);
          steamId = resolved?.steamId || null;
        }
        if (!steamId) {
          const safe = sanitizePostgrestFilterValue(queryVal);
          if (safe.length >= 2) {
            const { data: pHit } = await supabase
              .from('players')
              .select('steam_id')
              .ilike('name', `%${safe}%`)
              .limit(1)
              .maybeSingle();
            if (pHit?.steam_id && isValidSteamId64(String(pHit.steam_id))) {
              steamId = String(pHit.steam_id);
            }
          }
        }

        if (!steamId || !isValidSteamId64(steamId)) {
          await sendDeferredFollowup(appId, interactionToken, {
            content: `Could not resolve **${queryVal}** to a Steam profile. Try pasting a Steam profile link or SteamID64.`,
          });
          return;
        }

        const [steamInfo, pRes, statsRes, banMap] = await Promise.all([
          getSteamPlayer(steamId).catch(() => null),
          supabase
            .from('players')
            .select('steam_id, name, current_premier_rating, faceit_elo, is_registered')
            .eq('steam_id', steamId)
            .maybeSingle(),
          supabase
            .from('player_match_stats')
            .select('kills, deaths, adr, rating, result, premier_rating_after')
            .eq('steam_id', steamId)
            .order('id', { ascending: false })
            .limit(100),
          fetchEncounterBans([steamId]).catch(() => new Map()),
        ]);

        const rows = Array.isArray(statsRes.data) ? statsRes.data : [];
        let kills = 0, deaths = 0, adrSum = 0, adrCount = 0, rtgSum = 0, rtgCount = 0, wins = 0, decided = 0;
        let latestMatchPremier: number | null = null;
        for (const r of rows) {
          if (latestMatchPremier === null) {
            const pAfter = validPremierRatingOrNull((r as any).premier_rating_after);
            if (pAfter !== null) latestMatchPremier = pAfter;
          }
          if (typeof r.kills === 'number') kills += r.kills;
          if (typeof r.deaths === 'number') deaths += r.deaths;
          if (typeof r.adr === 'number' && r.adr > 0) { adrSum += r.adr; adrCount++; }
          if (typeof r.rating === 'number' && r.rating > 0) { rtgSum += r.rating; rtgCount++; }
          const resU = String(r.result || '').toUpperCase();
          if (resU === 'WIN' || resU === 'W') { wins++; decided++; }
          else if (resU === 'LOSS' || resU === 'L') { decided++; }
        }

        const premier =
          validPremierRatingOrNull((steamInfo as any)?.premierRating) ??
          validPremierRatingOrNull(pRes.data?.current_premier_rating) ??
          latestMatchPremier;
        const faceitEloRaw = Number((steamInfo as any)?.faceit?.elo || pRes.data?.faceit_elo || 0);
        const faceitElo = Number.isFinite(faceitEloRaw) && faceitEloRaw > 0 ? Math.round(faceitEloRaw) : null;
        const faceitLevel = Number((steamInfo as any)?.faceit?.level || 0) || null;
        const displayName = String(steamInfo?.name || pRes.data?.name || steamId);
        const bans = banMap.get(steamId);
        const banLabel = bans?.vacBanned
          ? `VAC Ban (${bans.daysSinceLastBan}d ago)`
          : bans?.gameBans
            ? `${bans.gameBans} Game Ban`
            : 'No Steam bans';

        const profileUrl = `${appUrl}/player/${encodeURIComponent(steamId)}`;
        const ogImageUrl = `${appUrl}/api/og/player/${encodeURIComponent(steamId)}.png`;

        await sendDeferredFollowup(appId, interactionToken, {
          embeds: [
            {
              author: { name: 'Rated · Player Lookup', url: profileUrl },
              title: displayName,
              url: profileUrl,
              color: bans?.vacBanned ? 0xef4444 : 0xa3e635,
              fields: [
                { name: 'Premier', value: premier ? `**${premier.toLocaleString()}**` : 'Unranked', inline: true },
                { name: 'FACEIT', value: faceitElo ? `**${faceitElo.toLocaleString()} ELO**${faceitLevel ? ` (LVL ${faceitLevel})` : ''}` : 'Unlinked', inline: true },
                { name: 'Steam Standing', value: banLabel, inline: true },
                { name: 'Verified Stats', value: rows.length > 0 ? `${rows.length} demos · ${decided > 0 ? `${Math.round((wins / decided) * 100)}% WR` : '—'} · ${deaths > 0 ? (kills / deaths).toFixed(2) : '—'} K/D · ${adrCount > 0 ? Math.round(adrSum / adrCount) : '—'} ADR · ${rtgCount > 0 ? (rtgSum / rtgCount).toFixed(2) : '—'} RTG` : 'No verified demos indexed yet.', inline: false },
              ],
              image: { url: ogImageUrl },
              footer: { text: 'Rated · Demo-verified CS2 analytics' },
            },
          ],
        });
        return;
      }

      // /rated veto <players_or_faceit_room>
      if (subName === 'veto') {
        const steamIds = new Set<string>();
        const faceitRoomMatch =
          /faceit\.com\/[^\s]*\/room\/(1-[0-9a-zA-Z_-]{8,64})/i.exec(queryVal) ||
          /\b(1-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\b/i.exec(queryVal);

        if (faceitRoomMatch && process.env.FACEIT_API_KEY?.trim()) {
          const rRes = await fetch(
            `https://open.faceit.com/data/v4/matches/${encodeURIComponent(faceitRoomMatch[1])}`,
            {
              headers: { Authorization: `Bearer ${process.env.FACEIT_API_KEY.trim()}` },
              signal: AbortSignal.timeout(3500),
            }
          ).catch(() => null);
          if (rRes?.ok) {
            const rJson: any = await rRes.json();
            const roster = [
              ...(rJson?.teams?.faction1?.roster || []),
              ...(rJson?.teams?.faction2?.roster || []),
            ];
            for (const m of roster) {
              const sid = String(m?.game_player_id || '').trim();
              if (isValidSteamId64(sid)) steamIds.add(sid);
            }
          }
        }

        for (const m of queryVal.matchAll(/7656119\d{10}/g)) {
          if (isValidSteamId64(m[0])) steamIds.add(m[0]);
        }

        const ids = Array.from(steamIds).slice(0, 10);
        if (ids.length === 0) {
          await sendDeferredFollowup(appId, interactionToken, {
            content: 'Paste a FACEIT match room URL or SteamID64/profile links to generate a Premier Season 5 veto plan.',
          });
          return;
        }

        const { data: rows } = await supabase
          .from('player_match_stats')
          .select('match_id, result')
          .in('steam_id', ids)
          .limit(600);

        const matchIds = Array.from(new Set((rows || []).map((r: any) => r.match_id).filter(Boolean)));
        const { data: matchRows } = matchIds.length > 0
          ? await supabase.from('matches').select('id, map').in('id', matchIds.slice(0, 300))
          : { data: [] };

        const mapByMatch = new Map<string, string>();
        for (const m of matchRows || []) {
          if (m?.id && m?.map) mapByMatch.set(String(m.id), String(m.map).toLowerCase());
        }

        const mapStats = new Map<string, { wins: number; decided: number }>();
        for (const r of rows || []) {
          const mapKey = mapByMatch.get(String(r.match_id || ''));
          if (!mapKey || !ACTIVE_DUTY_S5.includes(mapKey)) continue;
          const resU = String(r.result || '').toUpperCase();
          if (resU !== 'WIN' && resU !== 'W' && resU !== 'LOSS' && resU !== 'L') continue;
          const cur = mapStats.get(mapKey) || { wins: 0, decided: 0 };
          cur.decided++;
          if (resU === 'WIN' || resU === 'W') cur.wins++;
          mapStats.set(mapKey, cur);
        }

        const rankedMaps = Array.from(mapStats.entries())
          .filter(([, s]) => s.decided >= 2)
          .map(([map, s]) => ({ map, wr: Math.round((s.wins / s.decided) * 100), decided: s.decided }))
          .sort((a, b) => b.wr - a.wr || b.decided - a.decided);

        const bans = rankedMaps.filter((m) => m.wr >= 58).slice(0, 3);
        const picks = [...rankedMaps].reverse().filter((m) => m.wr <= 45).slice(0, 3);

        await sendDeferredFollowup(appId, interactionToken, {
          embeds: [
            {
              author: { name: 'Rated · Premier Season 5 Veto Plan', url: `${appUrl}/tools` },
              title: `5v5 Lobby Veto (${ids.length} players scanned)`,
              color: 0xa3e635,
              fields: [
                {
                  name: '🚫 Priority Bans (Their Strongest)',
                  value: bans.length > 0 ? bans.map((m) => `• **${formatMapTitle(m.map)}** — ${m.wr}% WR (${m.decided}m)`).join('\n') : 'No dominant map (>58% WR) with sufficient sample.',
                  inline: true,
                },
                {
                  name: '🎯 Target Picks (Their Weakest)',
                  value: picks.length > 0 ? picks.map((m) => `• **${formatMapTitle(m.map)}** — ${m.wr}% WR (${m.decided}m)`).join('\n') : 'No weak map (<45% WR) with sufficient sample.',
                  inline: true,
                },
              ],
              footer: { text: `Open full scanner at ${appUrl}/tools` },
            },
          ],
        });
        return;
      }

      await sendDeferredFollowup(appId, interactionToken, {
        content: 'Use `/rated lookup <player>` or `/rated veto <faceit_room_or_steam_links>`.',
      });
    } catch (err: any) {
      console.error('[DiscordBot] Interaction failed:', err?.message || err);
      await sendDeferredFollowup(appId, interactionToken, {
        content: 'Rated encountered an error processing that command. Please try again.',
      }).catch(() => {});
    }
    })();
  });
}
