import test from 'node:test';
import assert from 'node:assert/strict';
import { applyScoreboardCorrections, prepareScoreboardCorrections } from '../lib/scoreboardCorrections';

function fixture() {
  const before = { id:'row', match_id:'match', steam_id:'76561199225914225', kills:6,deaths:4,headshots:2,hs_percent:33.3,kd:1.5,plus_minus:2,kills_4:0,kills_5:1,rating:0.9 };
  const candidate = { matchId:before.match_id,steamId:before.steam_id,beforeRow:before,proposedFields:{kills:5,kd:1.25,headshots:2,hs_percent:40}, finalCounter:{kills:5,deaths:4,headshots:2},observed:{enemyKills:5,teamKills:1,allDeaths:4,unknownPhaseEvents:0,unclassifiedEvents:0} };
  const ace = {matchId:before.match_id,steamId:before.steam_id,properties:['m_iEnemy4Ks','m_iEnemy5Ks'],counters:[{m_iEnemy4Ks:1,m_iEnemy5Ks:0}],rounds:[{startTick:1,endTick:6,events:['enemy-kill','team-kill','enemy-kill','enemy-kill','enemy-kill'].map((kind,i)=>({tick:i+1,attacker:before.steam_id,phase:'non-warmup',kind}))}]};
  return {before,candidate,ace,bundle:{version:1,status:'not-applied',databaseWrites:false,candidates:[candidate]},snapshot:{players:[before]}};
}
test('proven corrections combine counts and false ace, retain original row and exclude rating', () => {
  const f=fixture(), patches=prepareScoreboardCorrections(f.bundle,f.snapshot,f.ace);
  assert.equal(patches.length,1);
  assert.deepEqual(patches[0].proposedFields,{kills:5,kd:1.25,headshots:2,hs_percent:40,plus_minus:1,kills_4:1,kills_5:0});
  assert.equal(f.before.kills,6);
  f.candidate.observed.teamKills=0;
  assert.throws(()=>prepareScoreboardCorrections(f.bundle,f.snapshot,f.ace),/Unreconciled/);
});
test('reject duplicate candidates, changed baselines and unproven ace',()=>{
  let f=fixture();f.bundle.candidates.push(f.candidate);
  assert.throws(()=>prepareScoreboardCorrections(f.bundle,f.snapshot,f.ace),/Duplicate/);
  f=fixture(); f.ace.counters[0].m_iEnemy5Ks=1;
  assert.throws(()=>prepareScoreboardCorrections(f.bundle,f.snapshot,f.ace),/ace/);
  f=fixture(); f.candidate.beforeRow={...f.before,kills:7};
  assert.throws(()=>prepareScoreboardCorrections(f.bundle,f.snapshot,f.ace),/snapshot/);
});
test('changed database row aborts before update; unexpected trigger aborts before history',async()=>{
  const f=fixture(), patches=prepareScoreboardCorrections(f.bundle,f.snapshot,f.ace);
  let calls=0;
  await assert.rejects(applyScoreboardCorrections({query:async()=>{calls++;return {rows:[{row:{...f.before,kills:9}}]};}},patches,'hash',{}),/Snapshot changed/);
  assert.equal(calls,1);
  calls=0;
  await assert.rejects(applyScoreboardCorrections({query:async()=>{calls++; return {rows:[{row:calls===1?f.before:{...f.before,...patches[0].proposedFields,rating:2}}]};}},patches,'hash',{}),/Unexpected update/);
  assert.equal(calls,2);
});
test('history stores exact original and corrected rows after guarded update',async()=>{
  const f=fixture(),patches=prepareScoreboardCorrections(f.bundle,f.snapshot,f.ace),calls:any[]=[];
  await applyScoreboardCorrections({query:async(sql,args)=>{calls.push({sql,args});return {rows:[{row:calls.length===1?f.before:{...f.before,...patches[0].proposedFields}}]};}},patches,'hash',{});
  assert.equal(calls.length,3);
  assert.deepEqual(calls[2].args[3],f.before);
  assert.equal(calls[2].args[4].rating,0.9);
});
