import {
  formatPricePrecise,
  formatYield,
  formatYieldChange,
  getChange,
  type CoinStats,
} from '@/lib/chartUtils';
import type { CompareChartSeries } from '@/components/MarketChartCanvas';
import type { ShareScreenshotResult } from '@/lib/postScreenshot';

export type ChartDenominationUnit = 'USD' | 'BTC' | 'AU';

export interface ChartScreenshotOptions {
  /** Whether the chart is in multi-asset rebased Compare Mode */
  compareMode: boolean;
  /** Asset display title (e.g. "Bitcoin", "Gold", "S&P 500") */
  title: string;
  /** Short ticker label (e.g. "BTC", "GOLD", "SPX", "10Y", "NVDA") */
  shortLabel: string;
  /** Accent hex color for single-asset mode */
  accentColor: string;
  /** Active timeframe label (e.g. "24H", "7D", "30D", "6M", "1Y", "5Y") */
  spanLabel: string;
  /** Active timeframe duration in days */
  spanDays: number;
  /** Whether this asset is a treasury yield (%) */
  isYield?: boolean;
  /** Active price denomination in single-asset mode */
  unit: ChartDenominationUnit;
  /** Human-readable unit label (e.g. "USD", "in BTC", "in Gold (oz)", "Yield") */
  unitLabel: string;
  /** Primary price series (or shared reference timeline in compare mode) */
  prices: number[][];
  /** Multi-asset rebased % series when compareMode is true */
  compareSeries?: CompareChartSeries[];
  /** Optional stats strip for single-asset mode */
  stats?: CoinStats;
  /** Optional active scrub index (defaults to latest point) */
  activeIndex?: number | null;
}

interface ChartPalette {
  bg: string;
  plotBg: string;
  plotBorder: string;
  statBg: string;
  statBorder: string;
  text: string;
  subText: string;
  mutedText: string;
  subtleText: string;
  gridColor: string;
  baselineColor: string;
  ruleColor: string;
  brandGold: string;
  watermarkText: string;
  watermarkSub: string;
  up: string;
  upFillTop: string;
  upFillBottom: string;
  down: string;
  downFillTop: string;
  downFillBottom: string;
}

const FONT_FAMILY =
  '"Inter Variable", Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
const MONO_FAMILY =
  '"SFMono-Regular", ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace';
const MONTHS_SHORT = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];

function fontSpec(weight: number, sizePx: number, mono = false): string {
  return `${weight} ${sizePx}px ${mono ? MONO_FAMILY : FONT_FAMILY}`;
}

function getPalette(isLight: boolean): ChartPalette {
  if (isLight) {
    return {
      bg: '#ffffff',
      plotBg: '#faf8f4',
      plotBorder: '#e5e0d6',
      statBg: '#f6f3ed',
      statBorder: '#e5e0d6',
      text: '#0f131a',
      subText: '#3b4554',
      mutedText: '#556072',
      subtleText: '#7a8494',
      gridColor: 'rgba(15, 19, 26, 0.075)',
      baselineColor: 'rgba(15, 19, 26, 0.25)',
      ruleColor: '#e5e0d6',
      brandGold: '#b45309',
      watermarkText: 'rgba(15, 19, 26, 0.07)',
      watermarkSub: 'rgba(180, 83, 9, 0.14)',
      up: '#15803d',
      upFillTop: 'rgba(22, 163, 74, 0.20)',
      upFillBottom: 'rgba(22, 163, 74, 0.01)',
      down: '#dc2626',
      downFillTop: 'rgba(220, 38, 38, 0.18)',
      downFillBottom: 'rgba(220, 38, 38, 0.01)',
    };
  }
  return {
    bg: '#0b0e14',
    plotBg: '#0f141f',
    plotBorder: '#1f293c',
    statBg: '#121826',
    statBorder: '#212c40',
    text: '#f8fafc',
    subText: '#cbd5e1',
    mutedText: '#94a3b8',
    subtleText: '#64748b',
    gridColor: 'rgba(148, 163, 184, 0.12)',
    baselineColor: 'rgba(148, 163, 184, 0.34)',
    ruleColor: '#1e2738',
    brandGold: '#f59e0b',
    watermarkText: 'rgba(248, 250, 252, 0.08)',
    watermarkSub: 'rgba(245, 158, 11, 0.17)',
    up: '#22c55e',
    upFillTop: 'rgba(34, 197, 94, 0.24)',
    upFillBottom: 'rgba(34, 197, 94, 0.01)',
    down: '#ef4444',
    downFillTop: 'rgba(239, 68, 68, 0.24)',
    downFillBottom: 'rgba(239, 68, 68, 0.01)',
  };
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function formatUtcNow(): string {
  const d = new Date();
  const mon = MONTHS_SHORT[d.getUTCMonth()];
  const day = d.getUTCDate();
  const yr = d.getUTCFullYear();
  const hh = String(d.getUTCHours()).padStart(2, '0');
  const mm = String(d.getUTCMinutes()).padStart(2, '0');
  return `${mon} ${day}, ${yr} · ${hh}:${mm} UTC`;
}

function formatAxisTick(tsMs: number, spanDays: number): string {
  const d = new Date(tsMs);
  if (spanDays <= 1) {
    return d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: false });
  }
  if (spanDays >= 1000) {
    return d.toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
  }
  if (spanDays >= 300) {
    return d.toLocaleDateString('en-US', { month: 'short', year: '2-digit' });
  }
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

function formatCompactUsd(value: number): string {
  if (value >= 1_000_000_000_000) return `$${(value / 1_000_000_000_000).toFixed(2)}T`;
  if (value >= 1_000_000_000) return `$${(value / 1_000_000_000).toFixed(2)}B`;
  if (value >= 1_000_000) return `$${(value / 1_000_000).toFixed(1)}M`;
  if (value >= 1_000) return `$${(value / 1_000).toFixed(0)}K`;
  return `$${value.toFixed(0)}`;
}

function formatPctCompact(value: number): string {
  const abs = Math.abs(value);
  const sign = value >= 0 ? '+' : '';
  if (abs >= 1000) return `${sign}${Math.round(value).toLocaleString('en-US')}%`;
  if (abs >= 100) return `${sign}${value.toFixed(1)}%`;
  return `${sign}${value.toFixed(2)}%`;
}

function formatComparePctAxis(value: number): string {
  const sign = value > 0 ? '+' : '';
  if (Math.abs(value) >= 100) return `${sign}${Math.round(value)}%`;
  if (Math.abs(value) >= 10) return `${sign}${value.toFixed(0)}%`;
  return `${sign}${value.toFixed(1)}%`;
}

function formatValue(value: number, unit: ChartDenominationUnit, isYield = false): string {
  if (isYield) return formatYield(value);
  if (unit === 'USD') return formatPricePrecise(value);
  if (unit === 'BTC') {
    if (Math.abs(value) < 0.01) {
      return `${Math.round(value * 100_000_000).toLocaleString('en-US')} sats`;
    }
    if (Math.abs(value) < 1) return `${value.toFixed(4)} BTC`;
    return `${value.toFixed(3)} BTC`;
  }
  if (Math.abs(value) >= 1) return `${value.toFixed(2)} oz Au`;
  return `${value.toFixed(4)} oz Au`;
}

function formatDelta(
  delta: number,
  unit: ChartDenominationUnit,
  refVal: number,
  isYield = false,
): string {
  if (isYield) return formatYieldChange(delta);
  const sign = delta >= 0 ? '+' : '';
  if (unit === 'USD') return `${sign}${formatPricePrecise(delta)}`;
  if (unit === 'BTC') {
    if (Math.abs(refVal) < 0.01) {
      return `${sign}${Math.round(delta * 100_000_000).toLocaleString('en-US')} sats`;
    }
    return `${sign}${delta.toFixed(4)} BTC`;
  }
  return `${sign}${Math.abs(refVal) >= 1 ? delta.toFixed(2) : delta.toFixed(4)} oz Au`;
}

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return `rgba(245, 158, 11, ${alpha})`;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  if ([r, g, b].some((n) => Number.isNaN(n))) return `rgba(245, 158, 11, ${alpha})`;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/**
 * Draw wide-tracked text on a 2D canvas without relying on experimental ctx.letterSpacing.
 */
function fillTrackedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  centerX: number,
  y: number,
  trackingPx: number,
) {
  const chars = Array.from(text);
  const widths = chars.map((ch) => ctx.measureText(ch).width);
  const totalWidth = widths.reduce((sum, w) => sum + w, 0) + Math.max(0, chars.length - 1) * trackingPx;
  let x = centerX - totalWidth / 2;
  ctx.textAlign = 'left';
  for (let i = 0; i < chars.length; i++) {
    ctx.fillText(chars[i], x, y);
    x += widths[i] + trackingPx;
  }
}

function drawPill(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  text: string,
  font: string,
  bg: string,
  border: string,
  color: string,
  padX = 12,
  height = 28,
): number {
  ctx.font = font;
  const textW = ctx.measureText(text).width;
  const w = textW + padX * 2;
  drawRoundedRect(ctx, x, y, w, height, 999);
  ctx.fillStyle = bg;
  ctx.fill();
  ctx.strokeStyle = border;
  ctx.lineWidth = 1.25;
  ctx.stroke();

  ctx.fillStyle = color;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x + padX, y + height / 2 + 0.5);
  ctx.textBaseline = 'alphabetic';
  return w;
}

/**
 * Render a 2400×1350 (1200×675 @ 2× Retina DPR) social-ready PNG of the active
 * expanded chart view, respecting asset, denomination, timeframe, compare series,
 * and current light/dark theme, with a large unintrusive citadelwire.com watermark.
 */
export async function renderChartScreenshotPng(options: ChartScreenshotOptions): Promise<Blob> {
  if (typeof document !== 'undefined' && document.fonts && document.fonts.status !== 'loaded') {
    await document.fonts.ready.catch(() => {});
  }

  const isLight =
    typeof document !== 'undefined' && document.documentElement.classList.contains('light');
  const palette = getPalette(isLight);

  const WIDTH = 1200;
  const HEIGHT = 675;
  const DPR = 2;

  const canvas = document.createElement('canvas');
  canvas.width = WIDTH * DPR;
  canvas.height = HEIGHT * DPR;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable');

  ctx.scale(DPR, DPR);

  const isCompare = Boolean(options.compareMode && options.compareSeries && options.compareSeries.length > 0);
  const topAccent = isCompare ? '#10b981' : options.accentColor;

  // ── Canvas Background + subtle top-left editorial glow ──
  ctx.fillStyle = palette.bg;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);

  if (!isLight) {
    const glow = ctx.createRadialGradient(180, 40, 10, 180, 40, 520);
    glow.addColorStop(0, hexToRgba(topAccent, 0.11));
    glow.addColorStop(1, 'rgba(11, 14, 20, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, WIDTH, 340);
  }

  // Crisp top accent stripe
  ctx.fillStyle = topAccent;
  ctx.fillRect(0, 0, WIDTH, 5);

  const PAD_X = 52;
  const CONTENT_W = WIDTH - PAD_X * 2;

  const prices = options.prices;
  const activeIdx =
    options.activeIndex !== null &&
    options.activeIndex !== undefined &&
    options.activeIndex >= 0 &&
    options.activeIndex < prices.length
      ? options.activeIndex
      : prices.length - 1;

  // ── Top Header Row ──
  let curX = PAD_X;
  const headerTopY = 32;

  // Ticker / Mode pill
  const leadPillText = isCompare ? 'COMPARE' : options.shortLabel;
  const leadPillW = drawPill(
    ctx,
    curX,
    headerTopY,
    leadPillText,
    fontSpec(800, 12.5),
    hexToRgba(topAccent, isLight ? 0.12 : 0.18),
    hexToRgba(topAccent, isLight ? 0.35 : 0.45),
    isLight ? (isCompare ? '#047857' : palette.text) : topAccent,
    13,
    28,
  );
  curX += leadPillW + 14;

  // Main Title
  const titleText = isCompare ? 'Relative Performance' : options.title;
  ctx.font = fontSpec(800, 28);
  ctx.fillStyle = palette.text;
  ctx.textAlign = 'left';
  ctx.fillText(titleText, curX, headerTopY + 23);
  curX += ctx.measureText(titleText).width + 12;

  // Unit / Rebased subtitle
  const subLabel = (isCompare ? 'REBASED 0%' : options.unitLabel).toUpperCase();
  ctx.font = fontSpec(700, 13);
  ctx.fillStyle = palette.subtleText;
  ctx.fillText(subLabel, curX, headerTopY + 21);
  curX += ctx.measureText(subLabel).width + 14;

  // Active Timeframe Pill
  drawPill(
    ctx,
    curX,
    headerTopY + 2,
    options.spanLabel,
    fontSpec(800, 12, true),
    hexToRgba(palette.brandGold, isLight ? 0.11 : 0.16),
    hexToRgba(palette.brandGold, isLight ? 0.32 : 0.45),
    palette.brandGold,
    11,
    24,
  );

  // Right-aligned UTC Timestamp
  const utcLabel = formatUtcNow();
  ctx.font = fontSpec(600, 12.5, true);
  ctx.fillStyle = palette.mutedText;
  ctx.textAlign = 'right';
  ctx.fillText(utcLabel, PAD_X + CONTENT_W, headerTopY + 19);

  // ── Hero Readout Row ──
  const readoutY = 118;
  if (isCompare && options.compareSeries) {
    let lx = PAD_X;
    for (const series of options.compareSeries) {
      const pt = series.points[Math.min(activeIdx, series.points.length - 1)];
      const val = pt?.[1] ?? 0;
      const isUp = val >= 0;

      // Colored legend dot
      ctx.beginPath();
      ctx.arc(lx + 6, readoutY - 6, 5.5, 0, Math.PI * 2);
      ctx.fillStyle = series.color;
      ctx.fill();
      lx += 18;

      ctx.font = fontSpec(800, 19);
      ctx.fillStyle = palette.text;
      ctx.textAlign = 'left';
      ctx.fillText(series.label, lx, readoutY);
      lx += ctx.measureText(series.label).width + 8;

      const pctStr = formatPctCompact(val);
      ctx.font = fontSpec(700, 19, true);
      ctx.fillStyle = isUp ? palette.up : palette.down;
      ctx.fillText(pctStr, lx, readoutY);
      lx += ctx.measureText(pctStr).width + 28;
    }
  } else if (prices.length >= 2) {
    const activePrice = prices[activeIdx][1];
    const change = getChange(prices, activeIdx);
    const priceText = formatValue(activePrice, options.unit, options.isYield);

    ctx.font = fontSpec(900, 44);
    ctx.fillStyle = palette.text;
    ctx.textAlign = 'left';
    ctx.fillText(priceText, PAD_X, readoutY + 6);
    const priceW = ctx.measureText(priceText).width;

    const arrow = change.isUp ? '▲' : '▼';
    const deltaStr = formatDelta(change.change, options.unit, activePrice, options.isYield);
    const pctStr = `(${change.isUp ? '+' : ''}${change.pct.toFixed(2)}%)`;
    const deltaFull = `${arrow} ${deltaStr} ${pctStr}`;

    ctx.font = fontSpec(700, 19);
    ctx.fillStyle = change.isUp ? palette.up : palette.down;
    ctx.fillText(deltaFull, PAD_X + priceW + 18, readoutY + 3);
    const deltaW = ctx.measureText(deltaFull).width;

    ctx.font = fontSpec(700, 13, true);
    ctx.fillStyle = palette.subtleText;
    ctx.fillText(`${options.spanLabel} CHANGE`, PAD_X + priceW + 18 + deltaW + 14, readoutY + 2);
  }

  // ── Chart Plot Box ──
  const showStatsStrip = !isCompare && Boolean(options.stats);
  const boxX = PAD_X;
  const boxY = 148;
  const boxW = CONTENT_W;
  const boxH = showStatsStrip ? 356 : 444;

  drawRoundedRect(ctx, boxX, boxY, boxW, boxH, 16);
  ctx.fillStyle = palette.plotBg;
  ctx.fill();
  ctx.strokeStyle = palette.plotBorder;
  ctx.lineWidth = 1.25;
  ctx.stroke();

  const innerPadLeft = 24;
  const innerPadRight = isCompare ? 104 : 24;
  const innerPadTop = 34;
  const innerPadBottom = 40;
  const plotLeft = boxX + innerPadLeft;
  const plotTop = boxY + innerPadTop;
  const plotW = boxW - innerPadLeft - innerPadRight;
  const plotH = boxH - innerPadTop - innerPadBottom;
  const xFor = (i: number) => plotLeft + (i / Math.max(1, prices.length - 1)) * plotW;

  // Horizontal grid lines (25%, 50%, 75%)
  ctx.save();
  ctx.strokeStyle = palette.gridColor;
  ctx.lineWidth = 1;
  for (const frac of [0.25, 0.5, 0.75]) {
    const gy = Math.round(plotTop + frac * plotH) + 0.5;
    ctx.beginPath();
    ctx.moveTo(plotLeft, gy);
    ctx.lineTo(plotLeft + plotW, gy);
    ctx.stroke();
  }
  ctx.restore();

  // ── Large, Unintrusive Centered Watermark (drawn BEHIND the curve) ──
  ctx.save();
  const wmCenterX = boxX + boxW / 2;
  const wmCenterY = plotTop + plotH * 0.5;
  ctx.font = fontSpec(900, 62);
  ctx.fillStyle = palette.watermarkText;
  ctx.textBaseline = 'middle';
  fillTrackedText(ctx, 'citadelwire.com', wmCenterX, wmCenterY - 8, 2.5);

  ctx.font = fontSpec(800, 13);
  ctx.fillStyle = palette.watermarkSub;
  fillTrackedText(ctx, 'INDEPENDENT GLOBAL NEWS & MARKETS', wmCenterX, wmCenterY + 32, 3.6);
  ctx.restore();

  // ── Plot Curves & Axes ──
  if (isCompare && options.compareSeries && prices.length >= 2) {
    const seriesList = options.compareSeries;
    let minVal = 0;
    let maxVal = 0;
    for (const s of seriesList) {
      for (let i = 0; i < s.points.length; i++) {
        const v = s.points[i][1];
        if (v < minVal) minVal = v;
        if (v > maxVal) maxVal = v;
      }
    }
    if (maxVal === minVal) {
      maxVal += 1;
      minVal -= 1;
    }
    const range = maxVal - minVal;
    const yFor = (val: number) => plotTop + (1 - (val - minVal) / range) * plotH;

    // Dashed 0% baseline
    const zeroY = yFor(0);
    ctx.save();
    ctx.strokeStyle = palette.baselineColor;
    ctx.setLineDash([5, 5]);
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    ctx.moveTo(plotLeft, zeroY);
    ctx.lineTo(plotLeft + plotW, zeroY);
    ctx.stroke();
    ctx.restore();

    // Y-axis bounds on left edge
    ctx.font = fontSpec(700, 12, true);
    ctx.fillStyle = palette.mutedText;
    ctx.textAlign = 'left';
    ctx.fillText(formatComparePctAxis(maxVal), plotLeft + 2, plotTop - 10);
    ctx.fillText(formatComparePctAxis(minVal), plotLeft + 2, plotTop + plotH + 15);
    if (zeroY > plotTop + 20 && zeroY < plotTop + plotH - 16) {
      ctx.fillText('0%', plotLeft + 2, zeroY - 6);
    }

    // Multi-asset curves
    for (const series of seriesList) {
      if (series.points.length < 2) continue;
      ctx.beginPath();
      for (let i = 0; i < series.points.length; i++) {
        const x = xFor(i);
        const y = yFor(series.points[i][1]);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = series.color;
      ctx.lineWidth = 3;
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.stroke();
    }

    // Endpoint dots
    for (const series of seriesList) {
      const idx = Math.min(activeIdx, series.points.length - 1);
      const pt = series.points[idx];
      if (!pt) continue;
      const px = xFor(idx);
      const py = yFor(pt[1]);

      ctx.beginPath();
      ctx.arc(px, py, 8, 0, Math.PI * 2);
      ctx.fillStyle = hexToRgba(series.color, 0.24);
      ctx.fill();

      ctx.beginPath();
      ctx.arc(px, py, 4.2, 0, Math.PI * 2);
      ctx.fillStyle = series.color;
      ctx.fill();
    }

    // Right-edge color-coded ticker + % labels with collision avoidance
    const endLabels = seriesList
      .map((series) => {
        const lastPt = series.points[series.points.length - 1];
        if (!lastPt) return null;
        return {
          label: `${series.label} ${formatComparePctAxis(lastPt[1])}`,
          color: series.color,
          y: yFor(lastPt[1]),
        };
      })
      .filter((item): item is { label: string; color: string; y: number } => item !== null)
      .sort((a, b) => a.y - b.y);

    const minGap = 20;
    const minY = plotTop + 6;
    const maxY = plotTop + plotH - 4;
    for (let i = 0; i < endLabels.length; i++) {
      endLabels[i].y = Math.max(minY, Math.min(maxY, endLabels[i].y));
      if (i > 0 && endLabels[i].y - endLabels[i - 1].y < minGap) {
        endLabels[i].y = endLabels[i - 1].y + minGap;
      }
    }
    for (let i = endLabels.length - 1; i >= 0; i--) {
      if (endLabels[i].y > maxY) endLabels[i].y = maxY;
      if (i > 0 && endLabels[i].y - endLabels[i - 1].y < minGap) {
        endLabels[i - 1].y = Math.max(minY, endLabels[i].y - minGap);
      }
    }

    ctx.font = fontSpec(800, 12.5, true);
    ctx.textAlign = 'left';
    const labelX = plotLeft + plotW + 12;
    for (const item of endLabels) {
      ctx.fillStyle = item.color;
      ctx.fillText(item.label, labelX, item.y + 4);
    }
  } else if (prices.length >= 2) {
    const values = prices.map((p) => p[1]);
    let minVal = Infinity;
    let maxVal = -Infinity;
    let minIdx = 0;
    let maxIdx = 0;
    for (let i = 0; i < values.length; i++) {
      if (values[i] < minVal) {
        minVal = values[i];
        minIdx = i;
      }
      if (values[i] > maxVal) {
        maxVal = values[i];
        maxIdx = i;
      }
    }
    const range = maxVal - minVal || 1;
    const { isUp } = getChange(prices, activeIdx);
    const lineColor = isUp ? palette.up : palette.down;
    const yFor = (val: number) => plotTop + (1 - (val - minVal) / range) * plotH;

    // Dashed period-open baseline
    const openY = yFor(values[0]);
    ctx.save();
    ctx.strokeStyle = palette.baselineColor;
    ctx.setLineDash([5, 5]);
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    ctx.moveTo(plotLeft, openY);
    ctx.lineTo(plotLeft + plotW, openY);
    ctx.stroke();
    ctx.restore();

    // Area gradient fill
    const grad = ctx.createLinearGradient(0, plotTop, 0, plotTop + plotH);
    grad.addColorStop(0, isUp ? palette.upFillTop : palette.downFillTop);
    grad.addColorStop(1, isUp ? palette.upFillBottom : palette.downFillBottom);

    ctx.beginPath();
    for (let i = 0; i < values.length; i++) {
      const x = xFor(i);
      const y = yFor(values[i]);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.lineTo(xFor(values.length - 1), plotTop + plotH);
    ctx.lineTo(xFor(0), plotTop + plotH);
    ctx.closePath();
    ctx.fillStyle = grad;
    ctx.fill();

    // Main price curve
    ctx.beginPath();
    for (let i = 0; i < values.length; i++) {
      const x = xFor(i);
      const y = yFor(values[i]);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.strokeStyle = lineColor;
    ctx.lineWidth = 2.85;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.stroke();

    // High (H) and Low (L) dots + callout labels
    if (maxVal > minVal) {
      const hx = xFor(maxIdx);
      const hy = yFor(maxVal);
      const lx = xFor(minIdx);
      const ly = yFor(minVal);

      ctx.beginPath();
      ctx.arc(hx, hy, 4.2, 0, Math.PI * 2);
      ctx.fillStyle = palette.up;
      ctx.fill();

      const highLabel = `H ${formatValue(maxVal, options.unit, options.isYield)}`;
      ctx.font = fontSpec(700, 12.5, true);
      const highW = ctx.measureText(highLabel).width;
      const highX = Math.max(plotLeft, Math.min(plotLeft + plotW - highW, hx - highW / 2));
      ctx.fillStyle = palette.up;
      ctx.textAlign = 'left';
      ctx.fillText(highLabel, highX, Math.max(boxY + 20, hy - 10));

      ctx.beginPath();
      ctx.arc(lx, ly, 4.2, 0, Math.PI * 2);
      ctx.fillStyle = palette.down;
      ctx.fill();

      const lowLabel = `L ${formatValue(minVal, options.unit, options.isYield)}`;
      const lowW = ctx.measureText(lowLabel).width;
      const lowX = Math.max(plotLeft, Math.min(plotLeft + plotW - lowW, lx - lowW / 2));
      ctx.fillStyle = palette.down;
      ctx.fillText(lowLabel, lowX, Math.min(plotTop + plotH + 16, ly + 18));
    }

    // Glowing endpoint dot
    const lastX = xFor(activeIdx);
    const lastY = yFor(values[activeIdx]);
    ctx.beginPath();
    ctx.arc(lastX, lastY, 9, 0, Math.PI * 2);
    ctx.fillStyle = hexToRgba(lineColor, 0.25);
    ctx.fill();

    ctx.beginPath();
    ctx.arc(lastX, lastY, 4.5, 0, Math.PI * 2);
    ctx.fillStyle = lineColor;
    ctx.fill();
  }

  // X-axis date/time ticks
  if (prices.length >= 2) {
    const tickCount = 6;
    ctx.font = fontSpec(600, 12, true);
    ctx.fillStyle = palette.subtleText;
    for (let t = 0; t < tickCount; t++) {
      const idx = Math.round((t / (tickCount - 1)) * (prices.length - 1));
      const tx = xFor(idx);
      const label = t === tickCount - 1 ? 'Now' : formatAxisTick(prices[idx][0], options.spanDays);
      ctx.textAlign = t === 0 ? 'left' : t === tickCount - 1 ? 'right' : 'center';
      ctx.fillText(label, tx, boxY + boxH - 12);
    }
  }

  // ── Key Performance Stats Strip (Single-Asset Mode) ──
  if (showStatsStrip && options.stats) {
    const stats = options.stats;
    const stripY = boxY + boxH + 16;
    const stripH = 66;
    const hasVolumeOrRange =
      options.unit === 'USD' &&
      (stats.volume24h !== null || (stats.low24h !== null && stats.high24h !== null));

    const pctItems: Array<{ label: string; value: number | null | undefined }> = [
      { label: '24H', value: stats.priceChangePct24h },
      { label: '7D', value: stats.priceChangePct7d },
      { label: '30D', value: stats.priceChangePct30d },
      { label: '1Y', value: stats.priceChangePct1y },
      { label: '5Y', value: stats.priceChangePct5y },
    ];

    const gap = 12;
    const extraW = hasVolumeOrRange ? 260 : 0;
    const pctTotalW = CONTENT_W - (hasVolumeOrRange ? extraW + gap : 0);
    const cellW = (pctTotalW - gap * (pctItems.length - 1)) / pctItems.length;

    pctItems.forEach((item, idx) => {
      const cx = PAD_X + idx * (cellW + gap);
      drawRoundedRect(ctx, cx, stripY, cellW, stripH, 12);
      ctx.fillStyle = palette.statBg;
      ctx.fill();
      ctx.strokeStyle = palette.statBorder;
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.font = fontSpec(700, 11);
      ctx.fillStyle = palette.subtleText;
      ctx.textAlign = 'center';
      ctx.fillText(item.label, cx + cellW / 2, stripY + 23);

      const valid = item.value !== null && item.value !== undefined && Number.isFinite(item.value);
      ctx.font = fontSpec(800, 17, true);
      ctx.fillStyle = !valid
        ? palette.subtleText
        : item.value! >= 0
          ? palette.up
          : palette.down;
      ctx.fillText(valid ? formatPctCompact(item.value!) : '—', cx + cellW / 2, stripY + 49);
    });

    if (hasVolumeOrRange) {
      const ex = PAD_X + pctTotalW + gap;
      drawRoundedRect(ctx, ex, stripY, extraW, stripH, 12);
      ctx.fillStyle = palette.statBg;
      ctx.fill();
      ctx.strokeStyle = palette.statBorder;
      ctx.lineWidth = 1;
      ctx.stroke();

      const hasRange = stats.low24h !== null && stats.high24h !== null;
      const topLabel = hasRange ? '24H RANGE' : '24H VOLUME';
      const valText = hasRange
        ? `${options.isYield ? formatYield(stats.low24h!) : formatPricePrecise(stats.low24h!)} – ${options.isYield ? formatYield(stats.high24h!) : formatPricePrecise(stats.high24h!)}`
        : formatCompactUsd(stats.volume24h!);

      ctx.font = fontSpec(700, 11);
      ctx.fillStyle = palette.subtleText;
      ctx.textAlign = 'center';
      ctx.fillText(topLabel, ex + extraW / 2, stripY + 23);

      let rangeFontSize = 14.5;
      ctx.font = fontSpec(700, rangeFontSize, true);
      while (rangeFontSize > 10.5 && ctx.measureText(valText).width > extraW - 22) {
        rangeFontSize -= 1;
        ctx.font = fontSpec(700, rangeFontSize, true);
      }
      ctx.fillStyle = palette.text;
      ctx.fillText(valText, ex + extraW / 2, stripY + 48);
    }
  }

  // ── Bottom Brand Footer ──
  const footerRuleY = HEIGHT - 54;
  ctx.strokeStyle = palette.ruleColor;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(PAD_X, footerRuleY);
  ctx.lineTo(PAD_X + CONTENT_W, footerRuleY);
  ctx.stroke();

  const footerTextY = HEIGHT - 22;
  ctx.font = fontSpec(900, 15);
  ctx.fillStyle = palette.text;
  ctx.textAlign = 'left';
  const brandTitle = 'CITADEL WIRE';
  ctx.fillText(brandTitle, PAD_X, footerTextY);
  const brandTitleW = ctx.measureText(brandTitle).width;

  ctx.font = fontSpec(500, 13.5);
  ctx.fillStyle = palette.mutedText;
  ctx.fillText('  ·  Independent Global News & Markets', PAD_X + brandTitleW, footerTextY);

  // Right side: gold citadelwire.com + subtle data source
  const domainText = 'citadelwire.com';
  ctx.font = fontSpec(800, 16);
  ctx.fillStyle = palette.brandGold;
  ctx.textAlign = 'right';
  ctx.fillText(domainText, PAD_X + CONTENT_W, footerTextY);
  const domainW = ctx.measureText(domainText).width;

  const sourceText = 'Hyperliquid + Citadel Wire Archive   ·   ';
  ctx.font = fontSpec(500, 12);
  ctx.fillStyle = palette.subtleText;
  ctx.fillText(sourceText, PAD_X + CONTENT_W - domainW, footerTextY - 0.5);

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('Failed to encode chart screenshot PNG'));
    }, 'image/png');
  });
}

function isTouchMobileDevice(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;
  return (
    window.matchMedia('(pointer: coarse)').matches ||
    /iPhone|iPad|iPod|Android/i.test(navigator.userAgent)
  );
}

function buildChartFilename(options: ChartScreenshotOptions): string {
  const datePart = new Date().toISOString().slice(0, 10);
  const spanSlug = options.spanLabel.toLowerCase().replace(/[^a-z0-9]+/g, '');
  if (options.compareMode && options.compareSeries && options.compareSeries.length > 0) {
    const tickers = options.compareSeries
      .map((s) => s.label.toLowerCase().replace(/[^a-z0-9]+/g, ''))
      .join('-');
    return `citadelwire-compare-${tickers}-${spanSlug}-${datePart}.png`;
  }
  const assetSlug = options.shortLabel.toLowerCase().replace(/[^a-z0-9]+/g, '');
  const denomSuffix =
    !options.isYield && options.unit !== 'USD'
      ? `-in-${options.unit.toLowerCase()}`
      : '';
  return `citadelwire-${assetSlug}${denomSuffix}-${spanSlug}-${datePart}.png`;
}

/**
 * Generate and share/download a high-resolution 2× PNG chart screenshot:
 * - On mobile / tablet touch devices (iOS, iPadOS, Android), opens the native
 *   Share Sheet with only `{ files: [file] }` so iOS displays "Save Image"
 *   (to Camera Roll) plus one-tap social sharing.
 * - On desktop (or browsers without file-sharing support), downloads the PNG directly.
 */
export async function downloadChartScreenshot(
  options: ChartScreenshotOptions,
): Promise<ShareScreenshotResult> {
  const blob = await renderChartScreenshotPng(options);
  const filename = buildChartFilename(options);

  if (
    isTouchMobileDevice() &&
    typeof navigator !== 'undefined' &&
    typeof navigator.share === 'function' &&
    typeof File !== 'undefined'
  ) {
    const file = new File([blob], filename, { type: 'image/png' });
    const shareData: ShareData = { files: [file] };
    const canShareFiles =
      typeof navigator.canShare === 'function' ? navigator.canShare(shareData) : false;

    if (canShareFiles) {
      try {
        // Passing only `files` (no `text`/`url`) ensures iOS shows "Save Image" to Camera Roll.
        await navigator.share(shareData);
        return 'shared';
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          return 'cancelled';
        }
        // Fall through to direct download on any other error
      }
    }
  }

  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.rel = 'noopener';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 10_000);

  return 'downloaded';
}
