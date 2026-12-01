/** An explicit selection wins; otherwise follow the profile/link before falling back. */
export function selectMatchPlayer<T extends {steamId:string}>(players:T[],selected:string|null,profilePlayer?:string|null):T|undefined {
  return players.find(p=>p.steamId===selected)||players.find(p=>p.steamId===profilePlayer)||players[0];
}
