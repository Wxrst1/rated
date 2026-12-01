import type { ReviewReport } from '../../lib/reviewSignals';
import { MIN_PROFILE_MATCHES } from './profileSample';

export type FlagSeverity = 'hard' | 'soft';

export type FlagCategory = 'account' | 'aim' | 'patterns' | 'behavior';

export type ConductStatus = 'good' | 'caution' | 'toxic';

export interface ConductFlag {
  code: 'HIGH_TEAM_DAMAGE' | 'TEAM_DAMAGE_CAUTION' | 'TOXIC_COMMS';
  severity: 'caution' | 'toxic';
  title: string;
  detail: string;
  metric?: string;
}

export interface PlayerFlag {
  code: string;
  severity: FlagSeverity;
  category: FlagCategory;
  title: string;
  detail: string;
  metric?: string;
}

export interface AnomalyCategory {
  id: FlagCategory;
  title: string;
  status: 'no-impact' | 'soft-flag' | 'hard-flag' | 'pending' | 'conduct-good' | 'conduct-caution' | 'conduct-toxic';
  statusLabel: string;
  detail: string;
  help: string;
}

export interface PlayerFlagSummary {
  hardFlags: PlayerFlag[];
  softFlags: PlayerFlag[];
  allFlags: PlayerFlag[];
  conductFlags: ConductFlag[];
  conductStatus: ConductStatus;
  trustScore: number | null;
  statisticalTrust: number | null;
  accountFlagsScore: number;
  anomaliesScore: number;
  accountBonus: number;
  categories: AnomalyCategory[];
  tiles: {
    steamBans: number;
    demoFlags: number;
    hardCount: number;
    softCount: number;
    visibility: 'Public' | 'Limited' | 'Member';
  };
}

export interface EvaluatePlayerFlagsInput {
  accountStatus?: string;
  vacBanned?: boolean;
  gameBans?: number;
  economyBan?: string;
  faceitBans?: Array<{ reason: string; type?: string }>;
  steamLevel?: number | null;
  isRegistered?: boolean;
  statisticalSample: number;
  analyzedMatches: number;
  reviewReport?: ReviewReport;
  averages?: {
    ttd?: number | null;
    reaction?: number | null;
    preaim?: number | null;
    wallbangPct?: number | null;
    smokePct?: number | null;
  };
  behavioralAnomalies?: string[];
  avgTeamDamage?: number;
  toxicMessagesTotal?: number;
}

function clampScore(value: number): number {
  return Math.max(0, Math.min(100, Math.round(value)));
}

export function evaluatePlayerFlags(input: EvaluatePlayerFlagsInput): PlayerFlagSummary {
  const {
    accountStatus,
    vacBanned,
    gameBans,
    economyBan,
    faceitBans,
    steamLevel,
    isRegistered,
    statisticalSample,
    analyzedMatches,
    reviewReport,
    averages,
    behavioralAnomalies,
    avgTeamDamage,
    toxicMessagesTotal,
  } = input;

  const hardFlags: PlayerFlag[] = [];
  const softFlags: PlayerFlag[] = [];
  const conductFlags: ConductFlag[] = [];

  const reviewFlags = reviewReport?.flags ?? [];
  const normalizedGameBans = Math.max(0, gameBans ?? 0);
  const hasVacBan = Boolean(vacBanned);
  const hasSteamBan = accountStatus === 'BAN_RECORDED' || hasVacBan || normalizedGameBans > 0;

  // --- Hard Flags ---
  if (hasVacBan || (accountStatus === 'BAN_RECORDED' && normalizedGameBans === 0)) {
    const metric = hasVacBan && normalizedGameBans > 0
      ? `VAC + ${normalizedGameBans} Game ban`
      : 'VAC ban';
    hardFlags.push({
      code: 'VAC_OR_GAME_BAN',
      severity: 'hard',
      category: 'account',
      title: 'VAC ban recorded',
      detail: 'Public Steam profile reports an active Valve Anti-Cheat ban on record.',
      metric,
    });
  } else if (normalizedGameBans > 0) {
    softFlags.push({
      code: 'GAME_BAN',
      severity: 'soft',
      category: 'account',
      title: 'Steam Game Ban (Low)',
      detail: 'Public Steam profile reports a Steam Game Ban (may originate from another Steam title).',
      metric: `${normalizedGameBans} Game ban${normalizedGameBans > 1 ? 's' : ''}`,
    });
  }

  if (Array.isArray(faceitBans) && faceitBans.length > 0) {
    for (const fb of faceitBans.slice(0, 3)) {
      const reason = String(fb.reason || 'FACEIT Ban').trim();
      const isHard = /cheat|evasion|platform abuse|boost|match.?fix|win.?trad/i.test(reason);
      if (isHard) {
        hardFlags.push({
          code: 'FACEIT_BAN_HARD',
          severity: 'hard',
          category: 'account',
          title: `FACEIT Ban: ${reason}`,
          detail: `Severe FACEIT ban on record (${reason}). Weighs heavily on account reputation.`,
          metric: reason,
        });
      } else {
        softFlags.push({
          code: 'FACEIT_BAN_SOFT',
          severity: 'soft',
          category: 'account',
          title: `FACEIT Ban: ${reason}`,
          detail: `FACEIT infraction on record (${reason}).`,
          metric: reason,
        });
      }
    }
  }

  if (economyBan && economyBan !== 'none') {
    hardFlags.push({
      code: 'ECONOMY_BAN',
      severity: 'hard',
      category: 'account',
      title: 'Steam economy restriction',
      detail: 'Public Steam profile reports an active trade or economy restriction.',
      metric: economyBan,
    });
  }

  if (reviewFlags.length >= 2) {
    hardFlags.push({
      code: 'MULTI_TIMING_OUTLIER',
      severity: 'hard',
      category: 'aim',
      title: 'Multi-signal duel timing outlier',
      detail: 'Multiple experimental first-shot timing and pre-shot alignment thresholds were exceeded across eligible demos.',
      metric: `${reviewFlags.length} signals`,
    });
  }

  // --- Soft Flags ---
  if (reviewFlags.length === 1) {
    const singleFlag = reviewFlags[0];
    if (singleFlag.code === 'rapid-first-shots') {
      softFlags.push({
        code: 'RAPID_FIRST_SHOTS',
        severity: 'soft',
        category: 'aim',
        title: 'Short onset-to-shot intervals',
        detail: 'First-shot timing after visibility onset crossed the experimental review threshold.',
        metric: `${(singleFlag.rate * 100).toFixed(1)}% (${singleFlag.count}/${singleFlag.sample})`,
      });
    } else if (singleFlag.code === 'rapid-precise-preaim') {
      softFlags.push({
        code: 'PRE_SHOT_ALIGNMENT',
        severity: 'soft',
        category: 'aim',
        title: 'Tight pre-shot alignment',
        detail: 'Pre-shot angle alignment combined with rapid first shots crossed the experimental review threshold.',
        metric: `${(singleFlag.rate * 100).toFixed(1)}% (${singleFlag.count}/${singleFlag.sample})`,
      });
    }
  }

  if (statisticalSample >= MIN_PROFILE_MATCHES && (averages?.wallbangPct ?? 0) > 10) {
    softFlags.push({
      code: 'WALLBANG_OUTLIER',
      severity: 'soft',
      category: 'patterns',
      title: 'Elevated wallbang kill share',
      detail: 'Penetrated kill rate exceeds 10% across the verified match sample.',
      metric: `${averages!.wallbangPct!.toFixed(1)}%`,
    });
  }

  if (statisticalSample >= MIN_PROFILE_MATCHES && (averages?.smokePct ?? 0) > 12) {
    softFlags.push({
      code: 'SMOKE_KILL_OUTLIER',
      severity: 'soft',
      category: 'patterns',
      title: 'Elevated smoke kill share',
      detail: 'Through-smoke kill rate exceeds 12% across the verified match sample.',
      metric: `${averages!.smokePct!.toFixed(1)}%`,
    });
  }

  if (steamLevel != null && steamLevel > 0 && steamLevel < 5) {
    softFlags.push({
      code: 'LOW_STEAM_LEVEL',
      severity: 'soft',
      category: 'account',
      title: 'Low Steam profile level',
      detail: 'Steam profile level is below 5, indicating a newer or lightly used account.',
      metric: `LVL ${steamLevel}`,
    });
  }

  if (accountStatus === 'UNAVAILABLE') {
    softFlags.push({
      code: 'STEAM_STATUS_UNAVAILABLE',
      severity: 'soft',
      category: 'account',
      title: 'Steam status unavailable',
      detail: 'Public Steam ban and profile checks could not be verified.',
      metric: 'Unavailable',
    });
  }

  if (statisticalSample < MIN_PROFILE_MATCHES) {
    softFlags.push({
      code: 'SMALL_SAMPLE',
      severity: 'soft',
      category: 'patterns',
      title: 'Building sample (< 10 matches)',
      detail: `${statisticalSample}/${MIN_PROFILE_MATCHES} verified matches analyzed. Full pattern checks unlock at ${MIN_PROFILE_MATCHES} matches.`,
      metric: `${statisticalSample}/${MIN_PROFILE_MATCHES}`,
    });
  }

  // --- Conduct / Behavior Flags (never affect Fair-Play / Trust scores) ---
  // Valve auto-kicks at 300 HP live friendly fire; values > 300 indicate legacy warmup-contaminated demo rows.
  const validTeamDamage =
    avgTeamDamage != null && Number.isFinite(avgTeamDamage) && avgTeamDamage > 0 && avgTeamDamage <= 300
      ? avgTeamDamage
      : null;
  if (analyzedMatches >= 5 && validTeamDamage !== null && validTeamDamage > 45) {
    conductFlags.push({
      code: 'HIGH_TEAM_DAMAGE',
      severity: 'toxic',
      title: 'High friendly-fire average',
      detail: 'Average team damage exceeds 45 HP per match across 5 or more analyzed demos.',
      metric: `${Math.round(validTeamDamage)} HP/match`,
    });
  } else if (analyzedMatches >= 5 && validTeamDamage !== null && validTeamDamage > 20) {
    conductFlags.push({
      code: 'TEAM_DAMAGE_CAUTION',
      severity: 'caution',
      title: 'Elevated friendly-fire average',
      detail: 'Average team damage exceeds 20 HP per match across 5 or more analyzed demos.',
      metric: `${Math.round(validTeamDamage)} HP/match`,
    });
  }

  const hasToxicCommsReport = Boolean(behavioralAnomalies?.includes('TOXIC_COMMUNICATION_REPORTS'));
  const normalizedToxicMessages = Math.max(0, toxicMessagesTotal ?? 0);
  if (hasToxicCommsReport || normalizedToxicMessages > 0) {
    conductFlags.push({
      code: 'TOXIC_COMMS',
      severity: 'caution',
      title: 'Toxic communication notes',
      detail:
        normalizedToxicMessages > 0
          ? 'Flagged chat messages recorded across analyzed matches.'
          : 'Lobby communication reports noted across analyzed matches.',
      metric:
        normalizedToxicMessages > 0
          ? `${normalizedToxicMessages} msg${normalizedToxicMessages === 1 ? '' : 's'}`
          : 'Reported',
    });
  }

  const conductStatus: ConductStatus = conductFlags.some((f) => f.severity === 'toxic')
    ? 'toxic'
    : conductFlags.length > 0
      ? 'caution'
      : 'good';

  const allFlags = [...hardFlags, ...softFlags];

  // --- Deterministic Scores ---
  const accountHardCount = hardFlags.filter((f) => f.category === 'account').length;
  const accountSoftCount = softFlags.filter((f) => f.category === 'account').length;
  const accountFlagsScore = clampScore(100 - accountHardCount * 55 - accountSoftCount * 12);

  // SMALL_SAMPLE is informational only and must not penalize anomaliesScore.
  // conductFlags are tracked separately and never penalize integrity scores.
  const nonAccountHardCount = hardFlags.filter((f) => f.category !== 'account').length;
  const nonAccountSoftCount = softFlags.filter(
    (f) => f.category !== 'account' && f.code !== 'SMALL_SAMPLE'
  ).length;
  const anomaliesScore = clampScore(100 - nonAccountHardCount * 40 - nonAccountSoftCount * 15);

  const aimPatternHardCount = hardFlags.filter((f) => f.category === 'aim' || f.category === 'patterns').length;
  const aimPatternSoftCount = softFlags.filter(
    (f) => (f.category === 'aim' || f.category === 'patterns') && f.code !== 'SMALL_SAMPLE'
  ).length;
  const statisticalTrust =
    statisticalSample < MIN_PROFILE_MATCHES
      ? null
      : clampScore(100 - aimPatternHardCount * 40 - aimPatternSoftCount * 15);

  const accountBonus =
    Boolean(isRegistered) && hardFlags.length === 0 && accountStatus === 'NO_BAN_REPORTED' ? 2 : 0;

  const trustScore =
    statisticalSample < MIN_PROFILE_MATCHES && hardFlags.length === 0
      ? null
      : statisticalTrust !== null
        ? clampScore(accountFlagsScore * 0.45 + anomaliesScore * 0.3 + statisticalTrust * 0.25 + accountBonus)
        : clampScore(accountFlagsScore * 0.6 + anomaliesScore * 0.4 + accountBonus);

  // --- 4 Anomaly Categories ---
  const statusForCategory = (
    id: FlagCategory,
    isPending: boolean,
    ignoreCodes: string[] = []
  ): Pick<AnomalyCategory, 'status' | 'statusLabel'> => {
    if (hardFlags.some((f) => f.category === id)) {
      return { status: 'hard-flag', statusLabel: 'Hard Flag' };
    }
    if (softFlags.some((f) => f.category === id && !ignoreCodes.includes(f.code))) {
      return { status: 'soft-flag', statusLabel: 'Soft Flag' };
    }
    if (isPending) {
      return { status: 'pending', statusLabel: 'Building sample' };
    }
    return { status: 'no-impact', statusLabel: 'No Impact' };
  };

  const accountCatStatus = statusForCategory('account', !accountStatus && !hasSteamBan);
  const aimPending = !reviewReport || reviewReport.status === 'insufficient-evidence';
  const aimCatStatus = statusForCategory('aim', aimPending);
  const patternsCatStatus = statusForCategory('patterns', statisticalSample < MIN_PROFILE_MATCHES, ['SMALL_SAMPLE']);
  const conductCatStatus: Pick<AnomalyCategory, 'status' | 'statusLabel'> =
    conductStatus === 'toxic'
      ? { status: 'conduct-toxic', statusLabel: 'Toxic Behavior' }
      : conductStatus === 'caution'
        ? { status: 'conduct-caution', statusLabel: 'Team Damage / Caution' }
        : { status: 'conduct-good', statusLabel: 'Good Standing' };

  const categories: AnomalyCategory[] = [
    {
      id: 'account',
      title: 'Account & Bans',
      ...accountCatStatus,
      detail: hasSteamBan
        ? 'VAC or game ban on record'
        : economyBan && economyBan !== 'none'
          ? 'Economy restriction active'
          : accountStatus === 'UNAVAILABLE'
            ? 'Steam status unavailable'
            : steamLevel != null && steamLevel > 0 && steamLevel < 5
              ? `Steam level ${steamLevel} · 0 bans`
              : accountStatus === 'NO_BAN_REPORTED'
                ? '0 Steam bans reported'
                : 'Awaiting Steam verification',
      help: 'Checks public Steam VAC, game, and economy ban records plus profile standing.',
    },
    {
      id: 'aim',
      title: 'Aim & Duel Timing',
      ...aimCatStatus,
      detail:
        reviewFlags.length >= 2
          ? `${reviewFlags.length} timing signals triggered`
          : reviewFlags.length === 1
            ? reviewFlags[0].code === 'rapid-first-shots'
              ? 'Short onset-to-shot pattern'
              : 'Tight pre-shot alignment'
            : aimPending
              ? reviewReport
                ? `${reviewReport.duels}/${reviewReport.requiredDuels} eligible duels`
                : `${statisticalSample}/${MIN_PROFILE_MATCHES} matches`
              : `${reviewReport.duels} eligible duels checked`,
      help: 'Evaluates onset-to-first-shot timing and pre-shot alignment on unobstructed demo duels. Experimental and uncalibrated.',
    },
    {
      id: 'patterns',
      title: 'Kill & Match Patterns',
      ...patternsCatStatus,
      detail:
        statisticalSample < MIN_PROFILE_MATCHES
          ? `${statisticalSample}/${MIN_PROFILE_MATCHES} verified matches`
          : softFlags.some((f) => f.category === 'patterns' && f.code !== 'SMALL_SAMPLE')
            ? softFlags
                .filter((f) => f.category === 'patterns' && f.code !== 'SMALL_SAMPLE')
                .map((f) => f.metric ?? f.title)
                .join(' · ')
            : `${statisticalSample} matches within baseline`,
      help: 'Tracks wallbang and through-smoke kill share across at least 10 verified demos.',
    },
    {
      id: 'behavior',
      title: 'Lobby Conduct',
      ...conductCatStatus,
      detail: conductFlags.some((f) => f.code === 'HIGH_TEAM_DAMAGE' || f.code === 'TEAM_DAMAGE_CAUTION')
        ? `${Math.round(avgTeamDamage!)} avg team dmg`
        : conductFlags.some((f) => f.code === 'TOXIC_COMMS')
          ? conductFlags.find((f) => f.code === 'TOXIC_COMMS')?.metric ?? 'Comms noted'
          : analyzedMatches < 5
            ? `${analyzedMatches}/5 demos for baseline`
            : `${analyzedMatches} demos · good standing`,
      help: 'Tracks friendly-fire averages and lobby chat conduct separately from fair-play integrity. Never affects Trust Score.',
    },
  ];

  const steamBansCount =
    (vacBanned ? 1 : 0) + normalizedGameBans > 0
      ? (vacBanned ? 1 : 0) + normalizedGameBans
      : accountStatus === 'BAN_RECORDED'
        ? 1
        : 0;

  return {
    hardFlags,
    softFlags,
    allFlags,
    conductFlags,
    conductStatus,
    trustScore,
    statisticalTrust,
    accountFlagsScore,
    anomaliesScore,
    accountBonus,
    categories,
    tiles: {
      steamBans: steamBansCount,
      demoFlags: reviewFlags.length,
      hardCount: hardFlags.length,
      softCount: softFlags.length,
      visibility: isRegistered ? 'Member' : accountStatus === 'UNAVAILABLE' ? 'Limited' : 'Public',
    },
  };
}
