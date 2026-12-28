import { memo, useCallback, useEffect, useRef } from 'react';
import { formatYield, getChange } from '@/lib/chartUtils';

export interface CompareChartSeries {
  key: string;
  label: string;
  color: string;
  /** Pre-aligned [timestampMs, pctChangeFromStart] series matching `prices` length. */
  points: number[][];
}

export interface MarketChartCanvasProps {
  prices: number[][];
  accentColor: string;
  spanDays: number;
  enabled?: boolean;
  /** Expanded mode (modal): adds X-axis date ticks, faint horizontal guides, H/L markers, and full touch-scrub capture. */
  expanded?: boolean;
  height?: number;
  isYield?: boolean;
  isHashrate?: boolean;
  /** Optional custom value formatter (e.g. BTC / sats / oz Au denominations). */
  valueFormatter?: (value: number) => string;
  /** Optional multi-asset rebased % overlay series (0% baseline). */
  compareSeries?: CompareChartSeries[];
  onHoverIndexChange?: (idx: number | null) => void;
}

export function formatChartTimestamp(tsMs: number, spanDays: number, compact = false): string {
  const d = new Date(tsMs);
  if (spanDays <= 1) {
    return d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: false });
  }
  if (spanDays >= 180) {
    return d.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: compact ? '2-digit' : 'numeric',
    });
  }
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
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

function formatPointValue(value: number, isYield: boolean, isHashrate: boolean): string {
  if (isYield) return formatYield(value);
  if (isHashrate) return `${value.toFixed(0)} EH/s`;
  return `$${value.toLocaleString('en-US', { maximumFractionDigits: value < 200 ? 2 : 0 })}`;
}

function formatComparePctAxis(value: number): string {
  const sign = value > 0 ? '+' : '';
  if (Math.abs(value) >= 100) return `${sign}${Math.round(value)}%`;
  if (Math.abs(value) >= 10) return `${sign}${value.toFixed(0)}%`;
  return `${sign}${value.toFixed(1)}%`;
}

export const MarketChartCanvas = memo(function MarketChartCanvas({
  prices,
  accentColor,
  spanDays,
  enabled = true,
  expanded = false,
  height,
  isYield = false,
  isHashrate = false,
  valueFormatter,
  compareSeries,
  onHoverIndexChange,
}: MarketChartCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const hoverIdxRef = useRef<number | null>(null);
  const isPointerDownRef = useRef(false);
  const isTouchActiveRef = useRef(false);
  const scrubFrameRef = useRef(0);
  const touchGestureRef = useRef<{ x: number; y: number; mode: 'undecided' | 'scrub' | 'scroll' } | null>(null);

  const notifyHover = useCallback(
    (idx: number | null) => {
      if (hoverIdxRef.current !== idx) {
        hoverIdxRef.current = idx;
        onHoverIndexChange?.(idx);
      }
    },
    [onHoverIndexChange],
  );

  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container || prices.length < 2) return;

    const rect = container.getBoundingClientRect();
    const width = rect.width;
    const drawHeight = height ?? rect.height;
    if (width <= 0 || drawHeight <= 0) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(drawHeight * dpr);
    canvas.style.width = `${width}px`;
    canvas.style.height = `${drawHeight}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const isCompareMode = Boolean(compareSeries && compareSeries.length > 0);
    const padLeft = expanded ? 6 : 2;
    const padRight = isCompareMode && expanded ? 44 : expanded ? 8 : 6;
    const padTop = expanded ? 22 : 15;
    const padBottom = expanded ? 26 : 19;
    const chartW = Math.max(10, width - padLeft - padRight);
    const chartH = Math.max(10, drawHeight - padTop - padBottom);

    const computedStyle = getComputedStyle(document.documentElement);
    const mutedFg = computedStyle.getPropertyValue('--muted-foreground').trim();
    const borderCss = computedStyle.getPropertyValue('--border').trim();
    const labelColor = mutedFg ? `hsl(${mutedFg} / 0.65)` : 'rgba(150,150,150,0.65)';
    const gridColor = borderCss ? `hsl(${borderCss} / 0.35)` : 'rgba(150,150,150,0.16)';
    const baselineColor = mutedFg ? `hsl(${mutedFg} / 0.45)` : 'rgba(150,150,150,0.45)';
    const hoverIdx = hoverIdxRef.current;

    const xFor = (i: number) => padLeft + (i / (prices.length - 1)) * chartW;

    // ── Rebased Multi-Asset Compare Mode (0% baseline) ────────
    if (compareSeries && compareSeries.length > 0) {
      let minVal = 0;
      let maxVal = 0;
      for (const series of compareSeries) {
        for (let i = 0; i < series.points.length; i++) {
          const v = series.points[i][1];
          if (v < minVal) minVal = v;
          if (v > maxVal) maxVal = v;
        }
      }
      if (maxVal === minVal) {
        maxVal += 1;
        minVal -= 1;
      }
      const range = maxVal - minVal;
      const yFor = (val: number) => padTop + (1 - (val - minVal) / range) * chartH;

      // Faint horizontal guide lines
      ctx.save();
      ctx.strokeStyle = gridColor;
      ctx.lineWidth = 1;
      for (const frac of [0.25, 0.5, 0.75]) {
        const gy = Math.round(padTop + frac * chartH) + 0.5;
        ctx.beginPath();
        ctx.moveTo(padLeft, gy);
        ctx.lineTo(padLeft + chartW, gy);
        ctx.stroke();
      }
      ctx.restore();

      // Dashed 0% baseline
      const zeroY = yFor(0);
      ctx.save();
      ctx.strokeStyle = baselineColor;
      ctx.setLineDash([3, 3]);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(padLeft, zeroY);
      ctx.lineTo(padLeft + chartW, zeroY);
      ctx.stroke();
      ctx.restore();

      // Y-axis % bounds & 0% label (kept on left edge so right edge stays clean for endpoint labels)
      ctx.font = '600 9px Inter Variable, Inter, system-ui, sans-serif';
      ctx.fillStyle = labelColor;
      ctx.textAlign = 'left';
      ctx.fillText(formatComparePctAxis(maxVal), padLeft + 2, 12);
      ctx.fillText(formatComparePctAxis(minVal), padLeft + 2, padTop + chartH + 11);
      if (zeroY > padTop + 14 && zeroY < padTop + chartH - 12) {
        ctx.fillText('0%', padLeft + 2, zeroY - 4);
      }

      // Draw each asset's rebased curve
      for (const series of compareSeries) {
        if (series.points.length < 2) continue;
        ctx.beginPath();
        for (let i = 0; i < series.points.length; i++) {
          const x = xFor(i);
          const y = yFor(series.points[i][1]);
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.strokeStyle = series.color;
        ctx.lineWidth = 2.1;
        ctx.lineJoin = 'round';
        ctx.stroke();
      }

      // X-axis ticks
      const tickCount = width >= 380 ? 5 : 4;
      ctx.font = '500 9.5px Inter Variable, Inter, system-ui, sans-serif';
      ctx.fillStyle = labelColor;
      for (let t = 0; t < tickCount; t++) {
        const idx = Math.round((t / (tickCount - 1)) * (prices.length - 1));
        const tx = xFor(idx);
        const label = t === tickCount - 1 ? 'Now' : formatAxisTick(prices[idx][0], spanDays);
        ctx.textAlign = t === 0 ? 'left' : t === tickCount - 1 ? 'right' : 'center';
        ctx.fillText(label, tx, drawHeight - 4);
      }

      // Scrub crosshair + multi-series dots OR live endpoint dots
      const activeIdx =
        hoverIdx !== null && hoverIdx >= 0 && hoverIdx < prices.length
          ? hoverIdx
          : prices.length - 1;

      if (hoverIdx !== null && hoverIdx >= 0 && hoverIdx < prices.length) {
        const hx = xFor(hoverIdx);
        ctx.save();
        ctx.strokeStyle = mutedFg ? `hsl(${mutedFg} / 0.45)` : 'rgba(180,180,180,0.45)';
        ctx.setLineDash([2.5, 2.5]);
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(hx, padTop);
        ctx.lineTo(hx, padTop + chartH);
        ctx.stroke();
        ctx.restore();
      }

      for (const series of compareSeries) {
        const pt = series.points[Math.min(activeIdx, series.points.length - 1)];
        if (!pt) continue;
        const px = xFor(Math.min(activeIdx, series.points.length - 1));
        const py = yFor(pt[1]);

        ctx.beginPath();
        ctx.arc(px, py, 5.5, 0, Math.PI * 2);
        ctx.fillStyle = `${series.color}33`;
        ctx.fill();

        ctx.beginPath();
        ctx.arc(px, py, 3, 0, Math.PI * 2);
        ctx.fillStyle = series.color;
        ctx.fill();
      }

      // Right-edge color-coded ticker labels with vertical collision avoidance
      if (expanded) {
        const endLabels = compareSeries
          .map((series) => {
            const lastPt = series.points[series.points.length - 1];
            if (!lastPt) return null;
            return {
              label: series.label,
              color: series.color,
              y: yFor(lastPt[1]),
            };
          })
          .filter((item): item is { label: string; color: string; y: number } => item !== null)
          .sort((a, b) => a.y - b.y);

        const minGap = 13;
        const minY = padTop + 4;
        const maxY = padTop + chartH - 2;
        for (let i = 0; i < endLabels.length; i++) {
          endLabels[i].y = Math.max(minY, Math.min(maxY, endLabels[i].y));
          if (i > 0 && endLabels[i].y - endLabels[i - 1].y < minGap) {
            endLabels[i].y = endLabels[i - 1].y + minGap;
          }
        }
        // Pull back upward if the bottom-most label exceeded maxY
        for (let i = endLabels.length - 1; i >= 0; i--) {
          if (endLabels[i].y > maxY) {
            endLabels[i].y = maxY;
          }
          if (i > 0 && endLabels[i].y - endLabels[i - 1].y < minGap) {
            endLabels[i - 1].y = Math.max(minY, endLabels[i].y - minGap);
          }
        }

        ctx.font = '700 9.5px Inter Variable, Inter, system-ui, sans-serif';
        ctx.textAlign = 'left';
        const labelX = padLeft + chartW + 7;
        for (const item of endLabels) {
          ctx.fillStyle = item.color;
          ctx.fillText(item.label, labelX, item.y + 3);
        }
      }
      return;
    }

    // ── Single-Asset Chart Mode ───────────────────────────────
    const fmt = (val: number) =>
      valueFormatter ? valueFormatter(val) : formatPointValue(val, isYield, isHashrate);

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
    const activeEndIdx = hoverIdx !== null && hoverIdx >= 0 && hoverIdx < prices.length ? hoverIdx : prices.length - 1;
    const { isUp } = getChange(prices, activeEndIdx);
    const lineColor = isUp ? '#22c55e' : '#ef4444';
    const yFor = (val: number) => padTop + (1 - (val - minVal) / range) * chartH;

    // Faint horizontal guide lines in expanded mode
    if (expanded) {
      ctx.save();
      ctx.strokeStyle = gridColor;
      ctx.lineWidth = 1;
      for (const frac of [0.25, 0.5, 0.75]) {
        const gy = Math.round(padTop + frac * chartH) + 0.5;
        ctx.beginPath();
        ctx.moveTo(padLeft, gy);
        ctx.lineTo(padLeft + chartW, gy);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Dashed period-open baseline (prices[0][1])
    const openY = yFor(values[0]);
    ctx.save();
    ctx.strokeStyle = baselineColor;
    ctx.setLineDash([3, 3]);
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(padLeft, openY);
    ctx.lineTo(padLeft + chartW, openY);
    ctx.stroke();
    ctx.restore();

    // Area gradient fill
    const gradient = ctx.createLinearGradient(0, padTop, 0, padTop + chartH);
    if (isUp) {
      gradient.addColorStop(0, expanded ? 'rgba(34, 197, 94, 0.22)' : 'rgba(34, 197, 94, 0.16)');
      gradient.addColorStop(1, 'rgba(34, 197, 94, 0.01)');
    } else {
      gradient.addColorStop(0, expanded ? 'rgba(239, 68, 68, 0.22)' : 'rgba(239, 68, 68, 0.16)');
      gradient.addColorStop(1, 'rgba(239, 68, 68, 0.01)');
    }

    ctx.beginPath();
    for (let i = 0; i < values.length; i++) {
      const x = xFor(i);
      const y = yFor(values[i]);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.lineTo(xFor(values.length - 1), padTop + chartH);
    ctx.lineTo(xFor(0), padTop + chartH);
    ctx.closePath();
    ctx.fillStyle = gradient;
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
    ctx.lineWidth = expanded ? 1.85 : 1.5;
    ctx.lineJoin = 'round';
    ctx.stroke();

    // Peak (H) and Trough (L) markers on the curve (when not scrubbing)
    if (hoverIdx === null && maxVal > minVal) {
      const hx = xFor(maxIdx);
      const hy = yFor(maxVal);
      const lx = xFor(minIdx);
      const ly = yFor(minVal);

      if (expanded) {
        // High marker dot + compact label
        ctx.beginPath();
        ctx.arc(hx, hy, 2.75, 0, Math.PI * 2);
        ctx.fillStyle = '#22c55e';
        ctx.fill();

        const highText = `H ${fmt(maxVal)}`;
        ctx.font = '600 9.5px Inter Variable, Inter, system-ui, sans-serif';
        const highW = ctx.measureText(highText).width;
        const highX = Math.max(padLeft, Math.min(width - padRight - highW, hx - highW / 2));
        ctx.fillStyle = 'rgba(34, 197, 94, 0.85)';
        ctx.textAlign = 'left';
        ctx.fillText(highText, highX, Math.max(11, hy - 6));

        // Low marker dot + compact label
        ctx.beginPath();
        ctx.arc(lx, ly, 2.75, 0, Math.PI * 2);
        ctx.fillStyle = '#ef4444';
        ctx.fill();

        const lowText = `L ${fmt(minVal)}`;
        const lowW = ctx.measureText(lowText).width;
        const lowX = Math.max(padLeft, Math.min(width - padRight - lowW, lx - lowW / 2));
        ctx.fillStyle = 'rgba(239, 68, 68, 0.85)';
        ctx.textAlign = 'left';
        ctx.fillText(lowText, lowX, Math.min(padTop + chartH + 11, ly + 12));
      } else {
        // Compact sidebar: subtle dot on H/L + clean min/max labels
        ctx.beginPath();
        ctx.arc(hx, hy, 2, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(34, 197, 94, 0.65)';
        ctx.fill();

        ctx.beginPath();
        ctx.arc(lx, ly, 2, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(239, 68, 68, 0.65)';
        ctx.fill();
      }
    }

    // X-axis date/time ticks in expanded mode
    if (expanded) {
      const tickCount = width >= 380 ? 5 : 4;
      ctx.font = '500 9.5px Inter Variable, Inter, system-ui, sans-serif';
      ctx.fillStyle = labelColor;
      for (let t = 0; t < tickCount; t++) {
        const idx = Math.round((t / (tickCount - 1)) * (prices.length - 1));
        const tx = xFor(idx);
        const label = t === tickCount - 1 ? 'Now' : formatAxisTick(prices[idx][0], spanDays);
        ctx.textAlign = t === 0 ? 'left' : t === tickCount - 1 ? 'right' : 'center';
        ctx.fillText(label, tx, drawHeight - 4);
      }
    }

    // Active scrub crosshair OR live glowing endpoint dot
    if (hoverIdx !== null && hoverIdx >= 0 && hoverIdx < prices.length) {
      const [ts, val] = prices[hoverIdx];
      const hx = xFor(hoverIdx);
      const hy = yFor(val);

      ctx.save();
      ctx.strokeStyle = mutedFg ? `hsl(${mutedFg} / 0.45)` : 'rgba(180,180,180,0.45)';
      ctx.setLineDash([2.5, 2.5]);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(hx, padTop);
      ctx.lineTo(hx, padTop + chartH);
      ctx.stroke();
      ctx.restore();

      // Active point halo + dot
      ctx.beginPath();
      ctx.arc(hx, hy, expanded ? 6.5 : 5.5, 0, Math.PI * 2);
      ctx.fillStyle = isUp ? 'rgba(34, 197, 94, 0.22)' : 'rgba(239, 68, 68, 0.22)';
      ctx.fill();

      ctx.beginPath();
      ctx.arc(hx, hy, expanded ? 3.5 : 3, 0, Math.PI * 2);
      ctx.fillStyle = accentColor;
      ctx.fill();

      // Compact sidebar shows hovered date & value inside canvas; expanded modal shows them in header too
      if (!expanded) {
        ctx.fillStyle = labelColor;
        ctx.font = '600 9px Inter Variable, Inter, system-ui, sans-serif';
        ctx.textAlign = 'left';
        ctx.fillText(formatChartTimestamp(ts, spanDays, true), padLeft + 2, padTop - 4);

        ctx.fillStyle = accentColor;
        ctx.font = 'bold 10px Inter Variable, Inter, system-ui, sans-serif';
        ctx.textAlign = 'right';
        ctx.fillText(fmt(val), width - padRight, padTop - 4);

        ctx.fillStyle = labelColor;
        ctx.font = '9px Inter Variable, Inter, system-ui, sans-serif';
        ctx.textAlign = 'left';
        ctx.fillText(fmt(minVal), padLeft + 2, padTop + chartH + 12);
      }
    } else {
      // Live glowing endpoint dot on latest point
      const lastX = xFor(values.length - 1);
      const lastY = yFor(values[values.length - 1]);

      ctx.beginPath();
      ctx.arc(lastX, lastY, expanded ? 6.5 : 5, 0, Math.PI * 2);
      ctx.fillStyle = isUp ? 'rgba(34, 197, 94, 0.24)' : 'rgba(239, 68, 68, 0.24)';
      ctx.fill();

      ctx.beginPath();
      ctx.arc(lastX, lastY, expanded ? 3 : 2.5, 0, Math.PI * 2);
      ctx.fillStyle = lineColor;
      ctx.fill();

      if (!expanded) {
        ctx.fillStyle = labelColor;
        ctx.font = '9px Inter Variable, Inter, system-ui, sans-serif';
        ctx.textAlign = 'left';
        ctx.fillText(fmt(maxVal), padLeft + 2, padTop - 4);
        ctx.fillText(fmt(minVal), padLeft + 2, padTop + chartH + 12);

        ctx.fillStyle = accentColor;
        ctx.font = 'bold 10px Inter Variable, Inter, system-ui, sans-serif';
        ctx.textAlign = 'right';
        ctx.fillText(fmt(values[values.length - 1]), width - padRight, padTop - 4);
      }
    }
  }, [prices, accentColor, spanDays, expanded, height, isYield, isHashrate, valueFormatter, compareSeries]);

  const updateIndexFromClientX = useCallback(
    (clientX: number) => {
      const container = containerRef.current;
      if (!container || prices.length < 2) return;
      const rect = container.getBoundingClientRect();
      if (rect.width <= 0) return;
      const isCompareMode = Boolean(compareSeries && compareSeries.length > 0);
      const padLeft = expanded ? 6 : 2;
      const padRight = isCompareMode && expanded ? 44 : expanded ? 8 : 6;
      const chartW = Math.max(10, rect.width - padLeft - padRight);
      const pct = Math.max(0, Math.min(1, (clientX - rect.left - padLeft) / chartW));
      const idx = Math.round(pct * (prices.length - 1));
      if (hoverIdxRef.current !== idx) {
        hoverIdxRef.current = idx;
        cancelAnimationFrame(scrubFrameRef.current);
        scrubFrameRef.current = requestAnimationFrame(() => {
          draw();
          onHoverIndexChange?.(hoverIdxRef.current);
        });
      }
    },
    [prices.length, expanded, compareSeries, draw, onHoverIndexChange],
  );

  const clearHover = useCallback(() => {
    isPointerDownRef.current = false;
    isTouchActiveRef.current = false;
    touchGestureRef.current = null;
    cancelAnimationFrame(scrubFrameRef.current);
    if (hoverIdxRef.current !== null) {
      notifyHover(null);
      draw();
    }
  }, [notifyHover, draw]);

  const handlePointerDown = useCallback(
    (event: React.PointerEvent<HTMLDivElement>) => {
      // Expanded modal uses native non-passive Touch Events for touch pointers
      // to bypass Radix Dialog's react-remove-scroll & iOS setPointerCapture bugs.
      if (expanded && event.pointerType === 'touch') return;
      isPointerDownRef.current = true;
      if (!expanded && event.pointerType === 'touch') {
        // Defer compact sidebar touch scrubbing until horizontal intent is clear
        // so vertical rail scrolling on iOS starts with zero JS/repaint interference.
        touchGestureRef.current = { x: event.clientX, y: event.clientY, mode: 'undecided' };
        return;
      }
      updateIndexFromClientX(event.clientX);
    },
    [expanded, updateIndexFromClientX],
  );

  const handlePointerMove = useCallback(
    (event: React.PointerEvent<HTMLDivElement>) => {
      if (event.pointerType === 'touch') {
        if (expanded) return;
        if (!isPointerDownRef.current) return;
        const gesture = touchGestureRef.current;
        if (!gesture || gesture.mode === 'scroll') return;
        if (gesture.mode === 'undecided') {
          const dx = Math.abs(event.clientX - gesture.x);
          const dy = Math.abs(event.clientY - gesture.y);
          if (dy > 6 && dy >= dx) {
            gesture.mode = 'scroll';
            return;
          }
          if (dx > 8 && dx > dy * 1.4) {
            gesture.mode = 'scrub';
          } else {
            return;
          }
        }
      }
      updateIndexFromClientX(event.clientX);
    },
    [expanded, updateIndexFromClientX],
  );

  const handlePointerUpOrCancel = useCallback(
    (event: React.PointerEvent<HTMLDivElement>) => {
      if (expanded && event.pointerType === 'touch') return;
      clearHover();
    },
    [expanded, clearHover],
  );

  const handlePointerLeave = useCallback(
    (event: React.PointerEvent<HTMLDivElement>) => {
      if (event.pointerType === 'touch' || isTouchActiveRef.current) return;
      clearHover();
    },
    [clearHover],
  );

  // Native non-passive Touch Events for expanded modal charts:
  // 1) stopPropagation() prevents Radix Dialog's react-remove-scroll listener from cancelling drags on iOS
  // 2) Touch targets stay locked to the touchstart element even if the user's thumb drifts vertically off-canvas
  useEffect(() => {
    if (!expanded || !enabled) return;
    const el = containerRef.current;
    if (!el) return;

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length !== 1) return;
      e.stopPropagation();
      e.preventDefault();
      isTouchActiveRef.current = true;
      updateIndexFromClientX(e.touches[0].clientX);
    };

    const onTouchMove = (e: TouchEvent) => {
      if (!isTouchActiveRef.current || e.touches.length < 1) return;
      e.stopPropagation();
      e.preventDefault();
      updateIndexFromClientX(e.touches[0].clientX);
    };

    const onTouchEnd = () => {
      if (!isTouchActiveRef.current) return;
      clearHover();
    };

    el.addEventListener('touchstart', onTouchStart, { passive: false });
    el.addEventListener('touchmove', onTouchMove, { passive: false });
    el.addEventListener('touchend', onTouchEnd);
    el.addEventListener('touchcancel', onTouchEnd);

    return () => {
      el.removeEventListener('touchstart', onTouchStart);
      el.removeEventListener('touchmove', onTouchMove);
      el.removeEventListener('touchend', onTouchEnd);
      el.removeEventListener('touchcancel', onTouchEnd);
    };
  }, [expanded, enabled, updateIndexFromClientX, clearHover]);

  useEffect(() => {
    cancelAnimationFrame(scrubFrameRef.current);
    notifyHover(null);
  }, [prices, notifyHover]);

  useEffect(() => {
    return () => cancelAnimationFrame(scrubFrameRef.current);
  }, []);

  useEffect(() => {
    if (!enabled) return;
    let frame = 0;
    const scheduleDraw = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(draw);
    };
    scheduleDraw();
    const observer = new ResizeObserver(scheduleDraw);
    if (containerRef.current) observer.observe(containerRef.current);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [draw, enabled]);

  return (
    <div
      ref={containerRef}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUpOrCancel}
      onPointerCancel={handlePointerUpOrCancel}
      onPointerLeave={handlePointerLeave}
      className={`w-full cursor-crosshair select-none ${expanded ? 'touch-none' : 'h-full touch-pan-y'}`}
      style={height ? { height } : undefined}
    >
      <canvas ref={canvasRef} className="block" />
    </div>
  );
});
