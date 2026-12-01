import 'dotenv/config';
import { Client } from 'pg';
import { mkdir, writeFile } from 'node:fs/promises';
import { scoreboardIssues } from '../lib/scoreboardIntegrity';

const client = new Client({ connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 15000 });
try {
  await client.connect();
  await client.query('BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY');
  await client.query("SET LOCAL statement_timeout = '30s'");
  const matches = (await client.query("SELECT id, map, game_mode, score_team1, score_team2, rounds_played, round_history->'metricQuality' AS quality FROM public.matches ORDER BY id")).rows;
  const players = (await client.query('SELECT match_id, steam_id, team_group, result, kills, deaths, assists, headshots, kd, plus_minus, kills_3, kills_4, kills_5, adr, kast, rating FROM public.player_match_stats ORDER BY match_id, steam_id')).rows;
  await client.query('COMMIT');
  const results = matches.map(m => {
    const rows = players.filter(p => p.match_id === m.id);
    const issues = scoreboardIssues(m, rows);
    if (!rows.length) issues.push('missing-scoreboard');
    const q = m.quality;
    for (const p of rows) {
      for (const metric of ['adr', 'kast']) {
        if (p[metric] != null && q?.[metric]?.status !== 'consistent') issues.push(`${p.steam_id}:${metric}-without-consistent-evidence`);
        if (q?.[metric]?.status === 'consistent' && (p[metric] == null || p[metric] !== q.players?.[p.steam_id]?.[metric])) issues.push(`${p.steam_id}:${metric}-evidence-mismatch`);
      }
    }
    return { matchId: m.id, map: m.map, mode: m.game_mode, score: [m.score_team1, m.score_team2], storedRounds: m.rounds_played, auditedRounds: q?.rounds?.length ?? null, players: rows.length, issues, roundMetrics: q?.status ?? 'missing', evidenceReasons: [...new Set([...(q?.adr?.reasons ?? []), ...(q?.kast?.reasons ?? [])])], independentlyValidated: q?.independentlyValidated === true };
  });
  const report = { generatedAt: new Date().toISOString(), databaseWrites: false, scope: 'Stored consistency; not an independent demo audit or proof of correct team identity.', matches: matches.length, playerRows: players.length,
    matchesWithIssues: results.filter(r => r.issues.length).length, consistentRoundMetrics: results.filter(r => r.roundMetrics === 'consistent').length, results };
  await mkdir('audits/data-integrity', { recursive: true });
  const output = `audits/data-integrity/${report.generatedAt.replace(/[:.]/g, '-')}.json`;
  await writeFile(output, JSON.stringify(report, null, 2));
  console.log(JSON.stringify({ ...report, results: undefined, output }));
} finally { await client.end(); }
