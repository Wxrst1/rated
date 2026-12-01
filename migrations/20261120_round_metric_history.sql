-- Preserve existing scoreboard history and allow field-scoped match quality history.
ALTER TABLE public.scoreboard_correction_history
  DROP CONSTRAINT scoreboard_correction_history_entity_table_check;
ALTER TABLE public.scoreboard_correction_history
  ADD CONSTRAINT scoreboard_correction_history_entity_table_check
  CHECK (entity_table IN ('player_match_stats','players','matches'));
