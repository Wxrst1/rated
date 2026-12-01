export const MIN_PROFILE_MATCHES = 10;

export type ProfileSample = Partial<Record<'ttd' | 'reaction' | 'chp' | 'preaim' | 'accuracy' | 'headAccuracy' | 'hsPercent' | 'kills' | 'deaths' | 'adr' | 'rating' | 'kast' | 'wallbangKills' | 'smokeKills', number | null>> & { source?: string; time?: number; utilityStats?: { utilityDamage?: unknown } | null };

export type ProfileMetric = {
  label: string;
  unit?: string;
  digits: number;
  read: (sample: ProfileSample) => number | null | undefined;
  positive?: boolean;
  beta?: boolean;
  direction?: 'higher' | 'lower' | 'neutral';
  plainEnglish: string;
  proNote?: string;
};

const rate = (count?: number | null, total?: number | null, scale = 100) =>
  count != null && total != null && total > 0 ? count / total * scale : null;

export const profileMetrics: ProfileMetric[] = [
  {
    label: 'Time to damage',
    unit: 'ms',
    digits: 0,
    positive: true,
    beta: true,
    direction: 'lower',
    plainEnglish: 'How fast you land your first bullet after spotting an enemy. Lower means quicker kills.',
    proNote: 'Mean engagement time up to 1500 ms with map collision, smoke, and flash exclusions.',
    read: m => m.ttd,
  },
  {
    label: 'Reaction time',
    unit: 'ms',
    digits: 0,
    positive: true,
    beta: true,
    direction: 'lower',
    plainEnglish: 'How fast you press shoot after an enemy enters your view. Lower is faster.',
    proNote: 'Median onset-to-first-shot interval (< 1000 ms) on unobstructed duels.',
    read: m => m.reaction,
  },
  {
    label: 'Crosshair placement',
    unit: '°',
    digits: 1,
    beta: true,
    direction: 'lower',
    plainEnglish: 'How close your crosshair already was to the enemy when they appeared. Lower means less flicking.',
    proNote: 'Mean angular offset at visibility onset across both attacker and victim engagements.',
    read: m => m.chp,
  },
  {
    label: 'Preaim',
    unit: '°',
    digits: 1,
    beta: true,
    direction: 'lower',
    plainEnglish: 'How well you lined up common angles just before contact. Lower means better angle preparation.',
    proNote: 'Mean angular offset 350 ms before visibility onset, excluding ongoing sprays and flashes.',
    read: m => m.preaim,
  },
  {
    label: 'K/D ratio',
    digits: 2,
    direction: 'higher',
    plainEnglish: 'Kills divided by deaths. Above 1.00 means you get more eliminations than you die.',
    proNote: 'Enemy eliminations only; team kills and suicides are excluded from kills.',
    read: m => rate(m.kills, m.deaths, 1),
  },
  {
    label: 'ADR',
    digits: 1,
    direction: 'higher',
    plainEnglish: 'Average Damage per Round. Shows how much total damage you deal every round. Higher is better.',
    proNote: 'Effective round damage (overkill removed), audited against demo damage counters.',
    read: m => m.adr,
  },
  {
    label: 'Accuracy',
    unit: '%',
    digits: 1,
    direction: 'higher',
    plainEnglish: 'Percentage of all shots fired that hit an enemy. Higher means cleaner bullet control.',
    proNote: 'Verified enemy hits divided by recorded weapon_fire shots.',
    read: m => m.accuracy,
  },
  {
    label: 'Head accuracy',
    unit: '%',
    digits: 1,
    direction: 'higher',
    plainEnglish: 'Percentage of all shots fired that hit an enemy in the head. Higher means sharper headshot aim.',
    proNote: 'Head-hitgroup impacts divided by total recorded shots fired.',
    read: m => m.headAccuracy,
  },
  {
    label: 'Headshot kills',
    unit: '%',
    digits: 1,
    direction: 'higher',
    plainEnglish: 'Percentage of your kills finished with a headshot.',
    proNote: 'Headshot eliminations divided by total enemy kills.',
    read: m => m.hsPercent,
  },
  {
    label: 'Wallbang kills',
    unit: '%',
    digits: 1,
    direction: 'neutral',
    plainEnglish: 'Share of your kills made by shooting through walls or cover.',
    proNote: 'Penetrated kills divided by total enemy kills.',
    read: m => rate(m.wallbangKills, m.kills),
  },
  {
    label: 'Smoke kills',
    unit: '%',
    digits: 1,
    direction: 'neutral',
    plainEnglish: 'Share of your kills scored through smoke grenades.',
    proNote: 'Smoke-obscured kills divided by total enemy kills.',
    read: m => rate(m.smokeKills, m.kills),
  },
  {
    label: 'Rating',
    digits: 2,
    positive: true,
    beta: true,
    direction: 'higher',
    plainEnglish: 'Overall match impact combining kills, deaths, assists, damage (ADR), and round consistency (KAST). Around 1.00 is average.',
    proNote: 'Rated Rating v2 using verified per-round ADR and KAST. No color scale applied while in Beta.',
    read: m => m.rating,
  },
  {
    label: 'Utility damage / match',
    unit: ' HP',
    digits: 0,
    direction: 'higher',
    plainEnglish: 'Total damage dealt with HE grenades and Molotovs per match.',
    read: m => typeof m.utilityStats?.utilityDamage === 'number' ? m.utilityStats.utilityDamage : null,
  },
  {
    label: 'KAST',
    unit: '%',
    digits: 1,
    direction: 'higher',
    plainEnglish: 'Percentage of rounds where you got a Kill, Assist, Survived, or were Traded. Measures consistency.',
    proNote: 'Per-round ledger verified against demo deaths, friendly assists, and 5-second trade windows.',
    read: m => m.kast,
  },
];

export function profileMetricEntries<T extends ProfileSample>(matches: readonly T[], metric: ProfileMetric) {
  return matches.flatMap(match => {
    const value = metric.read(match);
    return match.source === 'INTERNAL' && typeof value === 'number' && Number.isFinite(value)
      && (metric.positive ? value > 0 : value >= 0) && (metric.unit !== '%' || value <= 100)
      ? [{ match, value }]
      : [];
  });
}

export function profileAverage(values: readonly number[]) {
  return values.length >= MIN_PROFILE_MATCHES ? values.reduce((sum, value) => sum + value, 0) / values.length : null;
}

export function profileSampleLabel(count: number) {
  return `${count}/${MIN_PROFILE_MATCHES} valid matches`;
}
