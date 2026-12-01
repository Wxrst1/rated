import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateRoundMetrics,reconcileRoundDamage } from '../lib/roundMetrics';
import { prepareRoundMetricCorrections } from '../lib/roundMetricCorrections';
const sid='76561198000000001';
function fixture(){
  const q=reconcileRoundDamage(calculateRoundMetrics({starts:[{tick:10,is_warmup_period:false}],matchStarts:[{tick:10,is_warmup_period:false}],ends:[{tick:20,is_warmup_period:false,winner:2}],hurts:[],deaths:[],rosters:[{tick:10,players:[{steamId:sid,team:2,health:100}]}],expectedRounds:1,tickRate:64}),{[sid]:{baseline:4,final:4}});
  const snapshot={matches:[{id:'match',score_team1:1,score_team2:0}],players:[{id:'row',match_id:'match',steam_id:sid,kills:0,deaths:0,adr:50,damage:50,kast:50}]};
  const reports=[{matches:[{matchId:'match',state:'consistent',demoSha256:'hash',identityChecksPassed:true,quality:q}]}];
  return {q,snapshot,reports};
}
test('publication plan reconstructs metrics from preserved per-round flags and direct damage counters',()=>{
  const f=fixture(),plan=prepareRoundMetricCorrections(f.reports,f.snapshot);
  assert.deepEqual(plan[0].patches[0].fields,{damage:0,adr:0,kast:100});assert.equal(f.snapshot.players[0].adr,50);
  f.q.players[sid].kast=90;assert.throws(()=>prepareRoundMetricCorrections(f.reports,f.snapshot),/reconstruct/);
});
test('partial/missing evidence suppresses numbers while preserving the previous row in the plan',()=>{
  const f=fixture();f.reports[0].matches[0].state='no-evidence';f.reports[0].matches[0].identityChecksPassed=false;
  const plan=prepareRoundMetricCorrections(f.reports,f.snapshot);assert.deepEqual(plan[0].patches[0].fields,{damage:null,adr:null,kast:null});
  assert.equal(plan[0].patches[0].before.kills,0);assert.equal(plan[0].quality.status,'partial');
});

test('consistent KAST is published independently of unexplained damage',()=>{
  const f=fixture();f.reports[0].matches[0].state='partial';f.q.status='partial';f.q.adr.status='partial';f.q.damageCountersVerified=false;f.q.players[sid].adr=null;
  const plan=prepareRoundMetricCorrections(f.reports,f.snapshot);assert.deepEqual(plan[0].patches[0].fields,{damage:null,adr:null,kast:100});
});

test('an unexplained health transition also suppresses survival-based KAST without rewriting audit evidence',()=>{
  const f=fixture();f.reports[0].matches[0].state='partial';f.q.status='partial';f.q.adr.status='partial';f.q.adr.reasons.push('health-ledger-mismatch');
  const plan=prepareRoundMetricCorrections(f.reports,f.snapshot);assert.equal(plan[0].patches[0].fields.kast,null);
  assert.equal(plan[0].quality.kast.status,'partial');assert.equal(f.q.kast.status,'consistent');
});
test('duplicate/incomplete lots and contradictory counters cannot be published',()=>{
  const f=fixture();assert.throws(()=>prepareRoundMetricCorrections([],f.snapshot),/Incomplete/);
  assert.throws(()=>prepareRoundMetricCorrections([...f.reports,...f.reports],f.snapshot),/duplicate/);
  f.q.damageCounterEvidence[sid].final=5;assert.throws(()=>prepareRoundMetricCorrections(f.reports,f.snapshot),/reconstruct/);
});
