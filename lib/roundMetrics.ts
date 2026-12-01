/** Rated definitions, not a claim of parity with any other provider. */
export const ROUND_METRICS_VERSION = 1;
export type RoundMetricEvent = Record<string, any> & { tick: number; is_warmup_period?: boolean };
export type RoundRoster = { tick: number; players: { steamId: string; team: number; health: number }[] };
export type MetricState = 'consistent' | 'partial';
export type RoundMetricAudit = ReturnType<typeof calculateRoundMetrics>;
const id = (v: unknown) => typeof v === 'string' && /^\d{17}$/.test(v) ? v : null;
const side = (v: unknown) => v === 2 || v === 3;
const winnerSide = (v: unknown) => v === 'CT' ? 3 : v === 'T' ? 2 : Number(v);

export function calculateRoundMetrics(input: {
  starts: RoundMetricEvent[]; ends: RoundMetricEvent[]; matchStarts: RoundMetricEvent[];
  freezeEnds?: RoundMetricEvent[];
  hurts: RoundMetricEvent[]; deaths: RoundMetricEvent[]; rosters: RoundRoster[];
  expectedRounds: number; tickRate: number;
}) {
  const issues = new Set<string>();
  const startTick = input.matchStarts.find(e => e.is_warmup_period === false)?.tick;
  if (!Number.isSafeInteger(startTick)) issues.add('missing-match-start');
  if (!Number.isFinite(input.tickRate) || input.tickRate <= 0) issues.add('missing-tick-rate');
  const starts = input.starts.filter(e => e.is_warmup_period === false && e.tick >= startTick).sort((a,b)=>a.tick-b.tick);
  // The match-start announcement may arrive inside the first round's freeze time.
  if (startTick != null && starts[0]?.tick !== startTick) starts.unshift({tick:startTick,is_warmup_period:false});
  const ends = input.ends.filter(e => e.is_warmup_period === false && e.tick >= startTick && side(winnerSide(e.winner))).sort((a,b)=>a.tick-b.tick);
  const players: Record<string, { rounds: number; damage: number; kastRounds: number; adr: number | null; kast: number | null }> = {};
  const rounds: { startTick: number; endTick: number; players: Record<string, { damage: number; kill: boolean; assist: boolean; survived: boolean; traded: boolean }> }[] = [];
  const damageIssues = new Set<string>(), kastIssues = new Set<string>();
  const diagnostics: any[]=[];
  const note=(kind:string,detail:any)=>{if(diagnostics.length<30)diagnostics.push({kind,...detail});};
  for (let i=0;i<starts.length;i++) {
    const start=starts[i], next=starts[i+1]?.tick ?? Infinity;
    const roundEnds=ends.filter(e=>e.tick>=start.tick && e.tick<next);
    if (!roundEnds.length) { issues.add('unfinished-or-restarted-round'); continue; }
    if (roundEnds.length!==1) { issues.add('duplicate-round-end'); continue; }
    const end=roundEnds[0];
    // Post-round damage firing on the exact tick of the next round_start occurs before the health reset and belongs to the previous round.
    const minEventTick=i===0?start.tick:start.tick+1;
    const freezeEnd=input.freezeEnds?.find(e=>e.is_warmup_period===false&&e.tick>=start.tick&&e.tick<=end.tick)?.tick;
    const freezeRoster=freezeEnd!=null?input.rosters.find(r=>r.tick===freezeEnd&&r.players.length>0):undefined;
    const hasPreFreezeHurt=freezeEnd!=null&&input.hurts.some(e=>e.tick>=minEventTick&&e.tick<=freezeEnd);
    const useFreezeRoster=Boolean(freezeRoster&&!hasPreFreezeHurt);
    const firstCombat=Math.min(...[...input.hurts,...input.deaths].filter(e=>e.tick>=minEventTick&&e.tick<=end.tick).map(e=>e.tick),end.tick);
    const roster=useFreezeRoster
      ? freezeRoster
      : input.rosters.filter(r=>r.tick>=start.tick&&r.tick<firstCombat).sort((a,b)=>b.tick-a.tick)[0];
    if (!roster?.players.length) { issues.add('missing-round-roster'); continue; }
    const eventStartTick=useFreezeRoster&&freezeEnd!=null?freezeEnd+1:minEventTick;
    const states=new Map<string,{team:number;health:number;damage:number;kill:boolean;assist:boolean;survived:boolean;traded:boolean}>();
    for(const p of roster.players) {
      if (!id(p.steamId)||!side(p.team)||!Number.isInteger(p.health)||p.health<0||p.health>100||states.has(p.steamId)) { issues.add('invalid-round-roster');note('roster',{tick:roster.tick,player:p});continue; }
      states.set(p.steamId,{team:p.team,health:p.health,damage:0,kill:false,assist:false,survived:p.health>0,traded:false});
    }
    const recent=new Map<string,{killer:string;tick:number;team:number}>();
    const events: (RoundMetricEvent & {kind:string})[]=[...input.hurts.map(e=>({...e,kind:'hurt'})),...input.deaths.map(e=>({...e,kind:'death'}))]
      .filter(e=>e.tick>=eventStartTick&&e.tick<=next).sort((a,b)=>a.tick-b.tick); // scoreboard damage includes the post-round interval
    for(const e of events) {
      if(e.is_warmup_period!==false) { issues.add('unknown-or-conflicting-event-phase');continue; }
      const victim=id(e.user_steamid), attacker=id(e.attacker_steamid);
      const v=states.get(victim),a=states.get(attacker);
      if(!v) { issues.add('event-player-missing-from-round-roster');continue; }
      if(e.user_team_num!==v.team||(attacker&&(!a||e.attacker_team_num!==a.team))) { issues.add('event-team-conflicts-with-round-roster');continue; }
      if(e.kind==='hurt') {
        const amount=e.dmg_health, remaining=e.health;
        if(!Number.isInteger(amount)||amount<0||!Number.isInteger(remaining)||remaining<0||remaining>100) { damageIssues.add('invalid-health-event');continue; }
        // These demos contain one-point differences between reported damage and
        // observed health loss. Use health loss; larger gaps remain unexplained.
        const effective=v.health-remaining;
        if(effective<0||Math.abs(effective-Math.min(amount,v.health))>1) {
          damageIssues.add('health-ledger-mismatch');kastIssues.add('survival-ledger-needs-review');
          note('health',{tick:e.tick,victim,previous:v.health,amount,remaining});
        }
        v.health=remaining;
        if(a&&attacker!==victim&&a.team!==v.team) a.damage+=effective;
      } else {
        if(e.tick>end.tick) {v.health=0;continue;} // KAST survival is fixed at round_end
        v.survived=false;v.health=0;
        if(a&&attacker!==victim&&a.team!==v.team) {
          a.kill=true;
          for(const [sid,death] of recent) if(death.killer===victim&&death.team===a.team&&e.tick-death.tick<=input.tickRate*3) {
            states.get(sid).traded=true;recent.delete(sid);
          }
          recent.set(victim,{killer:attacker,tick:e.tick,team:v.team});
          const assister=id(e.assister_steamid);
          if(assister&&assister!==attacker&&assister!==victim) {
            const assist=states.get(assister);
            if(!assist||(side(e.assister_team_num)&&e.assister_team_num!==assist.team)) {kastIssues.add('unconfirmed-assister-team');note('assist',{tick:e.tick,assister,roundTeam:assist?.team,eventTeam:e.assister_team_num,attackerTeam:a.team});}
            else if(assist.team===a.team) assist.assist=true; // opponent flash assists are not friendly KAST credit
          }
        }
      }
    }
    const detail: typeof rounds[number]={startTick:start.tick,endTick:end.tick,players:{}};
    for(const [sid,s] of states) {
      const p=players[sid]??={rounds:0,damage:0,kastRounds:0,adr:null,kast:null};
      p.rounds++;p.damage+=s.damage;if(s.kill||s.assist||s.survived||s.traded)p.kastRounds++;
      detail.players[sid]={damage:s.damage,kill:s.kill,assist:s.assist,survived:s.survived,traded:s.traded};
    }
    rounds.push(detail);
  }
  if(rounds.length!==input.expectedRounds||rounds.length!==ends.length) issues.add('round-count-mismatch');
  const adrReasons=[...issues,...damageIssues],kastReasons=[...issues,...kastIssues];
  for(const p of Object.values(players)) {
    p.adr=adrReasons.length||!p.rounds?null:Math.round(p.damage/p.rounds*10)/10;
    p.kast=kastReasons.length||!p.rounds?null:Math.round(p.kastRounds/p.rounds*1000)/10;
  }
  return {version:ROUND_METRICS_VERSION,definition:'enemy-effective-health-damage including post-round interval; round-start participants; K/A/S at round end or traded within 3 seconds',
    status:(adrReasons.length||kastReasons.length?'partial':'consistent') as MetricState,
    adr:{status:(adrReasons.length?'partial':'consistent') as MetricState,reasons:adrReasons},
    kast:{status:(kastReasons.length?'partial':'consistent') as MetricState,reasons:kastReasons},
    independentlyValidated:false,damageCountersVerified:false,damageCounterEvidence:{} as Record<string,{baseline:number;final:number;matches:boolean}>,diagnostics,rounds,players};
}

export function reconcileRoundDamage(q: RoundMetricAudit, counters: Record<string,{baseline?:number;final?:number}>) {
  const failures:string[]=[];
  for(const [sid,p] of Object.entries(q.players)) {
    const c=counters[sid];
    if(!c||![c.baseline,c.final].every(n=>Number.isSafeInteger(n)&&n>=0)) {failures.push('missing-damage-counter');continue;}
    const matches=c.final-c.baseline===p.damage;
    q.damageCounterEvidence[sid]={baseline:c.baseline,final:c.final,matches};
    if(!matches)failures.push('damage-counter-mismatch');
  }
  q.damageCountersVerified=Object.keys(q.players).length>0&&!failures.length;
  if(!q.damageCountersVerified) {
    q.status='partial';q.adr.status='partial';q.adr.reasons=[...new Set([...q.adr.reasons,...failures])];
    for(const p of Object.values(q.players))p.adr=null;
  }
  return q;
}
