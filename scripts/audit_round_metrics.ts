import { parseDemo } from '../lib/demoParser';
import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { resolve } from 'node:path';
import { assertRoundMetricPublication } from '../lib/roundMetricPublication';
import { parseTicks } from '@laihoe/demoparser2';

async function main() {
  const demos=process.argv.filter(a=>a.startsWith('--demo=')).map(a=>resolve(a.slice(7)));
  const out=process.argv.find(a=>a.startsWith('--out='))?.slice(6);
  if(!demos.length||!out)throw new Error('--demo=<path> (repeatable) and --out=<new JSON path> required');
  await writeFile(resolve(out),'{}',{flag:'wx'});
  const report:any={version:1,databaseWrites:false,independentlyValidated:false,parserSha256:createHash('sha256').update(await readFile('lib/demoParser.ts')).digest('hex'),matches:[]};
  for(const path of demos) {
    try {
      const hash=createHash('sha256');for await(const chunk of createReadStream(path))hash.update(chunk);
      const parsed=await parseDemo(path);assertRoundMetricPublication(parsed);
      let engineDamage: any;
      try {
        const end=parsed.metricQuality.rounds.at(-1)?.endTick;
        const property='CCSPlayerController.CCSPlayerController_ActionTrackingServices.m_iDamage';
        const counters:any[]=parseTicks(path,[property],[end,end+1,end+64]);
        const final=new Map(counters.sort((a,b)=>a.tick-b.tick).map(r=>[r.steamid,r]));
        engineDamage=parsed.players.map(p=>({steamId:p.steamId,eventDamage:p.damage,counter:final.get(p.steamId)?.[property],matches:p.damage===final.get(p.steamId)?.[property]}));
      }catch(e){engineDamage={unavailable:e.message};}
      report.matches.push({path,demoSha256:hash.digest('hex'),map:parsed.map,score:[parsed.scoreTeam1,parsed.scoreTeam2],rounds:parsed.totalRounds,
        quality:parsed.metricQuality,engineDamage,players:parsed.players.map(p=>({steamId:p.steamId,kills:p.kills,deaths:p.deaths,damage:p.damage,adr:p.adr,kast:p.kast}))});
    }catch(error){report.matches.push({path,error:error.message});}
    await writeFile(resolve(out),JSON.stringify(report,null,2));
  }
  console.log(JSON.stringify(report.matches.map((m:any)=>({map:m.map,rounds:m.rounds,status:m.quality?.status,adr:m.quality?.adr,kast:m.quality?.kast,error:m.error})),null,2));
}
main().catch(e=>{console.error(e.message);process.exitCode=1;});
