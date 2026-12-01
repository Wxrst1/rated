CREATE OR REPLACE FUNCTION public.latest_leaderboard(requested_mode text DEFAULT 'premier')
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$
 WITH latest AS (
   SELECT DISTINCT ON (s.steam_id) s.steam_id, s.premier_rating_after AS rating,
     m.played_at, s.match_id
   FROM player_match_stats s JOIN matches m ON m.id=s.match_id
   WHERE m.game_mode=requested_mode AND s.steam_id ~ '^7656119[0-9]{10}$'
   ORDER BY s.steam_id, m.played_at DESC NULLS LAST, m.id DESC
 ), ranked AS (
   SELECT l.*, coalesce(nullif(p.name,''),nullif(g.name,''),'Player '||right(l.steam_id,4)) AS name,
     coalesce(p.avatar,g.avatar) AS avatar, coalesce(p.is_registered,false) AS registered
   FROM latest l LEFT JOIN players p USING(steam_id) LEFT JOIN ghost_profiles g USING(steam_id)
   WHERE CASE WHEN requested_mode='premier' THEN rating>100
     WHEN requested_mode IN ('competitive','wingman') THEN rating BETWEEN 1 AND 18 ELSE false END
   ORDER BY rating DESC, steam_id LIMIT 100
 )
 SELECT coalesce(jsonb_agg(jsonb_build_object('steamId',steam_id,'name',name,'avatar',avatar,
   'rating',rating,'isRegistered',registered,'recordedAt',played_at,'matchId',match_id)
   ORDER BY rating DESC, steam_id),'[]'::jsonb) FROM ranked;
$$;
REVOKE ALL ON FUNCTION public.latest_leaderboard(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.latest_leaderboard(text) TO service_role;
