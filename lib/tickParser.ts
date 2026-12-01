import { loadMapCollision } from './mapCollision'
import { canUseAlternateDemoReader } from './demoReaderErrors'
import { buildBlindWindows, buildSmokeWindows, segmentIntersectsSphere, type BlindEvent, type SmokeWindow, type Point3 } from './duelVisibility'
import { parseEvent, parseTicks, parseHeader } from '@laihoe/demoparser2'
import { DemoReader, EntityMode } from 'cs2parser'
import { REVIEW_POLICY, type ReviewEvidence } from './reviewSignals'

// ─── Types ────────────────────────────────────────────────────────────────────
export interface TickStats {
  steamId: string
  // Neuro-Timing
  avgTimeToFirstDamage: number | null   // ms — from enemy spotted to player_hurt
  avgReactionTime: number | null        // ms — from enemy spotted to weapon_fire
  // Crosshair
  avgCrosshairDistance: number | null   // degrees off enemy head when firing
  avgPreaimDegrees: number | null      // degrees off enemy head JUST BEFORE firing (pre-aim precision)
  reviewEvidence?: ReviewEvidence
}

export interface DuelAudit {
  attacker: string
  victim: string
  weapon: string
  damageTick: number
  exposureTick: number | null
  shotTick: number | null
  timeToDamageMs: number | null
  reactionMs: number | null
  status: 'accepted' | 'duplicate' | 'missing-snapshots' | 'no-exposure' | 'unknown-onset' | 'outside-window' | 'flash-overlap'
}

export interface FullTickAnalysis {
  players: TickStats[]
  map: string
  totalRounds: number
  visibility: { version: 5; mapCollision: boolean; smokeWindows: number; blindEvents: number }
}

interface PlayerTickSnapshot {
  x: number
  y: number
  z: number
  pitch: number
  yaw: number
  isAlive: boolean
  team: number
}

// ─── Constants ────────────────────────────────────────────────────────────────
const MAX_ENGAGEMENT_TTD = 1500    // max 1500ms for a single engagement TTD
const MAX_REACTION_MS = 1000       // max 1000ms for clean first-shot reaction time
const PREAIM_ONSET_LOOKBACK_MS = 350 // ms before enemy visibility onset to measure true pre-aim
const AIM_FOV_MAX_DEG = 60         // wide engagement FOV cap for CHP & pre-aim (aligned with CSRep/Leetify)

// ─── Main tick analysis function ──────────────────────────────────────────────
export async function analyzeTickData(demoPath: string, recordDuel?: (duel: DuelAudit) => void): Promise<FullTickAnalysis | null> {
  try {
    console.log(`[TickParser] Analyzing ${demoPath}...`)
    const start = Date.now()

    const header = parseHeader(demoPath)
    const TICK_RATE = header.tick_rate || 64
    const MS_PER_TICK = 1000 / TICK_RATE
    console.log(`[TickParser] Detected ${TICK_RATE} Tick Rate (${MS_PER_TICK.toFixed(4)}ms/tick)`)

    let deaths: any[] = []
    let hurts: any[] = []
    let fires: any[] = []
    let smokeDetonations: any[] = []
    let smokeExpirations: any[] = []
    let blindEvents: BlindEvent[] = []
    const playerTickMap = new Map<string, Map<number, PlayerTickSnapshot>>()

    try {
      deaths = parseEvent(demoPath, 'player_death',
        ['X', 'Y', 'Z', 'pitch', 'yaw'],
        ['total_rounds_played']
      )
      hurts = parseEvent(demoPath, 'player_hurt',
        ['X', 'Y', 'Z'],
        ['total_rounds_played', 'attacker_steamid', 'user_steamid', 'weapon', 'is_warmup_period']
      ).filter(event => event.is_warmup_period === false)
      fires = parseEvent(demoPath, 'weapon_fire',
        ['X', 'Y', 'Z', 'pitch', 'yaw'],
        ['total_rounds_played', 'user_steamid', 'weapon', 'is_warmup_period']
      ).filter(event => event.is_warmup_period === false)
      smokeDetonations = parseEvent(demoPath, 'smokegrenade_detonate') || []
      smokeExpirations = parseEvent(demoPath, 'smokegrenade_expired') || []
      blindEvents = (parseEvent(demoPath, 'player_blind', [], ['is_warmup_period']) ?? [])
        .filter((event: { is_warmup_period?: boolean }) => !event.is_warmup_period)
      const ticks = parseTicks(demoPath, [
        'X', 'Y', 'Z',
        'pitch', 'yaw',
        'is_alive',
        'team_num',
        'steamid'
      ])

      console.log(`[TickParser] Parsed ${ticks.length} ticks, ${fires.length} shots, ${hurts.length} hurts`)

      for (const tick of ticks) {
        const sid = tick.steamid?.toString()
        if (!sid) continue
        if (!playerTickMap.has(sid)) playerTickMap.set(sid, new Map())
        playerTickMap.get(sid)!.set(tick.tick, {
          x: tick.X || 0,
          y: tick.Y || 0,
          z: tick.Z || 0,
          pitch: tick.pitch || 0,
          yaw: tick.yaw || 0,
          isAlive: tick.is_alive || false,
          team: tick.team_num || 0
        })
      }
    } catch (primaryErr: any) {
      if (!canUseAlternateDemoReader(primaryErr)) throw primaryErr
      console.warn('[TickParser] Entity stream unsupported by demoparser2, falling back to cs2parser...')
      const fallback = await collectWithCs2Parser(demoPath)
      deaths = fallback.deaths
      hurts = fallback.hurts
      fires = fallback.fires
      smokeDetonations = fallback.smokeDetonations
      smokeExpirations = fallback.smokeExpirations
      blindEvents = fallback.blindEvents
      for (const [sid, map] of fallback.playerTickMap.entries()) {
        playerTickMap.set(sid, map)
      }
      console.log(`[TickParser] cs2parser collected ${fires.length} shots, ${hurts.length} hurts for ${playerTickMap.size} players`)
    }

    const smokes = buildSmokeWindows(smokeDetonations, smokeExpirations, TICK_RATE)
    const collision = await loadMapCollision(header.map_name || 'unknown')
    const overlapsFlash = buildBlindWindows(blindEvents, TICK_RATE)
    const playerStats = computeTickMetrics(hurts, fires, playerTickMap, MS_PER_TICK, smokes, collision, overlapsFlash, recordDuel)
    const visibility = { version: 5 as const, mapCollision: collision !== null, smokeWindows: smokes.length, blindEvents: blindEvents.length }
    const elapsed = Date.now() - start
    console.log(`[TickParser] ✅ Done in ${elapsed}ms — ${playerStats.length} players analyzed`)

    return {
      players: playerStats,
      visibility,
      map: header.map_name || 'unknown',
      totalRounds: deaths.length > 0 ? Math.max(...deaths.map((d: any) => d.total_rounds_played || 0)) : 0
    }
  } catch (e: any) {
    console.error('[TickParser] ❌ Error:', e.message)
    return null
  }
}

async function collectWithCs2Parser(demoPath: string) {
  const reader = new DemoReader()
  const deaths: any[] = []
  const hurts: any[] = []
  const fires: any[] = []
  const smokeDetonations: any[] = []
  const smokeExpirations: any[] = []
  const blindEvents: BlindEvent[] = []
  reader.gameEvents.on('player_blind', event => {
    if (!reader.gameRules?.isWarmup) blindEvents.push({
      user_steamid: event.player?.steamId?.toString(),
      tick: reader.currentTick,
      blind_duration: event.blind_duration,
    })
  })
  reader.gameEvents.on('smokegrenade_detonate', event => {
    if (!reader.gameRules?.isWarmup) smokeDetonations.push({ ...event, tick: reader.currentTick })
  })
  reader.gameEvents.on('smokegrenade_expired', event => {
    smokeExpirations.push({ ...event, tick: reader.currentTick })
  })
  const trackedPlayers = new Map<string, any>()
  const playerTickMap = new Map<string, Map<number, PlayerTickSnapshot>>()
  let currentRound = 0

  const track = (p: any) => {
    const sid = p?.steamId?.toString()
    if (sid && sid !== '0' && !trackedPlayers.has(sid)) {
      trackedPlayers.set(sid, p)
      playerTickMap.set(sid, new Map())
    }
  }

  reader.gameEvents.on('round_start', () => {
    currentRound++
  })

  reader.gameEvents.on('player_spawn', (e: any) => {
    track(e.player)
  })

  reader.gameEvents.on('player_death', (e: any) => {
    track(e.player)
    track(e.attackerPlayer)
    deaths.push({ tick: reader.currentTick, total_rounds_played: currentRound })
  })

  reader.gameEvents.on('player_hurt', (e: any) => {
    if (reader.gameRules?.isWarmup) return
    track(e.player)
    track(e.attackerPlayer)
    hurts.push({
      tick: reader.currentTick,
      attacker_steamid: e.attackerPlayer?.steamId?.toString(),
      user_steamid: e.player?.steamId?.toString(),
      weapon: e.weapon || '',
    })
  })

  reader.gameEvents.on('weapon_fire', (e: any) => {
    if (reader.gameRules?.isWarmup) return
    track(e.player)
    fires.push({
      tick: reader.currentTick,
      user_steamid: e.player?.steamId?.toString(),
      weapon: e.weapon || '',
    })
  })

  reader.on('tickend', (tick) => {
    for (const [sid, p] of trackedPlayers.entries()) {
      const pos = p.position
      const eye = p.eyeAngles
      if (!pos || !eye) continue
      playerTickMap.get(sid)!.set(tick, {
        x: pos.x || 0,
        y: pos.y || 0,
        z: pos.z || 0,
        pitch: eye.pitch || 0,
        yaw: eye.yaw || 0,
        isAlive: Boolean(p.isAlive),
        team: Number(p.teamNumber) || 0,
      })
    }
  })

  await reader.parseDemo(demoPath, { entities: EntityMode.ALL })
  return { deaths, hurts, fires, playerTickMap, smokeDetonations, smokeExpirations, blindEvents }
}

export function computeTickMetrics(
  hurts: any[],
  fires: any[],
  playerTickMap: Map<string, Map<number, PlayerTickSnapshot>>,
  msPerTick: number,
  smokes: SmokeWindow[],
  collision: ((from: Point3, to: Point3) => boolean) | null,
  overlapsFlash: ReturnType<typeof buildBlindWindows>,
  recordDuel?: (duel: DuelAudit) => void
): TickStats[] {
  const eye = (player: PlayerTickSnapshot) => ({ x: player.x, y: player.y, z: player.z + 64 });
  const isObstructed = (from: PlayerTickSnapshot, to: PlayerTickSnapshot, tick: number) => {
    const origin = eye(from)
    const target = eye(to)
    return smokes.some(smoke => tick >= smoke.startTick && tick < smoke.endTick &&
      segmentIntersectsSphere(origin, target, smoke.center, 144)) ||
      (collision?.(origin, target) ?? false)
  }

  const neuroByPlayer = new Map<string, { ttds: number[], reactions: number[] }>()
  const processedEngagements = new Set<string>()
  const preaimByPlayer = new Map<string, number[]>()
  const reviewByPlayer = new Map<string, ReviewEvidence>()
  const sampledShots = new Set<string>()

  const firesByAttacker = new Map<string, any[]>()
  for (const f of fires) {
    const sid = f.user_steamid?.toString()
    if (!sid || isUtility(f.weapon || '')) continue
    if (!firesByAttacker.has(sid)) firesByAttacker.set(sid, [])
    firesByAttacker.get(sid)!.push(f)
  }
  for (const shots of firesByAttacker.values()) shots.sort((a, b) => a.tick - b.tick)

  for (const hurt of hurts) {
    const attackerSid = hurt.attacker_steamid?.toString()
    const victimSid = hurt.user_steamid?.toString()
    if (!attackerSid || !victimSid || attackerSid === victimSid) continue
    if (isUtility(hurt.weapon || '')) continue

    const hurtTick = hurt.tick
    const attackerTicks = playerTickMap.get(attackerSid)
    const victimTicks = playerTickMap.get(victimSid)
    const audit = (status: DuelAudit['status'], exposureTick: number | null = null, shotTick: number | null = null) => {
      recordDuel?.({
        attacker: attackerSid, victim: victimSid, weapon: hurt.weapon || '',
        damageTick: hurtTick, exposureTick, shotTick,
        timeToDamageMs: exposureTick === null ? null : (hurtTick - exposureTick) * msPerTick,
        reactionMs: exposureTick === null || shotTick === null ? null : (shotTick - exposureTick) * msPerTick,
        status,
      })
    }
    if (!attackerTicks || !victimTicks) { audit('missing-snapshots'); continue }

    const windowStart = Math.max(0, hurtTick - Math.ceil(MAX_ENGAGEMENT_TTD / msPerTick))
    let currentSpotted: number | null = null
    let observedOnset = false
    let previousVisible: boolean | null = null
    for (let t = windowStart; t < hurtTick; t++) {
      const attacker = attackerTicks.get(t)
      const victim = victimTicks.get(t)
      if (!attacker || !victim || !attacker.isAlive || !victim.isAlive || attacker.team < 2 || victim.team < 2 || attacker.team === victim.team) {
        currentSpotted = null
        previousVisible = null
        continue
      }

      const angle = getAngleDiff(
        attacker.pitch, attacker.yaw,
        attacker.x, attacker.y, eye(attacker).z,
        victim.x, victim.y, eye(victim).z
      )
      const visible = angle < 45 && !isObstructed(attacker, victim, t)
      if (visible && currentSpotted === null) {
        currentSpotted = t
        observedOnset = previousVisible === false
      }
      if (!visible) currentSpotted = null
      previousVisible = visible
    }

    if (currentSpotted === null) { audit('no-exposure'); continue }
    if (!observedOnset) { audit('unknown-onset', currentSpotted); continue }
    const ttdMs = (hurtTick - currentSpotted) * msPerTick
    if (ttdMs < 50 || ttdMs >= MAX_ENGAGEMENT_TTD) { audit('outside-window', currentSpotted); continue }

    const engagementId = `${attackerSid}_${victimSid}_${currentSpotted}`
    if (processedEngagements.has(engagementId)) { audit('duplicate', currentSpotted); continue }
    processedEngagements.add(engagementId)

    const firstShot = firstDuelShot(firesByAttacker.get(attackerSid) ?? [], hurt.weapon || '', currentSpotted, hurtTick)
    const reactionMs = firstShot ? (firstShot.tick - currentSpotted) * msPerTick : null
    const reactionTick = reactionMs !== null && reactionMs >= 50 && reactionMs < MAX_REACTION_MS
      ? firstShot.tick : null
    if (overlapsFlash(attackerSid, currentSpotted, hurtTick)) {
      audit('flash-overlap', currentSpotted, firstShot?.tick ?? null)
      continue
    }
    if (!neuroByPlayer.has(attackerSid)) neuroByPlayer.set(attackerSid, { ttds: [], reactions: [] })
    const stats = neuroByPlayer.get(attackerSid)!
    stats.ttds.push(ttdMs)
    if (reactionTick !== null && reactionMs !== null) stats.reactions.push(reactionMs)
    audit('accepted', currentSpotted, reactionTick)

    // One first shot per independent duel; sprays and multi-hit damage must not
    // make repeated near-perfect alignment look like repeated perfect pre-aim.
    if (firstShot && reactionMs !== null && reactionMs >= 0 && reactionMs < MAX_ENGAGEMENT_TTD &&
        !sampledShots.has(`${attackerSid}:${firstShot.tick}`)) {
      const recentShot = (firesByAttacker.get(attackerSid) ?? []).some(shot =>
        shot.tick < firstShot.tick && (firstShot.tick - shot.tick) * msPerTick < REVIEW_POLICY.quietPeriodMs)
      const shooterAtShot = attackerTicks.get(firstShot.tick)
      const targetAtShot = victimTicks.get(firstShot.tick)
      if (!recentShot && shooterAtShot?.isAlive && targetAtShot?.isAlive &&
          !isObstructed(shooterAtShot, targetAtShot, firstShot.tick)) {
        sampledShots.add(`${attackerSid}:${firstShot.tick}`)
        const preTick = firstShot.tick - Math.max(1, Math.round(REVIEW_POLICY.preaimLookbackMs / msPerTick))
        const preShooter = attackerTicks.get(preTick)
        const preTarget = victimTicks.get(preTick)
        let reviewPreaim: number | null = null
        if (preShooter?.isAlive && preTarget?.isAlive && preShooter.team >= 2 && preTarget.team >= 2 &&
            preShooter.team !== preTarget.team && !overlapsFlash(attackerSid, preTick, hurtTick) &&
            !isObstructed(preShooter, preTarget, preTick)) {
          const angle = getAngleDiff(preShooter.pitch, preShooter.yaw, preShooter.x, preShooter.y, eye(preShooter).z,
            preTarget.x, preTarget.y, preTarget.z + 55)
          if (angle < 45) {
            reviewPreaim = angle
          }
        }
        if (!reviewByPlayer.has(attackerSid)) reviewByPlayer.set(attackerSid, { version: 1, geometryVerified: collision !== null, duels: [] })
        reviewByPlayer.get(attackerSid)!.duels.push({ exposureTick: currentSpotted, shotTick: firstShot.tick,
          damageTick: hurtTick, tickRate: 1000 / msPerTick, victim: victimSid,
          weapon: firstShot.weapon || hurt.weapon || '', preaimDegrees: reviewPreaim })
      }
    }
  }

  // CSRep/Leetify-aligned Crosshair Placement (at visibility onset) & Preaim (before visibility onset)
  // Evaluates BOTH attacker and victim perspectives to eliminate survivorship bias.
  const crosshairByPlayer = new Map<string, number[]>()
  const processedAimEngagements = new Set<string>()
  const preaimLookbackTicks = Math.max(1, Math.round(PREAIM_ONSET_LOOKBACK_MS / msPerTick))

  for (const hurt of hurts) {
    const attackerSid = hurt.attacker_steamid?.toString()
    const victimSid = hurt.user_steamid?.toString()
    if (!attackerSid || !victimSid || attackerSid === victimSid) continue
    if (isUtility(hurt.weapon || '')) continue

    const hurtTick = hurt.tick
    const pairs: Array<[string, string]> = [[attackerSid, victimSid], [victimSid, attackerSid]]
    for (const [playerSid, enemySid] of pairs) {
      const playerTicks = playerTickMap.get(playerSid)
      const enemyTicks = playerTickMap.get(enemySid)
      if (!playerTicks || !enemyTicks) continue

      const windowStart = Math.max(0, hurtTick - Math.ceil(MAX_ENGAGEMENT_TTD / msPerTick))
      let spottedTick: number | null = null
      let observedOnset = false
      let previousVisible: boolean | null = null
      for (let t = windowStart; t < hurtTick; t++) {
        const p = playerTicks.get(t)
        const e = enemyTicks.get(t)
        if (!p || !e || !p.isAlive || !e.isAlive || p.team < 2 || e.team < 2 || p.team === e.team) {
          spottedTick = null
          previousVisible = null
          continue
        }
        const ang = getAngleDiff(p.pitch, p.yaw, p.x, p.y, eye(p).z, e.x, e.y, eye(e).z)
        const vis = ang < AIM_FOV_MAX_DEG && !isObstructed(p, e, t)
        if (vis && spottedTick === null) {
          spottedTick = t
          observedOnset = previousVisible === false
        }
        if (!vis) spottedTick = null
        previousVisible = vis
      }
      if (spottedTick === null || !observedOnset) continue
      const engKey = `${playerSid}_${enemySid}_${Math.floor(spottedTick / 32)}`
      if (processedAimEngagements.has(engKey)) continue
      processedAimEngagements.add(engKey)

      const firstPlayerShot = playerSid === attackerSid
        ? firstDuelShot(firesByAttacker.get(playerSid) ?? [], hurt.weapon || '', spottedTick, hurtTick)
        : undefined
      const aimFlashEndTick = firstPlayerShot?.tick ?? spottedTick
      if (overlapsFlash(playerSid, spottedTick, aimFlashEndTick)) continue
      const pSpot = playerTicks.get(spottedTick)
      const eSpot = enemyTicks.get(spottedTick)
      if (!pSpot?.isAlive || !eSpot?.isAlive) continue

      const chpAngle = getAngleDiff(pSpot.pitch, pSpot.yaw, pSpot.x, pSpot.y, eye(pSpot).z, eSpot.x, eSpot.y, eSpot.z + 55)
      if (chpAngle < AIM_FOV_MAX_DEG) {
        if (!crosshairByPlayer.has(playerSid)) crosshairByPlayer.set(playerSid, [])
        crosshairByPlayer.get(playerSid)!.push(chpAngle)
      }

      // Preaim: exclude ongoing sprays (quiet period before spotting/engagement)
      const recentShot = (firesByAttacker.get(playerSid) ?? []).some(shot =>
        shot.tick < spottedTick! && (spottedTick! - shot.tick) * msPerTick < REVIEW_POLICY.quietPeriodMs)
      if (!recentShot && !overlapsFlash(playerSid, spottedTick, hurtTick)) {
        const preTick = Math.max(0, spottedTick - preaimLookbackTicks)
        const pPre = playerTicks.get(preTick)
        let preAngle: number | null = null
        if (pPre?.isAlive && !overlapsFlash(playerSid, preTick, spottedTick)) {
          const cand = getAngleDiff(pPre.pitch, pPre.yaw, pPre.x, pPre.y, eye(pPre).z, eSpot.x, eSpot.y, eSpot.z + 55)
          if (cand < AIM_FOV_MAX_DEG) preAngle = cand
        }
        if (preAngle === null && chpAngle < AIM_FOV_MAX_DEG) {
          preAngle = chpAngle
        }
        if (preAngle !== null) {
          if (!preaimByPlayer.has(playerSid)) preaimByPlayer.set(playerSid, [])
          preaimByPlayer.get(playerSid)!.push(preAngle)
        }
      }
    }
  }

  const allSteamIds = new Set<string>([
    ...neuroByPlayer.keys(),
    ...crosshairByPlayer.keys()
  ])

  const playerStats: TickStats[] = []
  for (const steamId of allSteamIds) {
    const neuro = neuroByPlayer.get(steamId) || { ttds: [], reactions: [] }
    const crosshairs = crosshairByPlayer.get(steamId) || []
    const preaims = preaimByPlayer.get(steamId) || []

    const roundedMedian = (samples: number[]) =>
      samples.length ? Math.round(median(samples) * 10) / 10 : null
    const roundedMean = (samples: number[]) =>
      samples.length ? Math.round((samples.reduce((sum, v) => sum + v, 0) / samples.length) * 10) / 10 : null
    playerStats.push({
      steamId,
      avgTimeToFirstDamage: roundedMean(neuro.ttds),
      avgReactionTime: roundedMedian(neuro.reactions),
      avgCrosshairDistance: roundedMean(crosshairs),
      avgPreaimDegrees: roundedMean(preaims),
      reviewEvidence: reviewByPlayer.get(steamId) ?? { version: 1, geometryVerified: collision !== null, duels: [] },
    })
  }

  return playerStats
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

const weaponName = (value: string) => value.replace(/^weapon_/, '')

const damageWeaponAlternatives: Record<string, readonly string[]> = {
  m4a1: ['m4a1_silencer', 'm4a1_silencer_off'],
  hkp2000: ['usp_silencer', 'usp_silencer_off'],
  mp7: ['mp5sd'],
}

function firstDuelShot(fires: Array<{ tick: number; weapon: string }>, damageWeapon: string, start: number, end: number) {
  const weapon = weaponName(damageWeapon)
  const alternatives = damageWeaponAlternatives[weapon]
  if (!alternatives) return fires.find(fire => fire.tick >= start && fire.tick <= end && weaponName(fire.weapon || '') === weapon)

  const candidates = fires.filter(fire => {
    if (fire.tick < start || fire.tick > end) return false
    const name = weaponName(fire.weapon || '')
    return name === weapon || alternatives.includes(name)
  })
  // The last compatible fire identifies the concrete weapon when the damage event uses a shared name.
  const resolved = candidates.at(-1)?.weapon
  return candidates.find(fire => fire.weapon === resolved)
}

/**
 * Calculate angle difference between where a player is aiming
 * and where a target actually is.
 * Returns degrees (0° = perfect aim)
 */
function getAngleDiff(
  pitch: number, yaw: number,           // shooter's view angles
  sx: number, sy: number, sz: number,   // shooter position
  tx: number, ty: number, tz: number    // target position
): number {
  const dx = tx - sx
  const dy = ty - sy
  const dz = tz - sz

  const dist = Math.sqrt(dx * dx + dy * dy + dz * dz)
  if (dist === 0) return 0

  // 1. Shooter's view vector
  // In Source, Yaw is horizontal rotation, Pitch is up/down.
  // We must convert to radians.
  const radYaw = yaw * (Math.PI / 180)
  const radPitch = pitch * (Math.PI / 180)

  const vx = Math.cos(radYaw) * Math.cos(radPitch)
  const vy = Math.sin(radYaw) * Math.cos(radPitch)
  const vz = -Math.sin(radPitch)

  // 2. Target vector (normalized)
  const txNorm = dx / dist
  const tyNorm = dy / dist
  const tzNorm = dz / dist

  // 3. Dot product -> Angle
  const dot = (vx * txNorm) + (vy * tyNorm) + (vz * tzNorm)
  const clampedDot = Math.max(-1, Math.min(1, dot))
  const angleRad = Math.acos(clampedDot)

  return angleRad * (180 / Math.PI)
}

function normalizeAngle(angle: number): number {
  while (angle > 180) angle -= 360
  while (angle < -180) angle += 360
  return angle
}

function median(values: number[]): number {
  if (values.length === 0) return 0
  const sorted = [...values].sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  return sorted.length % 2 !== 0
    ? sorted[mid]
    : (sorted[mid - 1] + sorted[mid]) / 2
}

function isUtility(weapon: string): boolean {
  return weapon.includes('grenade') ||
    weapon.includes('flash') ||
    weapon.includes('smoke') ||
    weapon.includes('molotov') ||
    weapon.includes('decoy') ||
    weapon.includes('knife') ||
    weapon.includes('incendiary') ||
    weapon === 'inferno' || weapon === 'weapon_inferno' ||
    weapon === 'weapon_c4'
}
