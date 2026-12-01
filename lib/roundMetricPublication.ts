import type { ParsedMatch } from './demoParser';

/** Runs before the first database write, including reprocessing. */
export function assertRoundMetricPublication(parsed: ParsedMatch) {
  if (!Number.isSafeInteger(parsed.totalRounds) || parsed.totalRounds < 1) throw new Error('Invalid completed round count');
  // Scores and completed-round count must use the same denominator, including overtime.
  if (parsed.scoreTeam1 != null && parsed.scoreTeam2 != null && parsed.totalRounds !== parsed.scoreTeam1 + parsed.scoreTeam2) throw new Error('Completed rounds disagree with final score');
  const q=parsed.metricQuality;
  if(!q || q.version!==1 || q.rounds.length!==parsed.totalRounds && q.status!=='partial') throw new Error('Missing or contradictory round metric evidence');
  for(const p of parsed.players) {
    const checked=q.players[p.steamId];
    if(q.adr.status==='consistent') {
      if(!q.damageCountersVerified||!checked||checked.adr==null||p.adr!==checked.adr||p.damage!==checked.damage) throw new Error('ADR publication disagrees with evidence');
    } else if(p.adr!=null||p.damage!=null) throw new Error('Partial ADR must not be published as a number');
    if(q.kast.status==='consistent') {
      if(!checked||checked.kast==null||p.kast!==checked.kast) throw new Error('KAST publication disagrees with evidence');
    } else if(p.kast!=null) throw new Error('Partial KAST must not be published as a number');
  }
}
