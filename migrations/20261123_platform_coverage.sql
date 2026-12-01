-- Public aggregates are served by the backend; participant identifiers stay private.
CREATE OR REPLACE FUNCTION public.platform_coverage()
RETURNS jsonb
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public
AS $$
  SELECT jsonb_build_object(
    'playerCount', (SELECT count(DISTINCT steam_id) FROM public.player_match_stats
      WHERE steam_id ~ '^7656119[0-9]{10}$'),
    'matchCount', (SELECT count(*) FROM public.matches),
    'mapCount', (SELECT count(DISTINCT regexp_replace(lower(trim(map)), '^de_', ''))
      FROM public.matches WHERE map IS NOT NULL AND lower(trim(map)) NOT IN ('', 'unknown'))
  );
$$;
REVOKE ALL ON FUNCTION public.platform_coverage() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.platform_coverage() TO service_role;
