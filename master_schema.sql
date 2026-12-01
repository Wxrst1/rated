-- ==========================================
-- RATED.GG MASTER SCHEMA
-- VERSION 5.2 - Forensic Analytics & Rank History Ready
-- ==========================================

-- 1. EXTENSIONS
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 2. PLAYERS TABLE (Registered Users)
CREATE TABLE IF NOT EXISTS players (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  steam_id TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  is_registered BOOLEAN NOT NULL DEFAULT false,
  avatar TEXT,
  kd FLOAT DEFAULT 0,
  win_rate FLOAT DEFAULT 0,
  total_hours INTEGER DEFAULT 0,
  hs_percentage FLOAT DEFAULT 0,
  level INTEGER DEFAULT 0,
  aim_score INTEGER DEFAULT 0,
  utility_score INTEGER DEFAULT 0,
  positioning_score INTEGER DEFAULT 0,
  opening_score INTEGER DEFAULT 0,
  clutch_score INTEGER DEFAULT 0,
  leetify_rating FLOAT DEFAULT 0,
  faceit_elo INTEGER DEFAULT 0,
  auth_code TEXT,
  auth_code_valid BOOLEAN DEFAULT TRUE,
  latest_match_id TEXT,
  wins INTEGER DEFAULT 0,
  losses INTEGER DEFAULT 0,
  ties INTEGER DEFAULT 0,
  total_matches INTEGER DEFAULT 0,
  waiting_matches INTEGER DEFAULT 0,
  avg_kd FLOAT DEFAULT 0,
  avg_adr FLOAT DEFAULT 0,
  avg_hs FLOAT DEFAULT 0,
  avg_kast FLOAT DEFAULT 0,
  avg_accuracy FLOAT DEFAULT 0,
  avg_ttd FLOAT DEFAULT 0,
  avg_rating FLOAT DEFAULT 0,
  avg_team_damage FLOAT DEFAULT 0,
  toxic_messages_total INTEGER DEFAULT 0,
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()),
  created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- 3. MATCHES TABLE (Demo Records)
CREATE TABLE IF NOT EXISTS matches (
  id            UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  share_code    TEXT NOT NULL, -- Share code is now a pointer, not the identity
  match_id      BIGINT NOT NULL, -- Numeric ID from csgo-sharecode
  outcome_id    BIGINT NOT NULL, -- Identity part 2
  token         INT NOT NULL,    -- Identity part 3
  map           TEXT NOT NULL,
  played_at     TIMESTAMPTZ NOT NULL,
  score_team1   INT NOT NULL,
  score_team2   INT NOT NULL,
  game_mode     TEXT,
  tick_rate     INT DEFAULT 64,
  server_region TEXT,
  match_duration INT, -- in seconds
  rounds_played INT,
  demo_url      TEXT,
  round_history JSONB, -- Stores KillLog, Clutches, HitStats, WeaponData
  parsed_at     TIMESTAMPTZ,
  created_at    TIMESTAMPTZ DEFAULT NOW(),
  CONSTRAINT idx_match_identity UNIQUE (match_id, outcome_id)
);

-- 4. PLAYER MATCH STATS (Performance data for every player in every match)
CREATE TABLE IF NOT EXISTS player_match_stats (
  id                    UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  match_id              UUID REFERENCES matches(id) ON DELETE CASCADE,
  steam_id              TEXT NOT NULL,
  team_number           INT NOT NULL,
  result                TEXT CHECK (result IN ('WIN','LOSS','TIE')),
  kills                 INT DEFAULT 0,
  deaths                INT DEFAULT 0,
  assists               INT DEFAULT 0,
  headshots             INT DEFAULT 0,
  hs_percent            FLOAT DEFAULT 0,
  damage                INT DEFAULT 0,
  adr                   FLOAT DEFAULT 0,
  rating                FLOAT DEFAULT 0,
  kd                    FLOAT DEFAULT 0,
  plus_minus            INT DEFAULT 0,
  mvps                  INT DEFAULT 0,
  clutch_1v1            INT DEFAULT 0,
  clutch_1v2            INT DEFAULT 0,
  clutch_1v3            INT DEFAULT 0,
  clutch_1v4            INT DEFAULT 0,
  clutch_1v5            INT DEFAULT 0,
  kills_3               INT DEFAULT 0,
  kills_4               INT DEFAULT 0,
  kills_5               INT DEFAULT 0,
  premier_rating_before INT,
  premier_rating_after  INT,
  premier_delta         INT,
  kast                  FLOAT DEFAULT 0,
  shots_fired           INT DEFAULT 0,
  shots_hit             INT DEFAULT 0,
  accuracy              FLOAT DEFAULT 0,
  wallbang_kills        INT DEFAULT 0,
  smoke_kills           INT DEFAULT 0,
  first_kills           INT DEFAULT 0,
  first_deaths          INT DEFAULT 0,
  trades                INT DEFAULT 0,
  trade_deaths          INT DEFAULT 0,
  team_group            INT,
  avg_time_to_damage    FLOAT DEFAULT 0,
  avg_reaction_time     FLOAT DEFAULT 0,
  avg_crosshair_dist    FLOAT DEFAULT 0,
  preaim_percent        FLOAT DEFAULT 0,
  team_damage           INT DEFAULT 0,
  toxic_messages_count  INT DEFAULT 0,
  UNIQUE(match_id, steam_id)
);

-- 5. REVIEWS & REPUTATION
CREATE TABLE IF NOT EXISTS reviews (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  author_id TEXT,
  target_id TEXT,
  rating TEXT NOT NULL,
  comment TEXT,
  badges TEXT, 
  created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL,
  CONSTRAINT reviews_author_id_fkey FOREIGN KEY (author_id) REFERENCES players(steam_id),
  CONSTRAINT reviews_target_id_fkey FOREIGN KEY (target_id) REFERENCES players(steam_id)
);

CREATE TABLE IF NOT EXISTS reputation_scores (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id TEXT UNIQUE,
  score FLOAT DEFAULT 0,
  total_votes INTEGER DEFAULT 0,
  positive_votes INTEGER DEFAULT 0,
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL,
  CONSTRAINT reputation_scores_user_id_fkey FOREIGN KEY (user_id) REFERENCES players(steam_id)
);

-- 6. GHOST PROFILES (Players found in matches but not registered)
CREATE TABLE IF NOT EXISTS ghost_profiles (
  steam_id       TEXT PRIMARY KEY,
  name           TEXT,
  avatar         TEXT,
  total_matches  INT DEFAULT 0,
  first_seen     TIMESTAMPTZ DEFAULT NOW(),
  last_seen      TIMESTAMPTZ DEFAULT NOW(),
  claimed_at     TIMESTAMPTZ,
  claimed_by     UUID  -- references players.id after they register
);

-- 7. SHARE CODES (Tracking queue)
CREATE TABLE IF NOT EXISTS user_share_codes (
  id            UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  steam_id      TEXT NOT NULL,
  share_code    TEXT UNIQUE NOT NULL,
  match_id      BIGINT, -- Decoded numeric ID for deduplication
  outcome_id    BIGINT,
  token         INT,
  processed     BOOLEAN DEFAULT FALSE,
  processed_at  TIMESTAMPTZ,
  fail_reason   TEXT,
  created_at    TIMESTAMPTZ DEFAULT NOW()
);

-- 8. COMPETITIVE MAP RANKS (CS2 per-map rankings)
CREATE TABLE IF NOT EXISTS competitive_map_ranks (
  steam_id TEXT NOT NULL,
  map_id INTEGER NOT NULL,
  rank_id INTEGER NOT NULL,
  wins INTEGER DEFAULT 0,
  source TEXT DEFAULT 'gc_event', -- gc_event, probe, manual
  seen_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()),
  PRIMARY KEY (steam_id, map_id)
);

-- 8.1 RANK HISTORY (Snapshot of changes)
CREATE TABLE IF NOT EXISTS rank_history (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  steam_id TEXT NOT NULL,
  map_id INTEGER NOT NULL,
  old_rank INTEGER,
  new_rank INTEGER NOT NULL,
  source TEXT,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now())
);

-- 8.2 TRIGGER FOR RANK HISTORY
CREATE OR REPLACE FUNCTION log_rank_change()
RETURNS TRIGGER AS $$
BEGIN
  IF (TG_OP = 'INSERT') OR (OLD.rank_id IS DISTINCT FROM NEW.rank_id) THEN
    INSERT INTO rank_history (steam_id, map_id, old_rank, new_rank, source)
    VALUES (NEW.steam_id, NEW.map_id, OLD.rank_id, NEW.rank_id, NEW.source);
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_rank_change ON competitive_map_ranks;
CREATE TRIGGER trg_rank_change
AFTER INSERT OR UPDATE ON competitive_map_ranks
FOR EACH ROW EXECUTE FUNCTION log_rank_change();

-- 9. LEADERBOARD (Global rankings)
CREATE TABLE IF NOT EXISTS leaderboard_entries (
  id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  region TEXT NOT NULL,
  rank INTEGER NOT NULL,
  cs_rating INTEGER NOT NULL,
  name TEXT NOT NULL,
  time_achieved TIMESTAMP WITH TIME ZONE,
  last_seen TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL,
  CONSTRAINT leaderboard_entries_region_rank_key UNIQUE (region, rank)
);

-- 9. PERFORMANCE INDEXES
CREATE INDEX IF NOT EXISTS idx_player_match_stats_steam_id ON player_match_stats(steam_id);
CREATE INDEX IF NOT EXISTS idx_player_match_stats_match_id ON player_match_stats(match_id);
CREATE INDEX IF NOT EXISTS idx_player_match_stats_steam_match ON player_match_stats(steam_id, match_id);
CREATE INDEX IF NOT EXISTS idx_user_share_codes_steam_id ON user_share_codes(steam_id);
CREATE INDEX IF NOT EXISTS idx_user_share_codes_processed ON user_share_codes(processed);
CREATE INDEX IF NOT EXISTS idx_user_share_codes_identity ON user_share_codes(match_id, outcome_id);
CREATE INDEX IF NOT EXISTS idx_ghost_profiles_steam_id ON ghost_profiles(steam_id);
CREATE INDEX IF NOT EXISTS idx_rank_history_steam_id ON rank_history(steam_id);
CREATE INDEX IF NOT EXISTS idx_players_steam_id ON players(steam_id);

-- 10. DATABASE FUNCTIONS

-- Calculate aggregate stats for player profile
CREATE OR REPLACE FUNCTION get_player_stats(p_steam_id TEXT)
RETURNS TABLE (
  total_matches BIGINT,
  avg_kd FLOAT,
  avg_rating FLOAT,
  avg_adr FLOAT,
  avg_hs FLOAT,
  avg_kast FLOAT,
  avg_accuracy FLOAT,
  avg_ttd FLOAT,
  avg_reaction FLOAT,
  avg_crosshair FLOAT,
  avg_preaim FLOAT,
  avg_team_damage FLOAT,
  toxic_messages_total BIGINT,
  wins BIGINT,
  losses BIGINT,
  ties BIGINT,
  current_premier_rating INT
) AS $$
BEGIN
  RETURN QUERY
  SELECT 
     COUNT(*) as total_matches,
     AVG(kd)::FLOAT as avg_kd,
     AVG(rating)::FLOAT as avg_rating,
     AVG(adr)::FLOAT as avg_adr,
     AVG(hs_percent)::FLOAT as avg_hs,
     AVG(kast)::FLOAT as avg_kast,
     AVG(accuracy)::FLOAT as avg_accuracy,
     AVG(avg_time_to_damage)::FLOAT as avg_ttd,
     AVG(avg_reaction_time)::FLOAT as avg_reaction,
     AVG(avg_crosshair_dist)::FLOAT as avg_crosshair,
     AVG(preaim_percent)::FLOAT as avg_preaim,
     AVG(team_damage)::FLOAT as avg_team_damage,
     SUM(toxic_messages_count)::BIGINT as toxic_messages_total,
     COUNT(*) FILTER (WHERE result = 'WIN') as wins,
     COUNT(*) FILTER (WHERE result = 'LOSS') as losses,
     COUNT(*) FILTER (WHERE result = 'TIE') as ties,
     MAX(premier_rating_after) as current_premier_rating
   FROM player_match_stats
   WHERE steam_id = p_steam_id;
END;
$$ LANGUAGE plpgsql;

-- Ghost profile tracker
CREATE OR REPLACE FUNCTION increment_ghost_matches(p_steam_id TEXT)
RETURNS void AS $$
  UPDATE ghost_profiles 
  SET total_matches = total_matches + 1
  WHERE steam_id = p_steam_id
  AND claimed_at IS NULL;
$$ LANGUAGE SQL;

-- The Express backend is the sole data access boundary.
ALTER TABLE public.players ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.players FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.players TO service_role;
ALTER TABLE public.matches ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.matches FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.matches TO service_role;
ALTER TABLE public.player_match_stats ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.player_match_stats FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.player_match_stats TO service_role;
ALTER TABLE public.reviews ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.reviews FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.reviews TO service_role;
ALTER TABLE public.reputation_scores ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.reputation_scores FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.reputation_scores TO service_role;
ALTER TABLE public.ghost_profiles ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.ghost_profiles FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.ghost_profiles TO service_role;
ALTER TABLE public.user_share_codes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.user_share_codes FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.user_share_codes TO service_role;
ALTER TABLE public.competitive_map_ranks ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.competitive_map_ranks FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.competitive_map_ranks TO service_role;
ALTER TABLE public.rank_history ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.rank_history FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.rank_history TO service_role;
ALTER TABLE public.leaderboard_entries ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.leaderboard_entries FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.leaderboard_entries TO service_role;

CREATE TABLE IF NOT EXISTS public.player_social_stats (
  steam_id TEXT PRIMARY KEY,
  commends_friendly INTEGER NOT NULL DEFAULT 0,
  commends_teacher INTEGER NOT NULL DEFAULT 0,
  commends_leader INTEGER NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.player_social_stats ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.player_social_stats FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.player_social_stats TO service_role;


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
