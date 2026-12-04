import { Resvg } from '@resvg/resvg-js';

function escapeXml(raw: unknown): string {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function truncateText(raw: string, maxLen: number): string {
  const s = raw.trim();
  if (s.length <= maxLen) return s;
  return `${s.slice(0, Math.max(1, maxLen - 1))}…`;
}

function formatMapLabel(raw?: string | null): string {
  if (!raw) return 'CS2';
  const clean = raw.replace(/^(de_|cs_|ar_)/i, '');
  if (clean.toLowerCase() === 'dust2') return 'Dust II';
  return clean.charAt(0).toUpperCase() + clean.slice(1);
}

function premierTierColor(rating: number): string {
  if (rating >= 30000) return '#facc15';
  if (rating >= 25000) return '#ef4444';
  if (rating >= 20000) return '#ec4899';
  if (rating >= 15000) return '#a855f7';
  if (rating >= 10000) return '#3b82f6';
  if (rating >= 5000) return '#38bdf8';
  return '#94a3b8';
}

const OG_SANS_FONT = 'Segoe UI, DejaVu Sans, Arial, sans-serif';
const OG_MONO_FONT = 'Consolas, DejaVu Sans Mono, monospace';

function renderSvgToPng(svg: string): Buffer {
  const resvg = new Resvg(svg, {
    fitTo: { mode: 'width', value: 1200 },
    font: {
      loadSystemFonts: true,
      defaultFontFamily: 'DejaVu Sans',
      sansSerifFamily: 'DejaVu Sans',
      monospaceFamily: 'DejaVu Sans Mono',
    },
  });
  const rendered = resvg.render();
  return Buffer.from(rendered.asPng());
}

function ratedBrandHeaderSvg(rightTag: string): string {
  return `
  <g transform="translate(56, 44)">
    <g transform="translate(22 22) skewX(-14) translate(-22 -22)">
      <rect x="0" y="0" width="44" height="44" rx="10" fill="#131b26" stroke="#a3e635" stroke-opacity="0.45" stroke-width="1.5"/>
      <path d="M12 10 H31 V17.5 H19.5 V35 H12 Z" fill="#f8fafc"/>
      <rect x="23.5" y="27.5" width="7.5" height="7.5" fill="#a3e635"/>
    </g>
    <text x="58" y="30" fill="#f8fafc" font-size="28" font-weight="800" letter-spacing="1.5" font-family="${OG_SANS_FONT}">RATED</text>
    <text x="58" y="47" fill="#94a3b8" font-size="12" font-weight="600" letter-spacing="2.4" font-family="${OG_MONO_FONT}">DEMO-VERIFIED CS2 ANALYTICS</text>
  </g>
  <g transform="translate(1144, 62)">
    <text x="0" y="0" text-anchor="end" fill="#a3e635" font-size="14" font-weight="700" letter-spacing="2" font-family="${OG_MONO_FONT}">${escapeXml(rightTag)}</text>
  </g>`;
}

export interface PlayerOgCardInput {
  name: string;
  steamId: string;
  premierRating?: number | null;
  faceitElo?: number | null;
  faceitLevel?: number | null;
  winRate?: number | null;
  kd?: number | null;
  adr?: number | null;
  rating?: number | null;
  matchesCount?: number;
  isRegistered?: boolean;
}

export function buildPlayerOgSvg(data: PlayerOgCardInput): string {
  const safeName = escapeXml(truncateText(data.name || data.steamId, 24));
  const premier = typeof data.premierRating === 'number' && data.premierRating > 100 ? Math.round(data.premierRating) : null;
  const faceit = typeof data.faceitElo === 'number' && data.faceitElo > 0 ? Math.round(data.faceitElo) : null;
  const wr = typeof data.winRate === 'number' && Number.isFinite(data.winRate) ? `${Math.round(data.winRate)}%` : '—';
  const kd = typeof data.kd === 'number' && Number.isFinite(data.kd) ? data.kd.toFixed(2) : '—';
  const adr = typeof data.adr === 'number' && Number.isFinite(data.adr) ? `${Math.round(data.adr)}` : '—';
  const rtg = typeof data.rating === 'number' && Number.isFinite(data.rating) && data.rating > 0 ? data.rating.toFixed(2) : '—';
  const matches = typeof data.matchesCount === 'number' && data.matchesCount > 0 ? `${data.matchesCount} VERIFIED DEMOS` : 'CS2 PLAYER PROFILE';

  const premierBadge = premier
    ? `<g transform="translate(56, 250)">
        <rect width="208" height="52" rx="10" fill="#111827" stroke="${premierTierColor(premier)}" stroke-opacity="0.65" stroke-width="1.5"/>
        <rect x="0" y="0" width="8" height="52" rx="4" fill="${premierTierColor(premier)}"/>
        <text x="22" y="21" fill="#94a3b8" font-size="11" font-weight="700" letter-spacing="1.5" font-family="${OG_MONO_FONT}">PREMIER RATING</text>
        <text x="22" y="42" fill="${premierTierColor(premier)}" font-size="22" font-weight="800" font-family="${OG_MONO_FONT}">${escapeXml(premier.toLocaleString())}</text>
      </g>`
    : '';

  const faceitX = premier ? 282 : 56;
  const faceitBadge = faceit
    ? `<g transform="translate(${faceitX}, 250)">
        <rect width="196" height="52" rx="10" fill="#111827" stroke="#f97316" stroke-opacity="0.55" stroke-width="1.5"/>
        <text x="18" y="21" fill="#94a3b8" font-size="11" font-weight="700" letter-spacing="1.5" font-family="${OG_MONO_FONT}">FACEIT${data.faceitLevel ? ` · LVL ${data.faceitLevel}` : ''}</text>
        <text x="18" y="42" fill="#f8fafc" font-size="22" font-weight="800" font-family="${OG_MONO_FONT}">${escapeXml(faceit.toLocaleString())} ELO</text>
      </g>`
    : '';

  const stats = [
    { label: 'WIN RATE', value: wr, accent: '#14b8a6' },
    { label: 'K/D RATIO', value: kd, accent: '#f8fafc' },
    { label: 'ADR', value: adr, accent: '#f8fafc' },
    { label: 'RATING', value: rtg, accent: '#a3e635' },
  ];

  const statTiles = stats
    .map((s, i) => {
      const x = 56 + i * 276;
      return `<g transform="translate(${x}, 356)">
        <rect width="256" height="148" rx="14" fill="#101622" stroke="#ffffff" stroke-opacity="0.1" stroke-width="1.5"/>
        <text x="24" y="42" fill="#94a3b8" font-size="13" font-weight="700" letter-spacing="2" font-family="${OG_MONO_FONT}">${s.label}</text>
        <text x="24" y="108" fill="${s.accent}" font-size="48" font-weight="800" font-family="${OG_MONO_FONT}">${escapeXml(s.value)}</text>
      </g>`;
    })
    .join('');

  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#070a10"/>
      <stop offset="55%" stop-color="#0c121e"/>
      <stop offset="100%" stop-color="#070b12"/>
    </linearGradient>
    <radialGradient id="glow1" cx="18%" cy="22%" r="55%">
      <stop offset="0%" stop-color="#a3e635" stop-opacity="0.14"/>
      <stop offset="100%" stop-color="#a3e635" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="glow2" cx="85%" cy="75%" r="50%">
      <stop offset="0%" stop-color="#14b8a6" stop-opacity="0.12"/>
      <stop offset="100%" stop-color="#14b8a6" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="1200" height="630" fill="url(#bg)"/>
  <rect width="1200" height="630" fill="url(#glow1)"/>
  <rect width="1200" height="630" fill="url(#glow2)"/>
  <rect x="0" y="0" width="1200" height="4" fill="#a3e635"/>
  ${ratedBrandHeaderSvg(data.isRegistered ? 'VERIFIED RATED MEMBER' : 'PLAYER DOSSIER')}
  <text x="56" y="192" fill="#ffffff" font-size="64" font-weight="800" font-family="${OG_SANS_FONT}">${safeName}</text>
  <text x="56" y="226" fill="#94a3b8" font-size="15" font-weight="600" letter-spacing="1.8" font-family="${OG_MONO_FONT}">${escapeXml(matches)} · STEAMID ${escapeXml(data.steamId)}</text>
  ${premierBadge}
  ${faceitBadge}
  ${statTiles}
  <line x1="56" y1="556" x2="1144" y2="556" stroke="#ffffff" stroke-opacity="0.09" stroke-width="1"/>
  <text x="56" y="592" fill="#64748b" font-size="14" font-weight="600" letter-spacing="1.5" font-family="${OG_MONO_FONT}">OBSERVATIONAL TELEMETRY · ZERO SPECULATION · RATED</text>
</svg>`;
}

export interface MatchOgPlayerRow {
  name: string;
  kills: number;
  deaths: number;
  adr?: number | null;
  rating?: number | null;
  result?: string | null;
}

export interface MatchOgCardInput {
  map: string;
  gameMode?: string | null;
  scoreTeam1: number;
  scoreTeam2: number;
  result?: 'WIN' | 'LOSS' | 'TIE' | null;
  roundNumber?: number | null;
  players: MatchOgPlayerRow[];
}

export function buildMatchOgSvg(data: MatchOgCardInput): string {
  const mapLabel = escapeXml(formatMapLabel(data.map).toUpperCase());
  const modeLabel = escapeXml((data.gameMode || 'PREMIER').toUpperCase());
  const scoreStr = `${data.scoreTeam1} — ${data.scoreTeam2}`;
  const accentColor =
    data.result === 'WIN' ? '#14b8a6' : data.result === 'LOSS' ? '#ef4444' : '#a3e635';
  const resultTag = data.roundNumber
    ? `ROUND ${data.roundNumber} · 2D REPLAY`
    : data.result
      ? `${data.result} · ${modeLabel}`
      : `VERIFIED ${modeLabel}`;

  const topRows = data.players.slice(0, 5);
  const rowsSvg = topRows
    .map((p, idx) => {
      const y = 278 + idx * 54;
      const isMvp = idx === 0;
      const kda = `${p.kills}/${p.deaths}`;
      const adrStr = typeof p.adr === 'number' && Number.isFinite(p.adr) && p.adr > 0 ? `${Math.round(p.adr)} ADR` : '—';
      const rtgStr = typeof p.rating === 'number' && Number.isFinite(p.rating) && p.rating > 0 ? p.rating.toFixed(2) : '—';
      return `<g transform="translate(56, ${y})">
        <rect width="1088" height="44" rx="9" fill="${isMvp ? '#131f24' : '#101622'}" stroke="${isMvp ? accentColor : '#ffffff'}" stroke-opacity="${isMvp ? '0.45' : '0.08'}" stroke-width="1.2"/>
        <text x="20" y="28" fill="${isMvp ? accentColor : '#64748b'}" font-size="14" font-weight="800" font-family="${OG_MONO_FONT}">#${idx + 1}</text>
        <text x="64" y="28" fill="#f8fafc" font-size="18" font-weight="700" font-family="${OG_SANS_FONT}">${escapeXml(truncateText(p.name || 'Player', 24))}</text>
        ${isMvp ? '<text x="410" y="27" fill="#a3e635" font-size="12" font-weight="800" letter-spacing="1.5" font-family="${OG_MONO_FONT}">★ TOP PERFORMER</text>' : ''}
        <text x="760" y="28" text-anchor="end" fill="#cbd5e1" font-size="16" font-weight="700" font-family="${OG_MONO_FONT}">${escapeXml(kda)}</text>
        <text x="910" y="28" text-anchor="end" fill="#94a3b8" font-size="15" font-weight="600" font-family="${OG_MONO_FONT}">${escapeXml(adrStr)}</text>
        <text x="1064" y="28" text-anchor="end" fill="${isMvp ? '#a3e635' : '#f8fafc'}" font-size="18" font-weight="800" font-family="${OG_MONO_FONT}">${escapeXml(rtgStr)}</text>
      </g>`;
    })
    .join('');

  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <defs>
    <linearGradient id="mbg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#070a10"/>
      <stop offset="55%" stop-color="#0d1320"/>
      <stop offset="100%" stop-color="#070b12"/>
    </linearGradient>
    <radialGradient id="mglow" cx="82%" cy="18%" r="55%">
      <stop offset="0%" stop-color="${accentColor}" stop-opacity="0.18"/>
      <stop offset="100%" stop-color="${accentColor}" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="1200" height="630" fill="url(#mbg)"/>
  <rect width="1200" height="630" fill="url(#mglow)"/>
  <rect x="0" y="0" width="1200" height="4" fill="${accentColor}"/>
  ${ratedBrandHeaderSvg(resultTag)}
  <g transform="translate(56, 134)">
    <text x="0" y="54" fill="#ffffff" font-size="56" font-weight="800" letter-spacing="1" font-family="${OG_SANS_FONT}">${mapLabel}</text>
    <text x="0" y="84" fill="#94a3b8" font-size="14" font-weight="700" letter-spacing="2" font-family="${OG_MONO_FONT}">CS2 ${modeLabel} · DEMO-VERIFIED SCOREBOARD</text>
    <text x="1088" y="64" text-anchor="end" fill="${accentColor}" font-size="64" font-weight="900" font-family="${OG_MONO_FONT}">${escapeXml(scoreStr)}</text>
  </g>
  <g transform="translate(56, 256)">
    <text x="64" y="0" fill="#64748b" font-size="12" font-weight="700" letter-spacing="1.6" font-family="${OG_MONO_FONT}">PLAYER</text>
    <text x="760" y="0" text-anchor="end" fill="#64748b" font-size="12" font-weight="700" letter-spacing="1.6" font-family="${OG_MONO_FONT}">K / D</text>
    <text x="910" y="0" text-anchor="end" fill="#64748b" font-size="12" font-weight="700" letter-spacing="1.6" font-family="${OG_MONO_FONT}">ADR</text>
    <text x="1064" y="0" text-anchor="end" fill="#64748b" font-size="12" font-weight="700" letter-spacing="1.6" font-family="${OG_MONO_FONT}">RATING</text>
  </g>
  ${rowsSvg}
  <line x1="56" y1="566" x2="1144" y2="566" stroke="#ffffff" stroke-opacity="0.09" stroke-width="1"/>
  <text x="56" y="598" fill="#64748b" font-size="13" font-weight="600" letter-spacing="1.5" font-family="${OG_MONO_FONT}">2D TACTICAL REPLAY · MOMENTUM TIMELINE · AI COACH ON RATED</text>
</svg>`;
}

export function renderPlayerOgPng(data: PlayerOgCardInput): Buffer {
  return renderSvgToPng(buildPlayerOgSvg(data));
}

export function renderMatchOgPng(data: MatchOgCardInput): Buffer {
  return renderSvgToPng(buildMatchOgSvg(data));
}
