/**
 * reset-and-recrawl.ts
 *
 * Script de reset completo:
 *  1. Apaga player_match_stats (CASCADE apaga automaticamente via FK)
 *  2. Apaga matches
 *  3. Apaga user_share_codes (reset do histórico de crawl)
 *  4. Apaga ghost_profiles (vão ser recriados pelo pipeline)
 *  5. Reseta os campos de stats do player (latest_match_id, kd, etc.)
 *  6. Força um crawl imediato para todos os utilizadores com auth code válido
 *
 * Uso:
 *   npx tsx scripts/reset-and-recrawl.ts --confirm-reset
 *   npx tsx scripts/reset-and-recrawl.ts --confirm-reset --steam-id 76561199225914225  (só um user)
 */
import 'dotenv/config'
import { createClient } from '@supabase/supabase-js'

const supabase = createClient(
  process.env.SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
)

// Argumento opcional: só reset para um steam ID
const targetSteamId = process.argv.includes('--steam-id')
  ? process.argv[process.argv.indexOf('--steam-id') + 1]
  : null

if (process.argv.includes('--steam-id') && !/^\d{17}$/.test(targetSteamId || '')) {
  throw new Error('--steam-id requires a valid Steam ID');
}
if (!process.argv.includes('--confirm-reset')) {
  throw new Error('Pass --confirm-reset to authorize deletion of match data');
}

async function step(label: string, fn: () => PromiseLike<any>) {
  process.stdout.write(`  ${label}... `)
  try {
    const result = await fn()
    const count = result?.count ?? result?.data?.length ?? '✓'
    console.log(`done (${count})`)
    return result
  } catch (e: any) {
    console.log(`ERRO: ${e.message}`)
    throw e
  }
}

async function main() {
  console.log('')
  console.log('╔══════════════════════════════════════════════════════╗')
  console.log('║           RATED.GG — PIPELINE RESET                 ║')
  console.log(targetSteamId
    ? `║  Modo: Utilizador único (${targetSteamId.slice(-8)})  ║`
    : '║  Modo: RESET COMPLETO (todos os utilizadores)        ║')
  console.log('╚══════════════════════════════════════════════════════╝')
  console.log('')

  // ─── 1. Buscar utilizadores antes de apagar ─────────────────────────────
  const { data: players } = await supabase
    .from('players')
    .select('steam_id, auth_code, auth_code_valid, name')
    .not('auth_code', 'is', null)
    .neq('auth_code', '')
    .neq('auth_code', '0')
    .or('auth_code_valid.is.null,auth_code_valid.eq.true')
    .then(r => targetSteamId
      ? { data: r.data?.filter(p => p.steam_id === targetSteamId) }
      : r
    )

  if (!players || players.length === 0) {
    console.error('❌ Nenhum utilizador encontrado com auth code válido.')
    process.exit(1)
  }

  console.log(`👥 Utilizadores que vão ser re-crawled: ${players.length}`)
  players.forEach(p => console.log(`   • ${p.name || p.steam_id} (${p.steam_id})`))
  console.log('')

  // ─── 2. Apagar dados de partidas ────────────────────────────────────────
  console.log('🗑️  A limpar base de dados...')

  if (targetSteamId) {
    // A partida é partilhada; preserve-a e retire apenas as estatísticas do jogador.
    await step('Apagar player_match_stats do jogador', () =>
      supabase.from('player_match_stats').delete().eq('steam_id', targetSteamId)
    )

    await step('Apagar user_share_codes', () =>
      supabase.from('user_share_codes').delete().eq('steam_id', targetSteamId)
    )

    await step('Reset player stats', () =>
      supabase.from('players').update({
        latest_match_id: null,
        kd: 0, win_rate: 0, hs_percentage: 0,
        avg_kd: 0, avg_adr: 0, avg_hs: 0, avg_kast: 0,
        avg_accuracy: 0, avg_rating: 0, avg_team_damage: 0,
        avg_ttd: 0, avg_reaction: 0, avg_crosshair: 0, avg_preaim: 0,
        total_matches: 0, wins: 0, losses: 0, ties: 0,
        waiting_matches: 0
      }).eq('steam_id', targetSteamId)
    )

  } else {
    // Reset completo — tudo
    await step('Apagar player_match_stats', () =>
      supabase.from('player_match_stats').delete().neq('steam_id', '__never__')
    )
    await step('Apagar matches', () =>
      supabase.from('matches').delete().neq('id', '00000000-0000-0000-0000-000000000000')
    )
    await step('Apagar user_share_codes', () =>
      supabase.from('user_share_codes').delete().neq('share_code', '__never__')
    )
    await step('Apagar ghost_profiles', () =>
      supabase.from('ghost_profiles').delete().is('claimed_at', null)
    )
    await step('Reset player stats', () =>
      supabase.from('players').update({
        latest_match_id: null,
        kd: 0, win_rate: 0, hs_percentage: 0,
        avg_kd: 0, avg_adr: 0, avg_hs: 0, avg_kast: 0,
        avg_accuracy: 0, avg_rating: 0, avg_team_damage: 0,
        avg_ttd: 0, avg_reaction: 0, avg_crosshair: 0, avg_preaim: 0,
        total_matches: 0, wins: 0, losses: 0, ties: 0,
        waiting_matches: 0
      }).not('steam_id', 'is', null)
    )
  }

  console.log('')
  console.log('✅ Limpeza concluída.')
  console.log('')

  console.log('🚀 A disparar re-crawl...')
  await triggerDirectly(players)

  console.log('')
  console.log('╔══════════════════════════════════════════════════════╗')
  console.log('║  🎉 Reset completo! O pipeline vai agora:            ║')
  console.log('║     1. Crawlar todos os share codes históricos        ║')
  console.log('║     2. Buscar metadata GC para cada partida           ║')
  console.log('║     3. Aguardar warm-up (30 min) antes de download    ║')
  console.log('║     4. Fazer parse e guardar stats completas          ║')
  console.log('║                                                       ║')
  console.log('║  Monitoriza o progresso no terminal do servidor.      ║')
  console.log('╚══════════════════════════════════════════════════════╝')
  console.log('')
}

async function triggerDirectly(players: any[]) {
  console.log('  A importar módulo de queue diretamente...')
  try {
    const { queueUserSync } = await import('../lib/matchQueue')
    for (const player of players) {
      console.log(`  🕷️  Queuing crawl for ${player.name || player.steam_id}...`)
      await queueUserSync(player.steam_id, player.auth_code, '')
      await new Promise(r => setTimeout(r, 1000))
    }
    console.log(`✅ ${players.length} crawl(s) enfileirado(s) diretamente.`)
  } catch (e: any) {
    console.error(`❌ Trigger direto falhou: ${e.message}`)
    console.log('')
    console.log('💡 Solução manual: reinicia o servidor. O cron vai disparar automaticamente.')
  }
}

main().catch(e => {
  console.error('❌ Reset falhou:', e.message)
  process.exit(1)
})
