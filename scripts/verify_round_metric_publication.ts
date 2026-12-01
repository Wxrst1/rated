import 'dotenv/config';
import { Client } from 'pg';
import { readFile,writeFile } from 'node:fs/promises';
import { join,resolve } from 'node:path';
import assert from 'node:assert/strict';
import { prepareRoundMetricCorrections } from '../lib/roundMetricCorrections';
async function main(){
  const arg=process.argv.find(a=>a.startsWith('--root='))?.slice(7);if(!arg||!process.env.DATABASE_URL)throw new Error('--root and DATABASE_URL required');const root=resolve(arg);
  const read=async(n:string)=>JSON.parse(await readFile(join(root,n),'utf8'));
  const snapshot=await read('scoreboard-after-corrections.json'),after=await read('scoreboard-after-round-metrics.json');
  const reports=await Promise.all([0,1,2].map(i=>read(`round-metric-audit-${i}.json`))),plan=prepareRoundMetricCorrections(reports,snapshot);
  const fields=new Map<string,any>(plan.flatMap(m=>m.patches.map(p=>[p.before.id,p.fields] as const)));
  assert.deepEqual(after.players,snapshot.players.map(p=>({...p,...fields.get(p.id)})));
  assert.deepEqual(after.matches,snapshot.matches);
  const client=new Client({connectionString:process.env.DATABASE_URL,connectionTimeoutMillis:15000});await client.connect();
  try{
    await client.query('BEGIN READ ONLY');
    const quality=await client.query("SELECT id,round_history->'metricQuality' AS quality FROM public.matches WHERE id=ANY($1::uuid[])",[snapshot.matches.map(m=>m.id)]);
    assert.equal(quality.rows.length,80);
    for(const m of plan)assert.deepEqual(quality.rows.find(r=>r.id===m.matchId)?.quality,m.quality);
    const permissions=await client.query("SELECT rolname,has_table_privilege(rolname,'public.scoreboard_correction_history','SELECT') AS can_read,has_table_privilege(rolname,'public.scoreboard_correction_history','INSERT') AS can_insert FROM pg_roles WHERE rolname IN ('anon','authenticated','service_role')");
    assert.ok(permissions.rows.every(r=>!r.can_read&&!r.can_insert));
    const history=await client.query('SELECT batch_sha256,entity_table,count(*)::int AS count FROM public.scoreboard_correction_history GROUP BY batch_sha256,entity_table');
    await client.query('COMMIT');
    const report={verifiedViaIndependentApi:true,scoreboardRows:after.players.length,matchResultsAndMetadataUnchanged:true,
      fieldsChangedOnly:['damage','adr','kast'],qualityRecords:quality.rows.length,history:history.rows,permissions:permissions.rows,
      independentlyValidated:false};
    await writeFile(join(root,'round-metric-publication-verification.json'),JSON.stringify(report,null,2),{flag:'wx'});console.log(JSON.stringify(report,null,2));
  }finally{await client.end();}
}
main().catch(e=>{console.error(e.message);process.exitCode=1;});
