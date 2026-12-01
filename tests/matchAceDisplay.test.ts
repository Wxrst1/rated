import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';
import react from '@vitejs/plugin-react';
import { createServer as createHttpServer } from 'node:http';

const match={id:'a052797a-4140-4069-89c7-13ba4a64ebcb',map:'de_ancient',result:'WIN',kills:26,deaths:12,assists:3,multiKills:{k3:3,k4:0,k5:1}};
test('an ace returned for if is visible on match cards and history rows',async()=>{
  const vite=await createServer({configFile:false,cacheDir:'temp-demos/vite-test-ace-cache',plugins:[react()],server:{middlewareMode:true,hmr:{server:createHttpServer()}},appType:'custom',optimizeDeps:{noDiscovery:true}});
  try {
  const {default:Harness}=await vite.ssrLoadModule('/tests/fixtures/MatchCardHarness.tsx');
  for(const table of [false,true]) {
    const html=renderToStaticMarkup(React.createElement(Harness,{match,table}));
    assert.match(html,/1 Ace/);
  }
  } finally {await vite.close();}
});
