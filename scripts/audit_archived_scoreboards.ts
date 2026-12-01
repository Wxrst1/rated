import { createHash } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { Transform } from 'node:stream';
import { createGunzip } from 'node:zlib';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import unbzip2 from 'unbzip2-stream';
import { parseEvent, parseTicks } from '@laihoe/demoparser2';
import { parseDemo } from '../lib/demoParser';
import { classifyDeath, killCountEvidence } from '../lib/scoreboardAudit';
import { verifiedReplayReservation } from '../lib/reprocessIdentity';

const prefix = 'CCSPlayerController.CCSPlayerController_ActionTrackingServices.';
const counterFields = { kills: prefix + 'm_iKills', deaths: prefix + 'm_iDeaths', headshots: prefix + 'm_iHeadShotKills' };
async function hashFile(path: string) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(path)) hash.update(chunk);
  return hash.digest('hex');
}

async function main() {
  const manifestArg = process.argv.find(arg => arg.startsWith('--manifest='))?.slice(11);
  if (!manifestArg) throw new Error('--manifest is required');
  const manifestPath = resolve(manifestArg);
  const root = dirname(manifestPath);
  const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
  const baseline = JSON.parse(await readFile(join(root, 'scoreboard-snapshot.json'), 'utf8'));
  const inventory = JSON.parse(await readFile('temp-demos/reprocess-v5/inventory.json', 'utf8'));
  const shard = process.argv.find(arg => arg.startsWith('--shard='))?.slice(8).split('/').map(Number);
  if (shard && (shard.length !== 2 || shard.some(value => !Number.isSafeInteger(value)) || shard[0] < 0 || shard[0] >= shard[1] || shard[1] > 4)) throw new Error('Invalid --shard=index/count');
  const previousPath = process.argv.find(arg => arg.startsWith('--previous='))?.slice(11);
  const previous = previousPath ? JSON.parse(await readFile(previousPath, 'utf8')) : { matches: [] };
  const completed = new Set(previous.matches.map((row: any) => row.matchId));
  const output = join(root, shard ? `counter-audit-shard-${shard[0]}` : 'counter-audit');
  await mkdir(output, { recursive: true });
  const result: any = { version: 1, startedAt: new Date().toISOString(), definition: 'Kills count adversaries only; team kills, suicides and world deaths do not credit kills. Deaths count every death.',
    parserSha256: await hashFile('lib/demoParser.ts'), manifestSha256: await hashFile(manifestPath),
    baselineSha256: await hashFile(join(root, 'scoreboard-snapshot.json')), auditorSha256: await hashFile('scripts/audit_archived_scoreboards.ts'), counterFields,
    shard, previousAudit: previousPath,
    databaseWrites: false, independentManualScoreboardReview: false, matches: [] };
  const save = () => writeFile(join(output, 'audit.json'), JSON.stringify(result, null, 2));
  console.log(JSON.stringify({ audit: join(output, 'audit.json'), total: manifest.total }));
  const selected = manifest.outcomes.slice().sort((a: any, b: any) => {
    const priority = (row: any) => row.matchId.startsWith('5b15b595') || row.matchId.startsWith('f004cfc7') ? 0 : row.hadScoreboardDifference ? 1 : 2;
    return priority(a) - priority(b);
  }).filter((row: any, index: number) => (!shard || index % shard[1] === shard[0]) && !completed.has(row.matchId));
  for (const archived of selected) {
    const row: any = { matchId: archived.matchId, map: archived.map, hadScoreboardDifference: archived.hadScoreboardDifference,
      state: 'pending', publication: 'not-certified', exception: null };
    const temporary = join(output, archived.matchId + '.working.dem');
    try {
      if (!['archived', 'archived-local'].includes(archived.status)) {
        row.state = 'no-evidence'; row.exception = archived.reason || archived.status;
        continue;
      }
      if (await hashFile(archived.archive) !== archived.sha256) throw new Error('Compressed archive hash changed');
      let bytes = 0;
      const bound = new Transform({ transform(chunk, _encoding, done) {
        bytes += chunk.length;
        done(bytes > 768 * 1024 * 1024 ? new Error('Decompressed replay exceeds 768 MiB') : null, chunk);
      } });
      // Native Python decompression avoids a long single-threaded JS decoding pass.
      // Arguments are passed directly, without a shell; output is bounded to 768 MiB.
      await promisify(execFile)('python', ['-c',
        'import bz2,gzip,sys\nsource,target=sys.argv[1:]\nreader=gzip.open if source.endswith(".gz") else bz2.open\ntotal=0\nwith reader(source,"rb") as incoming,open(target,"xb") as outgoing:\n while True:\n  chunk=incoming.read(1048576)\n  if not chunk: break\n  total+=len(chunk)\n  if total>805306368: raise ValueError("Decompressed replay exceeds 768 MiB")\n  outgoing.write(chunk)\n',
        archived.archive, temporary], { windowsHide: true, timeout: 240_000 });
      row.demoSha256 = await hashFile(temporary);
      if (archived.demoSha256 && row.demoSha256 !== archived.demoSha256) throw new Error('Decompressed demo hash changed');
      const parsed = await parseDemo(temporary);
      const saved = baseline.matches.find((match: any) => match.id === archived.matchId);
      const roster = baseline.players.filter((player: any) => player.match_id === archived.matchId);
      const orientation = [0, 1].find(reverse => parsed.map === saved.map && parsed.players.length === roster.length &&
        new Set(parsed.players.map(player => player.steamId)).size === roster.length &&
        parsed.scoreTeam1 === (reverse ? saved.score_team2 : saved.score_team1) &&
        parsed.scoreTeam2 === (reverse ? saved.score_team1 : saved.score_team2) &&
        parsed.players.every(player => roster.some((stored: any) => stored.steam_id === player.steamId &&
          stored.team_group === (reverse ? 1 - player.group : player.group))));
      if (orientation === undefined) throw new Error('Map, roster, score or team identity mismatch');
      row.identity = { mapRosterScoreTeamsMatch: true,
        reservationBoundDownload: archived.status === 'archived' && verifiedReplayReservation(archived.sourceUrl, saved.outcome_id),
        groupOrientationReversed: Boolean(orientation) };
      const deaths: any[] = parseEvent(temporary, 'player_death', ['team_num'], ['is_warmup_period']);
      const rounds: any[] = parseEvent(temporary, 'round_end', [], ['is_warmup_period']);
      const starts: any[] = parseEvent(temporary, 'round_announce_match_start', [], ['is_warmup_period']);
      const classified = deaths.map(event => ({ ...classifyDeath(event), headshot: event.headshot }));
      const liveRounds = rounds.filter(event => event.is_warmup_period === false);
      const lastRoundTick = Math.max(...liveRounds.map(event => event.tick));
      const lastDeathTick = Math.max(...classified.filter(event => event.phase === 'non-warmup').map(event => Number(event.tick)));
      if (!Number.isSafeInteger(lastRoundTick) || !Number.isSafeInteger(lastDeathTick)) throw new Error('No reliable non-warmup final round/death tick');
      const anchor = Math.max(lastRoundTick, lastDeathTick);
      const ticks = [...new Set([...liveRounds.map(event => event.tick), lastRoundTick + 1, anchor, anchor + 1, anchor + 64, anchor + 128])].sort((a, b) => a - b);
      const counterRows: any[] = parseTicks(temporary, Object.values(counterFields), ticks);
      await writeFile(join(output, archived.matchId + '.events.json'), JSON.stringify({ deaths, rounds, starts, classified, requestedTicks: ticks, counterRows }, null, 2));
      const final = new Map<string, any>();
      const resets: any[] = [];
      for (const counter of counterRows.slice().sort((a, b) => a.tick - b.tick)) {
        if (typeof counter.steamid !== 'string' || !/^\d{17}$/.test(counter.steamid)) continue;
        const previous = final.get(counter.steamid);
        if (previous && (counter[counterFields.kills] < previous[counterFields.kills] || counter[counterFields.deaths] < previous[counterFields.deaths])) {
          resets.push({ steamId: counter.steamid, previousTick: previous.tick, tick: counter.tick });
        }
        final.set(counter.steamid, counter);
      }
      const count = (sid: string, kind: string) => classified.filter(event => event.phase === 'non-warmup' && event.attacker === sid && event.kind === kind).length;
      row.players = roster.map((stored: any) => {
        const sid = stored.steam_id;
        const current = parsed.players.find(player => player.steamId === sid)!;
        const engine = final.get(sid);
        const observed = {
          enemyKills: count(sid, 'enemy-kill'), teamKills: count(sid, 'team-kill'), suicides: count(sid, 'suicide'),
          worldDeaths: classified.filter(event => event.phase === 'non-warmup' && event.victim === sid && event.kind === 'world').length,
          allDeaths: classified.filter(event => event.phase === 'non-warmup' && event.victim === sid).length,
          unknownPhaseEvents: classified.filter(event => event.phase === 'unknown' && (event.attacker === sid || event.victim === sid)).length,
          unclassifiedEvents: classified.filter(event => event.kind === 'unclassified' && (event.attacker === sid || event.victim === sid)).length,
        };
        const fields = { kills: current.kills, deaths: current.deaths, kd: current.kd, headshots: current.headshots,
          hs_percent: current.hsPercent, rating: current.rating, kills_3: current.kills3, kills_4: current.kills4, kills_5: current.kills5,
          kast: current.kast, first_kills: current.firstKills, first_deaths: current.firstDeaths, trades: current.trades,
          assists: current.assists, adr: current.adr, wallbang_kills: current.wallbangKills, smoke_kills: current.smokeKills };
        const differences = Object.entries(fields).flatMap(([field, value]) => stored[field] != null &&
          Number.isFinite(Number(stored[field])) && Math.abs(Number(stored[field]) - value) > 0.00001
          ? [{ field, saved: stored[field], replay: value }] : []);
        const engineFinal = engine ? { tick: engine.tick, kills: engine[counterFields.kills], deaths: engine[counterFields.deaths], headshots: engine[counterFields.headshots] } : null;
        const killEvidence = killCountEvidence(stored.kills, observed.enemyKills, observed.teamKills, engineFinal?.kills);
        const countsReconciled = engineFinal && engineFinal.tick >= anchor &&
          killEvidence.engineMatchesEnemyKills === true && current.kills === engineFinal.kills &&
          current.deaths === engineFinal.deaths && observed.allDeaths === engineFinal.deaths &&
          current.headshots === engineFinal.headshots && !observed.unknownPhaseEvents && !observed.unclassifiedEvents;
        return { steamId: sid, saved: { kills: stored.kills, deaths: stored.deaths },
          replay: { kills: current.kills, deaths: current.deaths }, engineFinal, observed, killEvidence,
          countsReconciled: Boolean(countsReconciled), differences };
      });
      row.teamKillEvents = classified.filter(event => event.kind === 'team-kill' && event.phase === 'non-warmup');
      row.counterResets = resets;
      row.matchStartAnnouncements = starts.length;
      row.postFinalRoundDeaths = classified.filter(event => Number(event.tick) > lastRoundTick && event.phase === 'non-warmup').length;
      row.state = row.players.every((player: any) => player.countsReconciled) && resets.length === 0 ? 'counts-reconciled' : 'needs-review';
      row.savedMinusEnemyEqualsTeamKills = row.players.every((player: any) => player.killEvidence.savedIncludesTeamKills === true);
      row.roundRestartsAndBotSubstitutions = 'Not certified solely by these checks';
      row.totalRounds = parsed.totalRounds;
      row.gameMode = parsed.gameMode;
    } catch (error) {
      row.state = 'needs-review'; row.exception = String(error);
    } finally {
      await rm(temporary, { force: true });
      result.matches.push(row);
      await save();
      console.log(JSON.stringify({ completed: result.matches.length, total: manifest.total, matchId: row.matchId,
        state: row.state, rule: row.savedMinusEnemyEqualsTeamKills, teamKills: row.teamKillEvents?.length, exception: row.exception }));
    }
  }
  result.finishedAt = new Date().toISOString();
  await save();
  console.log(JSON.stringify({ audit: join(output, 'audit.json'), totals: result.matches.reduce((totals: any, row: any) => ({ ...totals, [row.state]: (totals[row.state] || 0) + 1 }), {}) }));
}
main().catch(error => { console.error(error); process.exitCode = 1; });
