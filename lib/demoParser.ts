import { findTradeDeaths, type TradeDeath } from './roundTrades'
import { computeEffectiveDamage, isValidFriendlyAssist, normalizeHitGroup } from './derivedMetrics'
import { isEnemyKill } from './playerMetrics'
import { calculateRatedRating } from './ratedRating'
import { canUseAlternateDemoReader } from './demoReaderErrors'
import { DemoReader, EntityMode } from 'cs2parser'
import { parseEvent, parseHeader, parseTicks } from '@laihoe/demoparser2'
import { calculateRoundMetrics, reconcileRoundDamage, type RoundMetricAudit, type RoundRoster } from './roundMetrics'
import fs from 'fs'
import path from 'path'

export interface ParsedPlayerStats {
  steamId: string
  name: string
  teamNumber: number
  result: 'WIN' | 'LOSS' | 'TIE'
  kills: number
  deaths: number
  assists: number
  headshots: number
  hsPercent: number
  damage: number
  adr: number
  kd: number
  plusMinus: number
  mvps: number
  kills3: number
  kills4: number
  kills5: number
  clutch1v1: number
  clutch1v2: number
  clutch1v3: number
  clutch1v4: number
  clutch1v5: number
  wallbangKills: number
  smokeKills: number
  shotsFired: number
  shotsHit: number
  accuracy: number
  kast: number
  rating: number
  premierRatingBefore?: number
  premierRatingAfter?: number
  premierDelta?: number
  classicRankBefore?: number
  classicRankAfter?: number
  group: number
  teamDamage: number
  toxicMessages: number
  utilityDamage: number
  enemiesFlashed: number
  flashDuration: number
  multiKills: { k3: number, k4: number, k5: number }
  clutches: { v1: number, v2: number, v3: number, v4: number, v5: number }
  weaponStats: Record<string, { 
    kills: number, 
    damage: number, 
    headshots: number, 
    hits: number, 
    hitStats: {
      head: number,
      chest: number,
      stomach: number,
      leftArm: number,
      rightArm: number,
      leftLeg: number,
      rightLeg: number,
      neck: number
    }
  }>
  hitStats: {
    head: number
    chest: number
    stomach: number
    leftArm: number
    rightArm: number
    leftLeg: number
    rightLeg: number
    neck: number
  }
  firstKills: number
  firstDeaths: number
  trades: number
  tradeDeaths: number
}

export interface ReplayPlayerSample {
  s: string
  x: number
  y: number
  yaw?: number
  hp: number
  t: number // 2 for T, 3 for CT
}

export interface ReplayFrame {
  tick: number
  p: ReplayPlayerSample[]
}

export interface ReplayUtilityEvent {
  tick: number
  type: 'smoke' | 'molotov' | 'flash' | 'he' | 'plant' | 'defuse' | 'explode'
  x: number
  y: number
}

export interface RoundHistory {
  winnerGroup: number
  winningTeam: number // 2 for T, 3 for CT
  scoreTeam1: number
  scoreTeam2: number
  startTick?: number
  endTick?: number
  kills?: KillEvent[]
  frames?: ReplayFrame[]
  utility?: ReplayUtilityEvent[]
}

export interface KillEvent {
  round: number
  tick: number
  killerSid: string
  victimSid: string
  assisterSid?: string
  weapon: string
  headshot: boolean
  wallbang: boolean
  smoke: boolean
  killerTeam: number
  victimTeam: number
  isFirstKill?: boolean
  isTrade?: boolean
  kx?: number
  ky?: number
  kz?: number
  vx?: number
  vy?: number
  vz?: number
}

export interface ClutchEvent {
  round: number
  steamId: string
  situation: string // e.g. "1v1", "1v2"
  won: boolean
  survived: boolean
  kills: number
}

export interface ParsedMatch {
  metricQuality?: RoundMetricAudit
  map: string
  playedAt: Date
  scoreTeam1: number
  scoreTeam2: number
  totalRounds: number
  players: ParsedPlayerStats[]
  roundHistory: RoundHistory[]
  killLog: KillEvent[]
  clutches: ClutchEvent[]
  gameMode: string
  durationSeconds: number
  region: string
  tickRate: number
}

interface PlayerData {
  steamId: string
  name: string
  teamNumber: number
  kills: number
  deaths: number
  assists: number
  headshots: number
  damage: number
  mvps: number
  kills3: number
  kills4: number
  kills5: number
  clutch1v1: number
  clutch1v2: number
  clutch1v3: number
  clutch1v4: number
  clutch1v5: number
  wallbangKills: number
  smokeKills: number
  shotsFired: number
  shotsHit: number
  teamDamage: number
  toxicMessages: number
  kastRounds: Set<number>
  roundKills: number,
  isAlive: boolean,
  roundWins: number,
  clutchSituation?: number
  weaponStats: Map<string, { 
    kills: number, 
    damage: number, 
    headshots: number, 
    hits: number,
    hitStats: {
      head: number,
      chest: number,
      stomach: number,
      leftArm: number,
      rightArm: number,
      leftLeg: number,
      rightLeg: number,
      neck: number
    }
  }>
  hitStats: {
    head: number
    chest: number
    stomach: number
    leftArm: number
    rightArm: number
    leftLeg: number
    rightLeg: number
    neck: number
  }
  firstKills: number
  firstDeaths: number
  trades: number
  tradeDeaths: number
  utilityDamage: number
  enemiesFlashed: number
  flashDurationTotal: number
}

function isUtility(weapon: string): boolean {
  const w = (weapon || '').toLowerCase()
  return w.includes('grenade') || w.includes('knife') || w.includes('flashbang') ||
    w.includes('smoke') || w.includes('molotov') || w.includes('decoy') ||
    w.includes('inferno') || w === 'weapon_c4' || w.includes('bayonet') || w.includes('taser')
}

const TOXIC_KEYWORDS = [
  'nigger', 'faggot', 'kike', 'kys', 'kill yourself', 'retard', 
  'autist', 'cancer', 'noob', 'trash', 'idiot', 'useless', 
  'fuck you', 'monkeys', 'cheat', 'hacker', 'reported'
]

function isToxic(text: string): boolean {
  if (!text) return false
  const t = text.toLowerCase()
  return TOXIC_KEYWORDS.some(k => t.includes(k))
}

export async function parseDemo(demoPath: string): Promise<ParsedMatch> {
  console.log(`[Parser] 🕵️ Starting Forensic Extraction: ${demoPath}`)

  let header: any = {};
  try {
    header = parseHeader(demoPath)
    console.log(`[Parser] 🔍 Header Data: Map=${header.map_name || 'unknown'} | Server=${header.server_name || 'valve'}`)
  } catch (e: any) {
    console.warn(`[Parser] ⚠️ Header parse failure (Non-critical): ${e.message}`)
  }

  try {
    const map = header.map_name || 'unknown'
    
    const eventNames = [
      'player_death', 'player_hurt', 'weapon_fire', 'round_end', 'round_start',
      'round_mvp', 'player_team', 'round_announce_match_start', 'rank_update',
      'player_say', 'player_blind', 'round_freeze_end'
    ] as const
    const readRankUpdates = (reader: DemoReader, updates: any[]) => {
      reader.on('CS_UM_ServerRankUpdate', message => {
        for (const update of message.rank_update) {
          if (!update.account_id) continue
          updates.push({
            ...update,
            user_steamid: (76561197960265728n + BigInt(update.account_id)).toString(),
          })
        }
      })
    }
    let events: Record<string, any[]>
    const metricRosters: RoundRoster[] = []
    const damageCounters: Record<string,{baseline?:number;final?:number}> = {}
    let alternateEvents = false
    const altReplayByTick = new Map<number, ReplayPlayerSample[]>()
    const altReplayUtility: ReplayUtilityEvent[] = []
    try {
      events = Object.fromEntries(eventNames.map(name => [
        name,
        parseEvent(
          demoPath,
          name,
          name === 'player_death' ? ['X', 'Y', 'Z', 'team_num']
            : name === 'player_hurt' || name === 'player_blind' ? ['team_num'] : [],
          ['is_warmup_period']
        ) || []
      ]))
    } catch (error) {
      if (!canUseAlternateDemoReader(error)) throw error
      console.warn('[Parser] Entity stream unsupported by the primary reader. Trying cs2parser.')
      const reader = new DemoReader()
      alternateEvents = true
      const captureDamage = (field:'baseline'|'final') => {
        for(const p of reader.playerControllers) {
          const damage=p.entity?.properties?.['CCSPlayerController.CCSPlayerController_ActionTrackingServices.m_matchStats.m_iDamage'];
          if(/^\d{17}$/.test(p.steamId)&&typeof damage==='number'&&Number.isSafeInteger(damage)&&damage>=0)
            (damageCounters[p.steamId]??={})[field]=damage;
        }
      }
      events = Object.fromEntries(eventNames.map(name => [name, []]))
      readRankUpdates(reader, events.rank_update)
      for (const name of eventNames) {
        if (name === 'rank_update' || name === 'player_say') continue
        reader.gameEvents.on(name, (event: any) => {
          const { player, attackerPlayer, assisterPlayer, ...fields } = event
          events[name].push({
            ...fields,
            tick: reader.currentTick,
            fromAlternateReader: true,
            is_warmup_period: reader.gameRules?.isWarmup,
            user_steamid: player?.steamId,
            user_name: player?.name,
            user_team_num: player?.teamNumber,
            user_X: player?.position?.x,
            user_Y: player?.position?.y,
            attacker_steamid: attackerPlayer?.steamId,
            attacker_name: attackerPlayer?.name,
            attacker_team_num: attackerPlayer?.teamNumber,
            attacker_X: attackerPlayer?.position?.x,
            attacker_Y: attackerPlayer?.position?.y,
            assister_steamid: assisterPlayer?.steamId,
            assister_team_num: assisterPlayer?.teamNumber,
            sideScores: name === 'round_end'
              ? [2, 3].map(side => reader.teams.find(team => team.teamNumber === side)?.score)
              : undefined,
          })
          if (name === 'round_start' || name === 'round_announce_match_start' || name === 'round_freeze_end') {
            metricRosters.push({tick:reader.currentTick,players:reader.playerControllers
              .filter(p => /^\d{17}$/.test(p.steamId) && [2,3].includes(p.teamNumber))
              .map(p => ({steamId:p.steamId,team:p.teamNumber,health:p.health}))})
          }
          if(name==='round_announce_match_start'&&reader.gameRules?.isWarmup===false&&!Object.keys(damageCounters).length)captureDamage('baseline')
        })
      }
      // Capture 2 Hz player positions & utility/C4 events for 2D Replay in the same cs2parser pass
      const altUtilDefs: Array<{ event: string; type: ReplayUtilityEvent['type'] }> = [
        { event: 'smokegrenade_detonate', type: 'smoke' },
        { event: 'inferno_startburn', type: 'molotov' },
        { event: 'flashbang_detonate', type: 'flash' },
        { event: 'hegrenade_detonate', type: 'he' },
        { event: 'bomb_planted', type: 'plant' },
        { event: 'bomb_defused', type: 'defuse' },
        { event: 'bomb_exploded', type: 'explode' },
      ]
      for (const def of altUtilDefs) {
        reader.gameEvents.on(def.event as any, (ev: any) => {
          if (reader.gameRules?.isWarmup) return
          const tick = reader.currentTick
          const x = Number(ev?.x ?? ev?.X ?? ev?.player?.position?.x)
          const y = Number(ev?.y ?? ev?.Y ?? ev?.player?.position?.y)
          if (!tick || !Number.isFinite(x) || !Number.isFinite(y)) return
          altReplayUtility.push({ tick, type: def.type, x: Math.round(x), y: Math.round(y) })
        })
      }
      const altStep = Math.max(16, Math.round((Number((header as any)?.tick_rate) || 64) / 2))
      reader.on('tickend', (tick: number) => {
        if (!tick || tick % altStep !== 0 || reader.gameRules?.isWarmup) return
        const samples: ReplayPlayerSample[] = []
        for (const p of reader.playerControllers) {
          const sid = p?.steamId ? String(p.steamId) : ''
          const team = Number(p?.teamNumber)
          const pos = (p as any)?.position
          if (!/^\d{17}$/.test(sid) || (team !== 2 && team !== 3) || !pos) continue
          const x = Number(pos.x)
          const y = Number(pos.y)
          if (!Number.isFinite(x) || !Number.isFinite(y)) continue
          const hp = (p as any).isAlive === false ? 0 : Math.max(0, Math.min(100, Math.round(Number(p.health) || 0)))
          const yawRaw = Number((p as any)?.eyeAngles?.yaw)
          samples.push({
            s: sid,
            x: Math.round(x),
            y: Math.round(y),
            ...(Number.isFinite(yawRaw) ? { yaw: Math.round(yawRaw) } : {}),
            hp,
            t: team,
          })
        }
        if (samples.length > 0) altReplayByTick.set(tick, samples)
      })
      const result = await reader.parseDemo(demoPath, { entities: EntityMode.ALL })
      captureDamage('final')
      if (result.status !== 'complete' || !events.player_death.length || !events.round_end.length) {
        throw new Error('Alternate reader did not recover complete match events')
      }
    }
    if (!events.rank_update.some(update => update.rank_type_id === 11)) {
      const reader = new DemoReader()
      const updates: any[] = []
      readRankUpdates(reader, updates)
      try {
        const result = await reader.parseDemo(demoPath, { entities: EntityMode.NONE })
        if (result.status === 'complete' && updates.length) events.rank_update.push(...updates)
      } catch {
        console.warn('[Parser] Replay rank messages could not be read')
      }
    }
    const [deaths, hurts, fires, roundEnds, roundStarts, mvps, teamChanges,
      matchStarts, rankUpdates, chatMessages, blinds] = eventNames.map(name => events[name])
    if (!alternateEvents) {
      try {
        const ticks = [...new Set([...roundStarts,...matchStarts,...events.round_freeze_end].filter(e=>e.is_warmup_period===false).map(e=>e.tick))];
        const rows: any[] = parseTicks(demoPath,['team_num','health'],ticks);
        for (const tick of ticks) metricRosters.push({tick,players:rows.filter(r=>r.tick===tick && /^\d{17}$/.test(r.steamid) && [2,3].includes(r.team_num))
          .map(r=>({steamId:r.steamid,team:r.team_num,health:r.health}))});
      } catch (error) {
        console.warn('[Parser] Round roster evidence unavailable; ADR/KAST will remain partial.');
      }
      try {
        const first=matchStarts.find(e=>e.is_warmup_period===false)?.tick;
        const last=Math.max(...hurts.map(e=>e.tick),...deaths.map(e=>e.tick),...roundEnds.map(e=>e.tick));
        const property='CCSPlayerController.CCSPlayerController_ActionTrackingServices.m_iDamage';
        const rows:any[]=parseTicks(demoPath,[property],[first,last,last+1,last+64]);
        for(const r of rows.sort((a,b)=>a.tick-b.tick)) {
          if(!/^\d{17}$/.test(r.steamid)||typeof r[property]!=='number')continue;
          const c=damageCounters[r.steamid]??={};
          if(r.tick===first)c.baseline=r[property];
          if(r.tick>=last)c.final=r[property];
        }
      } catch { console.warn('[Parser] Direct damage counters unavailable; ADR remains partial.') }
    }

    const players = new Map<string, PlayerData>()

    function getOrInitPlayer(steamId: string, rawName: unknown = 'Unknown', team = 0): PlayerData {
      const name = typeof rawName === 'string' ? rawName.trim() : '';
      if (!steamId || steamId === '0') return { steamId: '0' } as any;

      if (!players.has(steamId)) {
        players.set(steamId, {
          steamId,
          name: (name && name !== 'Unknown' && name !== '0') ? name : `Player_${steamId.substring(13)}`,
          teamNumber: Number(team) || 0,
          kills: 0, deaths: 0, assists: 0, headshots: 0, damage: 0, mvps: 0,
          kills3: 0, kills4: 0, kills5: 0,
          clutch1v1: 0, clutch1v2: 0, clutch1v3: 0, clutch1v4: 0, clutch1v5: 0,
          wallbangKills: 0, smokeKills: 0, shotsFired: 0, shotsHit: 0,
          teamDamage: 0, toxicMessages: 0,
          kastRounds: new Set(), roundKills: 0, isAlive: true, roundWins: 0,
          weaponStats: new Map(),
          hitStats: {
            head: 0,
            chest: 0,
            stomach: 0,
            leftArm: 0,
            rightArm: 0,
            leftLeg: 0,
            rightLeg: 0,
            neck: 0
          },
          firstKills: 0,
          firstDeaths: 0,
          trades: 0,
          tradeDeaths: 0,
          utilityDamage: 0,
          enemiesFlashed: 0,
          flashDurationTotal: 0
        })
      }

      const p = players.get(steamId)!

      // Aggressively update name if we find a real one
      if (name && name !== 'Unknown' && name !== '0' && name !== '') {
        if (p.name === 'Unknown' || p.name.startsWith('Player_')) {
          p.name = name
          console.log(`[Parser] Found name for ${steamId}: ${name}`)
        }
      }

      const t = Number(team)
      if (t === 2 || t === 3) {
        p.teamNumber = t
      }

      return p
    }

    // Check clutch: after each death, see if someone is now last alive vs enemies
    function checkClutch() {
      for (const [, p] of players.entries()) {
        if (!p.isAlive || p.clutchSituation) continue

        let aliveTeammates = 0
        let aliveEnemies = 0
        for (const [, other] of players.entries()) {
          if (other.steamId === p.steamId || !other.isAlive) continue
          if (other.teamNumber === p.teamNumber) aliveTeammates++
          else aliveEnemies++
        }

        if (aliveTeammates === 0 && aliveEnemies >= 1) {
          p.clutchSituation = aliveEnemies
        }
      }
    }





    const allEvents = [
      ...deaths.map((e: any) => ({ ...e, _type: 'death' })),
      ...hurts.map((e: any) => ({ ...e, _type: 'hurt' })),
      ...fires.map((e: any) => ({ ...e, _type: 'fire' })),
      ...mvps.map((e: any) => ({ ...e, _type: 'mvp' })),
      ...teamChanges.map((e: any) => ({ ...e, _type: 'team_change' })),
      ...roundEnds.map((e: any) => ({ ...e, _type: 'round_end' })),
      ...roundStarts.map((e: any) => ({ ...e, _type: 'round_start' })),
      ...matchStarts.map((e: any) => ({ ...e, _type: 'match_start' })),
      ...chatMessages.map((e: any) => ({ ...e, _type: 'chat' })),
      ...blinds.map((e: any) => ({ ...e, _type: 'blind' }))
    ].sort((a: any, b: any) => a.tick - b.tick)

    let currentRound = 0
    let scoreGroupA = 0
    let scoreGroupB = 0

    // Track which group each player belongs to (0 or 1)
    const playerGroup = new Map<string, number>()
    const roundPlayerSides = new Map<string, Set<number>>()

    // Track which group is currently on T side (2) at match start
    // Group 0 starts T by default — flips at halftime and overtime
    let groupOnTSide = 0  // 0 = Group0 is T, 1 = Group1 is T
    const roundHistory: RoundHistory[] = []
    const killLog: KillEvent[] = []
    let currentRoundStartTick = 0
    const clutches: ClutchEvent[] = []

    const recentDeaths = new Map<string, TradeDeath>()
  const roundHealth = new Map<string, number>()
    const tradeWindowTicks = Math.round((Number(header.tick_rate) || 64) * 3)

    let eventsLogged = 0
    for (const e of allEvents) {
      if (e.fromAlternateReader && e.is_warmup_period && e._type !== 'team_change' && e._type !== 'match_start') continue
      // Rely on match_start reset rather than event-level warmup flags
      // some demos have broken warmup flags on events

      if (e._type === 'match_start') {
        // IMPORTANT: Only reset if we are actually at the beginning of the demo.
        // Some demos/servers fire "match_start" again at halftime or after warmup restarts.
        // If we already have scores or have progressed past a few rounds, DO NOT reset.
        if (currentRound > 3 || (scoreGroupA + scoreGroupB > 0) || (e.tick > 100000 && currentRound > 1)) {
          console.log(`[Parser] ℹ️ Ignoring mid-match 'match_start' event at tick ${e.tick} to preserve round history (Current R: ${currentRound}, Score: ${scoreGroupA}-${scoreGroupB})`)
          continue
        }

        console.log(`[Parser] 🏳️ Match Start! Current Tick: ${e.tick}`)
        scoreGroupA = 0; scoreGroupB = 0; currentRound = 0;
        playerGroup.clear()
        roundPlayerSides.clear()
        recentDeaths.clear()
        groupOnTSide = -1  // will be set by first team_change or death event

        // Initial assignment based on current side
        for (const [sid, p] of players.entries()) {
          if (p.teamNumber === 2) {
            playerGroup.set(sid, 0)
            if (groupOnTSide === -1) groupOnTSide = 0
            console.log(`[Parser] -> Player ${p.name} (${sid}) assigned to Group 0 (Started T)`)
          }
          else if (p.teamNumber === 3) {
            playerGroup.set(sid, 1)
            console.log(`[Parser] -> Player ${p.name} (${sid}) assigned to Group 1 (Started CT)`)
          }
          p.kills = 0; p.deaths = 0; p.assists = 0; p.damage = 0; p.headshots = 0;
          p.roundWins = 0; p.mvps = 0; p.kastRounds.clear(); p.roundKills = 0;
          p.utilityDamage = 0; p.teamDamage = 0; p.shotsFired = 0; p.shotsHit = 0;
          p.kills3 = 0; p.kills4 = 0; p.kills5 = 0; p.trades = 0; p.tradeDeaths = 0;
          p.enemiesFlashed = 0; p.flashDurationTotal = 0;
          p.weaponStats.clear();
          p.hitStats = { head: 0, chest: 0, stomach: 0, leftArm: 0, rightArm: 0, leftLeg: 0, rightLeg: 0, neck: 0 };
        }
        roundHealth.clear()
        if (groupOnTSide === -1) groupOnTSide = 0  // default
        continue
      }
      if (e._type === 'team_change') {
        const sid = e.user_steamid?.toString() || e.steamid?.toString()
        const team = Number(e.team || e.user_team_num || 0)
        if (sid && sid !== '0' && (team === 2 || team === 3)) {
          const p = getOrInitPlayer(sid, e.user_name || e.name, team)
          p.teamNumber = team

          // Assign group based on their first team after match start if not already set
          if (!e.is_warmup_period && !playerGroup.has(sid)) {
            let g = -1
            if (team === 2) g = groupOnTSide
            else if (team === 3) g = groupOnTSide === 0 ? 1 : 0

            if (g !== -1) {
              playerGroup.set(sid, g)
              console.log(`[Parser] -> Late Assignment: Player ${p.name} (${sid}) assigned to Group ${g} based on team ${team} (CurrentT: ${groupOnTSide})`)
            }
          } else {
            console.log(`[Parser] Side Swap: Player ${p.name} (${sid}) is now on team ${team}`)
          }
        }
      }
      else if (e._type === 'round_start') {
        if (e.is_warmup_period) continue
        currentRoundStartTick = Number(e.tick || 0)
        // Post-round eliminations may still report the side from before an overtime swap.
        roundPlayerSides.clear()
        for (const p of players.values()) {
          p.isAlive = true
          p.roundKills = 0
          p.clutchSituation = undefined
        }
        recentDeaths.clear()
        roundHealth.clear()
      }
      else if (e._type === 'death') {
        const victimSid = e.user_steamid?.toString() || e.steamid?.toString() || e.victim_steamid?.toString()
        const attackerSid = e.attacker_steamid?.toString() || e.externalid?.toString()
        const assisterSid = e.assister_steamid?.toString()

        const vTeam = Number(e.user_team_num || e.team_num || e.team || e.victim_team || 0)
        const aTeam = Number(e.attacker_team_num || e.attacker_team || e.team || 0)
        const asTeam = Number(e.assister_team_num || e.assister_team || 0)

        for (const [sid, side] of [[victimSid, vTeam], [attackerSid, aTeam], [assisterSid, asTeam]] as const) {
          if (!sid || sid === '0' || (side !== 2 && side !== 3)) continue
          const sides = roundPlayerSides.get(sid) ?? new Set<number>()
          sides.add(side)
          roundPlayerSides.set(sid, sides)
          if (e.fromAlternateReader && !playerGroup.has(sid)) {
            playerGroup.set(sid, side === 2 ? groupOnTSide : 1 - groupOnTSide)
          }
        }

        if (victimSid && victimSid !== '0') {
          const vp = getOrInitPlayer(victimSid, e.user_name || e.name || e.victim_name, vTeam)
          vp.deaths++
          vp.isAlive = false

          if (attackerSid && attackerSid !== '0' && attackerSid !== victimSid) {
            const ap = getOrInitPlayer(attackerSid, e.attacker_name, aTeam)

            // If teams are missing, deduce they are on opposite sides
            if (ap.teamNumber > 1 && vp.teamNumber <= 1) vp.teamNumber = ap.teamNumber === 2 ? 3 : 2
            else if (vp.teamNumber > 1 && ap.teamNumber <= 1) ap.teamNumber = vp.teamNumber === 2 ? 3 : 2

            if (eventsLogged < 15) {
              console.log(`[Parser] Death Event Sample:`, JSON.stringify(e))
              eventsLogged++
            }
            
          }

          checkClutch()
        }

        if (attackerSid && attackerSid !== '0' && attackerSid !== victimSid) {
          const ap = getOrInitPlayer(attackerSid, e.attacker_name, aTeam)
          const victimTeamRaw = Number(e.user_team_num || e.team_num || e.team || e.victim_team || 0)
          const vp = victimSid ? players.get(victimSid) : undefined
          const effectiveAttackerTeam = (aTeam === 2 || aTeam === 3) ? aTeam : ap.teamNumber
          const effectiveVictimTeam = (victimTeamRaw === 2 || victimTeamRaw === 3) ? victimTeamRaw : (vp?.teamNumber ?? 0)

          if (isEnemyKill({ attackerSid, victimSid, attackerTeam: effectiveAttackerTeam, victimTeam: effectiveVictimTeam })) {
              ap.kills++
              ap.roundKills++
              ap.kastRounds.add(currentRound)
              if (e.headshot) ap.headshots++

              const isFirstInRound = !killLog.some(k => k.round === currentRound)
              if (isFirstInRound) {
                ap.firstKills++
                const victim = players.get(victimSid)
                if (victim) victim.firstDeaths++
              }

              const traded = findTradeDeaths(recentDeaths, victimSid, ap.teamNumber, e.tick, tradeWindowTicks)
              const isTrade = traded.length > 0
              if (isTrade) ap.trades++
              for (const teammate of traded) {
                const player = players.get(teammate)
                if (player) {
                  player.tradeDeaths++
                  player.kastRounds.add(currentRound)
                }
                recentDeaths.delete(teammate)
              }
              if ((victimTeamRaw === 2 || victimTeamRaw === 3) && victimTeamRaw !== ap.teamNumber) {
                recentDeaths.set(victimSid, { killer: attackerSid, tick: e.tick, team: victimTeamRaw })
              }

              if ((e.penetrated ?? 0) > 0) ap.wallbangKills++
              if (e.thru_smoke || e.thrusmoke) ap.smokeKills++

              let w = (e.weapon || 'unknown').toLowerCase()
              if (w === 'm4a1_s') w = 'm4a1_silencer'
              if (w === 'usp_s') w = 'usp_silencer'

              const ws = ap.weaponStats.get(w) || { 
                kills: 0, 
                damage: 0, 
                headshots: 0, 
                hits: 0,
                hitStats: { head: 0, chest: 0, stomach: 0, leftArm: 0, rightArm: 0, leftLeg: 0, rightLeg: 0, neck: 0 } 
              }
              ws.kills++
              if (e.headshot || normalizeHitGroup(e.hit_group ?? e.hitgroup) === 'head') {
                ws.headshots++
              }
              ap.weaponStats.set(w, ws)

              killLog.push({
                round: currentRound,
                killerSid: attackerSid,
                victimSid: victimSid,
                assisterSid: assisterSid || undefined,
                weapon: w,
                headshot: !!e.headshot,
                wallbang: (e.penetrated ?? 0) > 0,
                smoke: !!(e.thru_smoke || e.thrusmoke),
                killerTeam: ap.teamNumber,
                victimTeam: victimTeamRaw,
                tick: e.tick,
                isFirstKill: isFirstInRound,
                isTrade: isTrade,
                ...(Number.isFinite(Number(e.attacker_X)) && Number.isFinite(Number(e.attacker_Y))
                  ? {
                      kx: Math.round(Number(e.attacker_X)),
                      ky: Math.round(Number(e.attacker_Y)),
                      kz: Math.round(Number(e.attacker_Z || 0)),
                    }
                  : {}),
                ...(Number.isFinite(Number(e.user_X)) && Number.isFinite(Number(e.user_Y))
                  ? {
                      vx: Math.round(Number(e.user_X)),
                      vy: Math.round(Number(e.user_Y)),
                      vz: Math.round(Number(e.user_Z || 0)),
                    }
                  : {}),
              })
          }
        }

        const effectiveAttackerTeam = aTeam || players.get(attackerSid || '')?.teamNumber || 0
        const effectiveVictimTeam = vTeam || players.get(victimSid || '')?.teamNumber || 0
        const effectiveAssisterTeam = asTeam || players.get(assisterSid || '')?.teamNumber || 0
        if (isValidFriendlyAssist({
          attackerSid,
          victimSid,
          assisterSid,
          attackerTeam: effectiveAttackerTeam,
          victimTeam: effectiveVictimTeam,
          assisterTeam: effectiveAssisterTeam,
        })) {
          const asp = getOrInitPlayer(assisterSid!, e.assister_name, effectiveAssisterTeam)
          asp.assists++
          asp.kastRounds.add(currentRound)
        }
        if (victimSid && victimSid !== '0') roundHealth.set(victimSid, 0)
      }
      else if (e._type === 'hurt') {
        const attackerSid = (e.attacker_steamid || e.attacker_id || e.attackerSid || e.externalid || '0').toString()
        const victimSid = (e.user_steamid || e.steamid || e.victim_steamid || e.victim_id || '0').toString()
        const aTeam = Number(e.attacker_team_num || e.attacker_team || e.team || 0)
        const vTeam = Number(e.user_team_num || e.team_num || e.team || e.victim_team || 0)

        if (victimSid !== '0') {
          const prevHp = roundHealth.get(victimSid) ?? 100
          const { effective: dmg, nextHealth } = computeEffectiveDamage(prevHp, e.dmg_health, e.health)
          roundHealth.set(victimSid, nextHealth)

          if (attackerSid !== victimSid && attackerSid !== '0' &&
              (aTeam === 2 || aTeam === 3) && (vTeam === 2 || vTeam === 3)) {
            const ap = getOrInitPlayer(attackerSid, e.attacker_name, aTeam)
            let w = (e.weapon || 'unknown').toLowerCase()
            if (w === 'm4a1_s') w = 'm4a1_silencer'
            if (w === 'usp_s') w = 'usp_silencer'
            const utility = isUtility(w)

            if (aTeam !== vTeam) {
              ap.damage += dmg
              if (utility) {
                ap.utilityDamage += dmg
              } else {
                ap.shotsHit++
              }

              // Hit Group Tracking (supports both demoparser2 strings and cs2parser numbers; generic=null)
              const hg = normalizeHitGroup(e.hit_group ?? e.hitgroup)
              if (hg) ap.hitStats[hg]++

              // Weapon Damage Stats (effective damage, no overkill, no double-count on death)
              const ws = ap.weaponStats.get(w) || {
                kills: 0,
                damage: 0,
                headshots: 0,
                hits: 0,
                hitStats: { head: 0, chest: 0, stomach: 0, leftArm: 0, rightArm: 0, leftLeg: 0, rightLeg: 0, neck: 0 }
              }
              ws.damage += dmg
              ws.hits++
              if (hg) ws.hitStats[hg]++
              ap.weaponStats.set(w, ws)
            } else {
              // Team Damage (effective)
              ap.teamDamage += dmg
            }
          }
        }
      }
      else if (e._type === 'blind') {
        const attackerSid = e.attacker_steamid?.toString()
        const victimSid = e.user_steamid?.toString()
        const duration = Number(e.blind_duration || 0)

        const aTeam = Number(e.attacker_team_num)
        const vTeam = Number(e.user_team_num)
        if (attackerSid && attackerSid !== '0' && victimSid && victimSid !== '0' && duration > 0.5 &&
            (aTeam === 2 || aTeam === 3) && (vTeam === 2 || vTeam === 3) && aTeam !== vTeam) {
           const ap = getOrInitPlayer(attackerSid, e.attacker_name, aTeam)
           ap.enemiesFlashed++
           ap.flashDurationTotal += duration
        }
      }
      else if (e._type === 'chat') {
        const sid = e.user_steamid?.toString() || e.steamid?.toString()
        const text = e.text || ''
        if (sid && sid !== '0') {
           const p = getOrInitPlayer(sid, e.user_name || e.name)
           if (isToxic(text)) {
              p.toxicMessages++
              console.log(`[Parser] ☢️ Toxic detected from ${p.name}: "${text}"`)
           }
        }
      }
      else if (e._type === 'fire') {
        const sid = e.user_steamid?.toString()
        const fTeam = Number(e.user_team_num || e.team_num || 0)
        if (sid && sid !== '0' && !isUtility(e.weapon || '')) {
          getOrInitPlayer(sid, e.user_name, fTeam).shotsFired++
        }
      }
      else if (e._type === 'mvp') {
        const sid = e.user_steamid?.toString()
        const mTeam = Number(e.user_team_num || e.team_num || 0)
        if (sid && sid !== '0') {
          getOrInitPlayer(sid, e.user_name, mTeam).mvps++
        }
      }
      else if (e._type === 'round_end') {
        if (e.is_warmup_period === true) continue

        const rawWinner = e.winner ?? e.winner_team ?? e.winning_team
        let winner = Number(rawWinner)

        if (rawWinner === 'CT') winner = 3
        else if (rawWinner === 'T') winner = 2

        if (!winner || winner <= 1) {
            const r = Number(e.reason)
            // T reasons (Winner 2): target_bombed(1), ct_killed(9), hostages_not_rescued(13), ct_surrender(18)
            if ([1, 2, 4, 9, 13, 14, 18].includes(r)) winner = 2
            // CT reasons (Winner 3): bomb_defused(7), terrorists_killed(8), terrorists_surrender(17), target_saved(12)
            else if ([3, 5, 6, 7, 8, 11, 12, 14, 15, 17].includes(r)) winner = 3
        }

        const eventRound = Number(e.round || currentRound)
        // Avoid double counting same round or processing rounds out of order
        if (eventRound < currentRound) {
          continue
        }

        if (winner === 2 || winner === 3) {
          console.log(`[Parser] Round ${currentRound} (Event R:${eventRound}) End. RawWinner: ${e.winner}, Reason: ${e.reason} -> FinalWinner: ${winner === 2 ? 'T' : 'CT'}`)
          // Simple: winner is T(2) or CT(3). groupOnTSide tells us which group is T right now.
          const playersArrForWinner = Array.from(players.values())

          // If groupOnTSide not set yet, try to infer from playerGroup
          if (groupOnTSide === -1 || groupOnTSide === undefined) {
            for (const p of playersArrForWinner) {
              if (p.teamNumber === 2) {
                const g = playerGroup.get(p.steamId)
                if (g !== undefined) { groupOnTSide = g; break }
              }
            }
            if (groupOnTSide === -1) groupOnTSide = 0
          }

          if (Array.isArray(e.sideScores)) {
            const [t, ct] = e.sideScores
            const previousT = t - Number(winner === 2)
            const previousCT = ct - Number(winner === 3)
            const same = previousT === scoreGroupA && previousCT === scoreGroupB
            const swapped = previousT === scoreGroupB && previousCT === scoreGroupA
            if (same !== swapped) groupOnTSide = same ? 0 : 1
            else if (!same) throw new Error('Round score does not match the replay scoreboard')
          }

          for (const [sid, sides] of roundPlayerSides) {
            const group = playerGroup.get(sid)
            for (const side of sides) {
              const observedGroup = side === 2 ? groupOnTSide : 1 - groupOnTSide
              if (group === undefined) playerGroup.set(sid, observedGroup)
              else if (group !== observedGroup) throw new Error('Player team conflicts with live round events')
            }
          }
          roundPlayerSides.clear()

          let roundWinnerGroup: number
          if (winner === 2) {
            roundWinnerGroup = groupOnTSide
          } else {
            roundWinnerGroup = groupOnTSide === 0 ? 1 : 0
          }

          if (roundWinnerGroup === 0) scoreGroupA++
          else if (roundWinnerGroup === 1) scoreGroupB++

          roundHistory.push({
            winnerGroup: roundWinnerGroup,
            winningTeam: winner,
            scoreTeam1: scoreGroupA,
            scoreTeam2: scoreGroupB,
            startTick: currentRoundStartTick > 0 ? currentRoundStartTick : undefined,
            endTick: Number(e.tick || 0) > 0 ? Number(e.tick) : undefined,
            kills: killLog.filter(k => k.round === currentRound)
          })

          console.log(`[Parser] Round ${currentRound} End. WinnerSide: ${winner === 2 ? 'T' : 'CT'}, WinnerGroup: ${roundWinnerGroup}. Match Score: ${scoreGroupA}-${scoreGroupB}`)

          for (const p of playersArrForWinner) {
            if (p.roundKills === 3) p.kills3++
            else if (p.roundKills === 4) p.kills4++
            else if (p.roundKills >= 5) p.kills5++

            if (p.isAlive) p.kastRounds.add(currentRound)

            if (p.clutchSituation && p.isAlive) {
              const pGroup = playerGroup.get(p.steamId)
              if (pGroup === roundWinnerGroup) {
                if (p.clutchSituation === 1) p.clutch1v1++
                else if (p.clutchSituation === 2) p.clutch1v2++
                else if (p.clutchSituation === 3) p.clutch1v3++
                else if (p.clutchSituation === 4) p.clutch1v4++
                else if (p.clutchSituation >= 5) p.clutch1v5++
              }

              clutches.push({
                round: currentRound,
                steamId: p.steamId,
                situation: `1v${p.clutchSituation}`,
                won: pGroup === roundWinnerGroup,
                survived: p.isAlive,
                kills: p.roundKills
              })
            }

            if (playerGroup.get(p.steamId) === roundWinnerGroup) {
              p.roundWins++
            }

            p.roundKills = 0
            p.clutchSituation = undefined
          }
        }
        currentRound = eventRound + 1

        if (winner !== 2 && winner !== 3) continue
        // Native and alternate readers number round_end differently. Use the validated score ledger.
        const r = roundHistory.length
        // Robust mode detection for halftime timing
        const totalUniquePlayers = players.size
        const maxCurrentScore = Math.max(scoreGroupA, scoreGroupB)
        
        // Wingman is 2v2 (max 4 players) and usually ends when someone gets 9 rounds.
        // If we see > 4 players OR someone has > 9 rounds, it is DEFINITELY NOT Wingman.
        const isWingman = totalUniquePlayers > 0 && totalUniquePlayers <= 4 && maxCurrentScore <= 9

        const halfAt = isWingman ? 8 : 12
        const otBase = isWingman ? 16 : 24
        const otStep = 3

        const isHalftime = r === halfAt
        const isOTHalftime = r > otBase && ((r - otBase) % otStep === 0) && r !== otBase

        if (isHalftime || isOTHalftime) {
          groupOnTSide = groupOnTSide === 0 ? 1 : 0
          console.log(`[Parser] 🔄 Side swap at round ${r} (${isWingman ? 'wingman' : 'standard'}) — Group ${groupOnTSide} now on T`)
        }
      }
    }

  if (!roundHistory.length) throw new Error('Replay has no completed rounds')
  const totalRoundsPlayed = roundHistory.length
  const tickRateValue = Number(header.tick_rate) || 64
  const metricQuality = reconcileRoundDamage(calculateRoundMetrics({starts:roundStarts,ends:roundEnds,matchStarts,freezeEnds:events.round_freeze_end,hurts,deaths,
    rosters:metricRosters,expectedRounds:totalRoundsPlayed,tickRate:tickRateValue}),damageCounters)

  // Sample 10-player positions at 2 Hz per round for smooth 60fps interpolated 2D Replay
  try {
    const step = Math.max(16, Math.round(tickRateValue / 2))
    const sampleTickSet = new Set<number>()
    const roundWindows: Array<{ idx: number; start: number; end: number }> = []
    for (let i = 0; i < roundHistory.length; i++) {
      const r = roundHistory[i]
      const killTicks = (r.kills || []).map(k => Number(k.tick)).filter(t => Number.isFinite(t) && t > 0)
      const start = r.startTick || (killTicks.length ? Math.max(1, Math.min(...killTicks) - tickRateValue * 10) : 0)
      const end = r.endTick || (killTicks.length ? Math.max(...killTicks) + tickRateValue * 2 : 0)
      if (!start || !end || end <= start) continue
      roundWindows.push({ idx: i, start, end })
      let count = 0
      for (let t = start; t <= end && count < 260; t += step, count++) {
        sampleTickSet.add(t)
      }
      sampleTickSet.add(end)
    }
    if (alternateEvents && altReplayByTick.size > 0 && roundWindows.length > 0) {
      const sampledTicks = Array.from(altReplayByTick.keys()).sort((a, b) => a - b)
      for (const w of roundWindows) {
        const frames: ReplayFrame[] = []
        for (const tick of sampledTicks) {
          if (tick < w.start) continue
          if (tick > w.end) break
          const p = altReplayByTick.get(tick)
          if (p && p.length > 0) frames.push({ tick, p })
        }
        if (frames.length >= 2) {
          roundHistory[w.idx].frames = frames
        }
      }
      if (altReplayUtility.length > 0) {
        altReplayUtility.sort((a, b) => a.tick - b.tick)
        for (const w of roundWindows) {
          const roundUtil = altReplayUtility.filter(u => u.tick >= w.start && u.tick <= w.end)
          if (roundUtil.length > 0) roundHistory[w.idx].utility = roundUtil
        }
      }
    } else if (sampleTickSet.size > 0) {
      const allTicks = Array.from(sampleTickSet).sort((a, b) => a - b)
      const tickRows: any[] = parseTicks(demoPath, ['X', 'Y', 'yaw', 'health', 'team_num', 'is_alive'], allTicks)
      const byTick = new Map<number, ReplayPlayerSample[]>()
      for (const row of tickRows || []) {
        const tick = Number(row.tick)
        const team = Number(row.team_num)
        const sid = row.steamid ? String(row.steamid) : ''
        const x = Number(row.X)
        const y = Number(row.Y)
        if (!tick || !sid || (team !== 2 && team !== 3) || !Number.isFinite(x) || !Number.isFinite(y)) continue
        const hp = row.is_alive === false ? 0 : Math.max(0, Math.min(100, Math.round(Number(row.health) || 0)))
        const yawRaw = Number(row.yaw)
        const sample: ReplayPlayerSample = {
          s: sid,
          x: Math.round(x),
          y: Math.round(y),
          ...(Number.isFinite(yawRaw) ? { yaw: Math.round(yawRaw) } : {}),
          hp,
          t: team,
        }
        let arr = byTick.get(tick)
        if (!arr) { arr = []; byTick.set(tick, arr) }
        arr.push(sample)
      }
      for (const w of roundWindows) {
        const frames: ReplayFrame[] = []
        for (const tick of allTicks) {
          if (tick < w.start) continue
          if (tick > w.end) break
          const p = byTick.get(tick)
          if (p && p.length > 0) frames.push({ tick, p })
        }
        if (frames.length >= 2) {
          roundHistory[w.idx].frames = frames
        }
      }

      // Extract grenades (smoke, molotov, flash, HE) & C4 (plant, defuse, explode) per round
      try {
        const utilDefs: Array<{ event: string; type: ReplayUtilityEvent['type'] }> = [
          { event: 'smokegrenade_detonate', type: 'smoke' },
          { event: 'inferno_startburn', type: 'molotov' },
          { event: 'flashbang_detonate', type: 'flash' },
          { event: 'hegrenade_detonate', type: 'he' },
          { event: 'bomb_planted', type: 'plant' },
          { event: 'bomb_defused', type: 'defuse' },
          { event: 'bomb_exploded', type: 'explode' },
        ]
        const allUtil: ReplayUtilityEvent[] = []
        for (const def of utilDefs) {
          let rows: any[] = []
          try {
            rows = parseEvent(demoPath, def.event, def.type === 'plant' || def.type === 'defuse' || def.type === 'explode' ? ['X', 'Y'] : [], ['is_warmup_period']) || []
          } catch {
            continue
          }
          for (const row of rows) {
            if (row?.is_warmup_period) continue
            const tick = Number(row?.tick)
            const x = Number(row?.x ?? row?.X ?? row?.user_X)
            const y = Number(row?.y ?? row?.Y ?? row?.user_Y)
            if (!tick || !Number.isFinite(x) || !Number.isFinite(y)) continue
            allUtil.push({ tick, type: def.type, x: Math.round(x), y: Math.round(y) })
          }
        }
        if (allUtil.length > 0) {
          allUtil.sort((a, b) => a.tick - b.tick)
          for (const w of roundWindows) {
            const roundUtil = allUtil.filter(u => u.tick >= w.start && u.tick <= w.end)
            if (roundUtil.length > 0) roundHistory[w.idx].utility = roundUtil
          }
        }
      } catch (utilErr: any) {
        console.warn('[Parser] 2D replay utility/C4 extraction skipped:', utilErr?.message || utilErr)
      }
    }
  } catch (frameErr: any) {
    console.warn('[Parser] 2D replay movement sampling skipped:', frameErr?.message || frameErr)
  }

  console.log(`[Parser] Summary: ${totalRoundsPlayed} rounds. Final Score: ${scoreGroupA}-${scoreGroupB} (Group 0 - Group 1)`)

  const parsedPlayers: ParsedPlayerStats[] = []

  for (const p of players.values()) {
    if (!p.steamId || p.steamId === '0') continue
    if (!playerGroup.has(p.steamId)) {
      if (p.kills || p.deaths || p.assists || p.damage || p.roundWins) throw new Error('Active player has no confirmed team')
      continue
    }

    const kd = p.deaths > 0 ? p.kills / p.deaths : p.kills
    const hsPercent = p.kills > 0 ? (p.headshots / p.kills) * 100 : 0
    const checkedMetrics = metricQuality.players[p.steamId]
    const adr = checkedMetrics?.adr ?? null
    const accuracy = p.shotsFired > 0 ? (p.shotsHit / p.shotsFired) * 100 : 0
    const kast = checkedMetrics?.kast ?? null

    const rating = calculateRatedRating({
      kills: p.kills,
      deaths: p.deaths,
      assists: p.assists,
      rounds: totalRoundsPlayed,
      adr,
      kast,
    })

    const group = playerGroup.get(p.steamId)
    // Force teamNumber to match group for UI/DB consistency (2 = Group 0 / Team 1, 3 = Group 1 / Team 2)
    const uiTeam = group === 0 ? 2 : (group === 1 ? 3 : p.teamNumber)

    const result: 'WIN' | 'LOSS' | 'TIE' =
      group === 0
        ? (scoreGroupA > scoreGroupB ? 'WIN' : (scoreGroupA < scoreGroupB ? 'LOSS' : 'TIE'))
        : (scoreGroupB > scoreGroupA ? 'WIN' : (scoreGroupB < scoreGroupA ? 'LOSS' : 'TIE'))

    parsedPlayers.push({
      steamId: p.steamId, name: p.name, teamNumber: uiTeam, result,
      group: group ?? (uiTeam === 2 ? 0 : 1),
      kills: p.kills, deaths: p.deaths, assists: p.assists,
      headshots: p.headshots, hsPercent: Math.round(hsPercent * 10) / 10,
      damage: checkedMetrics?.adr != null ? checkedMetrics.damage : null, adr,
      kd: Math.round(kd * 100) / 100, plusMinus: p.kills - p.deaths,
      mvps: p.mvps,
      kills3: p.kills3, kills4: p.kills4, kills5: p.kills5,
      clutch1v1: p.clutch1v1, clutch1v2: p.clutch1v2, clutch1v3: p.clutch1v3,
      clutch1v4: p.clutch1v4, clutch1v5: p.clutch1v5,
      wallbangKills: p.wallbangKills, smokeKills: p.smokeKills,
      shotsFired: p.shotsFired, shotsHit: p.shotsHit,
      accuracy: Math.round(accuracy * 10) / 10,
      kast,
      rating,
      teamDamage: p.teamDamage,
      utilityDamage: p.utilityDamage,
      enemiesFlashed: p.enemiesFlashed,
      flashDuration: Math.round(p.flashDurationTotal * 10) / 10,
      firstKills: p.firstKills,
      firstDeaths: p.firstDeaths,
      trades: p.trades,
      tradeDeaths: p.tradeDeaths,
      multiKills: { k3: p.kills3, k4: p.kills4, k5: p.kills5 },
      clutches: { v1: p.clutch1v1, v2: p.clutch1v2, v3: p.clutch1v3, v4: p.clutch1v4, v5: p.clutch1v5 },
      toxicMessages: p.toxicMessages,
      // Add Rank info from demo events
      ...(() => {
        const updates = [...rankUpdates].reverse();
        const premierUpdate = updates.find((ru: any) =>
          ru.user_steamid?.toString() === p.steamId && ru.rank_type_id === 11
        );
        const classicUpdate = updates.find((ru: any) =>
          ru.user_steamid?.toString() === p.steamId && 
          ru.rank_type_id >= 6 && ru.rank_type_id <= 16 && ru.rank_type_id !== 11
        );
        
        if (classicUpdate && classicUpdate.rank_type_id >= 8 && classicUpdate.rank_type_id <= 16) {
           console.log(`[Parser] 🗺️ Found Map Rank for ${p.name}: MapType=${classicUpdate.rank_type_id} Rank=${classicUpdate.rank_new}`)
        }

        return {
          ...(premierUpdate ? {
            premierRatingBefore: premierUpdate.rank_old,
            premierRatingAfter: premierUpdate.rank_new,
            premierDelta: premierUpdate.rank_change
          } : {}),
          ...(classicUpdate ? {
            classicRankBefore: classicUpdate.rank_old,
            classicRankAfter: classicUpdate.rank_new
          } : {})
        };
      })(),
      weaponStats: Object.fromEntries(p.weaponStats.entries()),
      hitStats: p.hitStats
    })
  }

  const lastTick = allEvents.length > 0 ? allEvents[allEvents.length - 1].tick : 0;
  const durationSeconds = Math.floor(lastTick / 64);
  
  const serverName = (header as any).server_name || '';
  let region = 'Official Valve Server';
  const regionMatch = serverName.match(/Counter-Strike 2 (.+) Server/);
  
  if (regionMatch) {
    const rawRegion = regionMatch[1].trim();
    const map: Record<string, string> = {
      'EU West': 'Europe West',
      'EU East': 'Europe East',
      'EU North': 'Europe North',
      'US West': 'US West Coast',
      'US East': 'US East Coast',
      'South America': 'South America',
      'Australia': 'Australia',
      'Asia': 'Asia',
      'China': 'China mainland'
    };
    region = map[rawRegion] || rawRegion;
  } else if (serverName.includes('mad')) {
    region = 'Europe South (Spain)';
  } else if (serverName.includes('lhr') || serverName.includes('London')) {
    region = 'United Kingdom';
  } else if (serverName.includes('fra')) {
    region = 'Europe Central (Germany)';
  } else if (serverName.includes('vie')) {
    region = 'Europe East (Austria)';
  } else if (serverName.toLowerCase().includes('eu_west')) {
    region = 'Europe West';
  }

  return {
    map, playedAt: new Date(Date.now()), // usually handled by saver override
    metricQuality,
    scoreTeam1: scoreGroupA, scoreTeam2: scoreGroupB,
    totalRounds: totalRoundsPlayed, players: parsedPlayers,
    roundHistory,
    killLog,
    clutches,
    durationSeconds,
    region,
    tickRate: (header as any).tick_rate || 64,
    gameMode: (() => {
      const activePlayersCount = parsedPlayers.length;
      const totalRounds = totalRoundsPlayed;
      const maxScore = Math.max(scoreGroupA, scoreGroupB);
      const updates = rankUpdates || [];
      
      // 1. Check for explicit rank types or numeric Premier CSR (>100) in demo events / players
      if (
        updates.some((ru: any) => ru.rank_type_id === 11 || Number(ru.rank_new) > 100 || Number(ru.rank_old) > 100) ||
        parsedPlayers.some((p: any) => Number(p.premierRatingAfter) > 100 || Number(p.premierRatingBefore) > 100)
      ) {
        return 'premier';
      }
      if (updates.some((ru: any) => ru.rank_type_id >= 6 && ru.rank_type_id <= 16 && ru.rank_type_id !== 7)) return 'competitive';  // Classic Rank per Map
      if (updates.some((ru: any) => ru.rank_type_id === 7)) return 'wingman';      // Wingman Rating

      // 2. Heuristic Fallbacks if rank updates are missing from demo
      // Wingman: max 4 players, and standard rounds (9 to win, 16 max)
      if (activePlayersCount > 0 && activePlayersCount <= 4 && maxScore <= 9) return 'wingman';
      
      // 5v5 Fallbacks
      if (activePlayersCount >= 8 || totalRounds > 16) {
         return 'competitive'; // Default to competitive for 5v5 if not premier
      }

      return 'unranked';
    })()
  }
} catch (error: any) {
  console.error(`[Parser] Fatal error:`, error.message)
  throw error
}
}
