import { memo, useState, useRef, useCallback, useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useInView } from 'react-intersection-observer';
import { Bitcoin, TrendingUp, TrendingDown, LineChart, Droplets, Landmark, Gauge } from 'lucide-react';
import { Skeleton } from '@/components/ui/skeleton';
import { CHART_SPANS, MARKETS, useCoinChart, useCoinStats, getChange, formatPricePrecise, formatYield, formatYieldChange, type CoinStats, type HyperliquidMarketConfig } from '@/lib/chartUtils';
import { fetchMarketsSnapshot, isMarketsSnapshotFresh } from '@/lib/marketsSnapshot';
import { cn } from '@/lib/utils';

// IntersectionObserver respects the scrollable rail's clipping rectangle.
// The library pools observers; hidden rails disconnect entirely. Keep panels
// mounted for range selection/cache, but only fetch or draw visible panels.
function useVisiblePanel(enabled: boolean) {
  const { ref, inView } = useInView({ skip: !enabled, fallbackInView: true });
  return { ref, active: enabled && inView };
}

// ── Responsive Sparkline Canvas ──────────────────────────────

function formatCrosshairTimestamp(tsMs: number, spanDays: number): string {
  const d = new Date(tsMs);
  if (spanDays <= 1) {
    return d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: false });
  }
  if (spanDays >= 180) {
    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: '2-digit' });
  }
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

const SidebarSparkline = memo(function SidebarSparkline({
  prices,
  accentColor,
  enabled,
  spanDays = 30,
  isYield = false,
  isHashrate = false,
}: {
  prices: number[][];
  accentColor: string;
  enabled: boolean;
  spanDays?: number;
  isYield?: boolean;
  isHashrate?: boolean;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const hoverIdxRef = useRef<number | null>(null);

  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container || prices.length < 2) return;

    const rect = container.getBoundingClientRect();
    const width = rect.width;
    const height = rect.height;
    if (width <= 0 || height <= 0) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    ctx.scale(dpr, dpr);

    const values = prices.map((p) => p[1]);
    const min = Math.min(...values);
    const max = Math.max(...values);
    const range = max - min || 1;
    const { isUp } = getChange(prices);

    const lineColor = isUp ? '#22c55e' : '#ef4444';

    const padTop = 14;
    const padBottom = 20;
    const chartW = width;
    const chartH = height - padTop - padBottom;

    // Gradient fill
    const gradient = ctx.createLinearGradient(0, padTop, 0, height - padBottom);
    if (isUp) {
      gradient.addColorStop(0, 'rgba(34, 197, 94, 0.15)');
      gradient.addColorStop(1, 'rgba(34, 197, 94, 0.01)');
    } else {
      gradient.addColorStop(0, 'rgba(239, 68, 68, 0.15)');
      gradient.addColorStop(1, 'rgba(239, 68, 68, 0.01)');
    }

    ctx.beginPath();
    for (let i = 0; i < values.length; i++) {
      const x = (i / (values.length - 1)) * chartW;
      const y = padTop + (1 - (values[i] - min) / range) * chartH;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.lineTo(chartW, padTop + chartH);
    ctx.lineTo(0, padTop + chartH);
    ctx.closePath();
    ctx.fillStyle = gradient;
    ctx.fill();

    // Line
    ctx.beginPath();
    for (let i = 0; i < values.length; i++) {
      const x = (i / (values.length - 1)) * chartW;
      const y = padTop + (1 - (values[i] - min) / range) * chartH;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.strokeStyle = lineColor;
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Price labels
    const computedStyle = getComputedStyle(document.documentElement);
    const mutedFg = computedStyle.getPropertyValue('--muted-foreground').trim();
    const labelColor = mutedFg ? `hsl(${mutedFg} / 0.6)` : 'rgba(150,150,150,0.6)';

    const formatValue = (value: number) => {
      if (isYield) return formatYield(value);
      if (isHashrate) return formatHashrate(value);
      return `$${value.toLocaleString('en-US', { maximumFractionDigits: value < 200 ? 2 : 0 })}`;
    };

    const hoverIdx = hoverIdxRef.current;

    if (hoverIdx !== null && hoverIdx >= 0 && hoverIdx < prices.length) {
      const [ts, val] = prices[hoverIdx];
      const hx = (hoverIdx / (values.length - 1)) * chartW;
      const hy = padTop + (1 - (val - min) / range) * chartH;

      // Vertical hairline
      ctx.save();
      ctx.strokeStyle = mutedFg ? `hsl(${mutedFg} / 0.4)` : 'rgba(180,180,180,0.4)';
      ctx.setLineDash([2, 2]);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(hx, padTop);
      ctx.lineTo(hx, padTop + chartH);
      ctx.stroke();
      ctx.restore();

      // Active point dot
      ctx.beginPath();
      ctx.arc(hx, hy, 3, 0, Math.PI * 2);
      ctx.fillStyle = accentColor;
      ctx.fill();

      // Date on top-left, exact hovered price on top-right
      ctx.fillStyle = labelColor;
      ctx.font = '600 9px Inter Variable, Inter, system-ui, sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(formatCrosshairTimestamp(ts, spanDays), 4, padTop - 3);

      ctx.fillStyle = accentColor;
      ctx.font = 'bold 10px Inter Variable, Inter, system-ui, sans-serif';
      ctx.textAlign = 'right';
      ctx.fillText(formatValue(val), chartW - 4, padTop - 3);

      ctx.fillStyle = labelColor;
      ctx.font = '9px Inter Variable, Inter, system-ui, sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(formatValue(min), 4, padTop + chartH + 12);
    } else {
      ctx.fillStyle = labelColor;
      ctx.font = '9px Inter Variable, Inter, system-ui, sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(formatValue(max), 4, padTop - 3);
      ctx.fillText(formatValue(min), 4, padTop + chartH + 12);

      // Current price
      ctx.fillStyle = accentColor;
      ctx.font = 'bold 10px Inter Variable, Inter, system-ui, sans-serif';
      ctx.textAlign = 'right';
      const last = values[values.length - 1];
      ctx.fillText(formatValue(last), chartW - 4, padTop - 3);
    }
  }, [prices, accentColor, spanDays, isYield, isHashrate]);

  const handlePointerMove = useCallback((event: React.PointerEvent<HTMLDivElement>) => {
    const container = containerRef.current;
    if (!container || prices.length < 2) return;
    const rect = container.getBoundingClientRect();
    if (rect.width <= 0) return;
    const pct = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
    const idx = Math.round(pct * (prices.length - 1));
    if (hoverIdxRef.current !== idx) {
      hoverIdxRef.current = idx;
      draw();
    }
  }, [prices.length, draw]);

  const handlePointerLeave = useCallback(() => {
    if (hoverIdxRef.current !== null) {
      hoverIdxRef.current = null;
      draw();
    }
  }, [draw]);

  useEffect(() => {
    hoverIdxRef.current = null;
  }, [prices]);

  useEffect(() => {
    if (!enabled) return;
    let frame = 0;
    const scheduleDraw = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(draw);
    };
    // Coalesce data and size changes into one paint per frame, including mount.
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
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      className="w-full h-full cursor-crosshair touch-pan-y"
    >
      <canvas ref={canvasRef} className="block" />
    </div>
  );
});

// ── Change Indicator ─────────────────────────────────────────

function ChangeIndicator({ prices, isYield = false, isHashrate = false }: { prices: number[][]; isYield?: boolean; isHashrate?: boolean }) {
  const { change, pct, isUp } = getChange(prices);
  const sign = isUp ? '+' : '';

  return (
    <div className={`flex items-center gap-1 ${isUp ? 'text-emerald-400' : 'text-red-400'}`}>
      {isUp ? <TrendingUp className="h-3 w-3" /> : <TrendingDown className="h-3 w-3" />}
      <span className="text-[11px] font-bold tabular-nums">
        {isYield ? formatYieldChange(change) : isHashrate ? `${sign}${change.toFixed(2)} EH/s` : `${sign}${formatPricePrecise(change)}`}
      </span>
      <span className="text-[10px] font-semibold tabular-nums opacity-70">
        ({sign}{pct.toFixed(2)}%)
      </span>
    </div>
  );
}

// ── Single Chart Panel ───────────────────────────────────────

interface ChartPanelProps {
  market: HyperliquidMarketConfig;
  title: string;
  icon: React.ReactNode;
  accentColor: string;
  activeAccent: string;
  sourceUrl: string;
  isYield?: boolean;
  enabled: boolean;
}

function ChartPanel({ market, title, icon, accentColor, activeAccent, sourceUrl, isYield = false, enabled }: ChartPanelProps) {
  const [activeIdx, setActiveIdx] = useState(2); // default 30D
  const span = CHART_SPANS[activeIdx];
  const { ref, active } = useVisiblePanel(enabled);
  const { data: prices, isLoading } = useCoinChart(market, span.days, active);

  return (
    <div ref={ref} className="rounded-xl border border-border/30 bg-card/80 overflow-hidden">
      {/* Header */}
      <div className="px-3 py-2.5 border-b border-border/20">
        <div className="flex items-center gap-1.5 mb-1.5">
          {icon}
          <a
            href={sourceUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="text-[11px] font-semibold text-foreground/90 hover:text-foreground transition-colors"
          >
            {title}
          </a>
          <span className="text-[9px] text-muted-foreground/40 ml-auto">{isYield ? 'Yield' : 'USD'}</span>
        </div>
        {/* Time span tabs */}
        <div className="flex items-center gap-0.5">
          {CHART_SPANS.map((s, i) => (
            <button
              key={s.label}
              onClick={() => setActiveIdx(i)}
              className={cn(
                'px-1.5 py-0.5 rounded text-[10px] font-semibold transition-colors',
                i === activeIdx
                  ? activeAccent
                  : 'text-muted-foreground/40 hover:text-muted-foreground/70 hover:bg-muted/30',
              )}
            >
              {s.label}
            </button>
          ))}
        </div>
      </div>

      {/* Chart area */}
      <div className="px-1 py-2" style={{ height: 140 }}>
        {isLoading || !prices ? (
          <div className="flex items-center justify-center h-full px-2">
            <Skeleton className="h-full w-full rounded" />
          </div>
        ) : (
          <SidebarSparkline prices={prices} accentColor={accentColor} spanDays={span.days} isYield={isYield} enabled={active} />
        )}
      </div>

      {/* Change indicator footer */}
      {prices && prices.length >= 2 && (
        <div className="px-3 pb-2.5">
          <ChangeIndicator prices={prices} isYield={isYield} />
        </div>
      )}
    </div>
  );
}

// ── Stats Helpers ────────────────────────────────────────────

function formatCompact(value: number): string {
  if (value >= 1_000_000_000_000) return `$${(value / 1_000_000_000_000).toFixed(2)}T`;
  if (value >= 1_000_000_000) return `$${(value / 1_000_000_000).toFixed(2)}B`;
  if (value >= 1_000_000) return `$${(value / 1_000_000).toFixed(1)}M`;
  if (value >= 1_000) return `$${(value / 1_000).toFixed(0)}K`;
  return `$${value.toFixed(0)}`;
}

function formatSupply(value: number, symbol?: string): string {
  const s = symbol ? ` ${symbol}` : '';
  if (value >= 1_000_000_000) return `${(value / 1_000_000_000).toFixed(2)}B${s}`;
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(2)}M${s}`;
  if (value >= 1_000) return `${(value / 1_000).toFixed(1)}K${s}`;
  return `${value.toLocaleString('en-US', { maximumFractionDigits: 0 })}${s}`;
}

function PctBadge({ value }: { value: number | null }) {
  if (value === null) return <span className="text-muted-foreground/30">—</span>;
  const isUp = value >= 0;
  const sign = isUp ? '+' : '';
  return (
    <span className={cn('text-[10px] font-bold tabular-nums', isUp ? 'text-emerald-400' : 'text-red-400')}>
      {sign}{value.toFixed(2)}%
    </span>
  );
}

function StatRow({ label, value, sub }: { label: string; value: React.ReactNode; sub?: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-2 py-[3px]">
      <span className="text-[10px] text-muted-foreground/50 font-medium shrink-0">{label}</span>
      <div className="flex items-baseline gap-1.5 min-w-0 justify-end">
        <span className="text-[10px] text-foreground/80 font-semibold tabular-nums truncate">{value}</span>
        {sub}
      </div>
    </div>
  );
}

// ── Stats Panel ──────────────────────────────────────────────

interface StatsPanelProps {
  stats: CoinStats;
  symbol: string;
  accentColor: string;
  hideMarketCap?: boolean;
  hideCirculating?: boolean;
  hideMaxSupply?: boolean;
  isYield?: boolean;
}

function StatsPanel({ stats, symbol, hideMarketCap, hideCirculating, hideMaxSupply, isYield = false }: StatsPanelProps) {
  return (
    <div className="rounded-xl border border-border/30 bg-card/80 overflow-hidden">
      <div className="px-3 py-2 border-b border-border/20">
        <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground/50">
          Key Stats
        </span>
      </div>
      <div className="px-3 py-1.5 divide-y divide-border/10">
        {/* Market Cap */}
        {!hideMarketCap && stats.marketCap !== null && (
          <StatRow label="Market Cap" value={formatCompact(stats.marketCap)} />
        )}

        {/* 24h Volume */}
        {stats.volume24h !== null && (
          <StatRow label="24h Volume" value={formatCompact(stats.volume24h)} />
        )}

        {/* 24h Range */}
        {stats.low24h !== null && stats.high24h !== null && (
          <StatRow
            label="24h Range"
            value={
              <span className="text-[9px]">
                <span className="text-red-400/70">{isYield ? formatYield(stats.low24h) : formatPricePrecise(stats.low24h)}</span>
                <span className="text-muted-foreground/30 mx-0.5">–</span>
                <span className="text-emerald-400/70">{isYield ? formatYield(stats.high24h) : formatPricePrecise(stats.high24h)}</span>
              </span>
            }
          />
        )}

        {/* Performance */}
        <StatRow label="24h" value={<PctBadge value={stats.priceChangePct24h} />} />
        <StatRow label="7d" value={<PctBadge value={stats.priceChangePct7d} />} />
        <StatRow label="30d" value={<PctBadge value={stats.priceChangePct30d} />} />

        {/* ATH */}
        {stats.ath !== null && (
          <StatRow
            label="ATH"
            value={isYield ? formatYield(stats.ath) : formatPricePrecise(stats.ath)}
            sub={<PctBadge value={stats.athChangePercent} />}
          />
        )}
        {stats.athDate !== null && (
          <StatRow
            label="ATH Date"
            value={new Date(stats.athDate).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
          />
        )}

        {/* Supply */}
        {!hideCirculating && stats.circulatingSupply !== null && (
          <StatRow label="Circulating" value={formatSupply(stats.circulatingSupply, symbol)} />
        )}
        {!hideMaxSupply && stats.maxSupply !== null && (
          <StatRow label="Max Supply" value={formatSupply(stats.maxSupply, symbol)} />
        )}
      </div>
    </div>
  );
}

function StatsSkeleton() {
  return (
    <div className="rounded-xl border border-border/30 bg-card/80 overflow-hidden">
      <div className="px-3 py-2 border-b border-border/20">
        <Skeleton className="h-2.5 w-16" />
      </div>
      <div className="px-3 py-2 space-y-2.5">
        {Array.from({ length: 7 }).map((_, i) => (
          <div key={i} className="flex items-center justify-between">
            <Skeleton className="h-2 w-14" />
            <Skeleton className="h-2 w-16" />
          </div>
        ))}
      </div>
    </div>
  );
}

// ── Mempool Stats ────────────────────────────────────────────

interface MempoolStats {
  fastestFee: number | null;
  difficultyChange: number | null;
  difficultyRemainingDays: number | null;
  avgBlockFeesBtc: number | null;
  avgTxFeeSats: number | null;
}

function useMempoolStats(enabled: boolean) {
  return useQuery<MempoolStats>({
    queryKey: ['mempool-stats'],
    enabled,
    queryFn: async () => {
      try {
        const [feesRes, difficultyRes, rewardRes] = await Promise.all([
          fetch('https://mempool.space/api/v1/fees/recommended', { signal: AbortSignal.timeout(6000) }),
          fetch('https://mempool.space/api/v1/difficulty-adjustment', { signal: AbortSignal.timeout(6000) }),
          fetch('https://mempool.space/api/v1/mining/reward-stats/1m', { signal: AbortSignal.timeout(6000) }),
        ]);

        const fees: unknown = feesRes.ok ? await feesRes.json() : null;
        const difficulty: unknown = difficultyRes.ok ? await difficultyRes.json() : null;
        const reward: unknown = rewardRes.ok ? await rewardRes.json() : null;

        const fastestFee = fees && typeof fees === 'object' && typeof (fees as Record<string, unknown>).fastestFee === 'number'
          ? (fees as Record<string, number>).fastestFee
          : null;

        const difficultyRecord = difficulty && typeof difficulty === 'object' ? difficulty as Record<string, unknown> : null;
        const difficultyChange = typeof difficultyRecord?.difficultyChange === 'number' ? difficultyRecord.difficultyChange : null;
        const remainingTime = typeof difficultyRecord?.remainingTime === 'number' ? difficultyRecord.remainingTime : null;
        const difficultyRemainingDays = remainingTime !== null ? remainingTime / (24 * 60 * 60 * 1000) : null;

        const rewardRecord = reward && typeof reward === 'object' ? reward as Record<string, unknown> : null;
        const totalFee = typeof rewardRecord?.totalFee === 'string' ? Number(rewardRecord.totalFee) : NaN;
        const totalTx = typeof rewardRecord?.totalTx === 'string' ? Number(rewardRecord.totalTx) : NaN;
        const startBlock = typeof rewardRecord?.startBlock === 'number' ? rewardRecord.startBlock : NaN;
        const endBlock = typeof rewardRecord?.endBlock === 'number' ? rewardRecord.endBlock : NaN;
        const blockCount = Number.isFinite(startBlock) && Number.isFinite(endBlock) && endBlock >= startBlock
          ? endBlock - startBlock + 1
          : NaN;
        const avgBlockFeesBtc = Number.isFinite(totalFee) && Number.isFinite(blockCount) && blockCount > 0
          ? totalFee / blockCount / 100_000_000
          : null;
        const avgTxFeeSats = Number.isFinite(totalFee) && Number.isFinite(totalTx) && totalTx > 0
          ? totalFee / totalTx
          : null;

        return { fastestFee, difficultyChange, difficultyRemainingDays, avgBlockFeesBtc, avgTxFeeSats };
      } catch (err) {
        const snapshot = await fetchMarketsSnapshot();
        if (snapshot?.mempool) return snapshot.mempool;
        throw err;
      }
    },
    staleTime: 30 * 1000,
    gcTime: 10 * 60 * 1000,
    refetchInterval: enabled ? 30 * 1000 : false,
    retry: 1,
    refetchOnMount: false,
    refetchIntervalInBackground: false,
  });
}

function formatMempoolFee(value: number | null): string {
  return value === null ? '—' : `${value.toFixed(value >= 10 ? 0 : 1)} sat/vB`;
}

function formatDifficulty(value: number | null): string {
  return value === null ? '—' : `${value >= 0 ? '+' : ''}${value.toFixed(2)}%`;
}

function formatDifficultyRemaining(value: number | null): string {
  return value === null ? '—' : `${value.toFixed(1)}d`;
}

function formatBlockFees(value: number | null): string {
  return value === null ? '—' : `${value.toFixed(4)} BTC`;
}

function formatTxFee(value: number | null): string {
  return value === null ? '—' : `${value.toFixed(0)} sats`;
}

function formatHashrate(value: number | null): string {
  return value === null ? '—' : `${value.toFixed(0)} EH/s`;
}

function useMempoolHashrate(days: number, enabled: boolean) {
  return useQuery<number[][]>({
    queryKey: ['mempool-hashrate', days],
    queryFn: async () => {
      const snapshot = await fetchMarketsSnapshot();
      const staticSeries = snapshot?.charts?.HASHRATE?.[String(days)];
      const maxAge = days >= 180 ? 6 * 60 * 60 * 1000 : 45 * 60 * 1000;
      if (staticSeries && staticSeries.length >= 2 && isMarketsSnapshotFresh(snapshot, maxAge)) {
        return staticSeries;
      }

      try {
        const span = days === 1 ? '1d' : days === 7 ? '1w' : days === 30 ? '1m' : days === 180 ? '6m' : '1y';
        const res = await fetch(`https://mempool.space/api/v1/mining/hashrate/${span}`, {
          signal: AbortSignal.timeout(8000),
        });
        if (!res.ok) throw new Error('Failed to fetch hashrate');
        const data: unknown = await res.json();
        if (!data || typeof data !== 'object') throw new Error('Invalid hashrate response');
        const hashrates = Array.isArray((data as Record<string, unknown>).hashrates) ? (data as Record<string, unknown[]>).hashrates : [];

        const liveSeries = hashrates.flatMap((entry) => {
          if (!entry || typeof entry !== 'object') return [];
          const record = entry as Record<string, unknown>;
          const timestamp = typeof record.timestamp === 'number' ? record.timestamp : null;
          const avgHashrate = typeof record.avgHashrate === 'number' && Number.isFinite(record.avgHashrate) ? record.avgHashrate : null;
          if (timestamp === null || avgHashrate === null || avgHashrate <= 0) return [];
          return [[timestamp * 1000, avgHashrate / 1e18] as [number, number]];
        });
        if (liveSeries.length >= 2) return liveSeries;
      } catch {
        // Fall through to static snapshot
      }

      if (staticSeries && staticSeries.length >= 2) return staticSeries;
      throw new Error('Failed to fetch hashrate');
    },
    enabled,
    staleTime: 15 * 60 * 1000,
    gcTime: 60 * 60 * 1000,
    retry: 1,
    refetchOnMount: false,
  });
}

function MempoolHashrateChart({ enabled }: { enabled: boolean }) {
  const [activeIdx, setActiveIdx] = useState(2); // default 30D
  const span = CHART_SPANS[activeIdx];
  const { ref, active } = useVisiblePanel(enabled);
  const { data: hashrateSeries, isLoading } = useMempoolHashrate(span.days, active);

  return (
    <div ref={ref} className="rounded-xl border border-border/30 bg-card/80 overflow-hidden">
      <div className="px-3 py-2.5 border-b border-border/20">
        <div className="flex items-center gap-1.5 mb-1.5">
          <Gauge className="h-3.5 w-3.5 text-emerald-400" />
          <a
            href="https://mempool.space/mining"
            target="_blank"
            rel="noopener noreferrer"
            className="text-[11px] font-semibold text-foreground/90 hover:text-foreground transition-colors"
          >
            Hashrate
          </a>
          <span className="text-[9px] text-muted-foreground/40 ml-auto">EH/s</span>
        </div>
        <div className="flex items-center gap-0.5">
          {CHART_SPANS.map((s, i) => (
            <button
              key={s.label}
              onClick={() => setActiveIdx(i)}
              className={cn(
                'px-1.5 py-0.5 rounded text-[10px] font-semibold transition-colors',
                i === activeIdx
                  ? 'bg-emerald-500/20 text-emerald-300'
                  : 'text-muted-foreground/40 hover:text-muted-foreground/70 hover:bg-muted/30',
              )}
            >
              {s.label}
            </button>
          ))}
        </div>
      </div>

      <div className="px-1 py-2" style={{ height: 140 }}>
        {isLoading || !hashrateSeries || hashrateSeries.length < 2 ? (
          <div className="flex items-center justify-center h-full px-2">
            <Skeleton className="h-full w-full rounded" />
          </div>
        ) : (
          <SidebarSparkline prices={hashrateSeries} accentColor="#34d399" spanDays={span.days} isHashrate enabled={active} />
        )}
      </div>

      {hashrateSeries && hashrateSeries.length >= 2 && (
        <div className="px-3 pb-2.5">
          <ChangeIndicator prices={hashrateSeries} isHashrate />
        </div>
      )}
    </div>
  );
}

function MempoolStatsPanel({ enabled }: { enabled: boolean }) {
  const { ref, active } = useVisiblePanel(enabled);
  const { data, isLoading } = useMempoolStats(active);

  return (
    <div ref={ref} className="rounded-xl border border-border/30 bg-card/80 overflow-hidden">
      <div className="px-3 py-2.5 border-b border-border/20">
        <div className="flex items-center gap-1.5">
          <Gauge className="h-3.5 w-3.5 text-emerald-400" />
          <a
            href="https://mempool.space"
            target="_blank"
            rel="noopener noreferrer"
            className="text-[11px] font-semibold text-foreground/90 hover:text-foreground transition-colors"
          >
            Mempool
          </a>
          <span className="text-[9px] text-muted-foreground/40 ml-auto">mempool.space</span>
        </div>
      </div>

      <div className="px-3 py-1.5 divide-y divide-border/10">
        {isLoading || !data ? (
          <div className="space-y-2.5 py-1">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="flex items-center justify-between">
                <Skeleton className="h-2 w-20" />
                <Skeleton className="h-2 w-16" />
              </div>
            ))}
          </div>
        ) : (
          <>
            <StatRow label="Fastest Fee" value={formatMempoolFee(data.fastestFee)} />
            <StatRow label="Avg Tx Fee" value={formatTxFee(data.avgTxFeeSats)} />
            <StatRow label="Difficulty Adj" value={formatDifficulty(data.difficultyChange)} />
            <StatRow label="Next Adj In" value={formatDifficultyRemaining(data.difficultyRemainingDays)} />
            <StatRow label="Avg Block Fees" value={formatBlockFees(data.avgBlockFeesBtc)} />
          </>
        )}
      </div>
    </div>
  );
}

// Fetch stats only when their own panel is in the visible part of the rail,
// rather than launching every market's history requests on first rotation.
function MarketStatsPanel({ market, symbol, accentColor, enabled, isYield = false }: {
  market: HyperliquidMarketConfig;
  symbol: string;
  accentColor: string;
  enabled: boolean;
  isYield?: boolean;
}) {
  const { ref, active } = useVisiblePanel(enabled);
  const { data: stats } = useCoinStats(market, active);
  return (
    <div ref={ref}>
      {stats ? (
        <StatsPanel stats={stats} symbol={symbol} accentColor={accentColor} hideMarketCap hideCirculating hideMaxSupply isYield={isYield} />
      ) : (
        // Reserve space even before the query is enabled so lower panels don't
        // slide into view and all start fetching at once.
        <StatsSkeleton />
      )}
    </div>
  );
}

// ── Sidebar Exports ──────────────────────────────────────────

export const BTCSidebarCharts = memo(function BTCSidebarCharts({ enabled = true }: { enabled?: boolean }) {
  return (
    <div className="space-y-3">
      <ChartPanel
        enabled={enabled}
        market={MARKETS.BTC}
        title="Bitcoin"
        icon={<Bitcoin className="h-3.5 w-3.5 text-amber-500" />}
        accentColor="#f59e0b"
        activeAccent="bg-amber-500/20 text-amber-400"
        sourceUrl="https://app.hyperliquid.xyz/trade/BTC"
      />
      <MarketStatsPanel market={MARKETS.BTC} symbol="BTC" accentColor="#f59e0b" enabled={enabled} />

      <ChartPanel
        enabled={enabled}
        market={MARKETS.SP500}
        title="S&P 500"
        icon={<LineChart className="h-3.5 w-3.5 text-sky-400" />}
        accentColor="#38bdf8"
        activeAccent="bg-sky-500/20 text-sky-400"
        sourceUrl="https://app.hyperliquid.xyz/trade/xyz:SP500"
      />
      <MarketStatsPanel market={MARKETS.SP500} symbol="SP500" accentColor="#38bdf8" enabled={enabled} />

      <ChartPanel
        enabled={enabled}
        market={MARKETS.US10Y}
        title="US 10Y Treasury"
        icon={<Landmark className="h-3.5 w-3.5 text-violet-400" />}
        accentColor="#a78bfa"
        activeAccent="bg-violet-500/20 text-violet-300"
        sourceUrl="https://app.hyperliquid.xyz/trade/para:10Y"
        isYield
      />
      <MarketStatsPanel market={MARKETS.US10Y} symbol="10Y" accentColor="#a78bfa" enabled={enabled} isYield />
    </div>
  );
});

export const XAUTSidebarCharts = memo(function XAUTSidebarCharts({ enabled = true }: { enabled?: boolean }) {
  return (
    <div className="space-y-3">
      <ChartPanel
        enabled={enabled}
        market={MARKETS.XAUT}
        title="Gold"
        icon={<span className="text-yellow-500 text-[11px] font-bold leading-none">Au</span>}
        accentColor="#eab308"
        activeAccent="bg-yellow-500/20 text-yellow-500"
        sourceUrl="https://app.hyperliquid.xyz/trade/xyz:GOLD"
      />
      <MarketStatsPanel market={MARKETS.XAUT} symbol="XAUT" accentColor="#eab308" enabled={enabled} />

      <ChartPanel
        enabled={enabled}
        market={MARKETS.BRENTOIL}
        title="Brent Oil"
        icon={<Droplets className="h-3.5 w-3.5 text-orange-400" />}
        accentColor="#fb923c"
        activeAccent="bg-orange-500/20 text-orange-400"
        sourceUrl="https://app.hyperliquid.xyz/trade/xyz:BRENTOIL"
      />
      <MarketStatsPanel market={MARKETS.BRENTOIL} symbol="BRENTOIL" accentColor="#fb923c" enabled={enabled} />

      <MempoolHashrateChart enabled={enabled} />
      <MempoolStatsPanel enabled={enabled} />
    </div>
  );
});
