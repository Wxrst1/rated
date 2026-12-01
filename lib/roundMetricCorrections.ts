import type { RoundMetricAudit } from './roundMetrics';

/** Build a publication plan from preserved audit evidence, never from a new score guess. */
export function prepareRoundMetricCorrections(reports:any[],snapshot:any){
  const matches=reports.flatMap(r=>r.matches);
  if(matches.length!==snapshot.matches.length||new Set(matches.map(m=>m.matchId)).size!==matches.length
    ||snapshot.matches.some(m=>!matches.some(a=>a.matchId===m.id)))throw new Error('Incomplete or duplicate match audit');
  return matches.map(m=>{
    const saved=snapshot.matches.find(s=>s.id===m.matchId),roster=snapshot.players.filter(p=>p.match_id===m.matchId);
    // A broken life/health ledger can also invalidate the survival component.
    // Keep the original audit immutable and apply the stricter publication rule.
    const original:RoundMetricAudit=m.quality;
    const q:RoundMetricAudit=original?.adr.reasons.includes('health-ledger-mismatch')
      ? {...original,status:'partial',kast:{status:'partial',reasons:[...new Set([...original.kast.reasons,'survival-ledger-needs-review'])]}}
      : original;
    const publish=m.state==='consistent';
    if(publish && (!m.identityChecksPassed||!m.demoSha256||q?.version!==1||q.status!=='consistent'||q.adr.status!=='consistent'||q.kast.status!=='consistent'||!q.damageCountersVerified
      ||q.rounds.length!==saved.score_team1+saved.score_team2||new Set(q.rounds.map(r=>r.startTick)).size!==q.rounds.length
      ||Object.keys(q.players).length!==roster.length))throw new Error('Contradictory round evidence');
    const usable=Boolean(m.identityChecksPassed&&m.demoSha256&&q?.version===1);
    const publishAdr=usable&&q.adr.status==='consistent',publishKast=usable&&q.kast.status==='consistent';
    if((publishAdr||publishKast)&&(q.rounds.length!==saved.score_team1+saved.score_team2||Object.keys(q.players).length!==roster.length))throw new Error('Contradictory round evidence');
    const quality=usable?q:{version:1,status:'partial',independentlyValidated:false,damageCountersVerified:false,
      adr:{status:'partial',reasons:[m.reason||'round-metric-audit-incomplete',...(q?.adr.reasons||[])]},
      kast:{status:'partial',reasons:[m.reason||'round-metric-audit-incomplete',...(q?.kast.reasons||[])]}};
    const patches=roster.map(before=>{
      let fields={damage:null as number|null,adr:null as number|null,kast:null as number|null};
      if(publishAdr||publishKast){
        const p=q.players[before.steam_id],counter=q.damageCounterEvidence[before.steam_id];
        const rounds=q.rounds.flatMap(r=>r.players[before.steam_id]?[r.players[before.steam_id]]:[]);
        const damage=rounds.reduce((s,r)=>s+r.damage,0),kastRounds=rounds.filter(r=>r.kill||r.assist||r.survived||r.traded).length;
        if(!p||p.rounds!==rounds.length||!rounds.length
          ||(publishAdr&&(!q.damageCountersVerified||!counter||!counter.matches||counter.final-counter.baseline!==damage||p.damage!==damage||p.adr!==Math.round(damage/rounds.length*10)/10
            ||!rounds.every(r=>Number.isInteger(r.damage)&&r.damage>=0)))
          ||(publishKast&&(p.kastRounds!==kastRounds||p.kast!==Math.round(kastRounds/rounds.length*1000)/10
            ||!rounds.every(r=>[r.kill,r.assist,r.survived,r.traded].every(v=>typeof v==='boolean')))))
          throw new Error('Player evidence does not reconstruct ADR/KAST');
        fields={damage:publishAdr?p.damage:null,adr:publishAdr?p.adr:null,kast:publishKast?p.kast:null};
      }
      return {before,fields};
    });
    return {matchId:m.matchId,quality,patches,publish,publishAdr,publishKast,demoSha256:m.demoSha256||null};
  });
}
