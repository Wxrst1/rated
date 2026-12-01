/** Observations only: event categories do not certify the final scoreboard. */
export type DeathObservation = {
  tick?: number; attacker_steamid?: unknown; user_steamid?: unknown;
  attacker_team_num?: unknown; user_team_num?: unknown; is_warmup_period?: unknown;
  weapon?: string;
};
export function classifyDeath(event: DeathObservation) {
  const attacker = String(event.attacker_steamid ?? '0');
  const victim = String(event.user_steamid ?? '0');
  const attackerTeam = Number(event.attacker_team_num);
  const victimTeam = Number(event.user_team_num);
  const phase = event.is_warmup_period === true ? 'warmup'
    : event.is_warmup_period === false ? 'non-warmup' : 'unknown';
  const kind = victim === '0' || !victim ? 'unclassified'
    : attacker === victim ? 'suicide'
    : attacker === '0' || !attacker ? 'world'
    : ![2, 3].includes(attackerTeam) || ![2, 3].includes(victimTeam) ? 'unclassified'
    : attackerTeam === victimTeam ? 'team-kill' : 'enemy-kill';
  return { tick: event.tick, attacker, victim, attackerTeam, victimTeam, phase, kind, weapon: event.weapon };
}

export function parseScoreboardDifference(value: string) {
  const match = /^(\d{17}): saved (\d+)\/(\d+), replay (\d+)\/(\d+)$/.exec(value);
  if (!match) throw new Error(`Unrecognized scoreboard difference: ${value}`);
  const [, steamId, savedKills, savedDeaths, replayKills, replayDeaths] = match;
  return { steamId, savedKills: Number(savedKills), savedDeaths: Number(savedDeaths),
    replayKills: Number(replayKills), replayDeaths: Number(replayDeaths),
    killDelta: Number(replayKills) - Number(savedKills), deathDelta: Number(replayDeaths) - Number(savedDeaths) };
}

export function killCountEvidence(savedKills: unknown, enemyKills: number, teamKills: number, engineKills: unknown) {
  const valid = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
  return {
    savedIncludesTeamKills: valid(savedKills) && valid(enemyKills) && valid(teamKills)
      ? savedKills - enemyKills === teamKills : null,
    engineMatchesEnemyKills: valid(engineKills) && valid(enemyKills) ? engineKills === enemyKills : null,
    savedMatchesEngine: valid(savedKills) && valid(engineKills) ? savedKills === engineKills : null,
  };
}

export function killAccountingStatus(savedKills: unknown, enemyKills: number, teamKills: number, engineKills: unknown) {
  const evidence = killCountEvidence(savedKills, enemyKills, teamKills, engineKills);
  if (evidence.engineMatchesEnemyKills === null || evidence.savedMatchesEngine === null) return 'missing-evidence';
  if (evidence.engineMatchesEnemyKills !== true) return 'unreconciled-events';
  if (evidence.savedMatchesEngine) return teamKills > 0 ? 'already-excludes-team-kills' : 'no-team-kills-control';
  return teamKills > 0 && evidence.savedIncludesTeamKills ? 'includes-team-kills' : 'unexplained-difference';
}
