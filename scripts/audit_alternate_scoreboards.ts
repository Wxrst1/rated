import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { readAlternateScoreboardEvidence } from '../lib/alternateScoreboardEvidence';
import { classifyDeath, killCountEvidence } from '../lib/scoreboardAudit';

async function hashFile(path: string) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(path)) hash.update(chunk);
  return hash.digest('hex');
}

async function main() {
  const rootArg = process.argv.find(arg => arg.startsWith('--root='))?.slice(7);
  const shard = process.argv.find(arg => arg.startsWith('--shard='))?.slice(8).split('/').map(Number);
  if (!rootArg || !shard || shard.length !== 2 || shard.some(value => !Number.isSafeInteger(value)) || shard[0] < 0 || shard[0] >= shard[1] || shard[1] > 4) throw new Error('--root and --shard=index/count required');
  const root = resolve(rootArg);
  const primaryPath = join(root, 'counter-audit-merged.json');
  const primary = JSON.parse(await readFile(primaryPath, 'utf8'));
  const manifest = JSON.parse(await readFile(join(root, 'manifest.json'), 'utf8'));
  const baseline = JSON.parse(await readFile(join(root, 'scoreboard-snapshot.json'), 'utf8'));
  const directory = join(root, 'counter-alternate-evidence');
  await mkdir(directory, { recursive: true });
  const result: any = { version: 1, primaryAuditSha256: await hashFile(primaryPath),
    reader: 'cs2parser entity values and game events', readerSourceSha256: await hashFile('lib/alternateScoreboardEvidence.ts'),
    comparison: 'Event counts against controller counters; advanced parser metrics are not recomputed in this pass', databaseWrites: false, matches: [] };
  const selected = primary.matches.filter((row: any) => row.state === 'needs-review' && /^Error: (EntityNotFound|ClassNotFound|IllegalPathOp)$/.test(row.exception || ''))
    .filter((_row: any, index: number) => index % shard[1] === shard[0]);
  for (const old of selected) {
    const archive = manifest.outcomes.find((row: any) => row.matchId === old.matchId);
    const temporary = join(directory, old.matchId + '.working.dem');
    const row: any = { ...old, state: 'needs-review', exception: null,
      supersedes: { state: old.state, exception: old.exception }, evidenceFile: join(directory, old.matchId + '.events.json'),
      parserComparison: 'not repeated; event counts checked directly against controller counters' };
    try {
      if (!archive || await hashFile(archive.archive) !== archive.sha256) throw new Error('Archive hash mismatch');
      await promisify(execFile)('python', ['-c',
        'import bz2,gzip,sys\nsource,target=sys.argv[1:]\nreader=gzip.open if source.endswith(".gz") else bz2.open\ntotal=0\nwith reader(source,"rb") as incoming,open(target,"xb") as outgoing:\n while True:\n  chunk=incoming.read(1048576)\n  if not chunk: break\n  total+=len(chunk)\n  if total>805306368: raise ValueError("Replay exceeds 768 MiB")\n  outgoing.write(chunk)\n',
        archive.archive, temporary], { windowsHide: true, timeout: 240_000 });
      if (await hashFile(temporary) !== old.demoSha256) throw new Error('Demo differs from the primary identity check');
      const evidence = await readAlternateScoreboardEvidence(temporary);
      await writeFile(row.evidenceFile, JSON.stringify(evidence, null, 2));
      const events = evidence.deaths.map(event => ({ ...classifyDeath(event), headshot: event.headshot }));
      const lastDeath = Math.max(...events.filter(event => event.phase === 'non-warmup').map(event => Number(event.tick)));
      const final = new Map<string, any>();
      for (const counter of evidence.counterRows) {
        if (!final.has(counter.steamid) || final.get(counter.steamid).tick <= counter.tick) final.set(counter.steamid, counter);
      }
      row.players = baseline.players.filter((stored: any) => stored.match_id === old.matchId).map((stored: any) => {
        const sid = stored.steam_id;
        const count = (kind: string) => events.filter(event => event.phase === 'non-warmup' && event.attacker === sid && event.kind === kind).length;
        const observed = { enemyKills: count('enemy-kill'), teamKills: count('team-kill'), suicides: count('suicide'),
          worldDeaths: events.filter(event => event.phase === 'non-warmup' && event.victim === sid && event.kind === 'world').length,
          allDeaths: events.filter(event => event.phase === 'non-warmup' && event.victim === sid).length,
          unknownPhaseEvents: events.filter(event => event.phase === 'unknown' && (event.attacker === sid || event.victim === sid)).length,
          unclassifiedEvents: events.filter(event => event.kind === 'unclassified' && (event.attacker === sid || event.victim === sid)).length };
        const headshots = events.filter(event => event.phase === 'non-warmup' && event.kind === 'enemy-kill' && event.attacker === sid && event.headshot === true).length;
        const engine = final.get(sid) ?? null;
        const killEvidence = killCountEvidence(stored.kills, observed.enemyKills, observed.teamKills, engine?.kills);
        const fields = { kills: observed.enemyKills, deaths: observed.allDeaths, headshots,
          kd: Math.round((observed.allDeaths > 0 ? observed.enemyKills / observed.allDeaths : observed.enemyKills) * 100) / 100,
          hs_percent: observed.enemyKills > 0 ? Math.round(((headshots / observed.enemyKills) * 100) * 10) / 10 : 0 };
        const differences = Object.entries(fields).flatMap(([field, value]) => stored[field] != null && Math.abs(Number(stored[field]) - value) > 0.00001
          ? [{ field, saved: stored[field], replay: value }] : []);
        return { steamId: sid, saved: { kills: stored.kills, deaths: stored.deaths }, replay: { kills: fields.kills, deaths: fields.deaths, source: 'death events' },
          engineFinal: engine, observed, killEvidence, differences,
          countsReconciled: Boolean(engine && engine.tick >= lastDeath && killEvidence.engineMatchesEnemyKills &&
            observed.allDeaths === engine.deaths && headshots === engine.headshots && !observed.unknownPhaseEvents && !observed.unclassifiedEvents) };
      });
      row.teamKillEvents = events.filter(event => event.kind === 'team-kill' && event.phase === 'non-warmup');
      row.state = row.players.every((player: any) => player.countsReconciled) ? 'counts-reconciled' : 'needs-review';
      row.savedMinusEnemyEqualsTeamKills = row.players.every((player: any) => player.killEvidence.savedIncludesTeamKills === true);
      row.counterResetCheck = 'Not repeated in the alternate-reader pass';
      row.reader = { name: 'cs2parser', counterPaths: evidence.counterPaths };
    } catch (error) { row.state = 'needs-review'; row.exception = String(error); }
    finally {
      await rm(temporary, { force: true });
      result.matches.push(row);
      await writeFile(join(root, `counter-alternate-${shard[0]}.json`), JSON.stringify(result, null, 2));
      console.log(JSON.stringify({ completed: result.matches.length, assigned: selected.length, matchId: row.matchId, state: row.state, rule: row.savedMinusEnemyEqualsTeamKills, exception: row.exception }));
    }
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
