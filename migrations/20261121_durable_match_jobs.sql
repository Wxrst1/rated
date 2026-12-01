-- Durable match processing queue (no Redis required; survives server restarts)
CREATE TABLE IF NOT EXISTS public.match_processing_jobs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  stage TEXT NOT NULL CHECK (stage IN ('crawl', 'metadata', 'download', 'parse')),
  dedupe_key TEXT NOT NULL,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'running', 'retry_scheduled', 'completed', 'failed')),
  attempts INTEGER NOT NULL DEFAULT 0,
  max_attempts INTEGER NOT NULL DEFAULT 4,
  next_run_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_error TEXT,
  locked_by TEXT,
  locked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Prevent duplicate in-flight or scheduled jobs for the same (stage, dedupe_key)
CREATE UNIQUE INDEX IF NOT EXISTS idx_match_processing_jobs_active_dedupe
  ON public.match_processing_jobs (stage, dedupe_key)
  WHERE status IN ('queued', 'running', 'retry_scheduled');

-- Fast due-job claiming and stale-lease recovery
CREATE INDEX IF NOT EXISTS idx_match_processing_jobs_due
  ON public.match_processing_jobs (status, next_run_at);

ALTER TABLE public.match_processing_jobs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.match_processing_jobs FROM anon, authenticated;
