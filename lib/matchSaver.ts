import supabase from './supabase'
import type { ParsedMatch } from './demoParser'
import { decodeMatchShareCode } from 'csgo-sharecode'
import { assertRoundMetricPublication } from './roundMetricPublication'
import { expectedResult } from './scoreboardIntegrity'
import { modeSafePremierRating, validPremierRatingOrNull } from './playerMetrics'

const STEAM_API_KEY = process.env.STEAM_API_KEY!

export async function saveMatch(
  shareCode: string,
  parsed: ParsedMatch,
  demoUrl?: string,
  overridePlayedAt?: Date,
  matchIdentity?: { matchId: string, outcomeId: string, tokenId: string },
  premierRatings?: Record<string, number>,
  officialScores?: { team1: number, team2: number },
  gameMode?: string,
  options: { existingMatchId?: string } = {}
): Promise<string | null> {
  if (parsed.players.length) {
    assertRoundMetricPublication(parsed)
    // Validate every group before writing match metadata or any player rows.
    for (const p of parsed.players) expectedResult(parsed.scoreTeam1, parsed.scoreTeam2, p.group)
  }
  console.log(`[Saver] Saving match ${shareCode} (${gameMode || 'competitive'}) — ${parsed.map}`)
  const decoded = matchIdentity ? undefined : decodeMatchShareCode(shareCode)
  const identity = matchIdentity ?? {
    matchId: decoded!.matchId.toString(),
    outcomeId: decoded!.reservationId.toString(),
    tokenId: decoded!.tvPort.toString()
  }
    
      // Trust the parser's score for internal team consistency (Group 0 vs Group 1).
      // Official scores from GC can be swapped or have different team indexing.
      const s1 = parsed.scoreTeam1
      const s2 = parsed.scoreTeam2
      
      console.log(`[Saver] Match Result: ${s1}-${s2} (Group 0 - Group 1)`)
      
      // Keep original map name (de_mirage etc) — UI will format for display
      const rawMap = parsed.map || '';
      const mapToSave = rawMap && rawMap !== 'unknown' ? rawMap : 'Unknown';


      const matchData: any = {
        share_code: shareCode,
        map: mapToSave,
        played_at: (overridePlayedAt || parsed.playedAt).toISOString(),
        score_team1: s1,
        score_team2: s2,
        game_mode: gameMode || parsed.gameMode,
        tick_rate: parsed.tickRate || 64,
        server_region: parsed.region || 'Unknown',
        rounds_played: parsed.totalRounds || (s1 + s2),
        match_duration: parsed.durationSeconds || 0,
        demo_url: demoUrl || null,
        parsed_at: new Date().toISOString(),
        round_history: {
          // Never announce successful checks before the scoreboard write succeeds.
          metricQuality: null,
          rounds: parsed.roundHistory,
          killLog: parsed.killLog,
          clutches: parsed.clutches,
          playerWeaponStats: parsed.players.reduce((acc, p) => ({ ...acc, [p.steamId]: p.weaponStats }), {}),
          playerHitStats: parsed.players.reduce((acc, p) => ({ ...acc, [p.steamId]: p.hitStats }), {}),
          playerUtilityStats: parsed.players.reduce((acc, p) => ({
            ...acc,
            [p.steamId]: {
              utilityDamage: p.utilityDamage ?? null,
              enemiesFlashed: p.enemiesFlashed ?? null,
              flashDuration: p.flashDuration ?? null,
            },
          }), {}),
          durationSeconds: parsed.durationSeconds,
          region: parsed.region
        }
      }
    
      // Share codes can differ for the same match. Preserve parsed rows on metadata retries.
      const matches = supabase.from('matches')
      const write = options.existingMatchId
        ? matches.update(matchData).eq('id', options.existingMatchId)
        : matches.upsert({
            ...matchData, match_id: identity.matchId, outcome_id: identity.outcomeId, token: identity.tokenId,
          }, { onConflict: 'match_id,outcome_id', ignoreDuplicates: parsed.players.length === 0 })
      const { data: match, error: matchError } = await write.select('id').maybeSingle()

  if (matchError) {
    console.error('[Saver] Error saving match:', matchError)
    throw matchError
  }
  if (!match) return null

  const matchId = match.id
  if (!parsed.players.length) return matchId

  // 2. Save stats for ALL 10 players
  const statsToInsert = parsed.players.map(p => {
    // Robust result calculation based on the scores we just saved
    const finalResult = expectedResult(s1, s2, p.group)

    return {
      match_id: matchId,
      steam_id: p.steamId,
      team_number: p.teamNumber,
      result: finalResult,
      kills: p.kills,
      deaths: p.deaths,
      assists: p.assists,
      headshots: p.headshots,
      hs_percent: p.hsPercent,
      damage: p.damage,
      adr: p.adr,
      rating: p.rating,
      kd: p.kd,
      plus_minus: p.plusMinus,
      mvps: p.mvps,
      kills_3: p.multiKills?.k3 || 0,
      kills_4: p.multiKills?.k4 || 0,
      kills_5: p.multiKills?.k5 || 0,
      clutch_1v1: p.clutches?.v1 || 0,
      clutch_1v2: p.clutches?.v2 || 0,
      clutch_1v3: p.clutches?.v3 || 0,
      clutch_1v4: p.clutches?.v4 || 0,
      clutch_1v5: p.clutches?.v5 || 0,
      wallbang_kills: p.wallbangKills,
      smoke_kills: p.smokeKills,
      first_kills: p.firstKills || 0,
      first_deaths: p.firstDeaths || 0,
      trades: p.trades || 0,
      trade_deaths: p.tradeDeaths || 0,
      shots_fired: p.shotsFired,
      shots_hit: p.shotsHit,
      accuracy: p.accuracy,
      kast: p.kast,
      premier_rating_before: modeSafePremierRating(matchData.game_mode, p.premierRatingBefore),
      premier_rating_after: modeSafePremierRating(matchData.game_mode, p.premierRatingAfter ?? premierRatings?.[p.steamId]),
      premier_delta: String(matchData.game_mode || '').toLowerCase() === 'premier' && Number.isFinite(Number(p.premierDelta)) ? Number(p.premierDelta) : null,
      team_group: p.group,
      team_damage: p.teamDamage || 0,
      toxic_messages_count: p.toxicMessages || 0
    }
  })

  const { error: statsError } = await supabase
    .from('player_match_stats')
    .upsert(statsToInsert, { onConflict: 'match_id,steam_id' })

  if (statsError) throw statsError
  const { error: qualityError } = await supabase.from('matches').update({
    round_history: { ...matchData.round_history, metricQuality: parsed.metricQuality }
  }).eq('id',matchId)
  if (qualityError) throw qualityError
  console.log(`[Saver] ✅ Saved stats for ${statsToInsert.length} players`)

  // Competitive map ranks are saved via bot GC event in demoDownloader

  // 3. Update player name/avatar cache
  const steamIds = parsed.players.map(p => p.steamId).filter(Boolean)

  const { data: registeredPlayers } = await supabase
    .from('players')
    .select('steam_id')
    .in('steam_id', steamIds)

  const registeredIds = new Set(registeredPlayers?.map(p => p.steam_id) || [])
  const playersToEnrich: string[] = []
  
  for (const player of parsed.players) {
    if (!player.steamId || player.steamId === '0') continue

    if (registeredIds.has(player.steamId)) {
      // Registered — update their stats and check if they need avatar/name
      await updatePlayerSummary(player.steamId)
      
      // If registered player is missing basic info, add to enrichment list
      const { data: regProfile } = await supabase
        .from('players')
        .select('name, avatar')
        .eq('steam_id', player.steamId)
        .maybeSingle()
      
      if (!regProfile?.avatar || !regProfile?.name || regProfile.name === 'Unknown') {
        playersToEnrich.push(player.steamId)
      }
    } else {
      if (options.existingMatchId) continue
      // Ghost — create or update
      const { data: existing } = await supabase
        .from('ghost_profiles')
        .select('steam_id, total_matches, name, avatar')
        .eq('steam_id', player.steamId)
        .maybeSingle()

      const currentRating = modeSafePremierRating(matchData.game_mode, premierRatings?.[player.steamId]);

      if (existing) {
        await supabase
          .from('ghost_profiles')
          .update({
            name: player.name || existing.name,
            last_seen: parsed.playedAt.toISOString(),
            total_matches: (existing.total_matches || 0) + 1,
            current_premier_rating: currentRating || undefined
          })
          .eq('steam_id', player.steamId)
        
        if (!existing.avatar || !existing.name) {
          playersToEnrich.push(player.steamId)
        }
      } else {
        await supabase
          .from('ghost_profiles')
          .insert({
            steam_id: player.steamId,
            name: player.name,
            total_matches: 1,
            first_seen: parsed.playedAt.toISOString(),
            last_seen: parsed.playedAt.toISOString(),
            current_premier_rating: currentRating
          })
        playersToEnrich.push(player.steamId)
      }
    }
  }

  // Proactively enrich all profiles that need it
  if (playersToEnrich.length > 0) {
    console.log(`[Saver] Proactively enriching ${playersToEnrich.length} profiles...`)
    await enrichGhostProfiles(playersToEnrich)
  }

  return matchId
}

async function steamApiWithRetry(url: string, retries = 3): Promise<any> {
    for (let i = 0; i < retries; i++) {
      try {
        const res = await fetch(url);
        if (res.ok) return res.json();
        if (res.status === 429) {
          console.warn(`[SteamAPI] Rate limited (429). Waiting 30s...`);
          await new Promise(r => setTimeout(r, 30000));
        } else {
          console.error(`[SteamAPI] Attempt ${i + 1} failed: ${res.status}`);
          await new Promise(r => setTimeout(r, 2000 * (i + 1)));
        }
      } catch (err) {
        if (i === retries - 1) throw err;
        await new Promise(r => setTimeout(r, 2000 * (i + 1)));
      }
    }
  }

export async function enrichGhostProfiles(steamIds: string[]): Promise<void> {
  if (steamIds.length === 0) return;
  const chunks = chunkArray(steamIds, 100);

  for (const chunk of chunks) {
    try {
      const data = await steamApiWithRetry(
        `https://api.steampowered.com/ISteamUser/GetPlayerSummaries/v2/?key=${STEAM_API_KEY}&steamids=${chunk.join(',')}`
      );
      const players = data?.response?.players || [];

      for (const sp of players) {
        const sid = sp.steamid;
        // Always sync ghost profile
        await supabase.from('ghost_profiles')
          .update({ name: sp.personaname, avatar: sp.avatarfull })
          .eq('steam_id', sid)
          .is('claimed_at', null);

        // Always sync registered player index
        await supabase.from('players')
          .update({ name: sp.personaname, avatar: sp.avatarfull })
          .eq('steam_id', sid);
      }
      console.log(`[Saver] Forensics: Enriched ${players.length} participant identities.`);
    } catch (e: any) {
      console.error('[Saver] Identity sync failure:', e.message);
    }
  }
}

async function updatePlayerSummary(steamId: string): Promise<void> {
  try {
    const { data: stats } = await supabase
      .rpc('get_player_stats', { p_steam_id: steamId })

    if (!stats || stats.length === 0) return

    const s = stats[0]
    const totalMatches = Number(s.total_matches) || 0
    const wins = Number(s.wins) || 0

    await supabase
      .from('players')
      .update({
        kd: s.avg_kd || 0,
        win_rate: totalMatches > 0 ? (wins / totalMatches) * 100 : 0,
        hs_percentage: s.avg_hs || 0,
        avg_kd: s.avg_kd || 0,
        avg_adr: s.avg_adr || 0,
        avg_hs: s.avg_hs || 0,
        avg_kast: s.avg_kast || 0,
        avg_accuracy: s.avg_accuracy || 0,
        avg_ttd: s.avg_ttd || 0,
        avg_reaction: s.avg_reaction || 0,
        avg_crosshair: s.avg_crosshair || 0,
        avg_preaim: s.avg_preaim || 0,
        avg_rating: s.avg_rating || 0,
        avg_team_damage: s.avg_team_damage || 0,
        toxic_messages_total: s.toxic_messages_total || 0,
        current_premier_rating: validPremierRatingOrNull(s.current_premier_rating) ?? 0,
        total_matches: totalMatches,
        wins: wins,
        losses: Number(s.losses) || 0,
        ties: Number(s.ties) || 0,
        updated_at: new Date().toISOString()
      })
      .eq('steam_id', steamId)
  } catch (e) {
    console.error(`[Saver] updatePlayerSummary error for ${steamId}:`, e)
  }
}

function chunkArray<T>(arr: T[], size: number): T[][] {
  return Array.from(
    { length: Math.ceil(arr.length / size) },
    (_, i) => arr.slice(i * size, i * size + size)
  )
}

/**
 * Save tick-by-tick stats (TTD, Reaction, Crosshair, Preaim)
 * Called after analyzeTickData() completes
 */
export async function saveTickStats(
  matchId: string,
  tickStats: import('./tickParser').TickStats[],
  onPlayerSaved?: () => void
): Promise<void> {
  for (const ts of tickStats) {
    if (!ts.steamId || ts.steamId === '0') continue

    const { error } = await supabase
      .from('player_match_stats')
      .update({
        avg_time_to_damage: ts.avgTimeToFirstDamage ?? null,
        avg_reaction_time: ts.avgReactionTime ?? null,
        avg_crosshair_dist: ts.avgCrosshairDistance ?? null,
        preaim_percent: ts.avgPreaimDegrees ?? null
      })
      .eq('match_id', matchId)
      .eq('steam_id', ts.steamId)
      .select('steam_id')
      .single()

    if (error) {
      throw new Error(`Could not save tick stats for ${ts.steamId}: ${error.message}`)
    }
    onPlayerSaved?.()
  }

  const evidence = Object.fromEntries(tickStats.filter(stats => stats.steamId && stats.steamId !== '0' && stats.reviewEvidence)
    .map(stats => [stats.steamId, stats.reviewEvidence]));
  if (Object.keys(evidence).length) {
    const { error } = await supabase.rpc('save_match_review_evidence', { p_match_id: matchId, p_players: evidence });
    if (error) throw new Error(`Could not save review evidence: ${error.message}`);
  }
  console.log(`[Saver] ✅ Tick stats and review evidence saved for ${tickStats.length} players`)
  const { scheduleDemoReferenceRefresh } = await import('./demoReferenceStore');
  scheduleDemoReferenceRefresh(supabase);
}
