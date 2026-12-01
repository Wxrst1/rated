import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { readFile,writeFile,mkdir,rm } from 'node:fs/promises';
import { join,resolve } from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { parseDemo } from '../lib/demoParser';
import { assertRoundMetricPublication } from '../lib/roundMetricPublication';
const hash=async(path:string)=>{const h=createHash('sha256');for await(const chunk of createReadStream(path))h.update(chunk);return h.digest('hex');};
async function main(){
  const root=resolve(process.argv.find(a=>a.startsWith('--root='))?.slice(7)||'');
  const shard=process.argv.find(a=>a.startsWith('--shard='))?.slice(8).split('/').map(Number);
  if(!shard||shard.length!==2||!shard.every(Number.isInteger)||shard[0]<0||shard[0]>=shard[1]||shard[1]>3)throw new Error('--root and --shard=N/3 required');
  const manifest=JSON.parse(await readFile(join(root,'manifest.json'),'utf8'));
  const prior=JSON.parse(await readFile(join(root,'counter-audit-merged.json'),'utf8'));
  const snapshot=JSON.parse(await readFile(join(root,'scoreboard-after-corrections.json'),'utf8'));
  const out=join(root,`round-metric-audit-${shard[0]}.json`),work=join(root,`round-metric-work-${shard[0]}`);
  await mkdir(work,{recursive:true});
  const report:any={version:1,databaseWrites:false,parserSha256:await hash('lib/demoParser.ts'),matches:[]};
  await writeFile(out,JSON.stringify(report),{flag:'wx'});
  for(const [index,archived] of manifest.outcomes.entries()){
    if(index%shard[1]!==shard[0])continue;
    const row:any={matchId:archived.matchId,state:'partial'};const demo=join(work,`${archived.matchId}.dem`);
    try{
      if(!['archived','archived-local'].includes(archived.status)){row.state='no-evidence';row.reason=archived.reason||archived.status;continue;}
      if(await hash(archived.archive)!==archived.sha256)throw new Error('Compressed archive hash changed');
      await promisify(execFile)('python',['-c','import bz2,gzip,sys\ns,t=sys.argv[1:]\nr=gzip.open if s.endswith(".gz") else bz2.open\nn=0\nwith r(s,"rb") as a,open(t,"xb") as b:\n while True:\n  c=a.read(1048576)\n  if not c: break\n  n+=len(c)\n  if n>805306368: raise ValueError("Demo too large")\n  b.write(c)\n',archived.archive,demo],{windowsHide:true,timeout:240000});
      row.demoSha256=await hash(demo);
      if(row.demoSha256!==prior.matches.find((m:any)=>m.matchId===row.matchId)?.demoSha256)throw new Error('Demo differs from preserved counter audit');
      const parsed=await parseDemo(demo);assertRoundMetricPublication(parsed);
      const saved=snapshot.matches.find((m:any)=>m.id===row.matchId);
      const roster=snapshot.players.filter((p:any)=>p.match_id===row.matchId);
      const same=parsed.scoreTeam1===saved.score_team1&&parsed.scoreTeam2===saved.score_team2;
      const reverse=parsed.scoreTeam1===saved.score_team2&&parsed.scoreTeam2===saved.score_team1;
      if(parsed.map!==saved.map||!same&&!reverse||parsed.players.length!==roster.length||new Set(parsed.players.map(p=>p.steamId)).size!==roster.length
        ||!parsed.players.every(p=>roster.some((s:any)=>s.steam_id===p.steamId&&s.kills===p.kills&&s.deaths===p.deaths)))throw new Error('Identity or corrected basic counts mismatch');
      row.map=parsed.map;row.quality=parsed.metricQuality;row.identityChecksPassed=true;
      row.state=parsed.metricQuality.status==='consistent'?'consistent':'partial';
      row.players=parsed.players.map(p=>({steamId:p.steamId,damage:p.damage,adr:p.adr,kast:p.kast}));
    }catch(error){row.reason=error.message;}
    finally{
      report.matches.push(row);await writeFile(out,JSON.stringify(report,null,2));
      await rm(demo,{force:true});console.log(JSON.stringify({match:row.matchId,state:row.state,reason:row.reason,adr:row.quality?.adr,kast:row.quality?.kast}));
    }
  }
}
main().catch(e=>{console.error(e.message);process.exitCode=1;});
