import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createServerStartup } from '../server/startup';

test('production startup keeps API fallbacks ahead of SPA serving and skips bot initialization when configured', async () => {
  const previous = process.env.SKIP_BOT;
  process.env.SKIP_BOT = 'true';
  const calls: string[] = [];
  const middleware: any[][] = [];
  let listening: () => Promise<void>;
  const app: any = {
    use(...args: any[]) { middleware.push(args); calls.push('use'); },
    get(path: string) { calls.push(`get ${path}`); },
    listen(_port: number, _host: string, callback: () => Promise<void>) { calls.push('listen'); listening = callback; },
  };
  try {
    const { startServer } = createServerStartup(app, {
      production: true, PORT: 3000,
      supabase: { from() { assert.fail('SKIP_BOT must bypass startup recovery'); } } as any,
      initSteamBot: async () => { assert.fail('SKIP_BOT must bypass bot initialization'); },
    });
    await startServer();
    assert.deepEqual(calls, ['use', 'use', 'use', 'get *', 'listen']);
    assert.equal(middleware[0][0], '/api');
    assert.equal(middleware[1][1].length, 4, 'Express must recognize the error-handler arity');
    const statuses: number[] = [];
    const res = { sendStatus(status: number) { statuses.push(status); } };
    middleware[0][1]({}, res);
    for (const status of [400, 413, 401, undefined]) middleware[1][1]({ status }, {}, res, () => {});
    assert.deepEqual(statuses, [404, 400, 413, 500, 500]);
    await listening!();
  } finally {
    if (previous === undefined) delete process.env.SKIP_BOT;
    else process.env.SKIP_BOT = previous;
  }
});

test('startup discovers newly available matches immediately after bot initialization', async () => {
  const previous = process.env.SKIP_BOT;
  delete process.env.SKIP_BOT;
  let listening: () => Promise<void>;
  const calls: string[]=[];
  const app:any={use(){},get(){},listen(_port:number,_host:string,callback:()=>Promise<void>){listening=callback;}};
  const oldWarn=console.warn;
  console.warn=()=>{};
  try {
    const {startServer}=createServerStartup(app,{production:true,PORT:3000,supabase:{} as any,
      initSteamBot:async()=>{calls.push('bot-ready');},
      syncPlayers:async()=>{calls.push('discover-authorized-players');throw new Error('Fixture stops before queue recovery');}});
    await startServer();await listening!();
    assert.deepEqual(calls,['bot-ready','discover-authorized-players']);
  } finally {console.warn=oldWarn;if(previous===undefined)delete process.env.SKIP_BOT;else process.env.SKIP_BOT=previous;}
});
