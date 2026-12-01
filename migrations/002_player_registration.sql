ALTER TABLE public.players
  ADD COLUMN IF NOT EXISTS is_registered BOOLEAN NOT NULL DEFAULT false;

-- Players with saved Steam authorization already registered before this migration.
UPDATE public.players
SET is_registered = true
WHERE NOT is_registered AND NULLIF(BTRIM(auth_code), '') IS NOT NULL AND BTRIM(auth_code) <> '0';
