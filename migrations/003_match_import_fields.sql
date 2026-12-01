ALTER TABLE public.player_match_stats
  ADD COLUMN IF NOT EXISTS first_kills integer DEFAULT 0,
  ADD COLUMN IF NOT EXISTS first_deaths integer DEFAULT 0,
  ADD COLUMN IF NOT EXISTS trades integer DEFAULT 0,
  ADD COLUMN IF NOT EXISTS trade_deaths integer DEFAULT 0,
  ADD COLUMN IF NOT EXISTS team_group integer;

ALTER TABLE public.user_share_codes
  ADD COLUMN IF NOT EXISTS fail_reason text;
