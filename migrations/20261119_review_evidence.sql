-- Atomic JSON merge: preserve the scoreboard, kill log and other round history.
CREATE OR REPLACE FUNCTION public.save_match_review_evidence(p_match_id uuid, p_players jsonb)
RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
BEGIN
  IF jsonb_typeof(p_players) IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION 'Expected a player evidence object';
  END IF;
  UPDATE public.matches
    SET round_history = COALESCE(round_history, '{}'::jsonb)
      || jsonb_build_object('reviewEvidenceByPlayer', p_players)
    WHERE id = p_match_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Match not found'; END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.save_match_review_evidence(uuid,jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.save_match_review_evidence(uuid,jsonb) TO service_role;
