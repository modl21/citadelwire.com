import { memo, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useInView } from 'react-intersection-observer';
import { Bitcoin, TrendingUp, TrendingDown, LineChart, Droplets, Landmark, Gauge, Maximize2 } from 'lucide-react';
import { Skeleton } from '@/components/ui/skeleton';
import { MarketChartCanvas } from '@/components/MarketChartCanvas';
import { MarketChartModal, RangePositionBar, type ActiveChartKey } from '@/components/MarketChartModal';
import {
  CHART_SPANS,
  MARKETS,
  useCoinChart,
  useCoinStats,
  getChange,
  formatPricePrecise,
  formatYield,
  formatYieldChange,
  type CoinStats,
  type HyperliquidMarketConfig,
} from '@/lib/chartUtils';
import {
  fetchDailyPriceArchive,
  fetchMarketsSnapshot,
  isMarketsSnapshotFresh,
  sliceArchiveDailySeries,
} from '@/lib/marketsSnapshot';
import { useLocalStorage } from '@/hooks/useLocalStorage';
import { cn } from '@/lib/utils';

// IntersectionObserver respects the scrollable rail's clipping rectangle.
// The library pools observers; hidden rails disconnect entirely. Keep panels
// mounted for range selection/cache, but only fetch or draw visible panels.
function useVisiblePanel(enabled: boolean) {
  const { ref, inView } = useInView({ skip: !enabled, fallbackInView: true, rootMargin: '150px 0px' });
  return { ref, active: enabled && inView };
}

// ── Change Indicator (reacts live to scrubbed index) ─────────

function ChangeIndicator({
  prices,
  hoverIdx,
  isYield = false,
  isHashrate = false,
}: {
  prices: number[][];
  hoverIdx: number | null;
  isYield?: boolean;
  isHashrate?: boolean;
}) {
  const { change, pct, isUp } = getChange(prices, hoverIdx);
  const sign = isUp ? '+' : '';

  return (
    <div className={`flex items-center gap-1 ${isUp ? 'text-emerald-400' : 'text-red-400'}`}>
      {isUp ? <TrendingUp className="h-3 w-3 shrink-0" /> : <TrendingDown className="h-3 w-3 shrink-0" />}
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
  modalKey: ActiveChartKey;
  title: string;
  icon: React.ReactNode;
  accentColor: string;
  activeAccent: string;
  sourceUrl: string;
  isYield?: boolean;
  enabled: boolean;
  onExpand: (key: ActiveChartKey) => void;
}

function ChartPanel({
  market,
  modalKey,
  title,
  icon,
  accentColor,
  activeAccent,
  sourceUrl,
  isYield = false,
  enabled,
  onExpand,
}: ChartPanelProps) {
  const [storedIdx, setStoredIdx] = useLocalStorage<number>('citadel-wire:chart-span-idx', 2);
  const activeIdx = storedIdx >= 0 && storedIdx < CHART_SPANS.length ? storedIdx : 2;
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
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
          <button
            type="button"
            onClick={() => onExpand(modalKey)}
            title={`Expand ${title} chart`}
            aria-label={`Expand ${title} chart`}
            className="rounded p-0.5 text-muted-foreground/45 hover:bg-muted/40 hover:text-foreground transition-colors"
          >
            <Maximize2 className="h-3 w-3" />
          </button>
        </div>
        {/* Time span tabs (persisted across visits) */}
        <div className="flex items-center justify-between gap-0.5">
          {CHART_SPANS.map((s, i) => (
            <button
              key={s.label}
              type="button"
              onClick={() => {
                setHoverIdx(null);
                setStoredIdx(i);
              }}
              className={cn(
                'px-1 xl:px-1.5 py-0.5 rounded text-[9.5px] xl:text-[10px] font-semibold transition-colors',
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
          <MarketChartCanvas
            prices={prices}
            accentColor={accentColor}
            spanDays={span.days}
            isYield={isYield}
            enabled={active}
            onHoverIndexChange={setHoverIdx}
          />
        )}
      </div>

      {/* Live-updating Change indicator footer */}
      {prices && prices.length >= 2 && (
        <div className="px-3 pb-2.5">
          <ChangeIndicator prices={prices} hoverIdx={hoverIdx} isYield={isYield} />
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

function PctBadge({ value }: { value: number | null | undefined }) {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return <span className="text-muted-foreground/30">—</span>;
  }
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

        {/* Visual 24h Range progress bar */}
        {stats.low24h !== null && stats.high24h !== null && (
          <div className="py-1.5">
            <RangePositionBar
              low={stats.low24h}
              high={stats.high24h}
              current={stats.currentPrice}
              isYield={isYield}
              compact
            />
          </div>
        )}

        {/* Performance */}
        <StatRow label="24h" value={<PctBadge value={stats.priceChangePct24h} />} />
        <StatRow label="7d" value={<PctBadge value={stats.priceChangePct7d} />} />
        <StatRow label="30d" value={<PctBadge value={stats.priceChangePct30d} />} />
        <StatRow label="1Y" value={<PctBadge value={stats.priceChangePct1y} />} />
        <StatRow label="5Y" value={<PctBadge value={stats.priceChangePct5y} />} />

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

function useMempoolHashrate(days: number, enabled: boolean) {
  const baseQuery = useQuery<number[][]>({
    queryKey: ['mempool-hashrate', days],
    queryFn: async () => {
      const snapshot = await fetchMarketsSnapshot();
      const staticSeries = snapshot?.charts?.HASHRATE?.[String(days)];
      const maxAge = days >= 180 ? 6 * 60 * 60 * 1000 : 45 * 60 * 1000;
      if (staticSeries && staticSeries.length >= 2 && isMarketsSnapshotFresh(snapshot, maxAge)) {
        return staticSeries;
      }

      try {
        const span = days === 1 ? '1d' : days === 7 ? '1w' : days === 30 ? '1m' : days === 180 ? '6m' : days <= 365 ? '1y' : 'all';
        const res = await fetch(`https://mempool.space/api/v1/mining/hashrate/${span}`, {
          signal: AbortSignal.timeout(span === 'all' ? 12000 : 8000),
        });
        if (!res.ok) throw new Error('Failed to fetch hashrate');
        const data: unknown = await res.json();
        if (!data || typeof data !== 'object') throw new Error('Invalid hashrate response');
        const hashrates = Array.isArray((data as Record<string, unknown>).hashrates) ? (data as Record<string, unknown[]>).hashrates : [];
        const cutoffMs = days > 365 ? Date.now() - days * 24 * 60 * 60 * 1000 : 0;

        const liveSeries = hashrates.flatMap((entry) => {
          if (!entry || typeof entry !== 'object') return [];
          const record = entry as Record<string, unknown>;
          const timestamp = typeof record.timestamp === 'number' ? record.timestamp : null;
          const avgHashrate = typeof record.avgHashrate === 'number' && Number.isFinite(record.avgHashrate) ? record.avgHashrate : null;
          if (timestamp === null || avgHashrate === null || avgHashrate <= 0) return [];
          const tsMs = timestamp * 1000;
          if (tsMs < cutoffMs) return [];
          return [[tsMs, avgHashrate / 1e18] as [number, number]];
        });
        if (liveSeries.length >= 2) {
          return liveSeries;
        }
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

  // On-demand Option B upgrade: lazily load /archive/prices.json once on 5Y
  // to upgrade the instant weekly preview to full daily hashrate granularity.
  const dailyArchiveQuery = useQuery<number[][] | null>({
    queryKey: ['mempool-hashrate-daily-archive', days],
    queryFn: async () => {
      const archive = await fetchDailyPriceArchive();
      return sliceArchiveDailySeries(archive, 'HASHRATE', days);
    },
    enabled: enabled && days > 365,
    staleTime: 30 * 60 * 1000,
    gcTime: 60 * 60 * 1000,
    retry: 0,
    refetchOnMount: false,
  });

  const data = useMemo(() => {
    const base = baseQuery.data;
    const daily = days > 365 ? dailyArchiveQuery.data : null;
    if (daily && daily.length > (base?.length ?? 0)) {
      const latestBase = base?.[base.length - 1];
      const latestDaily = daily[daily.length - 1];
      if (latestBase && latestDaily && latestBase[0] > latestDaily[0]) {
        return [...daily, latestBase];
      }
      return daily;
    }
    return base;
  }, [baseQuery.data, dailyArchiveQuery.data, days]);

  return {
    ...baseQuery,
    data,
  };
}

function MempoolHashrateChart({ enabled }: { enabled: boolean }) {
  const [storedIdx, setStoredIdx] = useLocalStorage<number>('citadel-wire:chart-span-idx', 2);
  const activeIdx = storedIdx >= 0 && storedIdx < CHART_SPANS.length ? storedIdx : 2;
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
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
        <div className="flex items-center justify-between gap-0.5">
          {CHART_SPANS.map((s, i) => (
            <button
              key={s.label}
              type="button"
              onClick={() => {
                setHoverIdx(null);
                setStoredIdx(i);
              }}
              className={cn(
                'px-1 xl:px-1.5 py-0.5 rounded text-[9.5px] xl:text-[10px] font-semibold transition-colors',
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
          <MarketChartCanvas
            prices={hashrateSeries}
            accentColor="#34d399"
            spanDays={span.days}
            isHashrate
            enabled={active}
            onHoverIndexChange={setHoverIdx}
          />
        )}
      </div>

      {hashrateSeries && hashrateSeries.length >= 2 && (
        <div className="px-3 pb-2.5">
          <ChangeIndicator prices={hashrateSeries} hoverIdx={hoverIdx} isHashrate />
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
            {Array.from({ length: 5 }).map((_, i) => (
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
        <StatsSkeleton />
      )}
    </div>
  );
}

// ── Sidebar Exports ──────────────────────────────────────────

export const BTCSidebarCharts = memo(function BTCSidebarCharts({ enabled = true }: { enabled?: boolean }) {
  const [expandedKey, setExpandedKey] = useState<ActiveChartKey | null>(null);

  return (
    <div className="space-y-3">
      <ChartPanel
        enabled={enabled}
        market={MARKETS.BTC}
        modalKey="BTC"
        title="Bitcoin"
        icon={<Bitcoin className="h-3.5 w-3.5 text-amber-500" />}
        accentColor="#f59e0b"
        activeAccent="bg-amber-500/20 text-amber-400"
        sourceUrl="https://app.hyperliquid.xyz/trade/BTC"
        onExpand={setExpandedKey}
      />
      <MarketStatsPanel market={MARKETS.BTC} symbol="BTC" accentColor="#f59e0b" enabled={enabled} />

      <ChartPanel
        enabled={enabled}
        market={MARKETS.SP500}
        modalKey="SP500"
        title="S&P 500"
        icon={<LineChart className="h-3.5 w-3.5 text-sky-400" />}
        accentColor="#38bdf8"
        activeAccent="bg-sky-500/20 text-sky-400"
        sourceUrl="https://app.hyperliquid.xyz/trade/xyz:SP500"
        onExpand={setExpandedKey}
      />
      <MarketStatsPanel market={MARKETS.SP500} symbol="SP500" accentColor="#38bdf8" enabled={enabled} />

      <ChartPanel
        enabled={enabled}
        market={MARKETS.US10Y}
        modalKey="US10Y"
        title="US 10Y Treasury"
        icon={<Landmark className="h-3.5 w-3.5 text-violet-400" />}
        accentColor="#a78bfa"
        activeAccent="bg-violet-500/20 text-violet-300"
        sourceUrl="https://app.hyperliquid.xyz/trade/para:10Y"
        isYield
        onExpand={setExpandedKey}
      />
      <MarketStatsPanel market={MARKETS.US10Y} symbol="10Y" accentColor="#a78bfa" enabled={enabled} isYield />

      <MarketChartModal activeKey={expandedKey} onActiveKeyChange={setExpandedKey} />
    </div>
  );
});

export const XAUTSidebarCharts = memo(function XAUTSidebarCharts({ enabled = true }: { enabled?: boolean }) {
  const [expandedKey, setExpandedKey] = useState<ActiveChartKey | null>(null);

  return (
    <div className="space-y-3">
      <ChartPanel
        enabled={enabled}
        market={MARKETS.XAUT}
        modalKey="XAUT"
        title="Gold"
        icon={<span className="text-yellow-500 text-[11px] font-bold leading-none">Au</span>}
        accentColor="#eab308"
        activeAccent="bg-yellow-500/20 text-yellow-500"
        sourceUrl="https://app.hyperliquid.xyz/trade/xyz:GOLD"
        onExpand={setExpandedKey}
      />
      <MarketStatsPanel market={MARKETS.XAUT} symbol="XAUT" accentColor="#eab308" enabled={enabled} />

      <ChartPanel
        enabled={enabled}
        market={MARKETS.BRENTOIL}
        modalKey="BRENTOIL"
        title="Brent Oil"
        icon={<Droplets className="h-3.5 w-3.5 text-orange-400" />}
        accentColor="#fb923c"
        activeAccent="bg-orange-500/20 text-orange-400"
        sourceUrl="https://app.hyperliquid.xyz/trade/xyz:BRENTOIL"
        onExpand={setExpandedKey}
      />
      <MarketStatsPanel market={MARKETS.BRENTOIL} symbol="BRENTOIL" accentColor="#fb923c" enabled={enabled} />

      <MempoolHashrateChart enabled={enabled} />
      <MempoolStatsPanel enabled={enabled} />

      <MarketChartModal activeKey={expandedKey} onActiveKeyChange={setExpandedKey} />
    </div>
  );
});
