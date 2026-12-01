const AVAILABLE_WEAPON_ICONS = new Set([
  'ak47',
  'aug',
  'awp',
  'bizon',
  'cz75a',
  'deagle',
  'elite',
  'famas',
  'fiveseven',
  'g3sg1',
  'galilar',
  'glock',
  'hegrenade',
  'hkp2000',
  'incgrenade',
  'inferno',
  'knife',
  'knife_t',
  'm249',
  'm4a1',
  'm4a1_silencer',
  'mac10',
  'mag7',
  'molotov',
  'mp5sd',
  'mp7',
  'mp9',
  'negev',
  'nova',
  'p250',
  'p90',
  'revolver',
  'sawedoff',
  'scar20',
  'sg556',
  'ssg08',
  'taser',
  'tec9',
  'ump45',
  'usp_silencer',
  'xm1014',
]);

const WEAPON_ALIASES: Record<string, string> = {
  'ak-47': 'ak47',
  'm4a1-s': 'm4a1_silencer',
  'm4a1_s': 'm4a1_silencer',
  m4a1s: 'm4a1_silencer',
  m4a4: 'm4a1',
  'usp-s': 'usp_silencer',
  usps: 'usp_silencer',
  usp: 'usp_silencer',
  'glock-18': 'glock',
  glock18: 'glock',
  'desert eagle': 'deagle',
  'desert_eagle': 'deagle',
  'ssg 08': 'ssg08',
  'ssg-08': 'ssg08',
  scout: 'ssg08',
  'galil ar': 'galilar',
  'galil_ar': 'galilar',
  galil: 'galilar',
  'mac-10': 'mac10',
  'ump-45': 'ump45',
  'mp5-sd': 'mp5sd',
  'pp-bizon': 'bizon',
  'five-seven': 'fiveseven',
  'tec-9': 'tec9',
  'cz75-auto': 'cz75a',
  cz75: 'cz75a',
  'dual berettas': 'elite',
  dual_berettas: 'elite',
  dualies: 'elite',
  'p2000': 'hkp2000',
  'r8 revolver': 'revolver',
  r8: 'revolver',
  'mag-7': 'mag7',
  'sawed-off': 'sawedoff',
  'sg 553': 'sg556',
  sg553: 'sg556',
  'scar-20': 'scar20',
  'he grenade': 'hegrenade',
  he: 'hegrenade',
  incendiary: 'incgrenade',
  'zeus x27': 'taser',
  zeus: 'taser',
};

export function getWeaponIcon(rawWeapon?: string | null): string | null {
  if (!rawWeapon) return null;
  const cleaned = rawWeapon
    .trim()
    .toLowerCase()
    .replace(/^weapon_/, '');

  if (AVAILABLE_WEAPON_ICONS.has(cleaned)) {
    return `/weapons/${cleaned}.svg`;
  }

  const aliased = WEAPON_ALIASES[cleaned] || WEAPON_ALIASES[cleaned.replaceAll('_', ' ')];
  if (aliased && AVAILABLE_WEAPON_ICONS.has(aliased)) {
    return `/weapons/${aliased}.svg`;
  }

  if (
    cleaned.includes('knife') ||
    cleaned.includes('bayonet') ||
    cleaned.includes('karambit') ||
    cleaned.includes('butterfly') ||
    cleaned.includes('dagger') ||
    cleaned.includes('stiletto') ||
    cleaned.includes('talon') ||
    cleaned.includes('kukri')
  ) {
    return '/weapons/knife.svg';
  }

  return null;
}
