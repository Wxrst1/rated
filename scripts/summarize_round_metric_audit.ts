import { readFile,writeFile } from 'node:fs/promises';
import { join,resolve } from 'node:path';
import { prepareRoundMetricCorrections } from '../lib/roundMetricCorrections';
async function main(){
  const arg=process.argv.find(a=>a.startsWith('--root='))?.slice(7);if(!arg)throw new Error('--root required');const root=resolve(arg);
  const reports=await Promise.all([0,1,2].map(i=>readFile(join(root,`round-metric-audit-${i}.json`),'utf8').then(s=>JSON.parse(s))));
  const matches=reports.flatMap(r=>r.matches),snapshot=JSON.parse(await readFile(join(root,'scoreboard-after-corrections.json'),'utf8'));
  if(new Set(matches.map(m=>m.matchId)).size!==matches.length)throw new Error('Duplicate audit match');
  const ids=new Set(matches.map(m=>m.matchId));
  const plan=prepareRoundMetricCorrections(reports,{matches:snapshot.matches.filter(m=>ids.has(m.id)),players:snapshot.players.filter(p=>ids.has(p.match_id))});
  const byId=new Map(plan.map(m=>[m.matchId,m]));
  const counts={consistent:0,partial:0,noEvidence:0};const diffs:any[]=[];
  for(const m of matches){
    if(m.state==='consistent')counts.consistent++;else if(m.state==='no-evidence')counts.noEvidence++;else counts.partial++;
    for(const p of snapshot.players.filter(s=>s.match_id===m.matchId)){
      const proposed=byId.get(m.matchId).patches.find(s=>s.before.id===p.id).fields;
      for(const field of ['damage','adr','kast']){
        const next=proposed[field];
        if(p[field]!==next)diffs.push({matchId:m.matchId,steamId:p.steam_id,field,before:p[field],after:next,state:m.state});
      }
    }
  }
  const summary={complete:matches.length===snapshot.matches.length,processed:matches.length,total:snapshot.matches.length,counts,
    consistentPlayerRows:matches.filter(m=>m.state==='consistent').reduce((n,m)=>n+m.players.length,0),
    matchesWithConsistentAdr:plan.filter(m=>m.publishAdr).length,matchesWithConsistentKast:plan.filter(m=>m.publishKast).length,differences:diffs.length,
    mapCoverage:[...new Set(matches.filter(m=>m.state==='consistent').map(m=>m.map))].sort(),
    exceptions:matches.filter(m=>m.state!=='consistent').map(m=>({matchId:m.matchId,state:m.state,reason:m.reason,adr:byId.get(m.matchId).quality.adr,kast:byId.get(m.matchId).quality.kast})),
    databaseWrites:false,independentlyValidated:false,parserVersions:[...new Set(reports.map(r=>r.parserSha256))]};
  await writeFile(join(root,'round-metric-summary.json'),JSON.stringify(summary,null,2));
  await writeFile(join(root,'round-metric-differences.csv'),'match_id,steam_id,field,before,after,state\n'+diffs.map(d=>[d.matchId,d.steamId,d.field,d.before??'',d.after??'',d.state].join(',')).join('\n')+'\n');
  await writeFile(join(root,'ROUND-METRICS-REPORT.md'),`# ADR/KAST — auditoria por ronda\n\n${summary.processed}/${summary.total} partidas examinadas. ${counts.consistent} com verificações consistentes, ${counts.partial} parciais e ${counts.noEvidence} sem demo.\n\n${summary.consistentPlayerRows} registos de jogadores com dano reconciliado e KAST reconstruído por ronda. Mapas: ${summary.mapCoverage.join(', ')}.\n\nOs números são comparados com o snapshot posterior às correções de kills. O CSV conserva as diferenças por jogador. Não há escritas na base de dados nesta auditoria. A publicação exige o lote completo e cria histórico privado.\n\nO dano consistente coincide exatamente com o contador final menos o contador inicial. KAST segue a definição Rated v1; as verificações automáticas não equivalem a revisão independente de todas as rondas. Rating e métricas avançadas permanecem fora desta validação.\n\n## Exceções\n\n${summary.exceptions.map(e=>`- ${e.matchId}: ${e.state}; ${e.reason||JSON.stringify({adr:e.adr,kast:e.kast})}`).join('\n')}\n`);
  console.log(JSON.stringify(summary,null,2));
}
main().catch(e=>{console.error(e.message);process.exitCode=1;});
