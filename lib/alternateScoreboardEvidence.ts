import { DemoReader, EntityMode } from 'cs2parser';

export const alternateCounterPaths = {
  kills: 'CCSPlayerController.CCSPlayerController_ActionTrackingServices.m_matchStats.m_iKills',
  deaths: 'CCSPlayerController.CCSPlayerController_ActionTrackingServices.m_matchStats.m_iDeaths',
  headshots: 'CCSPlayerController.CCSPlayerController_ActionTrackingServices.m_matchStats.m_iHeadShotKills',
};

export function directControllerCounters(properties: Record<string, unknown>) {
  const counters = Object.fromEntries(Object.entries(alternateCounterPaths).map(([name, property]) => [name, properties[property]]));
  return Object.values(counters).every(value => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0)
    ? counters : null;
}

/** Read actual entity values, never the helper getters' missing-value defaults. */
export async function readAlternateScoreboardEvidence(path: string) {
  const reader = new DemoReader();
  const deaths: any[] = [];
  const rounds: any[] = [];
  const starts: any[] = [];
  const counterRows: any[] = [];
  let nextCapture: number | null = null;
  const capture = (tick: number) => {
    for (const player of reader.playerControllers) {
      if (!/^\d{17}$/.test(player.steamId)) continue;
      const properties = player.entity?.properties as Record<string, unknown> | undefined;
      if (!properties) continue;
      const counters = directControllerCounters(properties);
      if (!counters) continue;
      counterRows.push({ tick, steamid: player.steamId, ...counters });
    }
  };
  for (const [name, target] of [['player_death', deaths], ['round_end', rounds], ['round_announce_match_start', starts]] as const) {
    reader.gameEvents.on(name, (event: any) => {
      const { player, attackerPlayer, assisterPlayer, ...fields } = event;
      target.push({ ...fields, tick: reader.currentTick,
        is_warmup_period: reader.gameRules?.isWarmup,
        user_steamid: player?.steamId, user_team_num: player?.teamNumber,
        attacker_steamid: attackerPlayer?.steamId, attacker_team_num: attackerPlayer?.teamNumber,
        assister_steamid: assisterPlayer?.steamId });
      nextCapture = reader.currentTick + 1;
    });
  }
  reader.on('tickend', tick => {
    if (tick % 64 === 0 || (nextCapture !== null && tick >= nextCapture)) {
      capture(tick);
      nextCapture = null;
    }
  });
  const outcome = await reader.parseDemo(path, { entities: EntityMode.ALL });
  if (outcome.status !== 'complete' || !deaths.length || !rounds.length) throw new Error('Alternate scoreboard evidence is incomplete');
  capture(reader.currentTick);
  return { deaths, rounds, starts, counterRows, counterPaths: alternateCounterPaths };
}
