import assert from 'node:assert/strict';
import { test } from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import DataQuality, { hasCurrentTelemetry } from '../src/components/DataQuality';
import { TierBadge } from '../src/components/Tactical';

test('telemetry status requires the current evidence format and verified geometry', () => {
  for (const value of [undefined, null, {}, { version: 1, duels: [] }, { version: 2, geometryVerified: true, duels: [] }]) {
    assert.equal(hasCurrentTelemetry(value), false);
  }
  assert.equal(hasCurrentTelemetry({ version: 1, geometryVerified: true, duels: [] }), true);
});

test('current telemetry does not certify the scoreboard or metric accuracy', () => {
  const html = renderToStaticMarkup(React.createElement(DataQuality, { evidence: { version: 1, geometryVerified: true, duels: [] } }));
  assert.match(html, /Telemetry updated/);
  assert.match(html, /Scoreboard under review/);
  assert.match(html, /does not certify metric accuracy/);
  assert.match(renderToStaticMarkup(React.createElement(DataQuality)), /Partial data/);
});

test('unvalidated rating and trust thresholds cannot render player tier badges', () => {
  assert.equal(renderToStaticMarkup(React.createElement(TierBadge, { rating: 1.8, trustScore: 100, showLabel: true })), '');
});

test('round checks distinguish legacy, partial and consistent evidence without claiming certification',()=>{
  const render=(metrics?:any)=>renderToStaticMarkup(React.createElement(DataQuality,{metrics}));
  const legacy=render();
  assert.match(legacy,/ADR \/ KAST awaiting audit/);
  assert.match(legacy,/data-state="partial"/);
  assert.match(legacy,/>Partial data</);
  const partial=render({version:1,adr:{status:'partial',reasons:['missing-round-roster']},kast:{status:'partial',reasons:[]}});
  assert.match(partial,/ADR \/ KAST partial/);
  assert.match(partial,/data-state="partial"/);
  assert.match(partial,/>Partial data</);
  const html=render({version:1,adr:{status:'consistent',reasons:[]},kast:{status:'consistent',reasons:[]}});
  assert.match(html,/checks passed/);assert.match(html,/do not certify independent validation/);
  assert.match(html,/data-state="consistent"/);
  assert.match(html,/>Verified demo</);
  assert.doesNotMatch(html,/ADR \/ KAST checked/);
});
