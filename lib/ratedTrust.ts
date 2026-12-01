/** Six neutral prior votes keep early feedback from setting the whole rating. */
export function ratedTrust(positiveVotes: unknown, totalVotes: unknown) {
  const total = Number(totalVotes);
  const positive = Number(positiveVotes);
  if (!Number.isSafeInteger(total) || total <= 0 || !Number.isSafeInteger(positive) || positive < 0 || positive > total) {
    return { score: null, total: 0, positive: 0 };
  }
  return { score: Math.round(100 * (positive + 3) / (total + 6)), total, positive };
}
