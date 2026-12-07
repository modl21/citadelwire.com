import { memo, useCallback, useEffect, useMemo, useState } from 'react';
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
import { cn } from '@/lib/utils';

const SPAN_STORAGE_KEY = 'citadel-wire:chart-span-idx';
const SPAN_SYNC_EVENT = 'citadel-wire:chart-span-change';

function readStoredSpanIdx(): number {
  try {
    const raw = localStorage.getItem(SPAN_STORAGE_KEY);
    if (raw === null) return 2;
    const parsed = Number(JSON.parse(raw));
    return Number.isInteger(parsed) && parsed >= 0 && parsed < CHART_SPANS.length ? parsed : 2;
  } catch {
    return 2;
  }
}

/** Shared timeframe selector synced across both rails and persisted in localStorage. */
function useSharedChartSpan() {
  const [activeIdx, setActiveIdx] = useState<number>(readStoredSpanIdx);

  useEffect(() => {
    const onCustom = (event: Event) => {
      const next = (event as CustomEvent<number>).detail;
      if (Number.isInteger(next) && next >= 0 && next < CHART_SPANS.length) {
        setActiveIdx(next);
      }
    };
    const onStorage = (event: StorageEvent) => {
      if (event.key === SPAN_STORAGE_KEY) {
        setActiveIdx(readStoredSpanIdx());
      }
    };
    window.addEventListener(SPAN_SYNC_EVENT, onCustom);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(SPAN_SYNC_EVENT, onCustom);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  const selectIdx = useCallback((next: number) => {
    const safe = next >= 0 && next < CHART_SPANS.length ? next : 2;
    setActiveIdx(safe);
    try {
      localStorage.setItem(SPAN_STORAGE_KEY, JSON.stringify(safe));
    } catch {
      // Ignore storage write errors
    }
    window.dispatchEvent(new CustomEvent<number>(SPAN_SYNC_EVENT, { detail: safe }));
  }, []);

  return [activeIdx, selectIdx] as const;
}

// IntersectionObserver respects the scrollable rail's clipping rectangle.
// The library pools observers; hidden rails disconnect entirely. Keep panels
// mounted for range selection/cache, but only fetch or draw visible panels.
function useVisiblePanel(enabled: boolean) {
  const { ref, inView } = useInView({ skip: !enabled, fallbackInView: true, rootMargin: '150px 0px' });
  return { ref, active: enabled && inView };
}

// ── Shared Top Timeframe Bar ─────────────────────────────────

function SharedSpanBar({
  activeIdx,
  onChange,
}: {
  activeIdx: number;
  onChange: (idx: number) => void;
}) {
  return (
    <div
      role="tablist"
      aria-label="Chart timeframe"
      className="shrink-0 grid grid-cols-6 gap-0.5 rounded-xl border border-border/30 bg-card/80 p-1"
    >
      {CHART_SPANS.map((s, i) => (
        <button
          key={s.label}
          type="button"
          role="tab"
          aria-selected={i === activeIdx}
          onClick={() => onChange(i)}
          className={cn(
            'rounded-lg py-0.5 text-[9.5px] xl:text-[10px] font-bold tracking-wide transition-colors text-center',
            i === activeIdx
              ? 'bg-amber-500/20 text-amber-400 shadow-sm'
              : 'text-muted-foreground/45 hover:text-foreground/80 hover:bg-muted/30',
          )}
        >
          {s.label}
        </button>
      ))}
    </div>
  );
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
    <div className={`flex items-center gap-1 min-w-0 truncate ${isUp ? 'text-emerald-400' : 'text-red-400'}`}>
      {isUp ? <TrendingUp className="h-3 w-3 shrink-0" /> : <TrendingDown className="h-3 w-3 shrink-0" />}
      <span className="text-[10.5px] font-bold tabular-nums truncate">
        {isYield ? formatYieldChange(change) : isHashrate ? `${sign}${change.toFixed(1)} EH/s` : `${sign}${formatPricePrecise(change)}`}
      </span>
      <span className="text-[9.5px] font-semibold tabular-nums opacity-75 shrink-0">
        ({sign}{Math.abs(pct) >= 100 ? pct.toFixed(1) : pct.toFixed(2)}%)
      </span>
    </div>
  );
}

// ── Compact Stats Helpers ────────────────────────────────────

function formatCompactUsd(value: number): string {
  if (value >= 1_000_000_000_000) return `$${(value / 1_000_000_000_000).toFixed(2)}T`;
  if (value >= 1_000_000_000) return `$${(value / 1_000_000_000).toFixed(2)}B`;
  if (value >= 1_000_000) return `$${(value / 1_000_000).toFixed(1)}M`;
  if (value >= 1_000) return `$${(value / 1_000).toFixed(0)}K`;
  return `$${value.toFixed(0)}`;
}

function formatMiniPct(value: number): string {
  const abs = Math.abs(value);
  const sign = value >= 0 ? '+' : '';
  if (abs >= 1000) return `${sign}${Math.round(value)}%`;
  if (abs >= 100) return `${sign}${value.toFixed(0)}%`;
  if (abs >= 10) return `${sign}${value.toFixed(1)}%`;
  return `${sign}${value.toFixed(2)}%`;
}

function MiniPctCell({ label, value }: { label: string; value: number | null | undefined }) {
  const valid = value !== null && value !== undefined && Number.isFinite(value);
  const isUp = valid && value >= 0;
  return (
    <div className="flex flex-col items-center rounded-md bg-muted/25 px-0.5 py-1 min-w-0">
      <span className="text-[8px] font-semibold uppercase tracking-wider text-muted-foreground/50 leading-none">
        {label}
      </span>
      <span
        className={cn(
          'mt-0.5 text-[9px] 2xl:text-[9.5px] font-bold tabular-nums leading-none whitespace-nowrap',
          !valid ? 'text-muted-foreground/30' : isUp ? 'text-emerald-400' : 'text-red-400',
        )}
      >
        {valid ? formatMiniPct(value) : '—'}
      </span>
    </div>
  );
}

function CompactStatsFooter({
  stats,
  isYield = false,
}: {
  stats: CoinStats | undefined;
  isYield?: boolean;
}) {
  if (!stats) {
    return (
      <div className="shrink-0 border-t border-border/20 bg-muted/10 px-2 py-1.5 space-y-1.5">
        <Skeleton className="h-5 w-full rounded" />
        <div className="grid grid-cols-3 xl:grid-cols-5 gap-1">
          {Array.from({ length: 5 }).map((_, i) => (
            <Skeleton key={i} className="h-6 w-full rounded-md" />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="shrink-0 border-t border-border/20 bg-muted/10 px-2 py-1.5 space-y-1">
      {stats.low24h !== null && stats.high24h !== null && (
        <RangePositionBar
          low={stats.low24h}
          high={stats.high24h}
          current={stats.currentPrice}
          isYield={isYield}
          compact
        />
      )}
      <div className="grid grid-cols-3 xl:grid-cols-5 gap-0.5">
        <MiniPctCell label="24h" value={stats.priceChangePct24h} />
        <MiniPctCell label="7d" value={stats.priceChangePct7d} />
        <MiniPctCell label="30d" value={stats.priceChangePct30d} />
        <MiniPctCell label="1Y" value={stats.priceChangePct1y} />
        <MiniPctCell label="5Y" value={stats.priceChangePct5y} />
      </div>
    </div>
  );
}

// ── Unified Market Chart + Stats Card ────────────────────────

interface MarketChartCardProps {
  market: HyperliquidMarketConfig;
  modalKey: ActiveChartKey;
  title: string;
  icon: React.ReactNode;
  accentColor: string;
  sourceUrl: string;
  spanDays: number;
  isYield?: boolean;
  enabled: boolean;
  onExpand: (key: ActiveChartKey) => void;
}

function MarketChartCard({
  market,
  modalKey,
  title,
  icon,
  accentColor,
  sourceUrl,
  spanDays,
  isYield = false,
  enabled,
  onExpand,
}: MarketChartCardProps) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const { ref, active } = useVisiblePanel(enabled);
  const { data: prices, isLoading } = useCoinChart(market, spanDays, active);
  const { data: stats } = useCoinStats(market, active);

  useEffect(() => {
    setHoverIdx(null);
  }, [spanDays]);

  return (
    <div
      ref={ref}
      className="flex-1 min-h-[214px] max-h-[340px] flex flex-col rounded-xl border border-border/30 bg-card/80 overflow-hidden"
    >
      {/* Compact Header */}
      <div className="shrink-0 px-2.5 py-1.5 border-b border-border/20 flex items-center gap-1.5">
        {icon}
        <a
          href={sourceUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="text-[11px] font-semibold text-foreground/90 hover:text-foreground transition-colors truncate"
        >
          {title}
        </a>
        <span className="text-[9px] text-muted-foreground/40 ml-auto shrink-0">
          {isYield ? 'Yield' : 'USD'}
        </span>
        <button
          type="button"
          onClick={() => onExpand(modalKey)}
          title={`Expand ${title} chart`}
          aria-label={`Expand ${title} chart`}
          className="rounded p-0.5 text-muted-foreground/45 hover:bg-muted/40 hover:text-foreground transition-colors shrink-0"
        >
          <Maximize2 className="h-3 w-3" />
        </button>
      </div>

      {/* Auto-scaling Chart Area */}
      <div className="flex-1 min-h-[86px] px-1 py-1">
        {isLoading || !prices ? (
          <div className="flex items-center justify-center h-full px-1.5 py-1">
            <Skeleton className="h-full w-full rounded" />
          </div>
        ) : (
          <MarketChartCanvas
            prices={prices}
            accentColor={accentColor}
            spanDays={spanDays}
            isYield={isYield}
            enabled={active}
            onHoverIndexChange={setHoverIdx}
          />
        )}
      </div>

      {/* Live Change + 24h Volume Row */}
      <div className="shrink-0 px-2.5 pb-1.5 flex items-center justify-between gap-1.5 min-h-[20px]">
        {prices && prices.length >= 2 ? (
          <ChangeIndicator prices={prices} hoverIdx={hoverIdx} isYield={isYield} />
        ) : (
          <Skeleton className="h-3 w-24" />
        )}
        {stats?.volume24h !== null && stats?.volume24h !== undefined && (
          <span className="hidden xl:inline text-[9px] font-medium text-muted-foreground/50 tabular-nums shrink-0">
            Vol {formatCompactUsd(stats.volume24h)}
          </span>
        )}
      </div>

      {/* Integrated Compact Key Stats */}
      <CompactStatsFooter stats={stats} isYield={isYield} />
    </div>
  );
}

// ── Mempool Stats & Hashrate ─────────────────────────────────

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
  return value === null ? '—' : `${value.toFixed(3)} BTC`;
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

function MempoolMiniCell({
  label,
  value,
  tone,
}: {
  label: string;
  value: string;
  tone?: 'up' | 'down';
}) {
  return (
    <div className="flex flex-col items-center rounded-md bg-muted/25 px-1 py-1 min-w-0">
      <span className="text-[8px] font-semibold uppercase tracking-wider text-muted-foreground/50 leading-none truncate max-w-full">
        {label}
      </span>
      <span
        className={cn(
          'mt-0.5 text-[9px] 2xl:text-[9.5px] font-bold tabular-nums leading-none whitespace-nowrap',
          tone === 'up'
            ? 'text-emerald-400'
            : tone === 'down'
              ? 'text-red-400'
              : 'text-foreground/85',
        )}
      >
        {value}
      </span>
    </div>
  );
}

function MempoolHashrateCard({
  spanDays,
  enabled,
}: {
  spanDays: number;
  enabled: boolean;
}) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const { ref, active } = useVisiblePanel(enabled);
  const { data: hashrateSeries, isLoading } = useMempoolHashrate(spanDays, active);
  const { data: mempool } = useMempoolStats(active);

  useEffect(() => {
    setHoverIdx(null);
  }, [spanDays]);

  return (
    <div
      ref={ref}
      className="flex-1 min-h-[214px] max-h-[340px] flex flex-col rounded-xl border border-border/30 bg-card/80 overflow-hidden"
    >
      {/* Compact Header */}
      <div className="shrink-0 px-2.5 py-1.5 border-b border-border/20 flex items-center gap-1.5">
        <Gauge className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
        <a
          href="https://mempool.space/mining"
          target="_blank"
          rel="noopener noreferrer"
          className="text-[11px] font-semibold text-foreground/90 hover:text-foreground transition-colors truncate"
        >
          Hashrate
        </a>
        <span className="text-[9px] text-muted-foreground/40 ml-auto shrink-0">EH/s</span>
      </div>

      {/* Auto-scaling Chart Area */}
      <div className="flex-1 min-h-[86px] px-1 py-1">
        {isLoading || !hashrateSeries || hashrateSeries.length < 2 ? (
          <div className="flex items-center justify-center h-full px-1.5 py-1">
            <Skeleton className="h-full w-full rounded" />
          </div>
        ) : (
          <MarketChartCanvas
            prices={hashrateSeries}
            accentColor="#34d399"
            spanDays={spanDays}
            isHashrate
            enabled={active}
            onHoverIndexChange={setHoverIdx}
          />
        )}
      </div>

      {/* Live Hashrate Change + mempool.space Link */}
      <div className="shrink-0 px-2.5 pb-1.5 flex items-center justify-between gap-1.5 min-h-[20px]">
        {hashrateSeries && hashrateSeries.length >= 2 ? (
          <ChangeIndicator prices={hashrateSeries} hoverIdx={hoverIdx} isHashrate />
        ) : (
          <Skeleton className="h-3 w-24" />
        )}
        <a
          href="https://mempool.space"
          target="_blank"
          rel="noopener noreferrer"
          className="hidden xl:inline text-[9px] font-medium text-muted-foreground/45 hover:text-foreground transition-colors shrink-0"
        >
          mempool.space
        </a>
      </div>

      {/* Integrated Compact Mempool Stats Footer */}
      <div className="shrink-0 border-t border-border/20 bg-muted/10 px-2 py-1.5 space-y-1">
        {!mempool ? (
          <>
            <div className="grid grid-cols-3 gap-0.5">
              {Array.from({ length: 3 }).map((_, i) => (
                <Skeleton key={i} className="h-6 w-full rounded-md" />
              ))}
            </div>
            <div className="grid grid-cols-2 gap-0.5">
              <Skeleton className="h-6 w-full rounded-md" />
              <Skeleton className="h-6 w-full rounded-md" />
            </div>
          </>
        ) : (
          <>
            <div className="grid grid-cols-3 gap-0.5">
              <MempoolMiniCell label="Fee" value={formatMempoolFee(mempool.fastestFee)} />
              <MempoolMiniCell label="Avg Tx" value={formatTxFee(mempool.avgTxFeeSats)} />
              <MempoolMiniCell label="Block" value={formatBlockFees(mempool.avgBlockFeesBtc)} />
            </div>
            <div className="grid grid-cols-2 gap-0.5">
              <MempoolMiniCell
                label="Diff Adj"
                value={formatDifficulty(mempool.difficultyChange)}
                tone={
                  mempool.difficultyChange === null
                    ? undefined
                    : mempool.difficultyChange >= 0
                      ? 'up'
                      : 'down'
                }
              />
              <MempoolMiniCell
                label="Next Adj"
                value={formatDifficultyRemaining(mempool.difficultyRemainingDays)}
              />
            </div>
          </>
        )}
      </div>
    </div>
  );
}

// ── Sidebar Exports ──────────────────────────────────────────

export const BTCSidebarCharts = memo(function BTCSidebarCharts({ enabled = true }: { enabled?: boolean }) {
  const [expandedKey, setExpandedKey] = useState<ActiveChartKey | null>(null);
  const [activeIdx, setActiveIdx] = useSharedChartSpan();
  const span = CHART_SPANS[activeIdx];

  return (
    <div className="flex min-h-full flex-col gap-2">
      <SharedSpanBar activeIdx={activeIdx} onChange={setActiveIdx} />

      <MarketChartCard
        enabled={enabled}
        market={MARKETS.BTC}
        modalKey="BTC"
        title="Bitcoin"
        icon={<Bitcoin className="h-3.5 w-3.5 text-amber-500 shrink-0" />}
        accentColor="#f59e0b"
        sourceUrl="https://app.hyperliquid.xyz/trade/BTC"
        spanDays={span.days}
        onExpand={setExpandedKey}
      />

      <MarketChartCard
        enabled={enabled}
        market={MARKETS.SP500}
        modalKey="SP500"
        title="S&P 500"
        icon={<LineChart className="h-3.5 w-3.5 text-sky-400 shrink-0" />}
        accentColor="#38bdf8"
        sourceUrl="https://app.hyperliquid.xyz/trade/xyz:SP500"
        spanDays={span.days}
        onExpand={setExpandedKey}
      />

      <MarketChartCard
        enabled={enabled}
        market={MARKETS.US10Y}
        modalKey="US10Y"
        title="US 10Y Treasury"
        icon={<Landmark className="h-3.5 w-3.5 text-violet-400 shrink-0" />}
        accentColor="#a78bfa"
        sourceUrl="https://app.hyperliquid.xyz/trade/para:10Y"
        spanDays={span.days}
        isYield
        onExpand={setExpandedKey}
      />

      <MarketChartModal activeKey={expandedKey} onActiveKeyChange={setExpandedKey} />
    </div>
  );
});

export const XAUTSidebarCharts = memo(function XAUTSidebarCharts({ enabled = true }: { enabled?: boolean }) {
  const [expandedKey, setExpandedKey] = useState<ActiveChartKey | null>(null);
  const [activeIdx, setActiveIdx] = useSharedChartSpan();
  const span = CHART_SPANS[activeIdx];

  return (
    <div className="flex min-h-full flex-col gap-2">
      <SharedSpanBar activeIdx={activeIdx} onChange={setActiveIdx} />

      <MarketChartCard
        enabled={enabled}
        market={MARKETS.XAUT}
        modalKey="XAUT"
        title="Gold"
        icon={<span className="text-yellow-500 text-[11px] font-bold leading-none shrink-0">Au</span>}
        accentColor="#eab308"
        sourceUrl="https://app.hyperliquid.xyz/trade/xyz:GOLD"
        spanDays={span.days}
        onExpand={setExpandedKey}
      />

      <MarketChartCard
        enabled={enabled}
        market={MARKETS.BRENTOIL}
        modalKey="BRENTOIL"
        title="Brent Oil"
        icon={<Droplets className="h-3.5 w-3.5 text-orange-400 shrink-0" />}
        accentColor="#fb923c"
        sourceUrl="https://app.hyperliquid.xyz/trade/xyz:BRENTOIL"
        spanDays={span.days}
        onExpand={setExpandedKey}
      />

      <MempoolHashrateCard spanDays={span.days} enabled={enabled} />

      <MarketChartModal activeKey={expandedKey} onActiveKeyChange={setExpandedKey} />
    </div>
  );
});
