-- Per-player notification preferences (Discord webhook + Steam Bot match DMs)
ALTER TABLE public.players
  ADD COLUMN IF NOT EXISTS discord_webhook_url TEXT,
  ADD COLUMN IF NOT EXISTS steam_dm_enabled BOOLEAN NOT NULL DEFAULT true;
