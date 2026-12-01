/** Internal consistency only: this cannot independently verify a demo. */
export function expectedResult(score1: number, score2: number, group: number): 'WIN' | 'LOSS' | 'TIE' {
  if (![score1, score2].every(n => Number.isSafeInteger(n) && n >= 0) || ![0, 1].includes(group)) {
    throw new Error('Unconfirmed score or player team group');
  }
  if (score1 === score2) return 'TIE';
  return (group === 0 ? score1 > score2 : score2 > score1) ? 'WIN' : 'LOSS';
}

export function scoreboardIssues(match: any, players: any[]): string[] {
  const issues: string[] = [];
  const seen = new Set<string>();
  const count = (n: unknown) => typeof n === 'number' && Number.isSafeInteger(n) && n >= 0;
  if (![match.score_team1, match.score_team2].every(count)) issues.push('invalid-score');
  if (!count(match.rounds_played) || match.rounds_played !== match.score_team1 + match.score_team2) issues.push('round-total-mismatch');
  for (const p of players) {
    const tag = String(p.steam_id);
    if (!/^\d{17}$/.test(tag) || seen.has(tag)) issues.push(`${tag}:invalid-or-duplicate-player`);
    seen.add(tag);
    try {
      if (p.result !== expectedResult(match.score_team1, match.score_team2, p.team_group)) issues.push(`${tag}:result-mismatch`);
    } catch { issues.push(`${tag}:unconfirmed-team-or-score`); }
    if (![p.kills, p.deaths, p.assists, p.headshots].every(count)) issues.push(`${tag}:invalid-counters`);
    else {
      if (p.headshots > p.kills) issues.push(`${tag}:headshots-exceed-kills`);
      const kd = Math.round(p.kills / Math.max(1, p.deaths) * 100) / 100;
      if (typeof p.kd !== 'number' || Math.abs(p.kd - kd) > 0.005) issues.push(`${tag}:kd-mismatch`);
      if (p.plus_minus !== p.kills - p.deaths) issues.push(`${tag}:plus-minus-mismatch`);
      if (![p.kills_3, p.kills_4, p.kills_5].every(count)) issues.push(`${tag}:invalid-multikills`);
      else if (p.kills_3 * 3 + p.kills_4 * 4 + p.kills_5 * 5 > p.kills) issues.push(`${tag}:multikills-exceed-kills`);
    }
  }
  return issues;
}

/** Only propose metadata repairs when the saved round audit agrees with both scores. */
export function confirmedRoundTotal(match: any): number | null {
  const q = match.quality;
  const total = match.score_team1 + match.score_team2;
  if (![match.score_team1, match.score_team2].every(n => Number.isSafeInteger(n) && n >= 0)
    || q?.version !== 1 || q.status !== 'consistent' || !Array.isArray(q.rounds)
    || total < 1 || q.rounds.length !== total) return null;
  let previousEnd = -1;
  for (const r of q.rounds) {
    if (!Number.isSafeInteger(r.startTick) || !Number.isSafeInteger(r.endTick)
      || r.startTick <= previousEnd || r.endTick < r.startTick) return null;
    previousEnd = r.endTick;
  }
  return total;
}
