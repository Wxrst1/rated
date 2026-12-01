import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateRoundMetrics, reconcileRoundDamage } from '../lib/roundMetrics';
import { assertRoundMetricPublication } from '../lib/roundMetricPublication';
const [a,b,c,d]=['76561198000000001','76561198000000002','76561198000000003','76561198000000004'];
const event=(tick:number,fields:any={})=>({tick,is_warmup_period:false,...fields});
function input() {return {starts:[event(10)],matchStarts:[event(10)],ends:[event(300,{winner:2})],hurts:[],deaths:[],
  rosters:[{tick:10,players:[{steamId:a,team:2,health:100},{steamId:b,team:2,health:100},{steamId:c,team:3,health:100},{steamId:d,team:3,health:100}]}],expectedRounds:1,tickRate:64};}
const death=(tick:number,killer:string,victim:string,at:number,vt:number,extra:any={})=>event(tick,{attacker_steamid:killer,user_steamid:victim,attacker_team_num:at,user_team_num:vt,...extra});
const hurt=(tick:number,killer:string,victim:string,at:number,vt:number,amount:number,health:number)=>({...death(tick,killer,victim,at,vt),dmg_health:amount,health});
test('effective ADR excludes friendly/world damage, overkill and warmup, retaining post-round scoreboard damage',()=>{
  const x=input();
  x.hurts=[hurt(20,a,c,2,3,80,20),hurt(21,b,c,2,3,90,0),hurt(22,a,b,2,2,10,90),hurt(23,'0',a,0,2,15,85),hurt(301,a,d,2,3,100,0),{...hurt(1,a,d,2,3,100,0),is_warmup_period:true}];
  x.deaths=[death(21,b,c,2,3)];
  const q=calculateRoundMetrics(x);
  assert.equal(q.status,'consistent');assert.equal(q.players[a].adr,180);assert.equal(q.players[b].adr,20);
});
test('KAST credits confirmed assists and trades to dead teammates, not team kills or expired trades',()=>{
  const x=input();x.deaths=[death(20,c,a,3,2),death(30,b,c,2,3,{assister_steamid:a,assister_team_num:2}),death(40,d,b,3,2),death(41,d,d,3,3)];
  const q=calculateRoundMetrics(x);
  assert.equal(q.players[a].kast,100);assert.equal(q.rounds[0].players[a].traded,true);assert.equal(q.rounds[0].players[a].assist,true);
  assert.equal(q.players[d].kast,100); // enemy kill, despite suicide later
  x.deaths=[death(20,c,a,3,2),death(250,b,c,2,3),death(260,b,b,2,2)];
  assert.equal(calculateRoundMetrics(x).players[a].kast,0);
});
test('a dead player with only a team kill gets no KAST credit',()=>{
  const x=input();x.deaths=[death(20,a,b,2,2),death(30,c,a,3,2)];
  const q=calculateRoundMetrics(x);assert.equal(q.players[a].kast,0);assert.equal(q.players[b].kast,0);
});
test('round identity is based on boundaries, not raw round numbers; side swaps and overtime do not alter denominators',()=>{
  const x=input();x.starts.push(event(400));x.ends.push(event(500,{winner:3,round:999}));x.expectedRounds=2;
  x.rosters.push({tick:400,players:x.rosters[0].players.map(p=>({...p,team:p.team===2?3:2}))});
  const q=calculateRoundMetrics(x);assert.equal(q.status,'consistent');assert.equal(q.players[a].rounds,2);assert.equal(q.players[a].kast,100);
});
test('missing rosters, unknown sides/phases, restarted rounds and health gaps never certify metrics',()=>{
  let x=input();x.rosters=[];assert.equal(calculateRoundMetrics(x).players[a],undefined);
  x=input();x.hurts=[hurt(20,a,c,2,3,10,70)];let q=calculateRoundMetrics(x);assert.equal(q.players[a].adr,null);assert.equal(q.players[a].kast,null);
  x=input();x.deaths=[{...death(20,a,c,2,3),is_warmup_period:undefined}];assert.equal(calculateRoundMetrics(x).players[a].kast,null);
  x=input();x.starts.push(event(15));q=calculateRoundMetrics(x);assert.equal(q.status,'partial');
});
test('publication refuses numbers without consistent evidence before any database operation',()=>{
  const q=calculateRoundMetrics(input());q.damageCountersVerified=true;const parsed:any={metricQuality:q,totalRounds:1,players:[{steamId:a,adr:0,damage:0,kast:100}]};
  assert.doesNotThrow(()=>assertRoundMetricPublication(parsed));parsed.players[0].adr=50;assert.throws(()=>assertRoundMetricPublication(parsed),/ADR/);
  parsed.metricQuality.adr.status='partial';assert.throws(()=>assertRoundMetricPublication(parsed),/Partial ADR/);
  parsed.players[0].adr=null;parsed.players[0].damage=null;assert.doesNotThrow(()=>assertRoundMetricPublication(parsed));
  parsed.metricQuality=undefined;assert.throws(()=>assertRoundMetricPublication(parsed),/Missing/);
});

test('publication blocks an extra completed round and invalid round denominators', () => {
  const parsed:any={totalRounds:22,scoreTeam1:13,scoreTeam2:8};
  assert.throws(()=>assertRoundMetricPublication(parsed),/disagree with final score/);
  parsed.totalRounds=NaN;
  assert.throws(()=>assertRoundMetricPublication(parsed),/Invalid completed round count/);
});

test('opponent flash assists and a recorded dead first-round player never create survival or assist credit',()=>{
  const x=input();x.rosters[0].players[0].health=0;
  x.deaths=[death(20,b,c,2,3,{assister_steamid:d,assister_team_num:3}),death(30,b,b,2,2),death(40,d,d,3,3)];
  const q=calculateRoundMetrics(x);assert.equal(q.status,'consistent');assert.equal(q.players[a].kast,0);assert.equal(q.players[d].kast,0);
});

test('one-point damage reports use recorded health loss; larger unexplained gaps stay partial',()=>{
  const x=input();x.hurts=[hurt(20,a,c,2,3,11,88)];const q=calculateRoundMetrics(x);assert.equal(q.players[a].damage,12);assert.equal(q.players[a].adr,12);
  x.hurts=[hurt(20,a,c,2,3,11,80)];assert.equal(calculateRoundMetrics(x).players[a].adr,null);
});

test('ADR needs exact direct counter reconciliation with a pre-match baseline',()=>{
  const x=input();x.hurts=[hurt(20,a,c,2,3,40,60)];
  const counters=Object.fromEntries([a,b,c,d].map(sid=>[sid,{baseline:5,final:sid===a?45:5}]));
  let q=reconcileRoundDamage(calculateRoundMetrics(x),counters);assert.equal(q.damageCountersVerified,true);assert.equal(q.players[a].adr,40);
  counters[a].final=46;q=reconcileRoundDamage(calculateRoundMetrics(x),counters);assert.equal(q.players[a].adr,null);assert.equal(q.kast.status,'consistent');
  q=reconcileRoundDamage(calculateRoundMetrics(x),{});assert.equal(q.adr.status,'partial');assert.ok(q.adr.reasons.includes('missing-damage-counter'));
});

test('post-round hurt on the exact tick of the next round_start belongs to the previous round and does not hide the next roster',()=>{
  const x=input();
  x.starts.push(event(400));
  x.ends.push(event(500,{winner:3}));
  x.expectedRounds=2;
  x.rosters.push({tick:400,players:x.rosters[0].players.map(p=>({...p,health:100}))});
  // Round 1: c takes 9 dmg (100->91), then takes 25 dmg on tick 400 (91->66) before round 2 resets health to 100
  x.hurts=[hurt(200,a,c,2,3,9,91),hurt(400,a,c,2,3,25,66)];
  const q=calculateRoundMetrics(x);
  assert.equal(q.status,'consistent');
  assert.equal(q.rounds.length,2);
  assert.equal(q.rounds[0].players[a].damage,34);
  assert.equal(q.rounds[1].players[a].damage,0);
  assert.equal(q.players[a].adr,17);
});

test('freeze-time disconnect and reconnect before round_freeze_end uses the freeze-end roster instead of false zero health',()=>{
  const x={...input(),freezeEnds:[event(50)]};
  x.rosters.push({tick:50,players:[{steamId:a,team:2,health:100},{steamId:b,team:2,health:100},{steamId:c,team:3,health:100},{steamId:d,team:3,health:100}]});
  // Player c disconnects (world death) at tick 25 during freeze time, reconnects before freezeEnd (tick 50, hp=100), then takes 32 dmg at tick 120
  x.deaths=[death(25,c,c,3,3,{weapon:'world'})];
  x.hurts=[hurt(120,a,c,2,3,32,68)];
  const q=calculateRoundMetrics(x);
  assert.equal(q.status,'consistent');
  assert.equal(q.players[a].damage,32);
  assert.equal(q.players[a].adr,32);
  assert.equal(q.players[c].kast,100);
});
