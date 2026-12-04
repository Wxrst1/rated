import { useCallback, useEffect, useId, useMemo, useRef, useState, type Attributes, type KeyboardEvent } from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Crosshair,
  Download,
  Link2,
  MapPinOff,
  Pause,
  Play,
  RotateCcw,
  Square,
  Video,
} from 'lucide-react';
import { useReducedMotion } from 'framer-motion';
import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl';
import { Switch } from '@astryxdesign/core/Switch';
import { getMapImage } from '../lib/mapImages';
import { MAP_CONFIGS, normalizeMapKey, radarPoint } from '../lib/heatmap';
import { getWeaponIcon } from '../lib/weaponIcons';

export interface RoundClutchHighlight {
  playerName: string;
  situation: string;
  won: boolean;
}

export interface ReplayPlayerSample {
  s: string;
  x: number;
  y: number;
  yaw?: number;
  hp: number;
  t: number;
}

export interface ReplayFrame {
  tick: number;
  p: ReplayPlayerSample[];
}

export interface ReplayUtilityEvent {
  tick: number;
  type: 'smoke' | 'molotov' | 'flash' | 'he' | 'plant' | 'defuse' | 'explode';
  x: number;
  y: number;
}

export interface RoundEvent {
  tick?: number;
  killer: string;
  victim: string;
  weapon?: string;
  headshot?: boolean;
  smoke?: boolean;
  wallbang?: boolean;
  killerX?: number | null;
  killerY?: number | null;
  victimX?: number | null;
  victimY?: number | null;
  killerTeam?: number | null;
  victimTeam?: number | null;
}

type PlaybackSpeed = '0.5' | '1' | '2';
const PLAYBACK_SPEEDS: PlaybackSpeed[] = ['0.5', '1', '2'];

function formatRecTime(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

function getPreferredWebmMimeType(): string | null {
  if (typeof MediaRecorder === 'undefined') return null;
  if (typeof MediaRecorder.isTypeSupported !== 'function') return 'video/webm';
  if (MediaRecorder.isTypeSupported('video/webm;codecs=vp9')) return 'video/webm;codecs=vp9';
  if (MediaRecorder.isTypeSupported('video/webm;codecs=vp8')) return 'video/webm;codecs=vp8';
  if (MediaRecorder.isTypeSupported('video/webm')) return 'video/webm';
  return '';
}

function isCanvasClipRecordingSupported(): boolean {
  if (typeof window === 'undefined' || typeof MediaRecorder === 'undefined') return false;
  if (typeof HTMLCanvasElement === 'undefined') return false;
  const proto = HTMLCanvasElement.prototype as HTMLCanvasElement & {
    captureStream?: (frameRate?: number) => MediaStream;
  };
  return typeof proto.captureStream === 'function';
}

function lerpAngle(a: number, b: number, t: number): number {
  let diff = ((b - a + 540) % 360) - 180;
  if (diff < -180) diff += 360;
  return a + diff * t;
}

function teamColor(team?: number | null, fallback: 'accent' | 'danger' = 'accent'): string {
  if (team === 2) return 'var(--rg-warn)'; // T side
  if (team === 3) return 'var(--rg-series-2)'; // CT side
  return fallback === 'danger' ? 'var(--rg-bad)' : 'var(--rg-accent)';
}

function clampPct(value: number, min = 13, max = 87): number {
  return Math.min(max, Math.max(min, value));
}

function cleanWeapon(weapon?: string): string {
  if (!weapon) return '';
  return weapon.replace(/^weapon_/, '').toUpperCase();
}

interface RoundHighlightSummary {
  badge: string;
  player: string;
  detail: string;
  isClutch: boolean;
}

interface RoundCardExportInput {
  matchId?: string;
  roundNumber: number;
  totalRounds?: number;
  mapLabel: string;
  scoreTeam1?: number | null;
  scoreTeam2?: number | null;
  winnerLabel?: string | null;
  winnerGroup?: number | null;
  highlight: RoundHighlightSummary | null;
  events: RoundEvent[];
  plottedEvents: Array<{
    ev: RoundEvent;
    killerPos: { x: number; y: number } | null;
    victimPos: { x: number; y: number } | null;
  }>;
  radarImg?: string;
  firstTick?: number;
  tickRate: number;
}

function resolveRgTokens() {
  const styles = typeof document !== 'undefined' ? getComputedStyle(document.documentElement) : null;
  const get = (token: string, fallback: string) => styles?.getPropertyValue(token).trim() || fallback;
  return {
    n950: get('--rg-n-950', 'rgb(6, 10, 17)'),
    n900: get('--rg-n-900', 'rgb(11, 17, 27)'),
    n850: get('--rg-n-850', 'rgb(16, 24, 38)'),
    n800: get('--rg-n-800', 'rgb(21, 32, 51)'),
    n700: get('--rg-n-700', 'rgb(30, 43, 66)'),
    n400: get('--rg-n-400', 'rgb(127, 146, 176)'),
    n300: get('--rg-n-300', 'rgb(163, 178, 202)'),
    n100: get('--rg-n-100', 'rgb(228, 234, 244)'),
    n50: get('--rg-n-50', 'rgb(243, 246, 251)'),
    accent: get('--rg-accent', 'rgb(197, 248, 42)'),
    onAccent: get('--rg-on-accent', 'rgb(6, 10, 17)'),
    good: get('--rg-good', 'rgb(62, 220, 161)'),
    bad: get('--rg-bad', 'rgb(255, 92, 108)'),
    warn: get('--rg-warn', 'rgb(245, 196, 81)'),
    info: get('--rg-info', 'rgb(91, 140, 255)'),
    series1: get('--rg-series-1', 'rgb(197, 248, 42)'),
    series2: get('--rg-series-2', 'rgb(91, 140, 255)'),
    gold: get('--rg-tier-gold', 'rgb(245, 196, 81)'),
  };
}

function loadCanvasImage(src?: string): Promise<HTMLImageElement | null> {
  if (!src) return Promise.resolve(null);
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

async function exportRoundCardPng(input: RoundCardExportInput): Promise<void> {
  const width = 1200;
  const height = 630;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas unavailable');

  const t = resolveRgTokens();
  const radar = await loadCanvasImage(input.radarImg);

  // 1. Base obsidian gradient
  const bg = ctx.createLinearGradient(0, 0, width, height);
  bg.addColorStop(0, t.n950);
  bg.addColorStop(0.55, t.n900);
  bg.addColorStop(1, t.n850);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  // 2. Subtle tactical micro-grid
  ctx.save();
  ctx.strokeStyle = t.n700;
  ctx.globalAlpha = 0.22;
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

  // 3. Oversized slanted [R] B · Slant watermark
  ctx.save();
  ctx.translate(width - 140, 200);
  ctx.transform(1, 0, -0.24, 1, 0, 0);
  ctx.fillStyle = t.accent;
  ctx.globalAlpha = 0.04;
  ctx.fillRect(-100, -110, 175, 58);
  ctx.fillRect(-100, -110, 62, 220);
  ctx.fillRect(14, 52, 62, 58);
  ctx.restore();

  // 4. Top accent rail & outer border
  ctx.fillStyle = t.accent;
  ctx.fillRect(0, 0, width, 5);
  ctx.save();
  ctx.strokeStyle = t.n700;
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, width - 2, height - 2);
  ctx.restore();

  // 5. Top-left Rated B · Slant brand lockup
  ctx.save();
  ctx.fillStyle = t.accent;
  ctx.beginPath();
  ctx.roundRect(52, 34, 40, 40, 10);
  ctx.fill();
  ctx.translate(72, 54);
  ctx.transform(1, 0, -0.24, 1, 0, 0);
  ctx.fillStyle = t.onAccent;
  ctx.fillRect(-9.5, -11.5, 18, 6.2);
  ctx.fillRect(-9.5, -11.5, 6.2, 23);
  ctx.fillRect(2, 5.3, 6.2, 6.2);
  ctx.restore();

  ctx.fillStyle = t.n50;
  ctx.font = '800 26px "Space Grotesk", system-ui, sans-serif';
  ctx.fillText('rated', 106, 63);

  ctx.save();
  ctx.fillStyle = t.n700;
  ctx.fillRect(184, 42, 1.5, 24);
  ctx.restore();

  ctx.fillStyle = t.n400;
  ctx.font = '700 13px "JetBrains Mono", ui-monospace, monospace';
  ctx.fillText('VERIFIED 2D ROUND CARD', 200, 59);

  // 6. Top-right Map + Winner badge
  const winnerAccent = input.winnerGroup === 1 ? t.series2 : t.series1;
  if (input.winnerLabel) {
    ctx.font = '700 13px "JetBrains Mono", ui-monospace, monospace';
    const labelText = input.winnerLabel.toUpperCase();
    const pillW = ctx.measureText(labelText).width + 38;
    const pillX = width - 52 - pillW;
    ctx.save();
    ctx.fillStyle = t.n850;
    ctx.strokeStyle = winnerAccent;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(pillX, 37, pillW, 34, 8);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = winnerAccent;
    ctx.beginPath();
    ctx.arc(pillX + 16, 54, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = t.n50;
    ctx.fillText(labelText, pillX + 28, 59);
    ctx.restore();
  }

  // 7. Left column: Round title, Map, Scoreline, Highlight, Killfeed
  const leftX = 52;
  const leftW = 640;

  ctx.fillStyle = t.n400;
  ctx.font = '700 14px "JetBrains Mono", ui-monospace, monospace';
  ctx.fillText(input.mapLabel.toUpperCase(), leftX, 118);

  ctx.fillStyle = t.n50;
  ctx.font = '900 54px "Space Grotesk", system-ui, sans-serif';
  const roundHeading = input.totalRounds
    ? `ROUND ${input.roundNumber}`
    : `ROUND ${input.roundNumber}`;
  ctx.fillText(roundHeading, leftX, 174);

  if (input.totalRounds) {
    const headWidth = ctx.measureText(roundHeading).width;
    ctx.fillStyle = t.n400;
    ctx.font = '700 20px "JetBrains Mono", ui-monospace, monospace';
    ctx.fillText(`/ ${input.totalRounds}`, leftX + headWidth + 14, 170);
  }

  const scoreStr =
    input.scoreTeam1 != null && input.scoreTeam2 != null
      ? `${input.scoreTeam1} – ${input.scoreTeam2}`
      : '—';
  ctx.save();
  ctx.textAlign = 'right';
  ctx.fillStyle = t.accent;
  ctx.font = '900 52px "JetBrains Mono", ui-monospace, monospace';
  ctx.fillText(scoreStr, leftX + leftW, 174);
  ctx.restore();

  // Highlight player card
  let feedTopY = 204;
  if (input.highlight) {
    const cardH = 74;
    ctx.save();
    ctx.fillStyle = t.n850;
    ctx.strokeStyle = input.highlight.isClutch ? t.gold : t.accent;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(leftX, feedTopY, leftW, cardH, 12);
    ctx.fill();
    ctx.stroke();

    // Left accent bar
    ctx.fillStyle = input.highlight.isClutch ? t.gold : t.accent;
    ctx.beginPath();
    ctx.roundRect(leftX, feedTopY, 5, cardH, [12, 0, 0, 12]);
    ctx.fill();

    ctx.fillStyle = input.highlight.isClutch ? t.gold : t.accent;
    ctx.font = '700 12px "JetBrains Mono", ui-monospace, monospace';
    ctx.fillText(`★ ${input.highlight.badge}`, leftX + 22, feedTopY + 28);

    ctx.fillStyle = t.n50;
    ctx.font = '800 24px "Space Grotesk", system-ui, sans-serif';
    ctx.fillText(input.highlight.player.slice(0, 22), leftX + 22, feedTopY + 58);

    ctx.textAlign = 'right';
    ctx.fillStyle = t.n300;
    ctx.font = '700 14px "JetBrains Mono", ui-monospace, monospace';
    ctx.fillText(input.highlight.detail, leftX + leftW - 22, feedTopY + 46);
    ctx.restore();
    feedTopY += cardH + 18;
  }

  // Round Killfeed box
  const feedBottomY = height - 74;
  const feedH = feedBottomY - feedTopY;
  ctx.save();
  ctx.fillStyle = t.n850;
  ctx.strokeStyle = t.n700;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(leftX, feedTopY, leftW, feedH, 12);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = t.n400;
  ctx.font = '700 12px "JetBrains Mono", ui-monospace, monospace';
  ctx.fillText('ROUND KILLFEED', leftX + 20, feedTopY + 28);
  ctx.textAlign = 'right';
  ctx.fillText(
    `${input.events.length} ${input.events.length === 1 ? 'ELIMINATION' : 'ELIMINATIONS'}`,
    leftX + leftW - 20,
    feedTopY + 28,
  );
  ctx.textAlign = 'left';

  if (input.events.length === 0) {
    ctx.fillStyle = t.n400;
    ctx.font = '500 15px "Space Grotesk", system-ui, sans-serif';
    ctx.fillText('No eliminations recorded for this round.', leftX + 20, feedTopY + 68);
  } else {
    const maxRows = Math.min(input.events.length, input.highlight ? 5 : 6);
    const rowH = Math.min(44, (feedH - 46) / maxRows);
    for (let i = 0; i < maxRows; i++) {
      const ev = input.events[i];
      const ry = feedTopY + 44 + i * rowH;
      if (i > 0) {
        ctx.fillStyle = t.n700;
        ctx.globalAlpha = 0.5;
        ctx.fillRect(leftX + 18, ry - 4, leftW - 36, 1);
        ctx.globalAlpha = 1;
      }
      const sec =
        ev.tick != null && input.firstTick != null && input.tickRate > 0
          ? `+${Math.max(0, (ev.tick - input.firstTick) / input.tickRate).toFixed(1)}s`
          : `#${i + 1}`;
      const textY = ry + rowH * 0.56;

      ctx.fillStyle = t.accent;
      ctx.font = '700 13px "JetBrains Mono", ui-monospace, monospace';
      ctx.fillText(sec, leftX + 20, textY);

      ctx.fillStyle = t.n50;
      ctx.font = '700 15px "Space Grotesk", system-ui, sans-serif';
      ctx.fillText(ev.killer.slice(0, 16), leftX + 94, textY);

      const weaponStr = cleanWeapon(ev.weapon) || 'KILL';
      const tags = [ev.headshot ? 'HS' : '', ev.wallbang ? 'WB' : '', ev.smoke ? 'SMK' : ''].filter(Boolean).join(' ');
      ctx.fillStyle = ev.headshot ? t.bad : t.n400;
      ctx.font = '700 12px "JetBrains Mono", ui-monospace, monospace';
      ctx.textAlign = 'center';
      ctx.fillText(tags ? `${weaponStr} · ${tags}` : weaponStr, leftX + leftW * 0.56, textY);

      ctx.textAlign = 'right';
      ctx.fillStyle = t.n300;
      ctx.font = '600 15px "Space Grotesk", system-ui, sans-serif';
      ctx.fillText(ev.victim.slice(0, 16), leftX + leftW - 20, textY);
      ctx.textAlign = 'left';
    }
  }
  ctx.restore();

  // 8. Right column: 2D Radar Tactical Snapshot (424x424)
  const radarSize = 424;
  const radarX = width - 52 - radarSize;
  const radarY = 104;

  ctx.save();
  ctx.fillStyle = t.n950;
  ctx.strokeStyle = t.n700;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(radarX, radarY, radarSize, radarSize, 14);
  ctx.fill();
  ctx.stroke();

  // Clip inside rounded radar box
  ctx.beginPath();
  ctx.roundRect(radarX + 1, radarY + 1, radarSize - 2, radarSize - 2, 13);
  ctx.clip();

  if (radar) {
    ctx.globalAlpha = 0.85;
    ctx.drawImage(radar, radarX, radarY, radarSize, radarSize);
    ctx.globalAlpha = 1;

    // Plot all kill vectors for this round
    input.plottedEvents.forEach(({ ev, killerPos, victimPos }) => {
      const kColor = ev.killerTeam === 2 ? t.warn : ev.killerTeam === 3 ? t.series2 : t.accent;
      if (killerPos && victimPos) {
        ctx.save();
        ctx.strokeStyle = t.accent;
        ctx.globalAlpha = 0.7;
        ctx.lineWidth = 2;
        ctx.setLineDash([6, 4]);
        ctx.beginPath();
        ctx.moveTo(radarX + (killerPos.x / 100) * radarSize, radarY + (killerPos.y / 100) * radarSize);
        ctx.lineTo(radarX + (victimPos.x / 100) * radarSize, radarY + (victimPos.y / 100) * radarSize);
        ctx.stroke();
        ctx.restore();
      }
      if (killerPos) {
        const kx = radarX + (killerPos.x / 100) * radarSize;
        const ky = radarY + (killerPos.y / 100) * radarSize;
        ctx.fillStyle = kColor;
        ctx.strokeStyle = t.n950;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(kx, ky, 6, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      if (victimPos) {
        const vx = radarX + (victimPos.x / 100) * radarSize;
        const vy = radarY + (victimPos.y / 100) * radarSize;
        ctx.strokeStyle = t.bad;
        ctx.lineWidth = 2.5;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(vx - 5, vy - 5);
        ctx.lineTo(vx + 5, vy + 5);
        ctx.moveTo(vx + 5, vy - 5);
        ctx.lineTo(vx - 5, vy + 5);
        ctx.stroke();
      }
    });
  } else {
    ctx.fillStyle = t.n400;
    ctx.font = '700 13px "JetBrains Mono", ui-monospace, monospace';
    ctx.textAlign = 'center';
    ctx.fillText('2D RADAR SNAPSHOT UNAVAILABLE', radarX + radarSize / 2, radarY + radarSize / 2);
    ctx.textAlign = 'left';
  }

  // Radar caption badge
  ctx.fillStyle = t.n950;
  ctx.globalAlpha = 0.85;
  ctx.beginPath();
  ctx.roundRect(radarX + 14, radarY + 14, 152, 26, 6);
  ctx.fill();
  ctx.globalAlpha = 1;
  ctx.fillStyle = t.accent;
  ctx.font = '700 11px "JetBrains Mono", ui-monospace, monospace';
  ctx.fillText(`2D RADAR · ${input.mapLabel.toUpperCase()}`, radarX + 24, radarY + 31);
  ctx.restore();

  // 9. Bottom footer bar
  ctx.save();
  ctx.fillStyle = t.n700;
  ctx.fillRect(52, height - 52, width - 104, 1);
  ctx.fillStyle = t.n400;
  ctx.font = '700 12px "JetBrains Mono", ui-monospace, monospace';
  ctx.fillText('DEMO-VERIFIED CS2 TELEMETRY · RATED', 52, height - 24);
  ctx.textAlign = 'right';
  const footerRight = input.matchId
    ? `RATED / MATCH · ROUND ${input.roundNumber}`
    : new Date().toLocaleDateString();
  ctx.fillText(footerRight, width - 52, height - 24);
  ctx.restore();

  // 10. Trigger clean PNG download (rated-round-${roundNumber}.png)
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('Could not render round card PNG');
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `rated-round-${input.roundNumber}.png`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 5000);
}

interface LiveRadarCanvasState {
  radarImage: HTMLImageElement | null;
  hasAnyCoords: boolean;
  hasMovement: boolean;
  showTrail: boolean;
  safeIndex: number;
  eventsLength: number;
  event?: RoundEvent;
  plottedEvents: Array<{
    ev: RoundEvent;
    killerPos: { x: number; y: number } | null;
    victimPos: { x: number; y: number } | null;
  }>;
  interpolatedPlayers: Array<{
    steamId: string;
    name: string;
    x: number;
    y: number;
    yaw?: number;
    hp: number;
    team: number;
  }>;
  playerTrails: Array<{
    steamId: string;
    team: number;
    points: Array<{ x: number; y: number }>;
  }>;
  activeUtility: Array<ReplayUtilityEvent & { rx: number; ry: number; progress: number; remainingSec: number }>;
  activeKillFlashes: Array<{
    ev: RoundEvent;
    killerPos: { x: number; y: number } | null;
    victimPos: { x: number; y: number } | null;
    progress: number;
  }>;
  recentKills: RoundEvent[];
  aliveCounts: { ct: number; t: number };
  kPos: { x: number; y: number } | null;
  vPos: { x: number; y: number } | null;
  showActiveKillOverlay: boolean;
  activeElapsed: number | null;
  totalDurationSec: number | null;
  roundNumber?: number;
  mapDisplayLabel: string;
  reducedMotion: boolean;
}

function drawLiveRadarFrame(
  ctx: CanvasRenderingContext2D,
  size: number,
  state: LiveRadarCanvasState,
  tokens: ReturnType<typeof resolveRgTokens>,
  nowMs: number,
) {
  const px = (pct: number) => (pct / 100) * size;
  const resolveTeamColor = (team?: number | null, fallback: 'accent' | 'danger' = 'accent') => {
    if (team === 2) return tokens.warn;
    if (team === 3) return tokens.series2;
    return fallback === 'danger' ? tokens.bad : tokens.accent;
  };

  // 1. Base obsidian background
  ctx.fillStyle = tokens.n950;
  ctx.fillRect(0, 0, size, size);

  // 2. Radar map image
  if (state.radarImage) {
    ctx.save();
    ctx.globalAlpha = state.hasAnyCoords ? 0.9 : 0.35;
    ctx.drawImage(state.radarImage, 0, 0, size, size);
    ctx.restore();
  }

  // 3. Tactical overlays
  if (state.hasAnyCoords) {
    // 3a. Previous kills trail (kill-only mode) or live player movement trails (movement mode)
    if (state.showTrail && !state.hasMovement) {
      ctx.save();
      ctx.globalAlpha = 0.42;
      for (let i = 0; i < state.safeIndex; i++) {
        const item = state.plottedEvents[i];
        if (!item) continue;
        const { ev: prevEv, killerPos, victimPos } = item;
        if (killerPos && victimPos) {
          ctx.save();
          ctx.strokeStyle = tokens.n400;
          ctx.lineWidth = px(0.38);
          ctx.setLineDash([px(1.1), px(1.1)]);
          ctx.beginPath();
          ctx.moveTo(px(killerPos.x), px(killerPos.y));
          ctx.lineTo(px(victimPos.x), px(victimPos.y));
          ctx.stroke();
          ctx.restore();
        }
        if (killerPos) {
          ctx.fillStyle = resolveTeamColor(prevEv.killerTeam, 'accent');
          ctx.strokeStyle = tokens.n950;
          ctx.lineWidth = px(0.35);
          ctx.beginPath();
          ctx.arc(px(killerPos.x), px(killerPos.y), px(1.05), 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }
        if (victimPos) {
          const vx = px(victimPos.x);
          const vy = px(victimPos.y);
          const r = px(1.05);
          ctx.strokeStyle = tokens.bad;
          ctx.lineWidth = px(0.5);
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(vx - r, vy - r);
          ctx.lineTo(vx + r, vy + r);
          ctx.moveTo(vx + r, vy - r);
          ctx.lineTo(vx - r, vy + r);
          ctx.stroke();
        }
      }
      ctx.restore();
    }

    if (state.hasMovement && state.showTrail) {
      for (const trail of state.playerTrails) {
        if (trail.points.length < 2) continue;
        const tColor = resolveTeamColor(trail.team, 'accent');
        ctx.save();
        ctx.strokeStyle = tColor;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        const segCount = trail.points.length - 1;
        for (let i = 0; i < segCount; i++) {
          const p0 = trail.points[i];
          const p1 = trail.points[i + 1];
          const frac = (i + 1) / segCount;
          ctx.globalAlpha = 0.08 + frac * 0.34;
          ctx.lineWidth = px(0.35 + frac * 0.45);
          ctx.beginPath();
          ctx.moveTo(px(p0.x), px(p0.y));
          ctx.lineTo(px(p1.x), px(p1.y));
          ctx.stroke();
        }
        ctx.restore();
      }
    }

    // 3b. Active duel sightline (static kill-only mode) or crisp fading gunfight tracers (10P live mode)
    if (!state.hasMovement && state.showActiveKillOverlay && state.kPos && state.vPos) {
      ctx.save();
      ctx.lineCap = 'round';
      ctx.strokeStyle = tokens.n950;
      ctx.globalAlpha = 0.55;
      ctx.lineWidth = px(1.25);
      ctx.beginPath();
      ctx.moveTo(px(state.kPos.x), px(state.kPos.y));
      ctx.lineTo(px(state.vPos.x), px(state.vPos.y));
      ctx.stroke();

      ctx.globalAlpha = 1;
      ctx.strokeStyle = state.event?.headshot ? tokens.bad : tokens.accent;
      ctx.lineWidth = px(0.7);
      ctx.setLineDash([px(1.8), px(1.1)]);
      if (!state.reducedMotion) {
        ctx.lineDashOffset = -((nowMs / 1000) * px(7)) % px(3);
      }
      ctx.beginPath();
      ctx.moveTo(px(state.kPos.x), px(state.kPos.y));
      ctx.lineTo(px(state.vPos.x), px(state.vPos.y));
      ctx.stroke();
      ctx.restore();
    }

    if (state.hasMovement && state.activeKillFlashes.length > 0) {
      for (const kf of state.activeKillFlashes) {
        const fade = Math.max(0, 1 - kf.progress);
        const tracerColor = kf.ev.headshot ? tokens.bad : tokens.accent;
        ctx.save();
        if (kf.killerPos && kf.victimPos) {
          ctx.lineCap = 'round';
          ctx.strokeStyle = tracerColor;
          ctx.globalAlpha = fade * 0.85;
          ctx.lineWidth = px(0.5);
          ctx.beginPath();
          ctx.moveTo(px(kf.killerPos.x), px(kf.killerPos.y));
          ctx.lineTo(px(kf.victimPos.x), px(kf.victimPos.y));
          ctx.stroke();
        }
        if (kf.victimPos) {
          ctx.strokeStyle = tokens.bad;
          ctx.globalAlpha = fade * 0.9;
          ctx.lineWidth = px(0.5);
          ctx.beginPath();
          ctx.arc(px(kf.victimPos.x), px(kf.victimPos.y), px(1.4 + kf.progress * 2.8), 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.restore();
      }
    }

    // 3c. Active utility (volumetric smokes, molotovs, expanding flash/HE, pulsing C4)
    if (state.hasMovement) {
      for (const u of state.activeUtility) {
        const ux = px(u.rx);
        const uy = px(u.ry);
        ctx.save();
        if (u.type === 'smoke') {
          const fadeIn = Math.min(1, u.progress / 0.06);
          const fadeOut = u.progress > 0.82 ? Math.max(0, (1 - u.progress) / 0.18) : 1;
          const alpha = fadeIn * fadeOut;
          const grad = ctx.createRadialGradient(ux, uy, px(0.5), ux, uy, px(5.6));
          grad.addColorStop(0, tokens.n100);
          grad.addColorStop(0.65, tokens.n300);
          grad.addColorStop(1, 'transparent');
          ctx.globalAlpha = 0.42 * alpha;
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.arc(ux, uy, px(5.6), 0, Math.PI * 2);
          ctx.fill();
          ctx.globalAlpha = 0.65 * alpha;
          ctx.strokeStyle = tokens.info;
          ctx.lineWidth = px(0.4);
          ctx.setLineDash([px(1.4), px(0.9)]);
          ctx.beginPath();
          ctx.arc(ux, uy, px(4.9), 0, Math.PI * 2);
          ctx.stroke();
        } else if (u.type === 'molotov') {
          const fadeOut = u.progress > 0.8 ? Math.max(0, (1 - u.progress) / 0.2) : 1;
          const grad = ctx.createRadialGradient(ux, uy, px(0.4), ux, uy, px(4.4));
          grad.addColorStop(0, tokens.warn);
          grad.addColorStop(0.55, tokens.bad);
          grad.addColorStop(1, 'transparent');
          ctx.globalAlpha = 0.55 * fadeOut;
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.arc(ux, uy, px(4.4), 0, Math.PI * 2);
          ctx.fill();
          ctx.globalAlpha = 0.8 * fadeOut;
          ctx.strokeStyle = tokens.bad;
          ctx.lineWidth = px(0.45);
          ctx.beginPath();
          ctx.arc(ux, uy, px(3.8), 0, Math.PI * 2);
          ctx.stroke();
        } else if (u.type === 'flash' || u.type === 'he') {
          const waveR = px(1.2 + u.progress * 3.8);
          const waveAlpha = Math.max(0, 1 - u.progress);
          ctx.globalAlpha = 0.35 * waveAlpha;
          ctx.fillStyle = u.type === 'flash' ? tokens.n50 : tokens.bad;
          ctx.beginPath();
          ctx.arc(ux, uy, waveR * 0.72, 0, Math.PI * 2);
          ctx.fill();
          ctx.globalAlpha = 0.85 * waveAlpha;
          ctx.strokeStyle = u.type === 'flash' ? tokens.warn : tokens.bad;
          ctx.lineWidth = px(0.6);
          ctx.beginPath();
          ctx.arc(ux, uy, waveR, 0, Math.PI * 2);
          ctx.stroke();
        } else {
          const c4Color = u.type === 'defuse' ? tokens.good : tokens.bad;
          if (u.type === 'plant' && !state.reducedMotion) {
            const pulse = (nowMs % 1000) / 1000;
            ctx.globalAlpha = 0.65 * (1 - pulse);
            ctx.strokeStyle = c4Color;
            ctx.lineWidth = px(0.45);
            ctx.beginPath();
            ctx.arc(ux, uy, px(2.6 + pulse * 3.8), 0, Math.PI * 2);
            ctx.stroke();
          }
          ctx.globalAlpha = 0.32;
          ctx.fillStyle = c4Color;
          ctx.beginPath();
          ctx.arc(ux, uy, px(3.2), 0, Math.PI * 2);
          ctx.fill();
          ctx.globalAlpha = 1;
          ctx.strokeStyle = c4Color;
          ctx.lineWidth = px(0.65);
          ctx.stroke();
          ctx.fillStyle = tokens.n50;
          ctx.font = `800 ${Math.round(px(2.2))}px "JetBrains Mono", ui-monospace, monospace`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('C4', ux, uy + 0.5);
        }
        ctx.restore();
      }
    }

    // 3d. Live 10-player interpolated positions, soft FOV cones, directional noses & HP rings
    if (state.hasMovement) {
      for (const pl of state.interpolatedPlayers) {
        const cx = px(pl.x);
        const cy = px(pl.y);
        const color = resolveTeamColor(pl.team, 'accent');
        ctx.save();
        if (pl.hp <= 0) {
          const r = px(1.05);
          ctx.globalAlpha = 0.42;
          ctx.strokeStyle = tokens.bad;
          ctx.lineWidth = px(0.55);
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(cx - r, cy - r);
          ctx.lineTo(cx + r, cy + r);
          ctx.moveTo(cx + r, cy - r);
          ctx.lineTo(cx - r, cy + r);
          ctx.stroke();
        } else {
          const rad = pl.yaw != null ? (-pl.yaw * Math.PI) / 180 : null;
          if (rad != null) {
            const coneLen = px(6.4);
            const coneSpread = 0.34;
            const coneGrad = ctx.createRadialGradient(cx, cy, px(1.2), cx, cy, coneLen);
            coneGrad.addColorStop(0, color);
            coneGrad.addColorStop(1, 'transparent');
            ctx.fillStyle = coneGrad;
            ctx.globalAlpha = 0.34;
            ctx.beginPath();
            ctx.moveTo(cx, cy);
            ctx.arc(cx, cy, coneLen, rad - coneSpread, rad + coneSpread);
            ctx.closePath();
            ctx.fill();
            ctx.globalAlpha = 1;
          }

          // Dark backing ring + HP arc
          const hpFrac = Math.max(0, Math.min(1, pl.hp / 100));
          const hpColor = pl.hp <= 25 ? tokens.bad : pl.hp <= 50 ? tokens.warn : color;
          ctx.fillStyle = tokens.n950;
          ctx.beginPath();
          ctx.arc(cx, cy, px(2.35), 0, Math.PI * 2);
          ctx.fill();

          ctx.strokeStyle = hpColor;
          ctx.lineWidth = px(0.45);
          ctx.beginPath();
          ctx.arc(cx, cy, px(2.2), -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * hpFrac);
          ctx.stroke();

          // Player core dot
          ctx.fillStyle = color;
          ctx.beginPath();
          ctx.arc(cx, cy, px(1.55), 0, Math.PI * 2);
          ctx.fill();

          // Crisp directional nose chevron
          if (rad != null) {
            const tipX = cx + Math.cos(rad) * px(2.8);
            const tipY = cy + Math.sin(rad) * px(2.8);
            ctx.fillStyle = tokens.n50;
            ctx.beginPath();
            ctx.arc(tipX, tipY, px(0.42), 0, Math.PI * 2);
            ctx.fill();
          }

          ctx.font = `700 ${Math.round(px(2.0))}px "JetBrains Mono", ui-monospace, monospace`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'alphabetic';
          ctx.lineJoin = 'round';
          ctx.strokeStyle = tokens.n950;
          ctx.lineWidth = px(0.65);
          const label = pl.name.slice(0, 8);
          ctx.strokeText(label, cx, cy - px(3.0));
          ctx.fillStyle = tokens.n100;
          ctx.fillText(label, cx, cy - px(3.0));
        }
        ctx.restore();
      }
    }

    // 3e. Active killer beacon (static kill-only mode only — 10P mode already renders live players)
    if (!state.hasMovement && state.showActiveKillOverlay && state.kPos) {
      const kx = px(state.kPos.x);
      const ky = px(state.kPos.y);
      const kColor = resolveTeamColor(state.event?.killerTeam, 'accent');
      ctx.save();
      const grad = ctx.createRadialGradient(kx, ky, 0, kx, ky, px(5.6));
      grad.addColorStop(0, kColor);
      grad.addColorStop(1, 'transparent');
      ctx.globalAlpha = 0.45;
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(kx, ky, px(5.6), 0, Math.PI * 2);
      ctx.fill();

      if (!state.reducedMotion) {
        const pulse = (nowMs % 1400) / 1400;
        ctx.globalAlpha = 0.75 * (1 - pulse);
        ctx.strokeStyle = kColor;
        ctx.lineWidth = px(0.4);
        ctx.beginPath();
        ctx.arc(kx, ky, px(2.2 + pulse * 3.0), 0, Math.PI * 2);
        ctx.stroke();
      }

      ctx.globalAlpha = 1;
      ctx.fillStyle = kColor;
      ctx.strokeStyle = tokens.n950;
      ctx.lineWidth = px(0.65);
      ctx.beginPath();
      ctx.arc(kx, ky, px(2.0), 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // 3f. Active victim elimination marker (static kill-only mode only)
    if (!state.hasMovement && state.event && state.showActiveKillOverlay && state.vPos) {
      const vx = px(state.vPos.x);
      const vy = px(state.vPos.y);
      ctx.save();
      const grad = ctx.createRadialGradient(vx, vy, 0, vx, vy, px(5.6));
      grad.addColorStop(0, tokens.bad);
      grad.addColorStop(1, 'transparent');
      ctx.globalAlpha = 0.45;
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(vx, vy, px(5.6), 0, Math.PI * 2);
      ctx.fill();

      ctx.globalAlpha = 0.72;
      ctx.fillStyle = tokens.n950;
      ctx.beginPath();
      ctx.arc(vx, vy, px(2.3), 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.strokeStyle = tokens.bad;
      ctx.lineWidth = px(0.5);
      ctx.stroke();

      const r = px(1.2);
      ctx.lineWidth = px(0.7);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(vx - r, vy - r);
      ctx.lineTo(vx + r, vy + r);
      ctx.moveTo(vx + r, vy - r);
      ctx.lineTo(vx - r, vy + r);
      ctx.stroke();
      ctx.restore();
    }
  }

  // 4. Broadcast HUD: Top-left Rated badge + round/timer
  ctx.save();
  const timeText = state.hasMovement
    ? state.activeElapsed != null
      ? `${state.activeElapsed.toFixed(1)}s`
      : '0.0s'
    : `KILL ${state.safeIndex + 1}/${Math.max(1, state.eventsLength)}`;
  const hudText = `${state.roundNumber != null ? `R${state.roundNumber} · ` : ''}${state.mapDisplayLabel} · ${timeText}`;
  ctx.font = '700 12px "JetBrains Mono", ui-monospace, monospace';
  const hudW = ctx.measureText(hudText).width + 52;
  ctx.fillStyle = tokens.n950;
  ctx.globalAlpha = 0.86;
  ctx.strokeStyle = tokens.n700;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(14, 14, hudW, 30, 8);
  ctx.fill();
  ctx.stroke();
  ctx.globalAlpha = 1;

  // Mini Rated B-Slant [R] mark
  ctx.fillStyle = tokens.accent;
  ctx.beginPath();
  ctx.roundRect(21, 19, 20, 20, 5);
  ctx.fill();
  ctx.save();
  ctx.translate(31, 29);
  ctx.transform(1, 0, -0.24, 1, 0, 0);
  ctx.fillStyle = tokens.onAccent;
  ctx.fillRect(-4.6, -5.6, 8.8, 3.0);
  ctx.fillRect(-4.6, -5.6, 3.0, 11.2);
  ctx.fillRect(1.0, 2.6, 3.0, 3.0);
  ctx.restore();

  ctx.fillStyle = tokens.n50;
  ctx.textBaseline = 'middle';
  ctx.fillText(hudText, 48, 29);
  ctx.restore();

  // 5. Broadcast HUD: Top-right active Killfeed banner (never spoiled before kill tick in movement mode)
  const bannerEvent = state.hasMovement ? state.recentKills[0] : state.event;
  if (bannerEvent) {
    ctx.save();
    const killer = bannerEvent.killer.slice(0, 14);
    const victim = bannerEvent.victim.slice(0, 14);
    const weapon = cleanWeapon(bannerEvent.weapon) || 'KILL';
    const tags = [bannerEvent.headshot ? 'HS' : '', bannerEvent.wallbang ? 'WB' : '', bannerEvent.smoke ? 'SMK' : '']
      .filter(Boolean)
      .join(' ');
    const mid = tags ? `${weapon} · ${tags}` : weapon;

    ctx.font = '700 12px "JetBrains Mono", ui-monospace, monospace';
    const kW = ctx.measureText(killer).width;
    const mW = ctx.measureText(mid).width;
    const vW = ctx.measureText(victim).width;
    const pillW = Math.min(size - 28, kW + mW + vW + 46);
    const pillX = size - 14 - pillW;

    ctx.fillStyle = tokens.n950;
    ctx.globalAlpha = 0.88;
    ctx.strokeStyle = tokens.n700;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(pillX, 14, pillW, 30, 8);
    ctx.fill();
    ctx.stroke();
    ctx.globalAlpha = 1;

    ctx.textBaseline = 'middle';
    ctx.fillStyle = tokens.accent;
    ctx.fillText(killer, pillX + 12, 29);
    ctx.fillStyle = bannerEvent.headshot ? tokens.bad : tokens.n300;
    ctx.fillText(mid, pillX + 12 + kW + 11, 29);
    ctx.fillStyle = tokens.n50;
    ctx.fillText(victim, pillX + 12 + kW + 11 + mW + 11, 29);
    ctx.restore();
  }

  // 6. Broadcast HUD: Subtle bottom footer watermark
  ctx.save();
  ctx.fillStyle = tokens.n950;
  ctx.globalAlpha = 0.78;
  ctx.beginPath();
  ctx.roundRect(14, size - 36, size - 28, 22, 6);
  ctx.fill();
  ctx.globalAlpha = 1;
  ctx.font = '700 11px "JetBrains Mono", ui-monospace, monospace';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = tokens.n300;
  ctx.fillText('RATED · VERIFIED 2D REPLAY', 24, size - 25);
  ctx.textAlign = 'right';
  ctx.fillStyle = tokens.accent;
  ctx.fillText('rated', size - 24, size - 25);
  ctx.restore();
}

export default function Replay2D({
  events,
  frames,
  utility,
  playerNames,
  tickRate,
  mapName,
  matchId,
  roundNumber,
  totalRounds,
  scoreTeam1,
  scoreTeam2,
  winnerLabel,
  winnerGroup,
  clutch,
  onShareFeedback,
}: Attributes & {
  events: RoundEvent[];
  frames?: ReplayFrame[];
  utility?: ReplayUtilityEvent[];
  playerNames?: Record<string, string>;
  tickRate: number;
  mapName?: string | null;
  matchId?: string;
  roundNumber?: number;
  totalRounds?: number;
  scoreTeam1?: number | null;
  scoreTeam2?: number | null;
  winnerLabel?: string | null;
  winnerGroup?: number | null;
  clutch?: RoundClutchHighlight | null;
  onShareFeedback?: (message: string, tone: 'good' | 'warn') => void;
}) {
  const hasMovement = Boolean(frames && frames.length >= 2);
  const safeTickRate = tickRate > 0 ? tickRate : 64;
  const frameStartTick = hasMovement ? frames![0].tick : 0;
  const lastFrameTick = hasMovement ? frames![frames!.length - 1].tick : 0;
  const lastEventTick = useMemo(
    () => events.reduce((max, ev) => (ev.tick != null && ev.tick > max ? ev.tick : max), 0),
    [events],
  );
  const lastUtilityTick = useMemo(
    () => (utility ?? []).reduce((max, u) => (u.tick > max ? u.tick : max), 0),
    [utility],
  );
  // Always extend timeline past the final kill / utility + 1.5s aftermath so the last kill never gets cut off
  const frameEndTick = hasMovement
    ? Math.max(lastFrameTick, lastEventTick, lastUtilityTick) + Math.round(safeTickRate * 1.5)
    : 0;

  const [index, setIndex] = useState(0);
  const [playTick, setPlayTick] = useState(frameStartTick);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState<PlaybackSpeed>('1');
  const [showTrail, setShowTrail] = useState(true);
  const [copiedLink, setCopiedLink] = useState(false);
  const [exportState, setExportState] = useState<'idle' | 'exporting' | 'done'>('idle');
  const [recording, setRecording] = useState(false);
  const [recSeconds, setRecSeconds] = useState(0);
  const [clipSaved, setClipSaved] = useState(false);
  const reducedMotion = useReducedMotion();
  const svgId = useId().replace(/:/g, '');
  const canRecordClip = useMemo(() => isCanvasClipRecordingSupported(), []);

  const recordCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const radarImageRef = useRef<HTMLImageElement | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const discardOnStopRef = useRef(false);
  const recordingRef = useRef(false);
  const autoStopTimerRef = useRef<number | null>(null);
  const recIntervalRef = useRef<number | null>(null);
  const recRafRef = useRef<number>(0);
  const pendingBlobUrlsRef = useRef<Set<string>>(new Set());
  const liveRadarStateRef = useRef<LiveRadarCanvasState | null>(null);

  // In continuous movement mode, derive active kill index from current playTick
  const derivedKillIndex = useMemo(() => {
    if (!hasMovement || events.length === 0) return Math.min(index, Math.max(0, events.length - 1));
    let last = -1;
    for (let i = 0; i < events.length; i++) {
      if (events[i].tick != null && events[i].tick! <= playTick) last = i;
    }
    return last >= 0 ? last : 0;
  }, [hasMovement, events, index, playTick]);

  const safeIndex = hasMovement ? derivedKillIndex : Math.min(index, Math.max(0, events.length - 1));
  const event = events[safeIndex];
  const firstTick = hasMovement ? frameStartTick : events[0]?.tick;

  const mapKey = useMemo(() => normalizeMapKey(mapName), [mapName]);
  const config = mapKey ? MAP_CONFIGS[mapKey] : undefined;
  const radarImg = mapKey ? getMapImage(mapKey) : undefined;

  // Interpolated 10-player positions at current playTick (60fps smooth)
  const interpolatedPlayers = useMemo(() => {
    if (!hasMovement || !frames || !config) return [];
    let lo = 0;
    let hi = frames.length - 1;
    while (lo < hi - 1) {
      const mid = (lo + hi) >> 1;
      if (frames[mid].tick <= playTick) lo = mid;
      else hi = mid;
    }
    const fA = frames[lo];
    const fB = frames[Math.min(frames.length - 1, lo + 1)];
    const span = Math.max(1, fB.tick - fA.tick);
    const alpha = Math.max(0, Math.min(1, (playTick - fA.tick) / span));
    const mapB = new Map(fB.p.map((p) => [p.s, p]));

    // Sync exact kill ticks so the victim flips to dead (×) immediately on the kill tick,
    // including the final kill of the round after the last 2Hz position sample.
    const deadByKillTick = new Set<string>();
    for (const ev of events) {
      if (ev.tick != null && ev.tick <= playTick && ev.victim) {
        deadByKillTick.add(ev.victim.trim().toLowerCase());
      }
    }

    return fA.p
      .map((pA) => {
        const pB = mapB.get(pA.s);
        const wx = pB ? pA.x + (pB.x - pA.x) * alpha : pA.x;
        const wy = pB ? pA.y + (pB.y - pA.y) * alpha : pA.y;
        const pos = radarPoint(wx, wy, config);
        if (!pos) return null;
        const yaw =
          pA.yaw != null && pB?.yaw != null
            ? lerpAngle(pA.yaw, pB.yaw, alpha)
            : (pA.yaw ?? pB?.yaw);
        const name = playerNames?.[pA.s] || pA.s.slice(-4);
        const rawHp = alpha > 0.5 && pB ? pB.hp : pA.hp;
        const hp = deadByKillTick.has(name.trim().toLowerCase()) ? 0 : rawHp;
        return {
          steamId: pA.s,
          name,
          x: pos.x,
          y: pos.y,
          yaw,
          hp,
          team: pA.t,
        };
      })
      .filter((p): p is NonNullable<typeof p> => p !== null);
  }, [hasMovement, frames, config, playTick, playerNames, events]);

  // Fading 3-second movement trails behind each living player
  const playerTrails = useMemo(() => {
    if (!hasMovement || !showTrail || !frames || !config) return [];
    const trailTicks = safeTickRate * 3.0;
    const minTick = playTick - trailTicks;
    const trailsByPlayer = new Map<string, { team: number; points: Array<{ x: number; y: number }> }>();

    for (let i = 0; i < frames.length; i++) {
      const f = frames[i];
      if (f.tick < minTick) continue;
      if (f.tick > playTick) break;
      for (const p of f.p) {
        if (p.hp <= 0) continue;
        const pos = radarPoint(p.x, p.y, config);
        if (!pos) continue;
        let entry = trailsByPlayer.get(p.s);
        if (!entry) {
          entry = { team: p.t, points: [] };
          trailsByPlayer.set(p.s, entry);
        }
        entry.points.push({ x: pos.x, y: pos.y });
      }
    }

    // Append current smoothly interpolated position so the trail connects seamlessly to the player dot
    for (const pl of interpolatedPlayers) {
      if (pl.hp <= 0) {
        trailsByPlayer.delete(pl.steamId);
        continue;
      }
      const entry = trailsByPlayer.get(pl.steamId);
      if (entry) {
        entry.points.push({ x: pl.x, y: pl.y });
      }
    }

    return Array.from(trailsByPlayer.entries())
      .filter(([, v]) => v.points.length >= 2)
      .map(([steamId, v]) => ({ steamId, team: v.team, points: v.points }));
  }, [hasMovement, showTrail, frames, config, playTick, safeTickRate, interpolatedPlayers]);

  const aliveCounts = useMemo(() => {
    let ct = 0;
    let t = 0;
    for (const pl of interpolatedPlayers) {
      if (pl.hp > 0) {
        if (pl.team === 3) ct += 1;
        else if (pl.team === 2) t += 1;
      }
    }
    return { ct, t };
  }, [interpolatedPlayers]);

  const recentKills = useMemo(() => {
    if (!hasMovement) return event ? [event] : [];
    const happened: RoundEvent[] = [];
    for (const ev of events) {
      if (ev.tick != null && ev.tick <= playTick) {
        happened.push(ev);
      }
    }
    return happened.slice(-3).reverse();
  }, [hasMovement, events, event, playTick]);

  const activeUtility = useMemo(() => {
    if (!hasMovement || !utility || !config) return [];
    const durations: Record<ReplayUtilityEvent['type'], number> = {
      smoke: safeTickRate * 18,
      molotov: safeTickRate * 7,
      flash: safeTickRate * 1.4,
      he: safeTickRate * 1.4,
      plant: safeTickRate * 40,
      defuse: safeTickRate * 6,
      explode: safeTickRate * 5,
    };
    const defuseOrExplode = utility.find((u) => u.type === 'defuse' || u.type === 'explode');
    return utility
      .filter((u) => {
        if (playTick < u.tick) return false;
        if (u.type === 'plant' && defuseOrExplode && playTick >= defuseOrExplode.tick) return false;
        return playTick <= u.tick + durations[u.type];
      })
      .map((u) => {
        const pos = radarPoint(u.x, u.y, config);
        if (!pos) return null;
        const dur = durations[u.type];
        const elapsedTicks = Math.max(0, playTick - u.tick);
        const progress = Math.max(0, Math.min(1, elapsedTicks / dur));
        const remainingSec = Math.max(0, (dur - elapsedTicks) / safeTickRate);
        return { ...u, rx: pos.x, ry: pos.y, progress, remainingSec };
      })
      .filter((u): u is NonNullable<typeof u> => u !== null);
  }, [hasMovement, utility, config, playTick, safeTickRate]);

  const timelineMarkers = useMemo(() => {
    if (!hasMovement || frameEndTick <= frameStartTick) return [];
    const span = frameEndTick - frameStartTick;
    const markers: Array<{ pct: number; kind: 'kill' | 'plant'; tick: number; title: string }> = [];
    for (const ev of events) {
      if (ev.tick == null) continue;
      const pct = Math.max(0, Math.min(100, ((ev.tick - frameStartTick) / span) * 100));
      markers.push({ pct, kind: 'kill', tick: ev.tick, title: `${ev.killer} → ${ev.victim}` });
    }
    if (utility) {
      for (const u of utility) {
        if (u.type !== 'plant') continue;
        const pct = Math.max(0, Math.min(100, ((u.tick - frameStartTick) / span) * 100));
        markers.push({ pct, kind: 'plant', tick: u.tick, title: 'C4 Planted' });
      }
    }
    return markers;
  }, [hasMovement, frameStartTick, frameEndTick, events, utility]);

  const plottedEvents = useMemo(() => {
    return events.map((ev) => {
      const killerPos =
        config && ev.killerX != null && ev.killerY != null
          ? radarPoint(ev.killerX, ev.killerY, config)
          : null;
      const victimPos =
        config && ev.victimX != null && ev.victimY != null
          ? radarPoint(ev.victimX, ev.victimY, config)
          : null;
      return { ev, killerPos, victimPos };
    });
  }, [events, config]);

  // Crisp 1.25s fading gunfight tracer + impact ring for live 10P movement mode
  const activeKillFlashes = useMemo(() => {
    if (!hasMovement) return [];
    const flashTicks = safeTickRate * 1.25;
    return plottedEvents
      .filter(({ ev }) => ev.tick != null && playTick >= ev.tick && playTick - ev.tick <= flashTicks)
      .map(({ ev, killerPos, victimPos }) => {
        const progress = Math.max(0, Math.min(1, (playTick - ev.tick!) / flashTicks));
        return { ev, killerPos, victimPos, progress };
      });
  }, [hasMovement, plottedEvents, playTick, safeTickRate]);

  const hasAnyCoords = hasMovement || plottedEvents.some((p) => p.killerPos || p.victimPos);

  const elapsed = (tick?: number) =>
    tick != null && firstTick != null && safeTickRate > 0
      ? Math.max(0, (tick - firstTick) / safeTickRate)
      : null;

  const stopRecording = useCallback((discard = false) => {
    if (autoStopTimerRef.current != null) {
      window.clearTimeout(autoStopTimerRef.current);
      autoStopTimerRef.current = null;
    }
    if (recIntervalRef.current != null) {
      window.clearInterval(recIntervalRef.current);
      recIntervalRef.current = null;
    }
    if (recRafRef.current) {
      window.cancelAnimationFrame(recRafRef.current);
      recRafRef.current = 0;
    }
    discardOnStopRef.current = discard;
    recordingRef.current = false;
    setRecording(false);

    const recorder = recorderRef.current;
    if (recorder && recorder.state !== 'inactive') {
      try {
        recorder.stop();
      } catch {
        // Ignore already-stopped recorder errors
      }
    } else if (streamRef.current) {
      streamRef.current.getTracks().forEach((tr) => tr.stop());
      streamRef.current = null;
    }
  }, []);

  // Preload radar image for live WebM canvas capture
  useEffect(() => {
    let active = true;
    loadCanvasImage(radarImg).then((img) => {
      if (active) radarImageRef.current = img;
    });
    return () => {
      active = false;
    };
  }, [radarImg]);

  // Reset playback and discard any active recording when switching rounds
  useEffect(() => {
    stopRecording(true);
    setPlaying(false);
    setIndex(0);
    setPlayTick(frameStartTick);
  }, [roundNumber, frameStartTick, events, stopRecording]);

  // Ensure full cleanup on unmount (stop recorder, stop tracks, revoke pending object URLs)
  useEffect(() => {
    const urls = pendingBlobUrlsRef.current;
    return () => {
      stopRecording(true);
      urls.forEach((url) => URL.revokeObjectURL(url));
      urls.clear();
    };
  }, [stopRecording]);

  // 60fps requestAnimationFrame loop when continuous movement frames exist
  useEffect(() => {
    if (!playing || !hasMovement) return;
    let rafId = 0;
    let lastTs = performance.now();
    const mult = Number(speed) || 1;

    const stepFrame = (now: number) => {
      const dtSec = Math.min(0.1, (now - lastTs) / 1000);
      lastTs = now;
      setPlayTick((prev) => {
        const next = prev + dtSec * safeTickRate * mult;
        if (next >= frameEndTick) {
          setPlaying(false);
          if (recordingRef.current && autoStopTimerRef.current == null) {
            autoStopTimerRef.current = window.setTimeout(() => stopRecording(false), 450);
          }
          return frameEndTick;
        }
        return next;
      });
      rafId = window.requestAnimationFrame(stepFrame);
    };

    rafId = window.requestAnimationFrame(stepFrame);
    return () => window.cancelAnimationFrame(rafId);
  }, [playing, hasMovement, speed, safeTickRate, frameEndTick, stopRecording]);

  // Fallback kill-by-kill playback for older demos without frames
  useEffect(() => {
    if (!playing || hasMovement || safeIndex >= events.length - 1) return;
    const current = events[safeIndex]?.tick;
    const next = events[safeIndex + 1]?.tick;
    const mult = Number(speed) || 1;
    const rawDelay =
      current != null && next != null && safeTickRate > 0
        ? Math.min(2600, Math.max(450, ((next - current) / safeTickRate) * 1000))
        : 1000;
    const delay = Math.max(220, Math.round(rawDelay / mult));
    const timer = window.setTimeout(() => {
      setIndex((i) => {
        const nextIdx = Math.min(events.length - 1, i + 1);
        if (nextIdx >= events.length - 1) {
          setPlaying(false);
          if (recordingRef.current && autoStopTimerRef.current == null) {
            autoStopTimerRef.current = window.setTimeout(() => stopRecording(false), 600);
          }
        }
        return nextIdx;
      });
    }, delay);
    return () => window.clearTimeout(timer);
  }, [events, hasMovement, safeIndex, playing, safeTickRate, speed, stopRecording]);

  function select(next: number) {
    setPlaying(false);
    const clamped = Math.max(0, Math.min(events.length - 1, next));
    setIndex(clamped);
    if (hasMovement) {
      const evTick = events[clamped]?.tick;
      if (evTick != null) {
        setPlayTick(Math.max(frameStartTick, Math.min(frameEndTick, evTick)));
      } else {
        setPlayTick(frameStartTick);
      }
    }
  }

  const roundHighlight = useMemo<RoundHighlightSummary | null>(() => {
    const counts = new Map<string, { kills: number; hs: number }>();
    events.forEach((ev) => {
      const entry = counts.get(ev.killer) || { kills: 0, hs: 0 };
      entry.kills += 1;
      if (ev.headshot) entry.hs += 1;
      counts.set(ev.killer, entry);
    });

    if (clutch?.won && clutch.playerName) {
      const stats = counts.get(clutch.playerName);
      const detailParts: string[] = [];
      if (stats && stats.kills > 0) {
        detailParts.push(`${stats.kills} ${stats.kills === 1 ? 'KILL' : 'KILLS'}`);
        if (stats.hs > 0) detailParts.push(`${stats.hs} HS`);
      } else {
        detailParts.push('CLUTCH WON');
      }
      return {
        badge: `${clutch.situation} CLUTCH`,
        player: clutch.playerName,
        detail: detailParts.join(' · '),
        isClutch: true,
      };
    }

    let topPlayer = '';
    let topKills = 0;
    let topHs = 0;
    counts.forEach((stat, name) => {
      if (stat.kills > topKills || (stat.kills === topKills && stat.hs > topHs)) {
        topPlayer = name;
        topKills = stat.kills;
        topHs = stat.hs;
      }
    });

    if (!topPlayer || topKills === 0) return null;
    const badge =
      topKills >= 5
        ? 'ACE (5K)'
        : topKills === 4
          ? '4K MULTI-KILL'
          : topKills === 3
            ? '3K MULTI-KILL'
            : 'ROUND HIGHLIGHT';
    const detail = topHs > 0 ? `${topKills}K · ${topHs} HS` : `${topKills} ${topKills === 1 ? 'KILL' : 'KILLS'}`;
    return { badge, player: topPlayer, detail, isClutch: false };
  }, [events, clutch]);

  const mapDisplayLabel = (mapKey || mapName || 'CS2')
    .replace(/^de_/, '')
    .replace(/^cs_/, '')
    .toUpperCase();

  async function handleCopyRoundLink() {
    if (!matchId || roundNumber == null) return;
    const url = `${window.location.origin}/match/${encodeURIComponent(matchId)}?round=${roundNumber}`;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(url);
      } else {
        const input = document.createElement('input');
        input.value = url;
        document.body.appendChild(input);
        input.select();
        document.execCommand('copy');
        input.remove();
      }
      setCopiedLink(true);
      onShareFeedback?.(`Round ${roundNumber} link copied!`, 'good');
      window.setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      onShareFeedback?.('Could not copy round link.', 'warn');
    }
  }

  async function handleExportRoundCard() {
    if (roundNumber == null || exportState === 'exporting') return;
    setExportState('exporting');
    try {
      await exportRoundCardPng({
        matchId,
        roundNumber,
        totalRounds,
        mapLabel: mapDisplayLabel,
        scoreTeam1,
        scoreTeam2,
        winnerLabel,
        winnerGroup,
        highlight: roundHighlight,
        events,
        plottedEvents,
        radarImg,
        firstTick,
        tickRate: safeTickRate,
      });
      setExportState('done');
      onShareFeedback?.(`Downloaded rated-round-${roundNumber}.png`, 'good');
      window.setTimeout(() => setExportState('idle'), 2000);
    } catch {
      setExportState('idle');
      onShareFeedback?.('Could not export Round Card PNG.', 'warn');
    }
  }

  function togglePlayback() {
    if (!hasMovement && events.length < 2) return;
    if (playing) {
      setPlaying(false);
      return;
    }
    if (hasMovement) {
      if (playTick >= frameEndTick - 2) setPlayTick(frameStartTick);
    } else if (safeIndex >= events.length - 1) {
      setIndex(0);
    }
    setPlaying(true);
  }

  function handleToggleRecordClip() {
    if (recording) {
      stopRecording(false);
      return;
    }
    if (!canRecordClip || !radarImg || !config) return;
    const canvas = recordCanvasRef.current;
    if (!canvas) {
      onShareFeedback?.('2D radar canvas is unavailable.', 'warn');
      return;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      onShareFeedback?.('Could not initialize 2D recorder canvas.', 'warn');
      return;
    }

    const tokens = resolveRgTokens();
    const initialState = liveRadarStateRef.current;
    if (initialState) {
      drawLiveRadarFrame(ctx, canvas.width, initialState, tokens, performance.now());
    }

    const captureFn = (canvas as HTMLCanvasElement & { captureStream?: (fps?: number) => MediaStream }).captureStream;
    if (typeof captureFn !== 'function') {
      onShareFeedback?.('WebM clip recording is not supported in this browser.', 'warn');
      return;
    }

    try {
      const stream = captureFn.call(canvas, 30);
      const mimeType = getPreferredWebmMimeType() ?? '';
      let recorder: MediaRecorder;
      try {
        recorder = mimeType
          ? new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 3_500_000 })
          : new MediaRecorder(stream, { videoBitsPerSecond: 3_500_000 });
      } catch {
        recorder = new MediaRecorder(stream);
      }

      const clipRound = roundNumber ?? 1;
      chunksRef.current = [];
      discardOnStopRef.current = false;
      streamRef.current = stream;
      recorderRef.current = recorder;

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          chunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = () => {
        if (streamRef.current) {
          streamRef.current.getTracks().forEach((tr) => tr.stop());
          streamRef.current = null;
        }
        recorderRef.current = null;
        const shouldSave = !discardOnStopRef.current && chunksRef.current.length > 0;
        const recordedChunks = chunksRef.current;
        chunksRef.current = [];

        if (shouldSave) {
          const blob = new Blob(recordedChunks, { type: mimeType || 'video/webm' });
          const url = URL.createObjectURL(blob);
          pendingBlobUrlsRef.current.add(url);
          const link = document.createElement('a');
          link.href = url;
          link.download = `rated-r${clipRound}-clip.webm`;
          document.body.appendChild(link);
          link.click();
          link.remove();
          window.setTimeout(() => {
            URL.revokeObjectURL(url);
            pendingBlobUrlsRef.current.delete(url);
          }, 5000);
          setClipSaved(true);
          onShareFeedback?.(`Downloaded rated-r${clipRound}-clip.webm`, 'good');
          window.setTimeout(() => setClipSaved(false), 2200);
        }
      };

      recorder.onerror = () => {
        stopRecording(true);
        onShareFeedback?.('Could not record WebM tactical clip.', 'warn');
      };

      recorder.start(250);
      recordingRef.current = true;
      setRecording(true);
      setRecSeconds(0);

      const startedAt = Date.now();
      recIntervalRef.current = window.setInterval(() => {
        setRecSeconds(Math.floor((Date.now() - startedAt) / 1000));
      }, 250);

      let lastDrawTs = 0;
      const drawLoop = (now: number) => {
        if (!recordingRef.current) return;
        if (now - lastDrawTs >= 32) {
          lastDrawTs = now;
          const currentState = liveRadarStateRef.current;
          if (currentState) {
            drawLiveRadarFrame(ctx, canvas.width, currentState, tokens, now);
          }
        }
        recRafRef.current = window.requestAnimationFrame(drawLoop);
      };
      recRafRef.current = window.requestAnimationFrame(drawLoop);

      // Auto-start playback if paused
      if (!playing) {
        if (hasMovement) {
          if (playTick >= frameEndTick - 2) setPlayTick(frameStartTick);
          setPlaying(true);
        } else if (events.length >= 2) {
          if (safeIndex >= events.length - 1) setIndex(0);
          setPlaying(true);
        }
      }
    } catch {
      stopRecording(true);
      onShareFeedback?.('Could not start WebM clip recording.', 'warn');
    }
  }

  function handleReplayKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    const target = e.target as HTMLElement | null;
    const tag = target?.tagName?.toLowerCase() ?? '';
    const role = target?.getAttribute('role') ?? '';
    const isTextField = tag === 'textarea' || tag === 'select' || (tag === 'input' && (target as HTMLInputElement).type !== 'range');
    if (isTextField || target?.isContentEditable) return;

    if (e.code === 'Space' || e.key === ' ') {
      if (tag === 'button' || tag === 'a' || role === 'switch' || role === 'radio') return;
      e.preventDefault();
      togglePlayback();
      return;
    }

    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      if (tag === 'input' || role === 'radiogroup' || role === 'radio') return;
      e.preventDefault();
      const dir = e.key === 'ArrowRight' ? 1 : -1;
      if (hasMovement) {
        setPlaying(false);
        const stepSec = e.shiftKey ? 0.5 : 2;
        setPlayTick((prev) =>
          Math.max(frameStartTick, Math.min(frameEndTick, prev + dir * safeTickRate * stepSec)),
        );
      } else {
        select(safeIndex + dir);
      }
      return;
    }

    if (e.key === '[' || e.key === ']') {
      e.preventDefault();
      const idx = PLAYBACK_SPEEDS.indexOf(speed);
      const nextIdx = Math.max(0, Math.min(PLAYBACK_SPEEDS.length - 1, idx + (e.key === ']' ? 1 : -1)));
      setSpeed(PLAYBACK_SPEEDS[nextIdx]);
    }
  }

  const activePlotted = event ? plottedEvents[safeIndex] : undefined;
  const activeElapsed = hasMovement ? elapsed(playTick) : elapsed(event?.tick);
  const totalDurationSec = hasMovement
    ? Math.max(0, (frameEndTick - frameStartTick) / safeTickRate)
    : null;
  const killerColor = teamColor(event?.killerTeam, 'accent');
  const activeHasCoords = hasMovement || Boolean(activePlotted?.killerPos || activePlotted?.victimPos);
  const showActiveKillOverlay = Boolean(
    event &&
      (!hasMovement ||
        (event.tick != null && playTick >= event.tick && playTick - event.tick <= safeTickRate * 2.2)),
  );
  const plantedC4 = useMemo(
    () => activeUtility.find((u) => u.type === 'plant') ?? null,
    [activeUtility],
  );

  // Avoid overlapping killer and victim labels when both markers are close together.
  const kPos = activePlotted?.killerPos ?? null;
  const vPos = activePlotted?.victimPos ?? null;
  const closeVertical =
    kPos != null && vPos != null && Math.abs(kPos.y - vPos.y) < 11 && Math.abs(kPos.x - vPos.x) < 26;
  const killerLabelBelow =
    kPos != null ? (kPos.y < 18 || (closeVertical && vPos != null && kPos.y > vPos.y)) : false;
  const victimLabelBelow =
    vPos != null ? (vPos.y < 18 || (closeVertical && kPos != null && vPos.y >= kPos.y)) : false;

  liveRadarStateRef.current = {
    radarImage: radarImageRef.current,
    hasAnyCoords,
    hasMovement,
    showTrail,
    safeIndex,
    eventsLength: events.length,
    event,
    plottedEvents,
    interpolatedPlayers,
    playerTrails,
    activeUtility,
    activeKillFlashes,
    recentKills,
    aliveCounts,
    kPos,
    vPos,
    showActiveKillOverlay,
    activeElapsed,
    totalDurationSec,
    roundNumber,
    mapDisplayLabel,
    reducedMotion: Boolean(reducedMotion),
  };

  const canRecordThisRound = canRecordClip && Boolean(radarImg && config) && (hasMovement || events.length > 0);
  const recordDisabledReason = !canRecordClip
    ? 'WebM clip recording is not supported in this browser'
    : !radarImg || !config
      ? '2D radar unavailable for this map'
      : 'No replay events available to record';

  const shareBar = roundNumber != null ? (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--rg-border)] bg-[var(--rg-surface)] px-4 py-2.5">
      <div className="flex flex-wrap items-center gap-2.5 font-mono text-xs">
        <span className="font-bold uppercase tracking-wider text-[var(--rg-text)] tabular-nums">
          Round {roundNumber}
          {totalRounds ? <span className="text-[var(--rg-text-3)]"> / {totalRounds}</span> : null}
        </span>
        {roundHighlight && (
          <span
            className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-[11px] font-bold uppercase tracking-wider ${
              roundHighlight.isClutch
                ? 'border-[var(--rg-tier-gold)]/45 bg-[var(--rg-warn-soft)] text-[var(--rg-tier-gold)]'
                : 'border-[var(--rg-accent)]/40 bg-[var(--rg-accent)]/10 text-[var(--rg-accent)]'
            }`}
          >
            <span>{roundHighlight.badge}</span>
            <span className="text-[var(--rg-text)]">{roundHighlight.player}</span>
          </span>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {matchId && (
          <button
            type="button"
            onClick={() => void handleCopyRoundLink()}
            className="inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-[var(--rg-border)] bg-[var(--rg-n-950)]/75 px-3 font-mono text-xs font-semibold text-[var(--rg-text)] transition-[border-color,color,transform] duration-150 ease-out hover:border-[var(--rg-accent)] hover:text-[var(--rg-accent)] active:scale-[0.97]"
          >
            {copiedLink ? (
              <Check size={14} className="text-[var(--rg-good)]" aria-hidden="true" />
            ) : (
              <Link2 size={14} aria-hidden="true" />
            )}
            <span>{copiedLink ? 'Copied!' : 'Copy Round Link'}</span>
          </button>
        )}
        <button
          type="button"
          disabled={!canRecordThisRound && !recording}
          title={!canRecordThisRound && !recording ? recordDisabledReason : undefined}
          onClick={handleToggleRecordClip}
          className={`inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-lg border px-3 font-mono text-xs font-semibold transition-[border-color,background-color,color,transform] duration-150 ease-out active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-45 ${
            recording
              ? 'border-[var(--rg-bad)] bg-[var(--rg-bad-soft)] text-[var(--rg-bad)] hover:border-[var(--rg-bad)]'
              : 'border-[var(--rg-border)] bg-[var(--rg-n-950)]/75 text-[var(--rg-text)] hover:border-[var(--rg-accent)] hover:text-[var(--rg-accent)]'
          }`}
        >
          {recording ? (
            <>
              <span
                className={`size-2 shrink-0 rounded-full bg-[var(--rg-bad)] ${reducedMotion ? '' : 'animate-pulse'}`}
                aria-hidden="true"
              />
              <Square size={12} className="fill-current" aria-hidden="true" />
              <span>Stop &amp; Save WebM</span>
              <span className="rounded bg-[var(--rg-n-950)]/80 px-1.5 py-0.5 text-[11px] font-bold tabular-nums text-[var(--rg-bad)]">
                REC {formatRecTime(recSeconds)}
              </span>
            </>
          ) : clipSaved ? (
            <>
              <Check size={14} className="text-[var(--rg-good)]" aria-hidden="true" />
              <span>Clip Saved!</span>
            </>
          ) : (
            <>
              <Video size={14} aria-hidden="true" />
              <span>Record Clip</span>
            </>
          )}
        </button>
        <button
          type="button"
          disabled={exportState === 'exporting'}
          onClick={() => void handleExportRoundCard()}
          className="inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-lg bg-[var(--rg-accent)] px-3.5 font-mono text-xs font-bold text-[var(--rg-on-accent)] transition-[opacity,transform] duration-150 ease-out hover:opacity-90 active:scale-[0.97] disabled:opacity-55"
        >
          {exportState === 'done' ? (
            <Check size={14} aria-hidden="true" />
          ) : (
            <Download size={14} aria-hidden="true" />
          )}
          <span>
            {exportState === 'exporting'
              ? 'Exporting…'
              : exportState === 'done'
                ? 'Downloaded!'
                : 'Export Round Card'}
          </span>
        </button>
      </div>
    </div>
  ) : null;

  if (!event && !hasMovement) {
    return (
      <div className="space-y-4">
        {shareBar}
        <p className="rounded-xl border border-white/10 bg-[var(--rg-surface)] p-6 text-sm text-[var(--rg-text-2)]">
          No eliminations recorded for this round.
        </p>
      </div>
    );
  }

  return (
    <div
      tabIndex={0}
      onKeyDown={handleReplayKeyDown}
      aria-label="2D Round Replay Panel"
      className="space-y-4 rounded-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--rg-accent)]/60"
    >
      <canvas
        ref={recordCanvasRef}
        width={720}
        height={720}
        className="hidden"
        aria-hidden="true"
      />
      {shareBar}
      <div className="grid gap-4 lg:grid-cols-12">
      {/* LEFT (7 cols): LIVE 2D RADAR VIEWPORT + PLAYBACK CONTROLS */}
      <section
        aria-label="2D Tactical Round Replay"
        className="flex min-w-0 flex-col overflow-hidden rounded-xl border border-white/10 bg-[var(--rg-surface)] lg:col-span-7"
      >
        {/* Top HUD bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 bg-[var(--rg-n-950)]/75 px-4 py-2.5">
          <div className="flex items-center gap-2 font-mono text-[11px] font-bold uppercase tracking-wider text-white">
            <Crosshair size={13} className="text-[var(--rg-accent)]" aria-hidden="true" />
            <span>{mapKey ? mapKey.replace(/^de_/, '') : '2D Radar'}</span>
            <span className="text-white/25">·</span>
            {hasMovement ? (
              <span className="inline-flex items-center gap-1.5 tabular-nums text-[var(--rg-accent)]">
                <span className="size-1.5 rounded-full bg-[var(--rg-accent)]" aria-hidden="true" />
                <span>10P Live</span>
                {activeElapsed !== null && totalDurationSec !== null && (
                  <span className="text-[var(--rg-text-3)]">
                    · {activeElapsed.toFixed(1)}s / {totalDurationSec.toFixed(0)}s
                  </span>
                )}
              </span>
            ) : (
              <>
                <span className="tabular-nums text-[var(--rg-accent)]">
                  Kill {safeIndex + 1}/{events.length}
                </span>
                {activeElapsed !== null && (
                  <>
                    <span className="text-white/25">·</span>
                    <span className="tabular-nums text-[var(--rg-text-3)]">+{activeElapsed.toFixed(1)}s</span>
                  </>
                )}
              </>
            )}
          </div>

          <div className="flex items-center gap-2.5">
            <Switch
              label="Trail"
              size="sm"
              labelPosition="start"
              value={showTrail}
              onChange={setShowTrail}
            />
            <SegmentedControl
              label="Playback speed"
              size="sm"
              value={speed}
              onChange={(v) => setSpeed(v as PlaybackSpeed)}
            >
              <SegmentedControlItem value="0.5" label="0.5×" />
              <SegmentedControlItem value="1" label="1×" />
              <SegmentedControlItem value="2" label="2×" />
            </SegmentedControl>
          </div>
        </div>

        {/* Radar Canvas */}
        <div className="relative mx-auto w-full max-w-[540px] bg-[var(--rg-n-950)]">
          {radarImg && config ? (
            <div className="relative aspect-square w-full overflow-hidden">
              <img
                src={radarImg}
                alt={`${mapKey} tactical radar`}
                draggable={false}
                className={`h-full w-full object-contain select-none transition-opacity duration-200 ${
                  hasAnyCoords ? 'opacity-90' : 'opacity-35'
                }`}
              />

              {/* Tactical vector & marker overlay (0..100% aligned 1:1 with 1024x1024 radar) */}
              {hasAnyCoords && (
                <svg
                  viewBox="0 0 100 100"
                  className="pointer-events-none absolute inset-0 h-full w-full"
                  aria-label={`Round replay duel ${safeIndex + 1}`}
                >
                  <defs>
                    <radialGradient id={`${svgId}-kill-glow`}>
                      <stop offset="0%" stopColor={killerColor} stopOpacity="0.55" />
                      <stop offset="100%" stopColor={killerColor} stopOpacity="0" />
                    </radialGradient>
                    <radialGradient id={`${svgId}-death-glow`}>
                      <stop offset="0%" stopColor="var(--rg-bad)" stopOpacity="0.55" />
                      <stop offset="100%" stopColor="var(--rg-bad)" stopOpacity="0" />
                    </radialGradient>
                    <radialGradient id={`${svgId}-smoke-cloud`}>
                      <stop offset="0%" stopColor="var(--rg-n-100)" stopOpacity="0.55" />
                      <stop offset="65%" stopColor="var(--rg-n-300)" stopOpacity="0.32" />
                      <stop offset="100%" stopColor="var(--rg-n-400)" stopOpacity="0" />
                    </radialGradient>
                    <radialGradient id={`${svgId}-molly-fire`}>
                      <stop offset="0%" stopColor="var(--rg-warn)" stopOpacity="0.65" />
                      <stop offset="55%" stopColor="var(--rg-bad)" stopOpacity="0.38" />
                      <stop offset="100%" stopColor="var(--rg-bad)" stopOpacity="0" />
                    </radialGradient>
                  </defs>

                  {/* Previous kills trail (kill-only mode) */}
                  {showTrail &&
                    !hasMovement &&
                    plottedEvents.slice(0, safeIndex).map(({ ev: prevEv, killerPos, victimPos }, i) => (
                      <g key={`trail-${i}`} opacity={0.42}>
                        {killerPos && victimPos && (
                          <line
                            x1={killerPos.x}
                            y1={killerPos.y}
                            x2={victimPos.x}
                            y2={victimPos.y}
                            stroke="var(--rg-n-400)"
                            strokeWidth="0.38"
                            strokeDasharray="1.1 1.1"
                          />
                        )}
                        {killerPos && (
                          <circle
                            cx={killerPos.x}
                            cy={killerPos.y}
                            r="1.05"
                            fill={teamColor(prevEv.killerTeam, 'accent')}
                            stroke="var(--rg-n-950)"
                            strokeWidth="0.35"
                          />
                        )}
                        {victimPos && (
                          <g stroke="var(--rg-bad)" strokeWidth="0.5" strokeLinecap="round">
                            <line
                              x1={victimPos.x - 1.05}
                              y1={victimPos.y - 1.05}
                              x2={victimPos.x + 1.05}
                              y2={victimPos.y + 1.05}
                            />
                            <line
                              x1={victimPos.x + 1.05}
                              y1={victimPos.y - 1.05}
                              x2={victimPos.x - 1.05}
                              y2={victimPos.y + 1.05}
                            />
                          </g>
                        )}
                      </g>
                    ))}

                  {/* Smooth fading movement trails behind each living player (movement mode) */}
                  {hasMovement &&
                    showTrail &&
                    playerTrails.map((trail) => {
                      const tColor = teamColor(trail.team, 'accent');
                      const segCount = trail.points.length - 1;
                      return (
                        <g key={`ptrail-${trail.steamId}`} strokeLinecap="round" strokeLinejoin="round">
                          {trail.points.slice(0, -1).map((pt, si) => {
                            const nextPt = trail.points[si + 1];
                            const frac = (si + 1) / segCount;
                            return (
                              <line
                                key={si}
                                x1={pt.x}
                                y1={pt.y}
                                x2={nextPt.x}
                                y2={nextPt.y}
                                stroke={tColor}
                                strokeOpacity={0.08 + frac * 0.36}
                                strokeWidth={0.32 + frac * 0.45}
                              />
                            );
                          })}
                        </g>
                      );
                    })}

                  {/* Active duel sightline (static kill-only mode only) */}
                  {!hasMovement && showActiveKillOverlay && kPos && vPos && (
                    <g>
                      <line
                        x1={kPos.x}
                        y1={kPos.y}
                        x2={vPos.x}
                        y2={vPos.y}
                        stroke="var(--rg-n-950)"
                        strokeWidth="1.35"
                        strokeOpacity="0.6"
                        strokeLinecap="round"
                      />
                      <line
                        x1={kPos.x}
                        y1={kPos.y}
                        x2={vPos.x}
                        y2={vPos.y}
                        stroke={event?.headshot ? 'var(--rg-bad)' : 'var(--rg-accent)'}
                        strokeWidth="0.7"
                        strokeDasharray="1.8 1.1"
                        strokeLinecap="round"
                      >
                        {!reducedMotion && (
                          <animate
                            attributeName="stroke-dashoffset"
                            from="6"
                            to="0"
                            dur="0.75s"
                            repeatCount="indefinite"
                          />
                        )}
                      </line>
                    </g>
                  )}

                  {/* Crisp 1.25s fading gunfight tracer + impact ring (10P live movement mode) */}
                  {hasMovement &&
                    activeKillFlashes.map((kf, fi) => {
                      const fade = Math.max(0, 1 - kf.progress);
                      const tracerColor = kf.ev.headshot ? 'var(--rg-bad)' : 'var(--rg-accent)';
                      return (
                        <g key={`kf-fx-${kf.ev.tick ?? fi}-${kf.ev.victim}`}>
                          {kf.killerPos && kf.victimPos && (
                            <line
                              x1={kf.killerPos.x}
                              y1={kf.killerPos.y}
                              x2={kf.victimPos.x}
                              y2={kf.victimPos.y}
                              stroke={tracerColor}
                              strokeOpacity={fade * 0.85}
                              strokeWidth="0.5"
                              strokeLinecap="round"
                            />
                          )}
                          {kf.victimPos && (
                            <circle
                              cx={kf.victimPos.x}
                              cy={kf.victimPos.y}
                              r={1.4 + kf.progress * 2.8}
                              fill="none"
                              stroke="var(--rg-bad)"
                              strokeOpacity={fade * 0.9}
                              strokeWidth="0.48"
                            />
                          )}
                        </g>
                      );
                    })}

                  {/* Active grenades (volumetric smoke, glowing molotov, expanding flash/HE) & pulsing C4 */}
                  {hasMovement &&
                    activeUtility.map((u, ui) => {
                      if (u.type === 'smoke') {
                        const fadeIn = Math.min(1, u.progress / 0.06);
                        const fadeOut = u.progress > 0.82 ? Math.max(0, (1 - u.progress) / 0.18) : 1;
                        const alpha = fadeIn * fadeOut;
                        return (
                          <g key={`u-${ui}`} opacity={alpha}>
                            <circle cx={u.rx} cy={u.ry} r="5.6" fill={`url(#${svgId}-smoke-cloud)`} />
                            <circle
                              cx={u.rx}
                              cy={u.ry}
                              r="4.8"
                              fill="none"
                              stroke="var(--rg-info)"
                              strokeOpacity="0.65"
                              strokeWidth="0.4"
                              strokeDasharray="1.4 0.9"
                            />
                          </g>
                        );
                      }
                      if (u.type === 'molotov') {
                        const fadeOut = u.progress > 0.8 ? Math.max(0, (1 - u.progress) / 0.2) : 1;
                        return (
                          <g key={`u-${ui}`} opacity={fadeOut}>
                            <circle cx={u.rx} cy={u.ry} r="4.5" fill={`url(#${svgId}-molly-fire)`} />
                            <circle
                              cx={u.rx}
                              cy={u.ry}
                              r="3.7"
                              fill="none"
                              stroke="var(--rg-bad)"
                              strokeOpacity="0.8"
                              strokeWidth="0.45"
                            />
                          </g>
                        );
                      }
                      if (u.type === 'flash' || u.type === 'he') {
                        const waveR = 1.2 + u.progress * 3.8;
                        const waveAlpha = Math.max(0, 1 - u.progress);
                        return (
                          <g key={`u-${ui}`} opacity={waveAlpha}>
                            <circle
                              cx={u.rx}
                              cy={u.ry}
                              r={waveR * 0.72}
                              fill={u.type === 'flash' ? 'var(--rg-n-50)' : 'var(--rg-bad)'}
                              fillOpacity="0.32"
                            />
                            <circle
                              cx={u.rx}
                              cy={u.ry}
                              r={waveR}
                              fill="none"
                              stroke={u.type === 'flash' ? 'var(--rg-warn)' : 'var(--rg-bad)'}
                              strokeWidth="0.6"
                            />
                          </g>
                        );
                      }
                      const c4Color = u.type === 'defuse' ? 'var(--rg-good)' : 'var(--rg-bad)';
                      return (
                        <g key={`u-${ui}`}>
                          {u.type === 'plant' && !reducedMotion && (
                            <circle
                              cx={u.rx}
                              cy={u.ry}
                              r="2.8"
                              fill="none"
                              stroke={c4Color}
                              strokeWidth="0.45"
                              opacity="0.7"
                            >
                              <animate attributeName="r" from="2.8" to="6.4" dur="1.1s" repeatCount="indefinite" />
                              <animate attributeName="opacity" from="0.7" to="0" dur="1.1s" repeatCount="indefinite" />
                            </circle>
                          )}
                          <circle cx={u.rx} cy={u.ry} r="3.2" fill={c4Color} fillOpacity="0.3" stroke={c4Color} strokeWidth="0.6" />
                          <text
                            x={u.rx}
                            y={u.ry + 0.8}
                            textAnchor="middle"
                            fontSize="2.2"
                            fontFamily="var(--rg-font-mono)"
                            fontWeight="800"
                            fill="var(--rg-n-50)"
                          >
                            C4
                          </text>
                        </g>
                      );
                    })}

                  {/* Live 10-player interpolated positions, dual-layer FOV cones, HP rings & directional noses */}
                  {hasMovement &&
                    interpolatedPlayers.map((pl) => {
                      const color = teamColor(pl.team, 'accent');
                      if (pl.hp <= 0) {
                        return (
                          <g key={`p-${pl.steamId}`} opacity={0.42} stroke="var(--rg-bad)" strokeWidth="0.55" strokeLinecap="round">
                            <line x1={pl.x - 1.05} y1={pl.y - 1.05} x2={pl.x + 1.05} y2={pl.y + 1.05} />
                            <line x1={pl.x + 1.05} y1={pl.y - 1.05} x2={pl.x - 1.05} y2={pl.y + 1.05} />
                          </g>
                        );
                      }
                      const rad = pl.yaw != null ? (-pl.yaw * Math.PI) / 180 : null;
                      const coneLen = 6.2;
                      const coneSpread = 0.34;
                      const innerLen = 3.8;
                      const x1 = rad != null ? pl.x + Math.cos(rad - coneSpread) * coneLen : 0;
                      const y1 = rad != null ? pl.y + Math.sin(rad - coneSpread) * coneLen : 0;
                      const x2 = rad != null ? pl.x + Math.cos(rad + coneSpread) * coneLen : 0;
                      const y2 = rad != null ? pl.y + Math.sin(rad + coneSpread) * coneLen : 0;
                      const ix1 = rad != null ? pl.x + Math.cos(rad - coneSpread * 0.72) * innerLen : 0;
                      const iy1 = rad != null ? pl.y + Math.sin(rad - coneSpread * 0.72) * innerLen : 0;
                      const ix2 = rad != null ? pl.x + Math.cos(rad + coneSpread * 0.72) * innerLen : 0;
                      const iy2 = rad != null ? pl.y + Math.sin(rad + coneSpread * 0.72) * innerLen : 0;
                      const noseX = rad != null ? pl.x + Math.cos(rad) * 2.65 : 0;
                      const noseY = rad != null ? pl.y + Math.sin(rad) * 2.65 : 0;
                      const hpFrac = Math.max(0, Math.min(1, pl.hp / 100));
                      const hpRingR = 2.15;
                      const hpCirc = 2 * Math.PI * hpRingR;
                      const hpColor = pl.hp <= 25 ? 'var(--rg-bad)' : pl.hp <= 50 ? 'var(--rg-warn)' : color;
                      return (
                        <g key={`p-${pl.steamId}`}>
                          {rad != null && (
                            <>
                              <polygon
                                points={`${pl.x},${pl.y} ${x1},${y1} ${x2},${y2}`}
                                fill={color}
                                fillOpacity="0.13"
                              />
                              <polygon
                                points={`${pl.x},${pl.y} ${ix1},${iy1} ${ix2},${iy2}`}
                                fill={color}
                                fillOpacity="0.22"
                              />
                            </>
                          )}
                          {/* Dark backing circle */}
                          <circle cx={pl.x} cy={pl.y} r="2.35" fill="var(--rg-n-950)" fillOpacity="0.92" />
                          {/* Live HP arc ring */}
                          <circle
                            cx={pl.x}
                            cy={pl.y}
                            r={hpRingR}
                            fill="none"
                            stroke="var(--rg-n-700)"
                            strokeOpacity="0.45"
                            strokeWidth="0.42"
                          />
                          <circle
                            cx={pl.x}
                            cy={pl.y}
                            r={hpRingR}
                            fill="none"
                            stroke={hpColor}
                            strokeWidth="0.45"
                            strokeLinecap="round"
                            strokeDasharray={`${hpCirc * hpFrac} ${hpCirc}`}
                            transform={`rotate(-90 ${pl.x} ${pl.y})`}
                          />
                          {/* Core team dot */}
                          <circle cx={pl.x} cy={pl.y} r="1.45" fill={color} />
                          {/* Crisp directional nose tip */}
                          {rad != null && <circle cx={noseX} cy={noseY} r="0.42" fill="var(--rg-n-50)" />}
                          <text
                            x={pl.x}
                            y={pl.y - 3.0}
                            textAnchor="middle"
                            fontSize="2.1"
                            fontFamily="var(--rg-font-mono)"
                            fontWeight="700"
                            fill="var(--rg-n-100)"
                            stroke="var(--rg-n-950)"
                            strokeWidth="0.45"
                            paintOrder="stroke"
                          >
                            {pl.name.slice(0, 8)}
                          </text>
                        </g>
                      );
                    })}

                  {/* Active killer beacon (static kill-only mode only — 10P mode already renders live players) */}
                  {!hasMovement && showActiveKillOverlay && kPos && (
                    <g>
                      <circle cx={kPos.x} cy={kPos.y} r="5.6" fill={`url(#${svgId}-kill-glow)`} />
                      {!reducedMotion && (
                        <circle
                          cx={kPos.x}
                          cy={kPos.y}
                          r="2.2"
                          fill="none"
                          stroke={killerColor}
                          strokeWidth="0.4"
                          opacity="0.7"
                        >
                          <animate attributeName="r" from="2.2" to="5.2" dur="1.4s" repeatCount="indefinite" />
                          <animate attributeName="opacity" from="0.75" to="0" dur="1.4s" repeatCount="indefinite" />
                        </circle>
                      )}
                      <circle
                        cx={kPos.x}
                        cy={kPos.y}
                        r="2.0"
                        fill={killerColor}
                        stroke="var(--rg-n-950)"
                        strokeWidth="0.65"
                      />
                    </g>
                  )}

                  {/* Active victim elimination marker (static kill-only mode only) */}
                  {!hasMovement && event && showActiveKillOverlay && vPos && (
                    <g>
                      <circle cx={vPos.x} cy={vPos.y} r="5.6" fill={`url(#${svgId}-death-glow)`} />
                      <circle
                        cx={vPos.x}
                        cy={vPos.y}
                        r="2.3"
                        fill="var(--rg-n-950)"
                        fillOpacity="0.65"
                        stroke="var(--rg-bad)"
                        strokeWidth="0.5"
                      />
                      <g stroke="var(--rg-bad)" strokeWidth="0.7" strokeLinecap="round">
                        <line x1={vPos.x - 1.2} y1={vPos.y - 1.2} x2={vPos.x + 1.2} y2={vPos.y + 1.2} />
                        <line x1={vPos.x + 1.2} y1={vPos.y - 1.2} x2={vPos.x - 1.2} y2={vPos.y + 1.2} />
                      </g>
                    </g>
                  )}
                </svg>
              )}

              {/* In-radar player & weapon labels (static kill-only mode only — 10P mode uses live nameplates + top-right killfeed) */}
              {!hasMovement && event && showActiveKillOverlay && kPos && (
                <div
                  className="pointer-events-none absolute z-10 flex items-center gap-1.5 rounded-md border border-white/15 bg-[var(--rg-n-950)]/90 px-2 py-0.5 font-mono text-[11px] leading-tight shadow-lg backdrop-blur-sm"
                  style={{
                    left: `${clampPct(kPos.x)}%`,
                    top: `${kPos.y}%`,
                    transform: killerLabelBelow ? 'translate(-50%, 10px)' : 'translate(-50%, calc(-100% - 10px))',
                  }}
                >
                  <span
                    className="size-2 shrink-0 rounded-full"
                    style={{ backgroundColor: killerColor }}
                    aria-hidden="true"
                  />
                  <span className="max-w-[96px] truncate font-bold text-white">{event.killer}</span>
                  {cleanWeapon(event.weapon) && (
                    <span className="text-[var(--rg-text-3)]">· {cleanWeapon(event.weapon)}</span>
                  )}
                </div>
              )}

              {!hasMovement && event && showActiveKillOverlay && vPos && (
                <div
                  className="pointer-events-none absolute z-10 flex items-center gap-1 rounded-md border border-[var(--rg-bad)]/40 bg-[var(--rg-n-950)]/90 px-2 py-0.5 font-mono text-[11px] leading-tight shadow-lg backdrop-blur-sm"
                  style={{
                    left: `${clampPct(vPos.x)}%`,
                    top: `${vPos.y}%`,
                    transform: victimLabelBelow ? 'translate(-50%, 10px)' : 'translate(-50%, calc(-100% - 10px))',
                  }}
                >
                  <span className="font-bold text-[var(--rg-bad)]" aria-hidden="true">
                    ×
                  </span>
                  <span className="max-w-[96px] truncate font-semibold text-[var(--rg-text-2)]">{event.victim}</span>
                  {event.headshot && (
                    <span className="rounded bg-[var(--rg-bad-soft)] px-1 font-bold text-[var(--rg-bad)]">HS</span>
                  )}
                </div>
              )}

              {/* Top-left Broadcast Alive Counter (CT vs T) + C4 Countdown + REC pill */}
              <div className="pointer-events-none absolute left-3 top-3 z-20 flex flex-col items-start gap-1.5">
                {recording && (
                  <div
                    role="status"
                    aria-live="polite"
                    className="flex items-center gap-1.5 rounded-lg border border-[var(--rg-bad)]/60 bg-[var(--rg-n-950)]/90 px-2.5 py-1 font-mono text-[11px] font-bold uppercase tracking-wider text-[var(--rg-bad)] shadow-lg backdrop-blur-md tabular-nums"
                  >
                    <span
                      className={`size-2 rounded-full bg-[var(--rg-bad)] ${reducedMotion ? '' : 'animate-pulse'}`}
                      aria-hidden="true"
                    />
                    <span>REC {formatRecTime(recSeconds)}</span>
                  </div>
                )}

                {hasMovement && interpolatedPlayers.length > 0 && (
                  <div className="flex items-center gap-2 rounded-lg border border-white/15 bg-[var(--rg-n-950)]/88 px-2.5 py-1 font-mono text-[11px] font-bold shadow-lg backdrop-blur-md tabular-nums">
                    <span className="inline-flex items-center gap-1.5 text-[var(--rg-series-2)]">
                      <span>CT</span>
                      <span className="text-white">{aliveCounts.ct}</span>
                    </span>
                    <span className="text-white/25">·</span>
                    <span className="inline-flex items-center gap-1.5 text-[var(--rg-warn)]">
                      <span className="text-white">{aliveCounts.t}</span>
                      <span>T</span>
                    </span>
                  </div>
                )}

                {plantedC4 && (
                  <div className="flex items-center gap-1.5 rounded-lg border border-[var(--rg-bad)]/50 bg-[var(--rg-n-950)]/90 px-2.5 py-1 font-mono text-[11px] font-bold text-[var(--rg-bad)] shadow-lg backdrop-blur-md tabular-nums">
                    <span
                      className={`size-2 rounded-full bg-[var(--rg-bad)] ${reducedMotion ? '' : 'animate-pulse'}`}
                      aria-hidden="true"
                    />
                    <span>C4 · {Math.ceil(plantedC4.remainingSec)}s</span>
                  </div>
                )}
              </div>

              {/* Floating CS2 Broadcast Killfeed Stack (never spoils upcoming kills in movement mode) */}
              {recentKills.length > 0 && (
                <div className="pointer-events-none absolute right-3 top-3 z-20 flex max-w-[68%] flex-col items-end gap-1">
                  {recentKills.map((kill, ki) => {
                    const wIcon = getWeaponIcon(kill.weapon);
                    return (
                      <div
                        key={`kf-${kill.tick ?? ki}-${kill.killer}-${kill.victim}`}
                        className={`flex max-w-full items-center gap-1.5 rounded-lg border border-white/15 bg-[var(--rg-n-950)]/90 px-2.5 py-1 font-mono text-[11px] shadow-xl backdrop-blur-md ${
                          ki === 0 ? 'opacity-100' : ki === 1 ? 'opacity-75' : 'opacity-50'
                        }`}
                      >
                        <span
                          className="truncate font-bold"
                          style={{ color: teamColor(kill.killerTeam, 'accent') }}
                        >
                          {kill.killer}
                        </span>
                        {wIcon ? (
                          <img
                            src={wIcon}
                            alt={kill.weapon || ''}
                            className="h-3 w-8 shrink-0 object-contain opacity-95"
                          />
                        ) : (
                          <span className="text-[11px] text-[var(--rg-text-3)]">
                            {kill.weapon?.replace(/^weapon_/, '') || '→'}
                          </span>
                        )}
                        {kill.headshot && (
                          <span className="rounded bg-[var(--rg-bad-soft)] px-1 font-bold text-[var(--rg-bad)]">
                            HS
                          </span>
                        )}
                        {kill.wallbang && (
                          <span className="rounded bg-[var(--rg-warn-soft)] px-1 font-bold text-[var(--rg-warn)]">
                            WB
                          </span>
                        )}
                        {kill.smoke && (
                          <span className="rounded bg-white/10 px-1 font-bold text-[var(--rg-text-2)]">
                            SMK
                          </span>
                        )}
                        <span className="truncate font-semibold text-white">{kill.victim}</span>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Honest non-broken empty state when demo lacks X/Y coordinates */}
              {!hasAnyCoords && (
                <div className="absolute inset-0 z-10 flex items-center justify-center p-6">
                  <div className="max-w-sm rounded-xl border border-white/15 bg-[var(--rg-n-950)]/92 p-5 text-center shadow-2xl backdrop-blur-md">
                    <MapPinOff size={22} className="mx-auto text-[var(--rg-warn)]" aria-hidden="true" />
                    <p className="mt-2.5 font-mono text-xs font-bold uppercase tracking-wider text-white">
                      2D Position Telemetry Unavailable
                    </p>
                    <p className="mt-1.5 text-xs leading-relaxed text-[var(--rg-text-2)]">
                      This match&apos;s stored demo data does not include player X/Y coordinates for this round. Use the
                      playback controls or Round Killfeed to inspect each elimination.
                    </p>
                  </div>
                </div>
              )}

              {hasAnyCoords && !activeHasCoords && (
                <div className="pointer-events-none absolute inset-x-4 bottom-3 z-20 rounded-lg border border-white/15 bg-[var(--rg-n-950)]/90 px-3 py-2 text-center font-mono text-[11px] text-[var(--rg-text-2)]">
                  Position coordinates were not recorded for this elimination.
                </div>
              )}
            </div>
          ) : (
            <div className="flex min-h-[260px] flex-col items-center justify-center p-6 text-center">
              {event && (
                <p className="text-base font-bold text-white">
                  <span className="text-[var(--rg-accent)]">{event.killer}</span> eliminated {event.victim}
                </p>
              )}
              <p className="mt-1 font-mono text-xs text-[var(--rg-text-3)]">
                Radar image unavailable for {mapName || 'this map'}
              </p>
            </div>
          )}
        </div>

        {/* Bottom Scrubber & Transport */}
        <div className="space-y-3 border-t border-white/10 bg-[var(--rg-n-950)]/60 p-3.5">
          {hasMovement ? (
            <div className="space-y-1">
              {timelineMarkers.length > 0 && (
                <div className="relative h-2.5 w-full" aria-hidden="true">
                  {timelineMarkers.map((m, mi) => (
                    <button
                      key={`tm-${mi}`}
                      type="button"
                      title={m.title}
                      onClick={() => {
                        setPlaying(false);
                        setPlayTick(m.tick);
                      }}
                      style={{ left: `${m.pct}%` }}
                      className={`absolute top-1/2 -translate-x-1/2 -translate-y-1/2 cursor-pointer rounded-full transition-transform duration-150 hover:scale-150 ${
                        m.kind === 'plant'
                          ? 'size-2 bg-[var(--rg-warn)] ring-2 ring-[var(--rg-bad)]/60'
                          : 'size-1.5 bg-[var(--rg-bad)]'
                      }`}
                    />
                  ))}
                </div>
              )}
              <input
                type="range"
                aria-label="Scrub round timeline"
                min={frameStartTick}
                max={frameEndTick}
                value={Math.round(playTick)}
                onChange={(e) => {
                  setPlaying(false);
                  setPlayTick(Number(e.target.value));
                }}
                className="w-full cursor-pointer accent-[var(--rg-accent)]"
              />
            </div>
          ) : (
            <input
              type="range"
              aria-label="Select elimination"
              aria-valuetext={`Elimination ${safeIndex + 1} of ${events.length}`}
              min={0}
              max={Math.max(0, events.length - 1)}
              value={safeIndex}
              disabled={events.length < 2}
              onChange={(e) => select(Number(e.target.value))}
              className="w-full cursor-pointer accent-[var(--rg-accent)]"
            />
          )}

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={!hasMovement && events.length < 2}
                onClick={togglePlayback}
                className="rated-interactive inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg bg-[var(--rg-accent)] px-3.5 font-mono text-xs font-bold text-[var(--rg-on-accent)] transition-[opacity,transform] duration-150 ease-out active:scale-[0.97] disabled:opacity-50"
              >
                {playing ? <Pause size={14} aria-hidden="true" /> : <Play size={14} aria-hidden="true" />}
                {playing ? 'Pause' : 'Play round'}
              </button>

              <button
                type="button"
                aria-label="Previous kill"
                disabled={safeIndex <= 0}
                onClick={() => select(safeIndex - 1)}
                className="inline-flex size-9 cursor-pointer items-center justify-center rounded-lg border border-white/10 bg-[var(--rg-surface)] text-[var(--rg-text-2)] hover:border-white/25 hover:text-white disabled:opacity-40"
              >
                <ChevronLeft size={15} aria-hidden="true" />
              </button>
              <button
                type="button"
                aria-label="Next kill"
                disabled={safeIndex >= events.length - 1}
                onClick={() => select(safeIndex + 1)}
                className="inline-flex size-9 cursor-pointer items-center justify-center rounded-lg border border-white/10 bg-[var(--rg-surface)] text-[var(--rg-text-2)] hover:border-white/25 hover:text-white disabled:opacity-40"
              >
                <ChevronRight size={15} aria-hidden="true" />
              </button>
              <button
                type="button"
                aria-label="Restart round"
                onClick={() => {
                  setPlaying(false);
                  setIndex(0);
                  if (hasMovement) setPlayTick(frameStartTick);
                }}
                className="inline-flex size-9 cursor-pointer items-center justify-center rounded-lg border border-white/10 bg-[var(--rg-surface)] text-[var(--rg-text-2)] hover:border-white/25 hover:text-white"
              >
                <RotateCcw size={14} aria-hidden="true" />
              </button>
            </div>

            <div className="flex items-center gap-3 font-mono text-[11px] text-[var(--rg-text-3)]">
              <span className="inline-flex items-center gap-1">
                <span className="size-2 rounded-full bg-[var(--rg-series-2)]" />
                CT
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="size-2 rounded-full bg-[var(--rg-warn)]" />
                T
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="font-bold text-[var(--rg-bad)]">×</span>
                Eliminated
              </span>
            </div>
          </div>

          {/* Subtle keyboard shortcut hint bar */}
          <div className="hidden flex-wrap items-center gap-x-4 gap-y-1 border-t border-[var(--rg-border)]/70 pt-2.5 font-mono text-[11px] text-[var(--rg-text-3)] sm:flex">
            <span className="inline-flex items-center gap-1.5">
              <kbd className="rounded border border-[var(--rg-border)] bg-[var(--rg-surface)] px-1.5 py-0.5 text-[11px] font-semibold text-[var(--rg-text-2)]">
                Space
              </kbd>
              <span>Play / Pause</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <kbd className="rounded border border-[var(--rg-border)] bg-[var(--rg-surface)] px-1.5 py-0.5 text-[11px] font-semibold text-[var(--rg-text-2)]">
                ←
              </kbd>
              <kbd className="rounded border border-[var(--rg-border)] bg-[var(--rg-surface)] px-1.5 py-0.5 text-[11px] font-semibold text-[var(--rg-text-2)]">
                →
              </kbd>
              <span>{hasMovement ? 'Step 2s (Shift: 0.5s)' : 'Prev / Next kill'}</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <kbd className="rounded border border-[var(--rg-border)] bg-[var(--rg-surface)] px-1.5 py-0.5 text-[11px] font-semibold text-[var(--rg-text-2)]">
                [
              </kbd>
              <kbd className="rounded border border-[var(--rg-border)] bg-[var(--rg-surface)] px-1.5 py-0.5 text-[11px] font-semibold text-[var(--rg-text-2)]">
                ]
              </kbd>
              <span>Speed</span>
            </span>
          </div>
        </div>
      </section>

      {/* RIGHT (5 cols): INTERACTIVE KILLFEED TIMELINE */}
      <section
        aria-label="Elimination timeline"
        className="flex min-w-0 flex-col overflow-hidden rounded-xl border border-white/10 bg-[var(--rg-surface)] lg:col-span-5"
      >
        <div className="flex items-center justify-between border-b border-white/10 bg-[var(--rg-n-950)]/75 px-4 py-2.5">
          <h3 className="font-mono text-[11px] font-bold uppercase tracking-wider text-[var(--rg-text-2)]">
            Round Killfeed
          </h3>
          <span className="font-mono text-[11px] tabular-nums text-[var(--rg-text-3)]">
            {events.length} {events.length === 1 ? 'kill' : 'kills'}
          </span>
        </div>

        <ol className="max-h-[560px] flex-1 divide-y divide-white/5 overflow-y-auto">
          {events.map((item, position) => {
            const seconds = elapsed(item.tick);
            const wIcon = getWeaponIcon(item.weapon);
            const active = safeIndex === position;
            return (
              <li key={position}>
                <button
                  type="button"
                  aria-current={active ? 'step' : undefined}
                  onClick={() => select(position)}
                  className={`flex w-full cursor-pointer items-center justify-between gap-2.5 px-3.5 py-2.5 text-left text-xs transition-colors duration-100 ${
                    active
                      ? 'border-l-2 border-l-[var(--rg-accent)] bg-[color-mix(in_srgb,var(--rg-accent)_10%,transparent)]'
                      : 'border-l-2 border-l-transparent hover:bg-white/[0.04]'
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <span className="w-11 shrink-0 font-mono text-[11px] tabular-nums text-[var(--rg-accent)]">
                      {seconds == null ? `#${position + 1}` : `+${seconds.toFixed(1)}s`}
                    </span>
                    <span className="truncate font-semibold text-white">{item.killer}</span>
                  </div>

                  <div className="flex shrink-0 items-center gap-1.5">
                    {wIcon ? (
                      <img src={wIcon} alt={item.weapon || ''} className="h-3.5 w-9 object-contain opacity-90" />
                    ) : (
                      <span className="font-mono text-[11px] text-[var(--rg-text-3)]">
                        {item.weapon?.replace(/^weapon_/, '') || '→'}
                      </span>
                    )}
                    {item.headshot && (
                      <span className="rounded bg-[var(--rg-bad-soft)] px-1 font-mono text-[11px] font-bold text-[var(--rg-bad)]">
                        HS
                      </span>
                    )}
                    {item.wallbang && (
                      <span className="rounded bg-[var(--rg-warn-soft)] px-1 font-mono text-[11px] font-bold text-[var(--rg-warn)]">
                        WB
                      </span>
                    )}
                    {item.smoke && (
                      <span className="rounded bg-white/10 px-1 font-mono text-[11px] font-bold text-[var(--rg-text-2)]">
                        SMK
                      </span>
                    )}
                    <span className="max-w-[96px] truncate font-medium text-[var(--rg-text-2)]">
                      {item.victim}
                    </span>
                  </div>
                </button>
              </li>
            );
          })}
        </ol>
      </section>
      </div>
    </div>
  );
}
