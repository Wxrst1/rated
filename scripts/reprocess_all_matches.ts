import 'dotenv/config'
import { randomUUID } from 'node:crypto'
import { mkdir, readFile, unlink, writeFile } from 'node:fs/promises'
import { downloadDemo } from '../lib/demoDownloader'
import { parseDemo } from '../lib/demoParser'
import { analyzeTickData } from '../lib/tickParser'
import supabase from '../lib/supabase'
import { saveTickStats } from '../lib/matchSaver'
import { replayMatchesSaved } from '../lib/reprocessIdentity'

type Outcome = { matchId: string; status: 'updated' | 'verified' | 'already-current' | 'unavailable' | 'failed' | 'partial'; playersWritten?: number; metricVersion?: number; reason?: string; statisticDifferences?: string[] }

async function main() {
  const matchId = process.argv.find(arg => arg.startsWith('--match='))?.slice(8)
  const matchIdList = process.argv.find(arg => arg.startsWith('--matches='))?.slice(10).split(',')
  const localDemo = process.argv.find(arg => arg.startsWith('--demo='))?.slice(7)
  const apply = process.argv.includes('--apply')
  const skipCurrent = process.argv.includes('--skip-current')
  const indexPath = process.argv.find(arg => arg.startsWith('--local-index='))?.slice(14)
  const localIndex: Record<string, string> = indexPath ? JSON.parse(await readFile(indexPath, 'utf8')) : {}
  if (localDemo && !matchId) throw new Error('--demo requires --match=<UUID>')
  if (matchIdList && (matchId || matchIdList.length > 50 ||
      matchIdList.some(id => !/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(id)))) {
    throw new Error('--matches requires up to 50 comma-separated UUIDs and cannot be with --match')
  }
  const reportDir = 'temp-demos/reprocess-reports'
  await mkdir(reportDir, { recursive: true })
  const report = `${reportDir}/${randomUUID()}.json`
  const outcomes: Outcome[] = []
  console.log(JSON.stringify({ report, apply, skipCurrent }))
  const pageSize = 100

  for (let start = 0; ; start += pageSize) {
    let query = supabase.from('matches')
      .select('id, map, demo_url, outcome_id::text, score_team1, score_team2, round_history')
      .order('id').range(start, start + pageSize - 1)
    if (matchId) query = query.eq('id', matchId)
    if (matchIdList) query = query.in('id', matchIdList)
    const { data, error } = await query
    if (error) throw new Error(error.message)
    if (matchId && !data.length) throw new Error('Match not found')

    for (const match of data) {
      const outcome: Outcome = { matchId: match.id, status: 'failed' }
      let downloaded: string | undefined
      let written = 0
      try {
        const { data: roster, error: rosterError } = await supabase.from('player_match_stats')
          .select('steam_id, team_group, kills, deaths').eq('match_id', match.id)
        if (rosterError) throw new Error(rosterError.message)
        if (!roster.length) {
          outcome.status = 'unavailable'; outcome.reason = 'No analyzed player roster to verify'; continue
        }
        if (skipCurrent && roster.every(player => {
          const evidence = match.round_history?.reviewEvidenceByPlayer?.[player.steam_id]
          return evidence?.version === 1 && evidence.geometryVerified === true && Array.isArray(evidence.duels)
        })) { outcome.status = 'already-current'; continue }
        const cached = localDemo ?? localIndex[match.id]
        if (!cached && !match.demo_url) {
          outcome.status = 'unavailable'
          outcome.reason = 'No replay URL stored'
          continue
        }
        const path = cached ?? (downloaded = await downloadDemo(match.demo_url!, 'reprocess-' + randomUUID()))
        const parsed = await parseDemo(path)
        if (!replayMatchesSaved(parsed, match, roster, downloaded ? match.demo_url : undefined)) {
          const discrepancies = parsed.players.flatMap(player => {
            const row = roster.find(saved => saved.steam_id === player.steamId)
            if (!row) return [`missing player ${player.steamId}`]
            return row.kills !== player.kills || row.deaths !== player.deaths
              ? [`${player.steamId}: saved ${row.kills}/${row.deaths}, replay ${player.kills}/${player.deaths}`] : []
          })
          throw new Error(`Replay identity differs: saved ${match.map} ${match.score_team1}-${match.score_team2}; replay ${parsed.map} ${parsed.scoreTeam1}-${parsed.scoreTeam2}; ${discrepancies.slice(0, 10).join('; ') || 'team orientation or roster mismatch'}`)
        }
        outcome.statisticDifferences = parsed.players.flatMap(player => {
          const row = roster.find(saved => saved.steam_id === player.steamId)!
          return row.kills !== player.kills || row.deaths !== player.deaths
            ? [`${player.steamId}: saved ${row.kills}/${row.deaths}, replay ${player.kills}/${player.deaths}`] : []
        })
        const analysis = await analyzeTickData(path)
        if (!analysis?.visibility.mapCollision) throw new Error('Replay telemetry or map geometry unavailable')
        outcome.metricVersion = analysis.visibility.version
        if (analysis.players.length !== roster.length ||
            !roster.every(row => analysis.players.some(player => player.steamId === row.steam_id))) {
          throw new Error('Telemetry roster is incomplete')
        }

        if (apply) {
          await saveTickStats(match.id, analysis.players, () => written++)
          outcome.playersWritten = written
        }
        outcome.status = apply ? 'updated' : 'verified'
      } catch (error) {
        outcome.reason = error instanceof Error ? error.message : String(error)
        if (written) {
          outcome.status = 'partial'
          outcome.playersWritten = written
        } else if (/HTTP (404|410)\b/.test(outcome.reason)) {
          outcome.status = 'unavailable'
        }
      } finally {
        if (downloaded && outcome.status !== 'failed' && outcome.status !== 'partial') await unlink(downloaded).catch(() => {})
        outcomes.push(outcome)
        await writeFile(report, JSON.stringify(outcomes, null, 2))
        console.log(JSON.stringify(outcome))
      }
    }
    if (data.length < pageSize) break
  }

  const totals = outcomes.reduce<Partial<Record<Outcome['status'], number>>>((counts, outcome) => {
    counts[outcome.status] = (counts[outcome.status] ?? 0) + 1
    return counts
  }, {})
  console.log(JSON.stringify({ apply, totals, report }))
  if (outcomes.some(outcome => outcome.status === 'failed' || outcome.status === 'partial')) process.exitCode = 1
}

main().catch(error => {
  console.error(error)
  process.exitCode = 1
})
