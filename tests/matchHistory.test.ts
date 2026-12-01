import test from 'node:test';
import assert from 'node:assert/strict';
import { sortMatchHistory, historyValue } from '../src/lib/matchHistory';

test('history sorting is numeric, stable, non-mutating and keeps missing values last both ways',()=>{
  const rows=[{id:'missing',adr:null},{id:'low',adr:9},{id:'high',adr:100},{id:'tie',adr:9},{id:'zero',adr:0}];
  assert.deepEqual(sortMatchHistory(rows,'adr','desc').map(r=>r.id),['high','low','tie','zero','missing']);
  assert.deepEqual(sortMatchHistory(rows,'adr','asc').map(r=>r.id),['zero','low','tie','high','missing']);
  assert.equal(rows[0].id,'missing');
});
test('opening differences remain missing without both recorded values and rank is mode-specific',()=>{
  assert.equal(historyValue({firstKills:3},'openingDifference'),null);
  assert.equal(historyValue({firstKills:3,firstDeaths:0},'openingDifference'),3);
  assert.equal(historyValue({kills:15,deaths:14},'difference'),1);
  assert.equal(historyValue({gameMode:'wingman',premierRating:12},'rank'),null);
  assert.equal(historyValue({score:'13–8'},'score'),5);
});
