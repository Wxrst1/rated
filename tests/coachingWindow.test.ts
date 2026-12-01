import test from 'node:test';
import assert from 'node:assert/strict';
import { loadCoachingMatches } from '../server/profile/coaching';
import { auditedCoachRow, coachSampleQuality } from '../lib/coachEvidence';
import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';
import CoachingEvidence from '../src/components/CoachingEvidence';

const sid='76561199225914225';
const fixture=()=>({steam_id:sid,adr:0,kast:50,rating:0, matches:{played_at:'2026-11-20T12:00:00Z',metricQuality:{version:1,adr:{status:'consistent'},kast:{status:'consistent'},damageCountersVerified:true,players:{[sid]:{adr:0,kast:50}}}}});

test('coaching requires agreement with the saved round evidence, not just available numbers',()=>{
  const row=fixture();assert.equal(auditedCoachRow(row),true);
  assert.equal(auditedCoachRow({...row,adr:1}),false);
  assert.equal(auditedCoachRow({...row,matches:{}}),false);
  row.matches.metricQuality.damageCountersVerified=false;
  assert.equal(auditedCoachRow(row),false);
});
test('the sample gate counts audited matches and reports the time window and smaller samples',()=>{
  const rows=Array.from({length:10},fixture);
  rows[0].matches.metricQuality.adr.status='partial';
  rows[1].matches.played_at='2026-10-20T12:00:00Z';
  let q=coachSampleQuality(rows);
  assert.equal(q.auditedMatches,9);assert.equal(q.status,'insufficient-evidence');
  assert.equal(q.metricSamples.adr,9);assert.equal(q.metricSamples.avg_reaction_time,0);
  assert.equal(q.period.from,'2026-10-20T12:00:00Z');
  rows[0]=fixture();q=coachSampleQuality(rows);assert.equal(q.status,'ready');
  assert.equal(q.independentlyValidated,false);
});
test('chronological ordering is sent to PostgREST before the forty-match limit and errors fail closed',async()=>{
  const calls:any[]=[];const query:any={};
  for(const method of ['select','eq','order','limit']) query[method]=(...args:any[])=>{calls.push([method,...args]);return query;};
  query.then=(resolve:Function)=>resolve({data:[fixture()]});
  const result=await loadCoachingMatches({from:()=>query},sid);
  assert.equal(result.length,1);
  const orders=calls.filter(c=>c[0]==='order');
  assert.deepEqual(orders,[['order','matches(played_at)',{ascending:false,nullsFirst:false}],['order','match_id',{ascending:false}]]);
  assert.deepEqual(calls.at(-1),['limit',40]);
  query.then=(resolve:Function)=>resolve({data:null,error:{message:'offline'}});
  await assert.rejects(()=>loadCoachingMatches({from:()=>query},sid),/could not be loaded/);
});
test('sample UI explains partial coverage and does not render it as verified accuracy',()=>{
  const html=renderToStaticMarkup(createElement(CoachingEvidence,{quality:coachSampleQuality([fixture()])}));
  assert.match(html,/More audited matches needed/);assert.match(html,/1\/1/);
  assert.match(html,/not independent validation/);assert.match(html,/20 Nov 2026/);
});
