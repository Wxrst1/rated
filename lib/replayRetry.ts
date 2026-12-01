const WARMUP_MS = 30 * 60 * 1000;

export function replayWarmupWait(playedAt: Date, attemptNumber: number, now = Date.now()): number {
  if (attemptNumber === 0) return Math.max(0, WARMUP_MS - (now - playedAt.getTime()));
  // The queue has already waited for the retry delay before calling us again.
  return 0;
}
