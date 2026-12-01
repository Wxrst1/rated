import 'dotenv/config';
import { Client } from 'pg';
import { readFile,writeFile } from 'node:fs/promises';
import { join,resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { prepareRoundMetricCorrections } from '../lib/roundMetricCorrections';
const sha=(s:string)=>createHash('sha256').update(s).digest('hex');
async function main(){
  const arg=process.argv.find(a=>a.startsWith('--root='))?.slice(7);if(!arg||!process.env.DATABASE_URL)throw new Error('--root and DATABASE_URL required');
  const root=resolve(arg),apply=process.argv.includes('--apply');
  const names=['round-metric-audit-0.json','round-metric-audit-1.json','round-metric-audit-2.json','scoreboard-after-corrections.json'];
  const raw=await Promise.all(names.map(n=>readFile(join(root,n),'utf8'))),reports=raw.slice(0,3).map(s=>JSON.parse(s)),snapshot=JSON.parse(raw[3]);
  const parserSha256=sha(await readFile('lib/demoParser.ts','utf8'));
  if(reports.some(r=>r.databaseWrites!==false||r.parserSha256!==parserSha256))throw new Error('Mixed or changed parser versions');
  const evidence={parserSha256,publicationPolicySha256:sha(await readFile('lib/roundMetricCorrections.ts','utf8')),
    publicationMetricDefinitionSha256:sha(await readFile('lib/roundMetrics.ts','utf8')),
    files:Object.fromEntries(names.map((n,i)=>[n,sha(raw[i])])),scope:'ADR and KAST automated round checks; stricter survival guard at publication; advanced rating not recalculated'};
  const batch=sha(JSON.stringify(evidence)),plan=prepareRoundMetricCorrections(reports,snapshot);
  const client=new Client({connectionString:process.env.DATABASE_URL,connectionTimeoutMillis:15000});await client.connect();
  let committed=false;
  try{
    await client.query('BEGIN');await client.query("SET LOCAL lock_timeout='10s'");await client.query("SET LOCAL statement_timeout='60s'");
    await client.query('LOCK TABLE public.player_match_stats, public.players, public.matches IN SHARE ROW EXCLUSIVE MODE');
    const current=await client.query('SELECT to_jsonb(s) AS row FROM public.player_match_stats s WHERE match_id=ANY($1::uuid[]) ORDER BY match_id,steam_id',[snapshot.matches.map(m=>m.id)]);
    if(!isDeepStrictEqual(current.rows.map(r=>r.row),snapshot.players))throw new Error('Audited scoreboard changed; no publication');
    await client.query(await readFile(new URL('../migrations/20261120_round_metric_history.sql',import.meta.url),'utf8'));
    const history=async(table:string,id:string,before:any,after:any,detail:any)=>client.query('INSERT INTO public.scoreboard_correction_history (batch_sha256,entity_table,entity_id,before_row,after_row,evidence) VALUES ($1,$2,$3,$4,$5,$6)',[batch,table,id,before,after,{...evidence,...detail}]);
    let changed=0,unavailable=0;
    for(const m of plan){
      for(const p of m.patches){
        const expected={...p.before,...p.fields};if(isDeepStrictEqual(expected,p.before))continue;
        const after=(await client.query('UPDATE public.player_match_stats s SET damage=$2,adr=$3,kast=$4 WHERE id=$1 RETURNING to_jsonb(s) AS row',[p.before.id,p.fields.damage,p.fields.adr,p.fields.kast])).rows[0]?.row;
        if(!isDeepStrictEqual(after,expected))throw new Error('Unexpected field changed while publishing metrics');
        await history('player_match_stats',p.before.id,p.before,after,{demoSha256:m.demoSha256,metricState:m.publish?'consistent':'partial'});changed++;
      }
      if(!m.publish)unavailable++;
      const before=(await client.query("SELECT id,round_history->'metricQuality' AS quality FROM public.matches WHERE id=$1 FOR UPDATE",[m.matchId])).rows[0];
      if(!before)throw new Error('Match disappeared');
      await client.query("UPDATE public.matches SET round_history=jsonb_set(COALESCE(round_history,'{}'::jsonb),'{metricQuality}',$2::jsonb,true) WHERE id=$1",[m.matchId,JSON.stringify(m.quality)]);
      await history('matches',m.matchId,{id:m.matchId,metricQuality:before.quality},{id:m.matchId,metricQuality:m.quality},{scope:'metricQuality field only; other match fields preserved'});
    }
    for(const steamId of [...new Set(snapshot.players.map(p=>p.steam_id))].sort()){
      const before=(await client.query('SELECT to_jsonb(p) AS row FROM public.players p WHERE steam_id=$1 FOR UPDATE',[steamId])).rows[0]?.row;if(!before)continue;
      const after=(await client.query('UPDATE public.players p SET avg_adr=s.adr,avg_kast=s.kast FROM (SELECT avg(adr)::float8 AS adr,avg(kast)::float8 AS kast FROM public.player_match_stats WHERE steam_id=$1) s WHERE p.steam_id=$1 RETURNING to_jsonb(p) AS row',[steamId])).rows[0].row;
      if(!isDeepStrictEqual(before,after))await history('players',before.id,before,after,{scope:'existing ADR/KAST summary means'});
    }
    const final=await client.query('SELECT to_jsonb(s) AS row FROM public.player_match_stats s WHERE match_id=ANY($1::uuid[]) ORDER BY match_id,steam_id',[snapshot.matches.map(m=>m.id)]);
    const patches=new Map<string,Record<string,number|null>>(plan.flatMap(m=>m.patches.map(p=>[p.before.id,p.fields] as const)));
    if(!isDeepStrictEqual(final.rows.map(r=>r.row),snapshot.players.map(p=>({...p,...patches.get(p.id)}))))throw new Error('Unrelated scoreboard values changed');
    await client.query(apply?'COMMIT':'ROLLBACK');
    committed=apply;
    const report={batch,committed:apply,matchesWithConsistentMetrics:plan.length-unavailable,matchesWithConsistentAdr:plan.filter(m=>m.publishAdr).length,
      matchesWithConsistentKast:plan.filter(m=>m.publishKast).length,partialMatches:unavailable,changedPlayerRows:changed,basicCountsPreserved:true,evidence};
    console.log(JSON.stringify(report,null,2));await writeFile(join(root,`round-metric-${apply?'published':'dry-run'}-${Date.now()}.json`),JSON.stringify(report,null,2),{flag:'wx'});
  }catch(e){if(!committed)await client.query('ROLLBACK');else console.error('Database commit succeeded; local report writing failed.');throw e;}finally{await client.end();}
}
main().catch(e=>{console.error(e.message);process.exitCode=1;});
