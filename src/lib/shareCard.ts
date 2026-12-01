import { getPremierColor } from './ranks';

export interface ProfileShareCardData {
  name: string;
  steamId: string;
  premierRating?: number | null;
  faceitLevel?: number | null;
  faceitElo?: number | null;
  kd?: number | null;
  adr?: number | null;
  hsPercent?: number | null;
  winRate?: number | null;
  kast?: number | null;
  wins?: number;
  losses?: number;
  matchesCount: number;
  topMap?: string | null;
  mapImageUrl?: string | null;
  recentForm?: Array<'W' | 'L' | 'T'>;
}

export interface MatchShareCardData {
  map: string;
  mode: string;
  mapImageUrl?: string | null;
  scoreTeam1: number | null;
  scoreTeam2: number | null;
  mvpName?: string | null;
  mvpRating?: number | null;
  team1Top: Array<{ name: string; k: number; d: number; adr: number; rating: number }>;
  team2Top: Array<{ name: string; k: number; d: number; adr: number; rating: number }>;
}

function loadImage(src?: string | null): Promise<HTMLImageElement | null> {
  if (!src) return Promise.resolve(null);
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function drawRatedChrome(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  subtitle: string,
  backdropImg: HTMLImageElement | null,
) {
  // Deep obsidian base
  const bg = ctx.createLinearGradient(0, 0, width, height);
  bg.addColorStop(0, '#060A11');
  bg.addColorStop(0.55, '#0B1220');
  bg.addColorStop(1, '#0F1A2B');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  // Subtle map artwork backdrop (same-origin local map thumbnail)
  if (backdropImg) {
    ctx.save();
    ctx.globalAlpha = 0.22;
    const scale = Math.max(width / backdropImg.width, height / backdropImg.height);
    const dw = backdropImg.width * scale;
    const dh = backdropImg.height * scale;
    ctx.drawImage(backdropImg, (width - dw) / 2, (height - dh) / 2, dw, dh);
    ctx.restore();

    // Heavy cinematic dark gradient scrim over map art so text pops sharply
    const scrim = ctx.createLinearGradient(0, 0, width, height);
    scrim.addColorStop(0, 'rgba(6, 10, 17, 0.90)');
    scrim.addColorStop(0.55, 'rgba(8, 13, 24, 0.78)');
    scrim.addColorStop(1, 'rgba(6, 10, 17, 0.94)');
    ctx.fillStyle = scrim;
    ctx.fillRect(0, 0, width, height);
  }

  // Subtle tactical micro-grid
  ctx.save();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.025)';
  ctx.lineWidth = 1;
  for (let x = 0; x < width; x += 48) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, height);
    ctx.stroke();
  }
  for (let y = 0; y < height; y += 48) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(width, y);
    ctx.stroke();
  }
  ctx.restore();

  // Volt-lime radial spotlight top-right + cool cyan bottom-left
  const limeGlow = ctx.createRadialGradient(width * 0.88, height * 0.14, 10, width * 0.88, height * 0.14, 460);
  limeGlow.addColorStop(0, 'rgba(197, 248, 42, 0.16)');
  limeGlow.addColorStop(1, 'rgba(197, 248, 42, 0)');
  ctx.fillStyle = limeGlow;
  ctx.fillRect(0, 0, width, height);

  const blueGlow = ctx.createRadialGradient(width * 0.12, height * 0.88, 10, width * 0.12, height * 0.88, 380);
  blueGlow.addColorStop(0, 'rgba(56, 189, 248, 0.10)');
  blueGlow.addColorStop(1, 'rgba(56, 189, 248, 0)');
  ctx.fillStyle = blueGlow;
  ctx.fillRect(0, 0, width, height);

  // Subtle oversized slanted [R] brand watermark on right
  ctx.save();
  ctx.translate(width - 135, 190);
  ctx.transform(1, 0, -0.24, 1, 0, 0);
  ctx.fillStyle = 'rgba(197, 248, 42, 0.045)';
  ctx.fillRect(-100, -110, 175, 58);
  ctx.fillRect(-100, -110, 62, 220);
  ctx.fillRect(14, 52, 62, 58);
  ctx.restore();

  // Top 5px volt-lime accent rail
  const rail = ctx.createLinearGradient(0, 0, width, 0);
  rail.addColorStop(0, '#C5F82A');
  rail.addColorStop(0.6, '#A3E635');
  rail.addColorStop(1, 'rgba(197, 248, 42, 0.15)');
  ctx.fillStyle = rail;
  ctx.fillRect(0, 0, width, 5);

  // Outer crisp border
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, width - 2, height - 2);

  // Slanted [R] brand mark top-left
  ctx.save();
  ctx.fillStyle = '#C5F82A';
  ctx.beginPath();
  ctx.roundRect(52, 38, 42, 42, 10);
  ctx.fill();
  ctx.translate(73, 59);
  ctx.transform(1, 0, -0.24, 1, 0, 0);
  ctx.fillStyle = '#060A11';
  ctx.fillRect(-10, -12, 19, 6.5);
  ctx.fillRect(-10, -12, 6.5, 24);
  ctx.fillRect(2, 5.5, 6.5, 6.5);
  ctx.restore();

  ctx.fillStyle = '#F8FAFC';
  ctx.font = '900 28px Inter, system-ui, sans-serif';
  ctx.fillText('rated', 108, 69);

  ctx.fillStyle = 'rgba(255,255,255,0.22)';
  ctx.fillRect(194, 48, 1.5, 22);

  ctx.fillStyle = '#94A3B8';
  ctx.font = '700 13px ui-monospace, SFMono-Regular, monospace';
  ctx.fillText(subtitle.toUpperCase(), 210, 64);

  // Bottom footer bar
  ctx.fillStyle = 'rgba(255,255,255,0.09)';
  ctx.fillRect(52, height - 54, width - 104, 1);
  ctx.fillStyle = '#64748B';
  ctx.font = '700 12px ui-monospace, SFMono-Regular, monospace';
  ctx.fillText('DEMO-VERIFIED CS2 TELEMETRY · RATED', 52, height - 24);
  ctx.textAlign = 'right';
  ctx.fillText(new Date().toLocaleDateString(), width - 52, height - 24);
  ctx.textAlign = 'left';
}

function drawKpiCard(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  label: string,
  value: string,
  accent: string,
  fillPct: number,
) {
  ctx.save();
  ctx.fillStyle = 'rgba(11, 18, 32, 0.84)';
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.11)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 14);
  ctx.fill();
  ctx.stroke();

  // Top colored micro-bar
  ctx.fillStyle = accent;
  ctx.beginPath();
  ctx.roundRect(x + 20, y, 44, 3, 2);
  ctx.fill();

  ctx.fillStyle = '#94A3B8';
  ctx.font = '700 13px ui-monospace, SFMono-Regular, monospace';
  ctx.fillText(label, x + 22, y + 34);

  ctx.fillStyle = accent;
  ctx.font = '900 44px ui-monospace, SFMono-Regular, monospace';
  ctx.fillText(value, x + 22, y + 92);

  // Bottom progress track
  const barX = x + 22;
  const barY = y + h - 22;
  const barW = w - 44;
  ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
  ctx.beginPath();
  ctx.roundRect(barX, barY, barW, 6, 3);
  ctx.fill();

  if (fillPct > 0) {
    ctx.fillStyle = accent;
    ctx.beginPath();
    ctx.roundRect(barX, barY, Math.max(8, barW * Math.min(1, fillPct)), 6, 3);
    ctx.fill();
  }
  ctx.restore();
}

function drawSlantedPremierCrest(ctx: CanvasRenderingContext2D, x: number, y: number, rating: number) {
  const color = getPremierColor(rating) || '#C5F82A';
  ctx.save();
  ctx.translate(x, y);
  ctx.transform(1, 0, -0.22, 1, 0, 0);

  // Outer crest body
  ctx.fillStyle = 'rgba(11, 18, 32, 0.92)';
  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(0, 0, 224, 72, 10);
  ctx.fill();
  ctx.stroke();

  // Left double-stripe Premier accent
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, 12, 72);
  ctx.fillStyle = color;
  ctx.globalAlpha = 0.45;
  ctx.fillRect(17, 0, 5, 72);
  ctx.globalAlpha = 1;

  // Text (un-skew slightly for crisp readability)
  ctx.fillStyle = '#94A3B8';
  ctx.font = '700 11px ui-monospace, SFMono-Regular, monospace';
  ctx.fillText('CS2 PREMIER', 34, 24);

  ctx.fillStyle = color;
  ctx.font = '900 32px ui-monospace, SFMono-Regular, monospace';
  ctx.fillText(rating.toLocaleString(), 34, 58);
  ctx.restore();
}

async function deliverCanvasPng(canvas: HTMLCanvasElement, filename: string): Promise<'copied' | 'downloaded'> {
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('Could not render PNG');

  if (typeof navigator !== 'undefined' && navigator.clipboard && typeof ClipboardItem !== 'undefined') {
    try {
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
      return 'copied';
    } catch {
      // Fallback to direct download if clipboard image write is blocked
    }
  }

  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  return 'downloaded';
}

export async function exportProfileShareCard(data: ProfileShareCardData): Promise<'copied' | 'downloaded'> {
  const width = 1200;
  const height = 630;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas unavailable');

  const backdrop = await loadImage(data.mapImageUrl);
  drawRatedChrome(ctx, width, height, 'CS2 Player Card', backdrop);

  // Recent Form pills top-right (e.g. W W L W W)
  if (data.recentForm && data.recentForm.length > 0) {
    const form = data.recentForm.slice(0, 5);
    let fx = width - 52 - form.length * 34 + 6;
    ctx.fillStyle = '#64748B';
    ctx.font = '700 11px ui-monospace, SFMono-Regular, monospace';
    ctx.textAlign = 'right';
    ctx.fillText('RECENT FORM', fx - 12, 62);
    ctx.textAlign = 'left';
    for (const r of form) {
      const bg = r === 'W' ? 'rgba(74, 222, 128, 0.18)' : r === 'L' ? 'rgba(248, 113, 113, 0.18)' : 'rgba(148, 163, 184, 0.16)';
      const border = r === 'W' ? 'rgba(74, 222, 128, 0.5)' : r === 'L' ? 'rgba(248, 113, 113, 0.5)' : 'rgba(148, 163, 184, 0.4)';
      const fg = r === 'W' ? '#4ADE80' : r === 'L' ? '#F87171' : '#CBD5E1';
      ctx.fillStyle = bg;
      ctx.strokeStyle = border;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(fx, 44, 28, 28, 6);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = fg;
      ctx.font = '800 13px ui-monospace, SFMono-Regular, monospace';
      ctx.textAlign = 'center';
      ctx.fillText(r, fx + 14, 63);
      ctx.textAlign = 'left';
      fx += 34;
    }
  }

  // Player Name
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '900 62px Inter, system-ui, sans-serif';
  ctx.fillText(data.name.slice(0, 20), 52, 174);

  // Slanted CS2 Premier Crest on right
  if (data.premierRating && data.premierRating > 0) {
    drawSlantedPremierCrest(ctx, width - 292, 118, data.premierRating);
  }

  // Meta pills row under name
  let pillX = 52;
  const drawPill = (text: string, bg: string, fg: string, border: string) => {
    ctx.font = '700 15px ui-monospace, SFMono-Regular, monospace';
    const w = ctx.measureText(text).width + 26;
    ctx.fillStyle = bg;
    ctx.strokeStyle = border;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(pillX, 198, w, 34, 8);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = fg;
    ctx.fillText(text, pillX + 13, 220);
    pillX += w + 10;
  };

  if (data.faceitLevel != null) {
    drawPill(
      `FACEIT LVL ${data.faceitLevel}${data.faceitElo ? ` · ${data.faceitElo}` : ''}`,
      'rgba(245, 158, 11, 0.14)',
      '#FBBF24',
      'rgba(245, 158, 11, 0.42)',
    );
  }
  drawPill(`${data.matchesCount} DEMOS ANALYZED`, 'rgba(255, 255, 255, 0.06)', '#E2E8F0', 'rgba(255, 255, 255, 0.14)');
  if (data.topMap) {
    drawPill(`TOP MAP: ${data.topMap.toUpperCase()}`, 'rgba(56, 189, 248, 0.13)', '#38BDF8', 'rgba(56, 189, 248, 0.38)');
  }

  // 4 Big Upgraded KPI Cards with fill bars
  const boxW = 256;
  const boxH = 144;
  const gap = 24;
  const startY = 266;
  drawKpiCard(
    ctx,
    52,
    startY,
    boxW,
    boxH,
    'K/D RATIO',
    data.kd != null ? data.kd.toFixed(2) : '—',
    '#C5F82A',
    data.kd != null ? data.kd / 2.0 : 0,
  );
  drawKpiCard(
    ctx,
    52 + (boxW + gap),
    startY,
    boxW,
    boxH,
    'AVG ADR',
    data.adr != null ? String(Math.round(data.adr)) : '—',
    '#38BDF8',
    data.adr != null ? data.adr / 130 : 0,
  );
  drawKpiCard(
    ctx,
    52 + (boxW + gap) * 2,
    startY,
    boxW,
    boxH,
    'HEADSHOT %',
    data.hsPercent != null ? `${Math.round(data.hsPercent)}%` : '—',
    '#F8FAFC',
    data.hsPercent != null ? data.hsPercent / 100 : 0,
  );
  drawKpiCard(
    ctx,
    52 + (boxW + gap) * 3,
    startY,
    boxW,
    boxH,
    'WIN RATE',
    data.winRate != null ? `${Math.round(data.winRate)}%` : '—',
    data.winRate != null && data.winRate >= 50 ? '#4ADE80' : '#F87171',
    data.winRate != null ? data.winRate / 100 : 0,
  );

  // Lower summary strip (fills bottom cleanly with KAST + Record + SteamID)
  const stripY = 442;
  ctx.fillStyle = 'rgba(11, 18, 32, 0.78)';
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.09)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(52, stripY, width - 104, 88, 14);
  ctx.fill();
  ctx.stroke();

  const stripItems = [
    { label: 'KAST %', value: data.kast != null ? `${data.kast.toFixed(1)}%` : '—', color: '#E2E8F0' },
    {
      label: 'RECORD',
      value: data.wins != null && data.losses != null ? `${data.wins}W – ${data.losses}L` : `${data.matchesCount} matches`,
      color: '#C5F82A',
    },
    { label: 'STEAM ID', value: data.steamId || '—', color: '#94A3B8' },
  ];
  const colW = (width - 104) / 3;
  stripItems.forEach((item, idx) => {
    const cx = 52 + idx * colW + 26;
    if (idx > 0) {
      ctx.fillStyle = 'rgba(255,255,255,0.08)';
      ctx.fillRect(52 + idx * colW, stripY + 18, 1, 52);
    }
    ctx.fillStyle = '#64748B';
    ctx.font = '700 12px ui-monospace, SFMono-Regular, monospace';
    ctx.fillText(item.label, cx, stripY + 33);
    ctx.fillStyle = item.color;
    ctx.font = '800 22px ui-monospace, SFMono-Regular, monospace';
    ctx.fillText(item.value, cx, stripY + 66);
  });

  const safeName = data.name.replace(/[^a-z0-9_-]/gi, '_').slice(0, 24) || data.steamId;
  return deliverCanvasPng(canvas, `rated-profile-${safeName}.png`);
}

export async function exportMatchShareCard(data: MatchShareCardData): Promise<'copied' | 'downloaded'> {
  const width = 1200;
  const height = 630;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas unavailable');

  const backdrop = await loadImage(data.mapImageUrl);
  drawRatedChrome(ctx, width, height, `${data.mode || 'Premier'} · Match Summary`, backdrop);

  // Map + Score hero
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '900 56px Inter, system-ui, sans-serif';
  ctx.fillText(data.map.toUpperCase(), 52, 168);

  const scoreStr =
    data.scoreTeam1 != null && data.scoreTeam2 != null
      ? `${data.scoreTeam1} – ${data.scoreTeam2}`
      : '—';
  ctx.textAlign = 'right';
  ctx.fillStyle = '#C5F82A';
  ctx.font = '900 64px ui-monospace, SFMono-Regular, monospace';
  ctx.fillText(scoreStr, width - 52, 172);
  ctx.textAlign = 'left';

  if (data.mvpName) {
    ctx.fillStyle = '#FBBF24';
    ctx.font = '700 16px ui-monospace, SFMono-Regular, monospace';
    ctx.fillText(
      `★ MATCH MVP: ${data.mvpName}${data.mvpRating ? ` (${data.mvpRating.toFixed(2)} rating)` : ''}`,
      52,
      208,
    );
  }

  // Two team tables side by side
  const drawTeam = (title: string, rows: MatchShareCardData['team1Top'], startX: number, accent: string) => {
    ctx.fillStyle = 'rgba(11, 18, 32, 0.86)';
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.11)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(startX, 240, 532, 304, 14);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = accent;
    ctx.beginPath();
    ctx.roundRect(startX + 20, 240, 56, 3, 2);
    ctx.fill();

    ctx.fillStyle = accent;
    ctx.font = '800 15px ui-monospace, SFMono-Regular, monospace';
    ctx.fillText(title, startX + 20, 274);

    ctx.fillStyle = '#64748B';
    ctx.font = '700 12px ui-monospace, SFMono-Regular, monospace';
    ctx.fillText('PLAYER', startX + 20, 304);
    ctx.fillText('K/D', startX + 295, 304);
    ctx.fillText('ADR', startX + 375, 304);
    ctx.fillText('RTG', startX + 455, 304);

    rows.slice(0, 5).forEach((p, idx) => {
      const y = 342 + idx * 43;
      if (idx > 0) {
        ctx.fillStyle = 'rgba(255,255,255,0.05)';
        ctx.fillRect(startX + 20, y - 26, 492, 1);
      }
      ctx.fillStyle = '#F8FAFC';
      ctx.font = '700 16px Inter, system-ui, sans-serif';
      ctx.fillText(p.name.slice(0, 18), startX + 20, y);

      ctx.font = '700 15px ui-monospace, SFMono-Regular, monospace';
      ctx.fillStyle = '#CBD5E1';
      ctx.fillText(`${p.k}/${p.d}`, startX + 295, y);
      ctx.fillText(String(Math.round(p.adr)), startX + 375, y);
      ctx.fillStyle = p.rating >= 1.15 ? '#C5F82A' : p.rating < 0.85 ? '#F87171' : '#FFFFFF';
      ctx.fillText(p.rating > 0 ? p.rating.toFixed(2) : '—', startX + 455, y);
    });
  };

  drawTeam('TEAM 1', data.team1Top, 52, '#C5F82A');
  drawTeam('TEAM 2', data.team2Top, 616, '#38BDF8');

  const safeMap = data.map.replace(/[^a-z0-9_-]/gi, '_').toLowerCase() || 'match';
  return deliverCanvasPng(canvas, `rated-match-${safeMap}.png`);
}
