import type { Express } from 'express';
import type { ServerDependencies } from '../types';
import { isValidSteamId64, isValidVanityOrSteamId } from '../middleware';
import { renderMatchOgPng, renderPlayerOgPng } from '../../lib/ogCardRenderer';
import { validPremierRatingOrNull } from '../../lib/playerMetrics';

const OG_CACHE_TTL_MS = 5 * 60 * 1000;

export function registerOgCards(
  app: Express,
  { supabase, getSteamPlayer }: Pick<ServerDependencies, 'supabase' | 'getSteamPlayer'>
) {
  const pngCache = new Map<string, { png: Buffer; expiresAt: number }>();

  const getCachedPng = (key: string): Buffer | null => {
    const hit = pngCache.get(key);
    if (hit && hit.expiresAt > Date.now()) return hit.png;
    if (hit) pngCache.delete(key);
    return null;
  };

  const setCachedPng = (key: string, png: Buffer) => {
    pngCache.set(key, { png, expiresAt: Date.now() + OG_CACHE_TTL_MS });
    if (pngCache.size > 150) {
      const oldest = pngCache.keys().next().value;
      if (oldest) pngCache.delete(oldest);
    }
  };

  app.get('/api/og/player/:idOrVanity.png', async (req, res) => {
    const rawId = String(req.params.idOrVanity || '').trim();
    if (!isValidVanityOrSteamId(rawId)) {
      return res.sendStatus(400);
    }

    const cacheKey = `player:${rawId.toLowerCase()}`;
    const cached = getCachedPng(cacheKey);
    if (cached) {
      res.set('Content-Type', 'image/png');
      res.set('Cache-Control', 'public, max-age=300');
      return res.send(cached);
    }

    try {
      const steamData = await getSteamPlayer(rawId).catch(() => null);
      const steamId = steamData?.steamId || (isValidSteamId64(rawId) ? rawId : null);
      if (!steamId || !isValidSteamId64(steamId)) {
        return res.sendStatus(404);
      }

      const [playerRes, ghostRes, statsRes] = await Promise.all([
        supabase
          .from('players')
          .select('steam_id, name, current_premier_rating, faceit_elo, is_registered')
          .eq('steam_id', steamId)
          .maybeSingle(),
        supabase
          .from('ghost_profiles')
          .select('steam_id, name, current_premier_rating')
          .eq('steam_id', steamId)
          .maybeSingle(),
        supabase
          .from('player_match_stats')
          .select('kills, deaths, adr, rating, result, premier_rating_after')
          .eq('steam_id', steamId)
          .order('id', { ascending: false })
          .limit(100),
      ]);

      const pRow = playerRes.data;
      const gRow = ghostRes.data;
      const rows = Array.isArray(statsRes.data) ? statsRes.data : [];

      let kills = 0;
      let deaths = 0;
      let adrSum = 0;
      let adrCount = 0;
      let rtgSum = 0;
      let rtgCount = 0;
      let wins = 0;
      let decided = 0;
      let latestMatchPremier: number | null = null;

      for (const r of rows) {
        if (latestMatchPremier === null) {
          const pAfter = validPremierRatingOrNull((r as any).premier_rating_after);
          if (pAfter !== null) latestMatchPremier = pAfter;
        }
        if (typeof r.kills === 'number' && Number.isFinite(r.kills)) kills += r.kills;
        if (typeof r.deaths === 'number' && Number.isFinite(r.deaths)) deaths += r.deaths;
        if (typeof r.adr === 'number' && Number.isFinite(r.adr) && r.adr > 0) {
          adrSum += r.adr;
          adrCount++;
        }
        if (typeof r.rating === 'number' && Number.isFinite(r.rating) && r.rating > 0) {
          rtgSum += r.rating;
          rtgCount++;
        }
        const resUpper = String(r.result || '').toUpperCase();
        if (resUpper === 'WIN' || resUpper === 'W') {
          wins++;
          decided++;
        } else if (resUpper === 'LOSS' || resUpper === 'L') {
          decided++;
        }
      }

      const faceitEloRaw = Number((steamData as any)?.faceit?.elo || pRow?.faceit_elo || 0);
      const faceitElo = Number.isFinite(faceitEloRaw) && faceitEloRaw > 0 ? Math.round(faceitEloRaw) : null;
      const faceitLevel = Number((steamData as any)?.faceit?.level || 0) || null;
      const png = renderPlayerOgPng({
        name: String(steamData?.name || pRow?.name || gRow?.name || steamId),
        steamId,
        premierRating:
          validPremierRatingOrNull((steamData as any)?.premierRating) ??
          validPremierRatingOrNull(pRow?.current_premier_rating) ??
          validPremierRatingOrNull(gRow?.current_premier_rating) ??
          latestMatchPremier,
        faceitElo,
        faceitLevel,
        winRate: decided > 0 ? (wins / decided) * 100 : null,
        kd: deaths > 0 ? kills / deaths : null,
        adr: adrCount > 0 ? adrSum / adrCount : null,
        rating: rtgCount > 0 ? rtgSum / rtgCount : null,
        matchesCount: rows.length,
        isRegistered: Boolean(pRow?.is_registered),
      });

      setCachedPng(cacheKey, png);
      res.set('Content-Type', 'image/png');
      res.set('Cache-Control', 'public, max-age=300');
      return res.send(png);
    } catch (err: any) {
      console.error('[OG] Failed to render player card:', err?.message || err);
      return res.sendStatus(500);
    }
  });

  app.get('/api/og/match/:matchId.png', async (req, res) => {
    const matchId = String(req.params.matchId || '').trim();
    if (!matchId || matchId.length > 100) {
      return res.sendStatus(400);
    }

    const roundRaw = Number(req.query?.round);
    const roundNumber = Number.isInteger(roundRaw) && roundRaw >= 1 && roundRaw <= 60 ? roundRaw : null;
    const cacheKey = `match:${matchId}:r${roundNumber ?? 0}`;
    const cached = getCachedPng(cacheKey);
    if (cached) {
      res.set('Content-Type', 'image/png');
      res.set('Cache-Control', 'public, max-age=600');
      return res.send(cached);
    }

    try {
      const [matchRes, statsRes] = await Promise.all([
        supabase
          .from('matches')
          .select('id, map, game_mode, score_team1, score_team2')
          .eq('id', matchId)
          .maybeSingle(),
        supabase
          .from('player_match_stats')
          .select('steam_id, name, kills, deaths, adr, rating, result')
          .eq('match_id', matchId),
      ]);

      const m = matchRes.data;
      if (!m) {
        return res.sendStatus(404);
      }

      const players = (Array.isArray(statsRes.data) ? statsRes.data : [])
        .map((r: any) => ({
          name: String(r.name || r.steam_id || 'Player'),
          kills: Number.isFinite(Number(r.kills)) ? Number(r.kills) : 0,
          deaths: Number.isFinite(Number(r.deaths)) ? Number(r.deaths) : 0,
          adr: Number.isFinite(Number(r.adr)) && Number(r.adr) > 0 ? Number(r.adr) : null,
          rating: Number.isFinite(Number(r.rating)) && Number(r.rating) > 0 ? Number(r.rating) : null,
          result: r.result ? String(r.result) : null,
        }))
        .sort((a, b) => (b.rating ?? -1) - (a.rating ?? -1) || b.kills - a.kills);

      const png = renderMatchOgPng({
        map: String(m.map || 'CS2'),
        gameMode: m.game_mode ? String(m.game_mode) : 'Premier',
        scoreTeam1: Number(m.score_team1) || 0,
        scoreTeam2: Number(m.score_team2) || 0,
        roundNumber,
        players,
      });

      setCachedPng(cacheKey, png);
      res.set('Content-Type', 'image/png');
      res.set('Cache-Control', 'public, max-age=600');
      return res.send(png);
    } catch (err: any) {
      console.error('[OG] Failed to render match card:', err?.message || err);
      return res.sendStatus(500);
    }
  });
}
