-- Administrative audit trail. No browser or application-role writes.
CREATE TABLE IF NOT EXISTS public.scoreboard_correction_history (
  batch_sha256 text NOT NULL,
  entity_table text NOT NULL CHECK (entity_table IN ('player_match_stats','players')),
  entity_id text NOT NULL,
  before_row jsonb NOT NULL,
  after_row jsonb NOT NULL,
  evidence jsonb NOT NULL,
  applied_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (batch_sha256, entity_table, entity_id)
);
ALTER TABLE public.scoreboard_correction_history ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.scoreboard_correction_history FROM PUBLIC, anon, authenticated, service_role;
