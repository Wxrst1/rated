import { randomUUID } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';

export type JobStage = 'crawl' | 'metadata' | 'download' | 'parse';
export type JobStatus = 'queued' | 'running' | 'retry_scheduled' | 'completed' | 'failed';

export interface DurableJob {
  id: string;
  stage: JobStage;
  dedupeKey: string;
  payload: Record<string, unknown>;
  status: JobStatus;
  attempts: number;
  maxAttempts: number;
  nextRunAt: string;
  lastError: string | null;
  lockedBy: string | null;
  lockedAt: string | null;
}

export interface DurableQueueSummary {
  backend: 'postgres' | 'memory';
  queued: number;
  running: number;
  retryScheduled: number;
  completed: number;
  failed: number;
}

export interface DurableJobStore {
  enqueue(input: {
    stage: JobStage;
    dedupeKey: string;
    payload: Record<string, unknown>;
    runAt?: Date;
    maxAttempts?: number;
  }): Promise<{ job: DurableJob; deduplicated: boolean }>;
  claimDue(options: {
    workerId: string;
    stage?: JobStage;
    now?: Date;
    leaseMs?: number;
    limit?: number;
  }): Promise<DurableJob[]>;
  scheduleRetry(input: {
    id: string;
    delayMs: number;
    error: string;
    now?: Date;
  }): Promise<DurableJob | null>;
  markCompleted(id: string): Promise<void>;
  markFailed(id: string, error: string): Promise<void>;
  getSummary(): Promise<DurableQueueSummary>;
}

const ACTIVE_STATUSES: ReadonlySet<JobStatus> = new Set(['queued', 'running', 'retry_scheduled']);

/**
 * Deterministic in-memory store used for unit tests and as fallback when the DB table is not migrated yet.
 */
export class MemoryJobStore implements DurableJobStore {
  private readonly jobs = new Map<string, DurableJob>();

  async enqueue(input: {
    stage: JobStage;
    dedupeKey: string;
    payload: Record<string, unknown>;
    runAt?: Date;
    maxAttempts?: number;
  }): Promise<{ job: DurableJob; deduplicated: boolean }> {
    for (const existing of this.jobs.values()) {
      if (existing.stage === input.stage && existing.dedupeKey === input.dedupeKey && ACTIVE_STATUSES.has(existing.status)) {
        return { job: { ...existing }, deduplicated: true };
      }
    }
    const job: DurableJob = {
      id: randomUUID(),
      stage: input.stage,
      dedupeKey: input.dedupeKey,
      payload: { ...input.payload },
      status: 'queued',
      attempts: 0,
      maxAttempts: input.maxAttempts ?? 4,
      nextRunAt: (input.runAt ?? new Date()).toISOString(),
      lastError: null,
      lockedBy: null,
      lockedAt: null,
    };
    this.jobs.set(job.id, job);
    return { job: { ...job }, deduplicated: false };
  }

  async claimDue(options: {
    workerId: string;
    stage?: JobStage;
    now?: Date;
    leaseMs?: number;
    limit?: number;
  }): Promise<DurableJob[]> {
    const now = options.now ?? new Date();
    const nowMs = now.getTime();
    const leaseMs = options.leaseMs ?? 10 * 60 * 1000;
    const limit = options.limit ?? 10;
    const claimed: DurableJob[] = [];

    const candidates = Array.from(this.jobs.values())
      .filter((j) => !options.stage || j.stage === options.stage)
      .sort((a, b) => Date.parse(a.nextRunAt) - Date.parse(b.nextRunAt));

    for (const job of candidates) {
      if (claimed.length >= limit) break;
      const dueQueued = (job.status === 'queued' || job.status === 'retry_scheduled') && Date.parse(job.nextRunAt) <= nowMs;
      const staleRunning =
        job.status === 'running' &&
        job.lockedAt != null &&
        nowMs - Date.parse(job.lockedAt) >= leaseMs;

      if (!dueQueued && !staleRunning) continue;

      job.status = 'running';
      job.attempts += 1;
      job.lockedBy = options.workerId;
      job.lockedAt = now.toISOString();
      claimed.push({ ...job });
    }
    return claimed;
  }

  async scheduleRetry(input: {
    id: string;
    delayMs: number;
    error: string;
    now?: Date;
  }): Promise<DurableJob | null> {
    const job = this.jobs.get(input.id);
    if (!job) return null;
    const now = input.now ?? new Date();
    job.lastError = input.error.slice(0, 500);
    job.lockedBy = null;
    job.lockedAt = null;
    if (job.attempts >= job.maxAttempts) {
      job.status = 'failed';
      return { ...job };
    }
    job.status = 'retry_scheduled';
    job.nextRunAt = new Date(now.getTime() + Math.max(0, input.delayMs)).toISOString();
    return { ...job };
  }

  async markCompleted(id: string): Promise<void> {
    const job = this.jobs.get(id);
    if (!job) return;
    job.status = 'completed';
    job.lockedBy = null;
    job.lockedAt = null;
  }

  async markFailed(id: string, error: string): Promise<void> {
    const job = this.jobs.get(id);
    if (!job) return;
    job.status = 'failed';
    job.lastError = error.slice(0, 500);
    job.lockedBy = null;
    job.lockedAt = null;
  }

  async getSummary(): Promise<DurableQueueSummary> {
    const s: DurableQueueSummary = { backend: 'memory', queued: 0, running: 0, retryScheduled: 0, completed: 0, failed: 0 };
    for (const j of this.jobs.values()) {
      if (j.status === 'queued') s.queued++;
      else if (j.status === 'running') s.running++;
      else if (j.status === 'retry_scheduled') s.retryScheduled++;
      else if (j.status === 'completed') s.completed++;
      else if (j.status === 'failed') s.failed++;
    }
    return s;
  }
}

function mapRow(r: any): DurableJob {
  return {
    id: String(r.id),
    stage: r.stage,
    dedupeKey: String(r.dedupe_key),
    payload: (r.payload && typeof r.payload === 'object') ? r.payload : {},
    status: r.status,
    attempts: Number(r.attempts || 0),
    maxAttempts: Number(r.max_attempts || 4),
    nextRunAt: String(r.next_run_at),
    lastError: r.last_error ?? null,
    lockedBy: r.locked_by ?? null,
    lockedAt: r.locked_at ?? null,
  };
}

/**
 * PostgreSQL/Supabase-backed durable job store. Survives restarts without requiring Redis.
 */
export class PostgresJobStore implements DurableJobStore {
  constructor(private readonly supabase: SupabaseClient) {}

  async enqueue(input: {
    stage: JobStage;
    dedupeKey: string;
    payload: Record<string, unknown>;
    runAt?: Date;
    maxAttempts?: number;
  }): Promise<{ job: DurableJob; deduplicated: boolean }> {
    const { data: existing } = await this.supabase
      .from('match_processing_jobs')
      .select('*')
      .eq('stage', input.stage)
      .eq('dedupe_key', input.dedupeKey)
      .in('status', ['queued', 'running', 'retry_scheduled'])
      .maybeSingle();

    if (existing) {
      return { job: mapRow(existing), deduplicated: true };
    }

    const { data, error } = await this.supabase
      .from('match_processing_jobs')
      .insert({
        stage: input.stage,
        dedupe_key: input.dedupeKey,
        payload: input.payload,
        status: 'queued',
        max_attempts: input.maxAttempts ?? 4,
        next_run_at: (input.runAt ?? new Date()).toISOString(),
      })
      .select('*')
      .single();

    if (error) throw error;
    return { job: mapRow(data), deduplicated: false };
  }

  async claimDue(options: {
    workerId: string;
    stage?: JobStage;
    now?: Date;
    leaseMs?: number;
    limit?: number;
  }): Promise<DurableJob[]> {
    const now = options.now ?? new Date();
    const leaseCutoff = new Date(now.getTime() - (options.leaseMs ?? 10 * 60 * 1000)).toISOString();
    const limit = options.limit ?? 10;

    let query = this.supabase
      .from('match_processing_jobs')
      .select('*')
      .or(`and(status.in.(queued,retry_scheduled),next_run_at.lte.${now.toISOString()}),and(status.eq.running,locked_at.lte.${leaseCutoff})`)
      .order('next_run_at', { ascending: true })
      .limit(limit);

    if (options.stage) query = query.eq('stage', options.stage);
    const { data: rows, error } = await query;
    if (error || !rows?.length) return [];

    const claimed: DurableJob[] = [];
    for (const row of rows) {
      const { data: updated } = await this.supabase
        .from('match_processing_jobs')
        .update({
          status: 'running',
          attempts: Number(row.attempts || 0) + 1,
          locked_by: options.workerId,
          locked_at: now.toISOString(),
          updated_at: now.toISOString(),
        })
        .eq('id', row.id)
        .eq('status', row.status)
        .select('*')
        .maybeSingle();
      if (updated) claimed.push(mapRow(updated));
    }
    return claimed;
  }

  async scheduleRetry(input: {
    id: string;
    delayMs: number;
    error: string;
    now?: Date;
  }): Promise<DurableJob | null> {
    const now = input.now ?? new Date();
    const { data: row } = await this.supabase
      .from('match_processing_jobs')
      .select('*')
      .eq('id', input.id)
      .maybeSingle();
    if (!row) return null;

    const exhausted = Number(row.attempts || 0) >= Number(row.max_attempts || 4);
    const { data: updated } = await this.supabase
      .from('match_processing_jobs')
      .update({
        status: exhausted ? 'failed' : 'retry_scheduled',
        next_run_at: exhausted ? row.next_run_at : new Date(now.getTime() + Math.max(0, input.delayMs)).toISOString(),
        last_error: input.error.slice(0, 500),
        locked_by: null,
        locked_at: null,
        updated_at: now.toISOString(),
      })
      .eq('id', input.id)
      .select('*')
      .maybeSingle();

    return updated ? mapRow(updated) : null;
  }

  async markCompleted(id: string): Promise<void> {
    await this.supabase
      .from('match_processing_jobs')
      .update({ status: 'completed', locked_by: null, locked_at: null, updated_at: new Date().toISOString() })
      .eq('id', id);
  }

  async markFailed(id: string, error: string): Promise<void> {
    await this.supabase
      .from('match_processing_jobs')
      .update({
        status: 'failed',
        last_error: error.slice(0, 500),
        locked_by: null,
        locked_at: null,
        updated_at: new Date().toISOString(),
      })
      .eq('id', id);
  }

  async getSummary(): Promise<DurableQueueSummary> {
    const s: DurableQueueSummary = { backend: 'postgres', queued: 0, running: 0, retryScheduled: 0, completed: 0, failed: 0 };
    const { data, error } = await this.supabase.from('match_processing_jobs').select('status');
    if (error || !data) throw error || new Error('Unable to read match_processing_jobs');
    for (const r of data) {
      if (r.status === 'queued') s.queued++;
      else if (r.status === 'running') s.running++;
      else if (r.status === 'retry_scheduled') s.retryScheduled++;
      else if (r.status === 'completed') s.completed++;
      else if (r.status === 'failed') s.failed++;
    }
    return s;
  }
}
