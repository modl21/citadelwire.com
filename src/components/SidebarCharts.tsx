import { memo, useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useInView } from 'react-intersection-observer';
import {
  ArrowLeftRight,
  Bitcoin,
  Check,
  ChevronDown,
  Droplets,
  Gauge,
  Landmark,
  LineChart,
  Maximize2,
  RotateCcw,
  Search,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import { Skeleton } from '@/components/ui/skeleton';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { MarketChartCanvas } from '@/components/MarketChartCanvas';
import { MarketChartModal, RangePositionBar, type ActiveChartKey } from '@/components/MarketChartModal';
import {
  CHART_SPANS,
  DEFAULT_CHART_SLOTS,
  MARKET_CATALOG,
  MARKET_CATALOG_LIST,
  resolveMarketCatalogItem,
  useAllHyperliquidMarkets,
  useChartSlots,
  useCoinChart,
  useCoinStats,
  useSharedChartSpan,
  getChange,
  formatPricePrecise,
  formatYieldChange,
  type ChartSlotId,
  type CoinStats,
  type MarketCatalogItem,
  type MarketCatalogKey,
  type MarketCategory,
} from '@/lib/chartUtils';
import {
  fetchDailyPriceArchive,
  fetchMarketsSnapshot,
  isMarketsSnapshotFresh,
  sliceArchiveDailySeries,
} from '@/lib/marketsSnapshot';
import { cn } from '@/lib/utils';

// IntersectionObserver respects the scrollable rail's clipping rectangle.
// The library pools observers; hidden rails disconnect entirely. Keep panels
// mounted for range selection/cache, but only fetch or draw visible panels.
function useVisiblePanel(enabled: boolean) {
  const { ref, inView } = useInView({ skip: !enabled, fallbackInView: true, rootMargin: '150px 0px' });
  return { ref, active: enabled && inView };
}

function renderMarketIcon(item: MarketCatalogItem): React.ReactNode {
  switch (item.key) {
    case 'BTC':
      return <Bitcoin className="h-3.5 w-3.5 text-amber-500 shrink-0" />;
    case 'SP500':
      return <LineChart className="h-3.5 w-3.5 text-sky-400 shrink-0" />;
    case 'US10Y':
      return <Landmark className="h-3.5 w-3.5 text-violet-400 shrink-0" />;
    case 'XAUT':
      return <span className="text-yellow-500 text-[11px] font-bold leading-none shrink-0">Au</span>;
    case 'BRENTOIL':
      return <Droplets className="h-3.5 w-3.5 text-orange-400 shrink-0" />;
    case 'HASHRATE':
      return <Gauge className="h-3.5 w-3.5 text-emerald-400 shrink-0" />;
    default:
      return (
        <span
          className="inline-flex h-3.5 min-w-3.5 items-center justify-center rounded px-0.5 text-[8px] font-black leading-none shrink-0"
          style={{ backgroundColor: `${item.accentColor}26`, color: item.accentColor }}
        >
          {item.shortLabel.slice(0, 3)}
        </span>
      );
  }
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
            'rounded-lg py-0.5 text-[9.5px] xl:text-[10px] font-bold tracking-wide transition-colors text-center touch-manipulation select-none',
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

// ── Swappable Market Picker Dialog ───────────────────────────

const PICKER_CATEGORIES: MarketCategory[] = [
  'Core',
  'Indices & Rates',
  'Commodities',
  'Equities',
  'Crypto',
];

function SwapMarketDialog({
  slotId,
  currentKey,
  onSelect,
  onResetAll,
  hasCustomSlots,
  onClose,
}: {
  slotId: ChartSlotId | null;
  currentKey: MarketCatalogKey;
  onSelect: (slotId: ChartSlotId, marketKey: MarketCatalogKey) => void;
  onResetAll: () => void;
  hasCustomSlots: boolean;
  onClose: () => void;
}) {
  const [query, setQuery] = useState('');
  const open = slotId !== null;
  const { data: liveHyperliquidMarkets, isLoading: isLoadingLiveMarkets } = useAllHyperliquidMarkets(open);

  useEffect(() => {
    if (!open) setQuery('');
  }, [open]);

  const normalized = query.trim().toLowerCase();
  const filtered = useMemo(() => {
    if (!normalized) return MARKET_CATALOG_LIST;
    return MARKET_CATALOG_LIST.filter(
      (item) =>
        item.title.toLowerCase().includes(normalized) ||
        item.shortLabel.toLowerCase().includes(normalized) ||
        item.key.toLowerCase().includes(normalized) ||
        item.category.toLowerCase().includes(normalized) ||
        (item.market?.coin.toLowerCase().includes(normalized) ?? false),
    );
  }, [normalized]);

  const matchedLiveMarkets = useMemo(() => {
    const all = liveHyperliquidMarkets ?? [];
    if (!normalized) return all.slice(0, 12);
    return all
      .filter(
        (m) =>
          m.symbol.toLowerCase().includes(normalized) ||
          m.coin.toLowerCase().includes(normalized),
      )
      .slice(0, 30);
  }, [liveHyperliquidMarkets, normalized]);

  const defaultForSlot = slotId ? DEFAULT_CHART_SLOTS[slotId] : 'BTC';
  const defaultItem = resolveMarketCatalogItem(defaultForSlot) ?? MARKET_CATALOG.BTC;

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next) onClose(); }}>
      <DialogContent
        onOpenAutoFocus={(e) => e.preventDefault()}
        className="w-[calc(100vw-1.5rem)] max-w-md rounded-2xl p-0 overflow-hidden bg-background border-border/60 gap-0 max-h-[82dvh] flex flex-col"
      >
        <DialogHeader className="px-4 pt-4 pb-3 border-b border-border/40 text-left shrink-0">
          <div className="flex items-center justify-between gap-2 pr-7">
            <DialogTitle className="text-sm font-bold">Swap Chart Slot</DialogTitle>
            {hasCustomSlots && (
              <button
                type="button"
                onClick={() => {
                  onResetAll();
                  onClose();
                }}
                className="inline-flex items-center gap-1 rounded-full border border-border/60 bg-muted/30 px-2 py-0.5 text-[10px] font-semibold text-muted-foreground hover:text-foreground hover:bg-muted/60 transition-colors"
              >
                <RotateCcw className="h-2.5 w-2.5" />
                <span>Reset defaults</span>
              </button>
            )}
          </div>
          <DialogDescription className="text-[11px] text-muted-foreground/70">
            Sub in any live Hyperliquid market (default: {defaultItem.title}). Saved locally.
          </DialogDescription>

          <div className="mt-2.5 flex items-center gap-2 rounded-lg border border-border/50 bg-muted/25 px-2.5 py-1.5">
            <Search className="h-3.5 w-3.5 text-muted-foreground/50 shrink-0" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search any Hyperliquid market (XMR, ZEC, HYPE, NVDA, SUI…)"
              className="w-full bg-transparent text-xs text-foreground outline-none placeholder:text-muted-foreground/45"
            />
          </div>
        </DialogHeader>

        <div className="overflow-y-auto px-4 py-3 space-y-3 scrollbar-none">
          {PICKER_CATEGORIES.map((category) => {
            const items = filtered.filter((item) => item.category === category);
            if (items.length === 0) return null;
            return (
              <div key={category} className="space-y-1.5">
                <div className="text-[9.5px] font-bold uppercase tracking-widest text-muted-foreground/50">
                  {category}
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {items.map((item) => {
                    const isSelected = item.key === currentKey;
                    return (
                      <button
                        key={item.key}
                        type="button"
                        onClick={() => {
                          if (slotId) onSelect(slotId, item.key);
                          onClose();
                        }}
                        className={cn(
                          'flex items-center justify-between gap-2 rounded-xl border px-2.5 py-2 text-left transition-colors touch-manipulation',
                          isSelected
                            ? 'border-amber-500/50 bg-amber-500/10'
                            : 'border-border/40 bg-muted/15 hover:border-border hover:bg-muted/40',
                        )}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          {renderMarketIcon(item)}
                          <div className="min-w-0">
                            <div className="text-[11px] font-bold text-foreground truncate leading-tight">
                              {item.title}
                            </div>
                            <div className="text-[9.5px] font-medium text-muted-foreground/60 leading-tight">
                              {item.shortLabel}
                              {item.key === defaultForSlot ? ' · Default' : ''}
                            </div>
                          </div>
                        </div>
                        {isSelected && <Check className="h-3.5 w-3.5 text-amber-400 shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}

          {/* Live All Hyperliquid Markets fallback (200+ perps sorted by 24h volume) */}
          {(matchedLiveMarkets.length > 0 || isLoadingLiveMarkets) && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[9.5px] font-bold uppercase tracking-widest text-muted-foreground/50">
                <span>
                  {normalized ? 'More Hyperliquid Markets' : 'More Top Hyperliquid Markets'}
                </span>
                {liveHyperliquidMarkets && (
                  <span className="font-mono text-[9px] text-muted-foreground/40">
                    {liveHyperliquidMarkets.length} live
                  </span>
                )}
              </div>
              {isLoadingLiveMarkets && matchedLiveMarkets.length === 0 ? (
                <div className="grid grid-cols-2 gap-1.5">
                  {Array.from({ length: 4 }).map((_, i) => (
                    <Skeleton key={i} className="h-11 w-full rounded-xl" />
                  ))}
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-1.5">
                  {matchedLiveMarkets.map((m) => {
                    const isSelected = m.key === currentKey;
                    return (
                      <button
                        key={m.key}
                        type="button"
                        onClick={() => {
                          if (slotId) onSelect(slotId, m.key);
                          onClose();
                        }}
                        className={cn(
                          'flex items-center justify-between gap-2 rounded-xl border px-2.5 py-2 text-left transition-colors touch-manipulation',
                          isSelected
                            ? 'border-amber-500/50 bg-amber-500/10'
                            : 'border-border/40 bg-muted/15 hover:border-border hover:bg-muted/40',
                        )}
                      >
                        <div className="min-w-0">
                          <div className="text-[11px] font-bold text-foreground truncate leading-tight">
                            {m.symbol}
                          </div>
                          <div className="text-[9.5px] font-medium text-muted-foreground/60 tabular-nums leading-tight truncate">
                            {m.dex ? `${m.dex}:` : ''}
                            {m.volume24h > 0 ? `Vol ${formatCompactUsd(m.volume24h)}` : 'Hyperliquid'}
                          </div>
                        </div>
                        {isSelected && <Check className="h-3.5 w-3.5 text-amber-400 shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {filtered.length === 0 && matchedLiveMarkets.length === 0 && !isLoadingLiveMarkets && (
            <p className="py-6 text-center text-xs text-muted-foreground/60">
              No matching Hyperliquid markets found.
            </p>
          )}
        </div>
      </DialogContent>
    </Dialog>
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
  item: MarketCatalogItem;
  spanDays: number;
  enabled: boolean;
  onExpand: (key: ActiveChartKey) => void;
  onSwap: () => void;
}

function MarketChartCard({
  item,
  spanDays,
  enabled,
  onExpand,
  onSwap,
}: MarketChartCardProps) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const { ref, active } = useVisiblePanel(enabled);
  const market = item.market!;
  const { data: prices, isLoading } = useCoinChart(market, spanDays, active);
  const { data: stats } = useCoinStats(market, active);

  useEffect(() => {
    setHoverIdx(null);
  }, [spanDays, item.key]);

  return (
    <div
      ref={ref}
      className="chart-rail-card rounded-xl border border-border/30 bg-card/80 overflow-hidden"
    >
      {/* Compact Header — ticker title acts as obvious symbol dropdown switcher */}
      <div className="shrink-0 px-2.5 py-1.5 border-b border-border/20 flex items-center gap-1.5">
        <button
          type="button"
          onClick={onSwap}
          title={`Swap ${item.title} chart (500+ Hyperliquid markets)`}
          aria-label={`Swap ${item.title} chart slot`}
          className="group/swap inline-flex items-center gap-1 min-w-0 rounded-md px-1.5 py-0.5 -ml-1.5 hover:bg-muted/60 transition-colors cursor-pointer"
        >
          {renderMarketIcon(item)}
          <span className="text-[11px] font-semibold text-foreground/95 group-hover/swap:text-foreground transition-colors truncate">
            {item.title}
          </span>
          <ChevronDown className="h-3 w-3 shrink-0 text-muted-foreground/65 group-hover/swap:text-amber-400 transition-colors" />
        </button>
        <span className="text-[9px] text-muted-foreground/40 ml-auto shrink-0">
          {item.unitLabel ?? (item.isYield ? 'Yield' : 'USD')}
        </span>
        <button
          type="button"
          onClick={() => onExpand(item.key as ActiveChartKey)}
          title={`Expand ${item.title} chart`}
          aria-label={`Expand ${item.title} chart`}
          className="rounded p-0.5 text-muted-foreground/45 hover:bg-muted/40 hover:text-foreground transition-colors shrink-0"
        >
          <Maximize2 className="h-3 w-3" />
        </button>
      </div>

      {/* Auto-scaling Chart Area */}
      <div className="chart-rail-canvas px-1 py-1">
        {isLoading || !prices ? (
          <div className="flex items-center justify-center h-full px-1.5 py-1">
            <Skeleton className="h-full w-full rounded" />
          </div>
        ) : (
          <MarketChartCanvas
            prices={prices}
            accentColor={item.accentColor}
            spanDays={spanDays}
            isYield={item.isYield}
            enabled={active}
            onHoverIndexChange={setHoverIdx}
          />
        )}
      </div>

      {/* Live Change + 24h Volume Row */}
      <div className="shrink-0 px-2.5 pb-1.5 flex items-center justify-between gap-1.5 min-h-[20px]">
        {prices && prices.length >= 2 ? (
          <ChangeIndicator prices={prices} hoverIdx={hoverIdx} isYield={item.isYield} />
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
      <CompactStatsFooter stats={stats} isYield={item.isYield} />
    </div>
  );
}

// ── Mempool Stats & Hashrate ─────────────────────────────────

interface MempoolStats {
  fastestFee: number | null;
  difficultyChange: number | null;
  difficultyRemainingDays: number | null;
}

function useMempoolStats(enabled: boolean) {
  return useQuery<MempoolStats>({
    queryKey: ['mempool-stats'],
    enabled,
    queryFn: async () => {
      try {
        const [feesRes, difficultyRes] = await Promise.all([
          fetch('https://mempool.space/api/v1/fees/recommended', { signal: AbortSignal.timeout(6000) }),
          fetch('https://mempool.space/api/v1/difficulty-adjustment', { signal: AbortSignal.timeout(6000) }),
        ]);

        const fees: unknown = feesRes.ok ? await feesRes.json() : null;
        const difficulty: unknown = difficultyRes.ok ? await difficultyRes.json() : null;

        const fastestFee = fees && typeof fees === 'object' && typeof (fees as Record<string, unknown>).fastestFee === 'number'
          ? (fees as Record<string, number>).fastestFee
          : null;

        const difficultyRecord = difficulty && typeof difficulty === 'object' ? difficulty as Record<string, unknown> : null;
        const difficultyChange = typeof difficultyRecord?.difficultyChange === 'number' ? difficultyRecord.difficultyChange : null;
        const remainingTime = typeof difficultyRecord?.remainingTime === 'number' ? difficultyRecord.remainingTime : null;
        const difficultyRemainingDays = remainingTime !== null ? remainingTime / (24 * 60 * 60 * 1000) : null;

        return { fastestFee, difficultyChange, difficultyRemainingDays };
      } catch (err) {
        const snapshot = await fetchMarketsSnapshot();
        if (snapshot?.mempool) {
          return {
            fastestFee: snapshot.mempool.fastestFee,
            difficultyChange: snapshot.mempool.difficultyChange,
            difficultyRemainingDays: snapshot.mempool.difficultyRemainingDays,
          };
        }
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
    <div className="flex flex-col items-center rounded-md bg-muted/25 px-1 py-1.5 min-w-0">
      <span className="text-[8px] font-semibold uppercase tracking-wider text-muted-foreground/50 leading-none truncate max-w-full">
        {label}
      </span>
      <span
        className={cn(
          'mt-1 text-[9px] 2xl:text-[9.5px] font-bold tabular-nums leading-none whitespace-nowrap',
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
  onSwap,
}: {
  spanDays: number;
  enabled: boolean;
  onSwap: () => void;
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
      className="chart-rail-card rounded-xl border border-border/30 bg-card/80 overflow-hidden"
    >
      {/* Compact Header — Hashrate title acts as symbol dropdown switcher */}
      <div className="shrink-0 px-2.5 py-1.5 border-b border-border/20 flex items-center gap-1.5">
        <button
          type="button"
          onClick={onSwap}
          title="Swap Hashrate chart (500+ Hyperliquid markets)"
          aria-label="Swap Hashrate chart slot"
          className="group/swap inline-flex items-center gap-1 min-w-0 rounded-md px-1.5 py-0.5 -ml-1.5 hover:bg-muted/60 transition-colors cursor-pointer"
        >
          <Gauge className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
          <span className="text-[11px] font-semibold text-foreground/95 group-hover/swap:text-foreground transition-colors truncate">
            Hashrate
          </span>
          <ChevronDown className="h-3 w-3 shrink-0 text-muted-foreground/65 group-hover/swap:text-amber-400 transition-colors" />
        </button>
        <span className="text-[9px] text-muted-foreground/40 ml-auto shrink-0">EH/s</span>
      </div>

      {/* Auto-scaling Chart Area */}
      <div className="chart-rail-canvas px-1 py-1">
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

      {/* Integrated Compact Mempool Stats Footer (Fee, Diff Adj, Next Adj) */}
      <div className="shrink-0 border-t border-border/20 bg-muted/10 px-2 py-1.5">
        {!mempool ? (
          <div className="grid grid-cols-3 gap-0.5">
            {Array.from({ length: 3 }).map((_, i) => (
              <Skeleton key={i} className="h-7 w-full rounded-md" />
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-3 gap-0.5">
            <MempoolMiniCell label="Fee" value={formatMempoolFee(mempool.fastestFee)} />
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
        )}
      </div>
    </div>
  );
}

// ── Dynamic Slot Renderer ────────────────────────────────────

function SidebarSlot({
  slotId,
  marketKey,
  spanDays,
  enabled,
  onExpand,
  onSwap,
}: {
  slotId: ChartSlotId;
  marketKey: MarketCatalogKey;
  spanDays: number;
  enabled: boolean;
  onExpand: (key: ActiveChartKey) => void;
  onSwap: (slotId: ChartSlotId) => void;
}) {
  const item =
    resolveMarketCatalogItem(marketKey) ??
    resolveMarketCatalogItem(DEFAULT_CHART_SLOTS[slotId]) ??
    MARKET_CATALOG.BTC;
  if (item.isHashrate) {
    return (
      <MempoolHashrateCard
        spanDays={spanDays}
        enabled={enabled}
        onSwap={() => onSwap(slotId)}
      />
    );
  }
  return (
    <MarketChartCard
      item={item}
      spanDays={spanDays}
      enabled={enabled}
      onExpand={onExpand}
      onSwap={() => onSwap(slotId)}
    />
  );
}

// ── Rail Swap Hint / Reset Bar ───────────────────────────────

function RailSwapHint({
  side,
  hasCustomSlots,
  onSwapDefault,
  onResetAll,
}: {
  side: 'left' | 'right';
  hasCustomSlots: boolean;
  onSwapDefault: () => void;
  onResetAll: () => void;
}) {
  return (
    <div className="shrink-0 flex items-center justify-between gap-1.5 px-1 text-[9.5px] leading-none">
      <button
        type="button"
        onClick={onSwapDefault}
        className="inline-flex items-center gap-1 text-muted-foreground/65 hover:text-amber-400 transition-colors truncate"
      >
        <ArrowLeftRight className="h-2.5 w-2.5 text-amber-400/80 shrink-0" />
        <span className="truncate">
          {side === 'left' ? 'Click any ticker to swap' : '500+ Hyperliquid markets'}
        </span>
      </button>
      {hasCustomSlots && (
        <button
          type="button"
          onClick={onResetAll}
          title="Restore default Citadel Wire charts"
          className="inline-flex items-center gap-0.5 font-semibold text-amber-400/85 hover:text-amber-300 transition-colors shrink-0"
        >
          <RotateCcw className="h-2.5 w-2.5" />
          <span>Reset</span>
        </button>
      )}
    </div>
  );
}

// ── Sidebar Exports ──────────────────────────────────────────

export const BTCSidebarCharts = memo(function BTCSidebarCharts({ enabled = true }: { enabled?: boolean }) {
  const [expandedKey, setExpandedKey] = useState<ActiveChartKey | null>(null);
  const [swappingSlot, setSwappingSlot] = useState<ChartSlotId | null>(null);
  const [activeIdx, setActiveIdx] = useSharedChartSpan();
  const { slots, setSlot, resetSlots } = useChartSlots();
  const span = CHART_SPANS[activeIdx];
  const hasCustomSlots = (Object.keys(DEFAULT_CHART_SLOTS) as ChartSlotId[]).some(
    (k) => slots[k] !== DEFAULT_CHART_SLOTS[k],
  );

  return (
    <div className="chart-rail-stack">
      <SharedSpanBar activeIdx={activeIdx} onChange={setActiveIdx} />
      <RailSwapHint
        side="left"
        hasCustomSlots={hasCustomSlots}
        onSwapDefault={() => setSwappingSlot('left0')}
        onResetAll={resetSlots}
      />

      <SidebarSlot slotId="left0" marketKey={slots.left0} spanDays={span.days} enabled={enabled} onExpand={setExpandedKey} onSwap={setSwappingSlot} />
      <SidebarSlot slotId="left1" marketKey={slots.left1} spanDays={span.days} enabled={enabled} onExpand={setExpandedKey} onSwap={setSwappingSlot} />
      <SidebarSlot slotId="left2" marketKey={slots.left2} spanDays={span.days} enabled={enabled} onExpand={setExpandedKey} onSwap={setSwappingSlot} />

      <MarketChartModal activeKey={expandedKey} onActiveKeyChange={setExpandedKey} />
      <SwapMarketDialog
        slotId={swappingSlot}
        currentKey={swappingSlot ? slots[swappingSlot] : 'BTC'}
        onSelect={setSlot}
        onResetAll={resetSlots}
        hasCustomSlots={hasCustomSlots}
        onClose={() => setSwappingSlot(null)}
      />
    </div>
  );
});

export const XAUTSidebarCharts = memo(function XAUTSidebarCharts({ enabled = true }: { enabled?: boolean }) {
  const [expandedKey, setExpandedKey] = useState<ActiveChartKey | null>(null);
  const [swappingSlot, setSwappingSlot] = useState<ChartSlotId | null>(null);
  const [activeIdx, setActiveIdx] = useSharedChartSpan();
  const { slots, setSlot, resetSlots } = useChartSlots();
  const span = CHART_SPANS[activeIdx];
  const hasCustomSlots = (Object.keys(DEFAULT_CHART_SLOTS) as ChartSlotId[]).some(
    (k) => slots[k] !== DEFAULT_CHART_SLOTS[k],
  );

  return (
    <div className="chart-rail-stack">
      <SharedSpanBar activeIdx={activeIdx} onChange={setActiveIdx} />
      <RailSwapHint
        side="right"
        hasCustomSlots={hasCustomSlots}
        onSwapDefault={() => setSwappingSlot('right0')}
        onResetAll={resetSlots}
      />

      <SidebarSlot slotId="right0" marketKey={slots.right0} spanDays={span.days} enabled={enabled} onExpand={setExpandedKey} onSwap={setSwappingSlot} />
      <SidebarSlot slotId="right1" marketKey={slots.right1} spanDays={span.days} enabled={enabled} onExpand={setExpandedKey} onSwap={setSwappingSlot} />
      <SidebarSlot slotId="right2" marketKey={slots.right2} spanDays={span.days} enabled={enabled} onExpand={setExpandedKey} onSwap={setSwappingSlot} />

      <MarketChartModal activeKey={expandedKey} onActiveKeyChange={setExpandedKey} />
      <SwapMarketDialog
        slotId={swappingSlot}
        currentKey={swappingSlot ? slots[swappingSlot] : 'XAUT'}
        onSelect={setSlot}
        onResetAll={resetSlots}
        hasCustomSlots={hasCustomSlots}
        onClose={() => setSwappingSlot(null)}
      />
    </div>
  );
});
