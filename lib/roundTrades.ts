export type TradeDeath = { killer: string; tick: number; team: number };

export function findTradeDeaths(
  deaths: ReadonlyMap<string, TradeDeath>, killedPlayer: string, team: number, tick: number, windowTicks: number,
): string[] {
  if (team !== 2 && team !== 3) return [];
  return Array.from(deaths).filter(([, death]) =>
    death.killer === killedPlayer && death.team === team &&
    tick >= death.tick && tick - death.tick <= windowTicks,
  ).map(([steamId]) => steamId);
}
