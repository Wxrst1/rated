/** Apply chronological ordering in the database BEFORE limiting the parent rows. */
export async function loadCoachingMatches(supabase: any, steamId: string) {
  const { data, error } = await supabase.from('player_match_stats')
    .select('id, match_id, steam_id, result, kills, deaths, assists, first_kills, first_deaths, trades, trade_deaths, adr, rating, kast, hs_percent, accuracy, avg_time_to_damage, avg_reaction_time, avg_crosshair_dist, preaim_percent, wallbang_kills, smoke_kills, kills_3, kills_4, kills_5, clutch_1v1, clutch_1v2, clutch_1v3, clutch_1v4, clutch_1v5, team_damage, toxic_messages_count, premier_rating_after, matches!inner(id, map, game_mode, played_at, metricQuality:round_history->metricQuality, reviewEvidenceByPlayer:round_history->reviewEvidenceByPlayer)')
    .eq('steam_id', steamId)
    .order('matches(played_at)', { ascending: false, nullsFirst: false })
    .order('match_id', { ascending: false })
    .limit(40);
  if (error) throw new Error('Coaching history could not be loaded');
  return data ?? [];
}
