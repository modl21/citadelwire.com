import { memo, useEffect, useState } from 'react';
import { Bitcoin, Droplets, ExternalLink, Landmark, TrendingDown, TrendingUp } from 'lucide-react';
import { VisuallyHidden } from '@radix-ui/react-visually-hidden';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/skeleton';
import { MarketChartCanvas, formatChartTimestamp } from '@/components/MarketChartCanvas';
import {
  CHART_SPANS,
  MARKETS,
  formatPricePrecise,
  formatYield,
  formatYieldChange,
  getChange,
  useCoinChart,
  useCoinStats,
  useSharedChartSpan,
  type CoinStats,
  type HyperliquidMarketConfig,
} from '@/lib/chartUtils';
import { useMediaQuery } from '@/hooks/useIsMobile';
import { cn } from '@/lib/utils';

export type ActiveChartKey = 'BTC' | 'XAUT' | 'BRENTOIL' | 'SP500' | 'US10Y';

interface MarketModalMeta {
  key: ActiveChartKey;
  shortLabel: string;
  market: HyperliquidMarketConfig;
  title: string;
  icon: React.ReactNode;
  accentColor: string;
  activeAccent: string;
  sourceLabel: string;
  sourceUrl: string;
  isYield?: boolean;
}

export const MARKET_MODAL_ORDER: ActiveChartKey[] = ['BTC', 'XAUT', 'BRENTOIL', 'SP500', 'US10Y'];

export const MARKET_MODAL_CONFIGS: Record<ActiveChartKey, MarketModalMeta> = {
  BTC: {
    key: 'BTC',
    shortLabel: 'BTC',
    market: MARKETS.BTC,
    title: 'Bitcoin',
    icon: <Bitcoin className="h-4 w-4 text-amber-500" />,
    accentColor: '#f59e0b',
    activeAccent: 'bg-amber-500/20 text-amber-400',
    sourceLabel: 'hyperliquid.xyz',
    sourceUrl: 'https://app.hyperliquid.xyz/trade/BTC',
  },
  XAUT: {
    key: 'XAUT',
    shortLabel: 'GOLD',
    market: MARKETS.XAUT,
    title: 'Gold',
    icon: <span className="text-yellow-500 text-sm font-bold leading-none">Au</span>,
    accentColor: '#eab308',
    activeAccent: 'bg-yellow-500/20 text-yellow-500',
    sourceLabel: 'hyperliquid.xyz',
    sourceUrl: 'https://app.hyperliquid.xyz/trade/xyz:GOLD',
  },
  BRENTOIL: {
    key: 'BRENTOIL',
    shortLabel: 'OIL',
    market: MARKETS.BRENTOIL,
    title: 'Brent Oil',
    icon: <Droplets className="h-4 w-4 text-orange-400" />,
    accentColor: '#fb923c',
    activeAccent: 'bg-orange-500/20 text-orange-400',
    sourceLabel: 'hyperliquid.xyz',
    sourceUrl: 'https://app.hyperliquid.xyz/trade/xyz:BRENTOIL',
  },
  SP500: {
    key: 'SP500',
    shortLabel: 'SPX',
    market: MARKETS.SP500,
    title: 'S&P 500',
    icon: <TrendingUp className="h-4 w-4 text-sky-400" />,
    accentColor: '#38bdf8',
    activeAccent: 'bg-sky-500/20 text-sky-400',
    sourceLabel: 'hyperliquid.xyz',
    sourceUrl: 'https://app.hyperliquid.xyz/trade/xyz:SP500',
  },
  US10Y: {
    key: 'US10Y',
    shortLabel: '10Y',
    market: MARKETS.US10Y,
    title: 'US 10Y Treasury',
    icon: <Landmark className="h-4 w-4 text-violet-400" />,
    accentColor: '#a78bfa',
    activeAccent: 'bg-violet-500/20 text-violet-300',
    sourceLabel: 'hyperliquid.xyz',
    sourceUrl: 'https://app.hyperliquid.xyz/trade/para:10Y',
    isYield: true,
  },
};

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

function PctCell({ label, value }: { label: string; value: number | null | undefined }) {
  const valid = value !== null && value !== undefined && Number.isFinite(value);
  const isUp = valid && value >= 0;
  return (
    <div className="flex flex-col items-center rounded-lg border border-border/40 bg-muted/20 px-1 sm:px-2 py-1.5 min-w-0">
      <span className="text-[9px] font-semibold uppercase tracking-wider text-muted-foreground/60">
        {label}
      </span>
      <span
        className={cn(
          'mt-0.5 text-[10px] sm:text-[11px] font-bold tabular-nums whitespace-nowrap',
          !valid ? 'text-muted-foreground/40' : isUp ? 'text-emerald-400' : 'text-red-400',
        )}
      >
        {valid ? formatPctCompact(value) : '—'}
      </span>
    </div>
  );
}

export function RangePositionBar({
  low,
  high,
  current,
  isYield = false,
  compact = false,
}: {
  low: number;
  high: number;
  current: number | null | undefined;
  isYield?: boolean;
  compact?: boolean;
}) {
  const span = high - low;
  const pct =
    current !== null && current !== undefined && span > 0
      ? Math.max(0, Math.min(100, ((current - low) / span) * 100))
      : 50;

  const formatEndpoint = (v: number) => (isYield ? formatYield(v) : formatPricePrecise(v));

  return (
    <div className={cn('space-y-1', compact ? 'py-1' : '')}>
      <div className="flex items-center justify-between gap-2 text-[10px] tabular-nums">
        <span className="text-red-400/80 font-medium">{formatEndpoint(low)}</span>
        <span className="text-[9px] uppercase tracking-wider text-muted-foreground/50">24h Range</span>
        <span className="text-emerald-400/80 font-medium">{formatEndpoint(high)}</span>
      </div>
      <div className="relative h-1.5 w-full rounded-full bg-muted/60">
        <div
          className="absolute inset-y-0 left-0 rounded-full bg-gradient-to-r from-red-500/60 via-amber-400/60 to-emerald-500/70"
          style={{ width: `${pct}%` }}
        />
        <span
          className="absolute top-1/2 h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border border-background bg-foreground shadow-sm"
          style={{ left: `${pct}%` }}
        />
      </div>
    </div>
  );
}

const ModalStatsStrip = memo(function ModalStatsStrip({
  stats,
  currentPrice,
  isYield = false,
  compact = false,
}: {
  stats: CoinStats;
  currentPrice: number | null | undefined;
  isYield?: boolean;
  compact?: boolean;
}) {
  return (
    <div
      className={cn(
        'border-t border-border/40 bg-muted/15 px-4',
        compact ? 'py-2 space-y-1.5' : 'py-3 space-y-2.5',
      )}
    >
      {stats.low24h !== null && stats.high24h !== null && (
        <RangePositionBar
          low={stats.low24h}
          high={stats.high24h}
          current={currentPrice}
          isYield={isYield}
          compact={compact}
        />
      )}

      <div className="grid grid-cols-5 gap-1 sm:gap-1.5">
        <PctCell label="24h" value={stats.priceChangePct24h} />
        <PctCell label="7d" value={stats.priceChangePct7d} />
        <PctCell label="30d" value={stats.priceChangePct30d} />
        <PctCell label="1Y" value={stats.priceChangePct1y} />
        <PctCell label="5Y" value={stats.priceChangePct5y} />
      </div>

      {stats.volume24h !== null && (
        <div className="flex items-center justify-between text-[11px] pt-0.5">
          <span className="text-muted-foreground/60 font-medium">24h Volume</span>
          <span className="font-bold tabular-nums text-foreground/90">
            {formatCompactUsd(stats.volume24h)}
          </span>
        </div>
      )}
    </div>
  );
});

const SHORT_VIEWPORT_QUERY = '(max-height: 520px)';

interface MarketChartModalProps {
  activeKey: ActiveChartKey | null;
  onActiveKeyChange: (key: ActiveChartKey | null) => void;
}

export function MarketChartModal({ activeKey, onActiveKeyChange }: MarketChartModalProps) {
  const [safeSpanIdx, setStoredSpanIdx] = useSharedChartSpan();
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const isShortViewport = useMediaQuery(SHORT_VIEWPORT_QUERY);

  const open = activeKey !== null;
  const config = activeKey ? MARKET_MODAL_CONFIGS[activeKey] : MARKET_MODAL_CONFIGS.BTC;
  const span = CHART_SPANS[safeSpanIdx];
  const chartHeight = isShortViewport ? 132 : 210;

  const { data: prices, isLoading } = useCoinChart(config.market, span.days, open);
  const { data: stats } = useCoinStats(config.market, open);

  useEffect(() => {
    setHoverIdx(null);
  }, [activeKey, safeSpanIdx]);

  const hasSeries = Boolean(prices && prices.length >= 2);
  const effectiveIdx =
    hasSeries && hoverIdx !== null && hoverIdx >= 0 && hoverIdx < prices!.length
      ? hoverIdx
      : hasSeries
        ? prices!.length - 1
        : null;
  const activePoint = hasSeries && effectiveIdx !== null ? prices![effectiveIdx] : null;
  const activeChange = hasSeries ? getChange(prices!, effectiveIdx) : null;
  const currentPriceForRange =
    stats?.currentPrice ?? (hasSeries ? prices![prices!.length - 1][1] : null);

  return (
    <Dialog open={open} onOpenChange={(nextOpen) => { if (!nextOpen) onActiveKeyChange(null); }}>
      <DialogContent
        onOpenAutoFocus={(event) => event.preventDefault()}
        className={cn(
          'w-[calc(100vw-1.5rem)] rounded-2xl p-0 max-h-[calc(100dvh-1rem)] overflow-y-auto overscroll-y-contain bg-background border-border/60 gap-0 scrollbar-none',
          isShortViewport ? 'max-w-xl' : 'max-w-lg',
        )}
      >
        <VisuallyHidden>
          <DialogTitle>{config.title} Price Chart</DialogTitle>
          <DialogDescription>
            Interactive historical price chart and key market statistics for {config.title}.
          </DialogDescription>
        </VisuallyHidden>

        {/* 1-Tap Asset Switcher Bar */}
        <div
          className={cn(
            'flex items-center gap-1 border-b border-border/40 bg-muted/20 px-3 pr-10 overflow-x-auto scrollbar-none',
            isShortViewport ? 'py-1.5' : 'py-2',
          )}
        >
          {MARKET_MODAL_ORDER.map((key) => {
            const item = MARKET_MODAL_CONFIGS[key];
            const isSelected = key === config.key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => onActiveKeyChange(key)}
                className={cn(
                  'shrink-0 rounded-full px-2.5 py-1 min-h-[28px] text-[11px] font-bold tracking-wide transition-colors touch-manipulation select-none',
                  isSelected
                    ? item.activeAccent
                    : 'text-muted-foreground/60 hover:bg-muted/50 hover:text-foreground',
                )}
              >
                {item.shortLabel}
              </button>
            );
          })}
        </div>

        {/* Asset Header + Live Scrub Readout + Span Selector */}
        <div
          className={cn(
            'px-4 border-b border-border/40',
            isShortViewport ? 'py-2' : 'pt-3.5 pb-3',
          )}
        >
          <div
            className={cn(
              'flex gap-2',
              isShortViewport ? 'items-center justify-between flex-wrap' : 'items-start justify-between',
            )}
          >
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                {config.icon}
                <span className="text-sm font-bold text-foreground">{config.title}</span>
                <span className="text-[10px] font-medium text-muted-foreground/50 uppercase">
                  {config.isYield ? 'Yield' : 'USD'}
                </span>
              </div>

              {activePoint ? (
                <div className="mt-0.5 h-7 flex items-baseline gap-2 whitespace-nowrap overflow-hidden">
                  <span className="text-lg sm:text-xl font-black tracking-tight tabular-nums text-foreground shrink-0">
                    {config.isYield ? formatYield(activePoint[1]) : formatPricePrecise(activePoint[1])}
                  </span>
                  {activeChange && (
                    <span
                      className={cn(
                        'inline-flex items-center gap-0.5 sm:gap-1 text-[11px] sm:text-xs font-bold tabular-nums min-w-0 truncate',
                        activeChange.isUp ? 'text-emerald-400' : 'text-red-400',
                      )}
                    >
                      {activeChange.isUp ? (
                        <TrendingUp className="h-3 w-3 sm:h-3.5 sm:w-3.5 shrink-0" />
                      ) : (
                        <TrendingDown className="h-3 w-3 sm:h-3.5 sm:w-3.5 shrink-0" />
                      )}
                      <span>
                        {config.isYield
                          ? formatYieldChange(activeChange.change)
                          : `${activeChange.isUp ? '+' : ''}${formatPricePrecise(activeChange.change)}`}
                      </span>
                      <span className="opacity-75">
                        ({activeChange.isUp ? '+' : ''}{activeChange.pct.toFixed(2)}%)
                      </span>
                    </span>
                  )}
                </div>
              ) : (
                <Skeleton className="mt-0.5 h-7 w-36" />
              )}

              <p className="mt-0.5 text-[10px] font-medium text-muted-foreground/60 tabular-nums h-3.5">
                {hoverIdx !== null && activePoint
                  ? formatChartTimestamp(activePoint[0], span.days, false)
                  : `${span.label} · drag or hover chart to inspect`}
              </p>
            </div>

            {/* Time Span Tabs — inline in short landscape viewports so modal fits above Safari chrome */}
            {isShortViewport && (
              <div
                role="tablist"
                aria-label="Chart timeframe"
                onPointerDown={(e) => {
                  if (e.pointerType === 'touch') e.stopPropagation();
                }}
                className="flex items-center gap-1 shrink-0"
              >
                {CHART_SPANS.map((s, i) => (
                  <button
                    key={s.label}
                    type="button"
                    role="tab"
                    aria-selected={i === safeSpanIdx}
                    onClick={() => setStoredSpanIdx(i)}
                    className={cn(
                      'rounded-md px-2.5 py-1.5 min-h-[32px] text-[11px] font-bold transition-colors touch-manipulation select-none',
                      i === safeSpanIdx
                        ? config.activeAccent
                        : 'text-muted-foreground/55 active:bg-muted/60 hover:bg-muted/40 hover:text-foreground',
                    )}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Time Span Tabs (portrait mobile & desktop) */}
          {!isShortViewport && (
            <div
              role="tablist"
              aria-label="Chart timeframe"
              onPointerDown={(e) => {
                if (e.pointerType === 'touch') e.stopPropagation();
              }}
              className="mt-2.5 flex items-center gap-1"
            >
              {CHART_SPANS.map((s, i) => (
                <button
                  key={s.label}
                  type="button"
                  role="tab"
                  aria-selected={i === safeSpanIdx}
                  onClick={() => setStoredSpanIdx(i)}
                  className={cn(
                    'rounded-md px-2.5 py-1.5 min-h-[30px] text-[11px] font-bold transition-colors touch-manipulation select-none',
                    i === safeSpanIdx
                      ? config.activeAccent
                      : 'text-muted-foreground/55 active:bg-muted/60 hover:bg-muted/40 hover:text-foreground',
                  )}
                >
                  {s.label}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Interactive Chart Canvas */}
        <div
          className={cn('bg-background px-3', isShortViewport ? 'py-1.5' : 'py-3')}
          style={{ minHeight: chartHeight + (isShortViewport ? 12 : 14) }}
        >
          {isLoading || !hasSeries ? (
            <div className="flex items-center justify-center" style={{ height: chartHeight }}>
              <Skeleton className="h-full w-full rounded-lg" />
            </div>
          ) : (
            <MarketChartCanvas
              prices={prices!}
              height={chartHeight}
              accentColor={config.accentColor}
              spanDays={span.days}
              isYield={config.isYield}
              expanded
              enabled={open}
              onHoverIndexChange={setHoverIdx}
            />
          )}
        </div>

        {/* Key Stats Strip (Full Mobile & Desktop Parity) */}
        {stats && (
          <ModalStatsStrip
            stats={stats}
            currentPrice={currentPriceForRange}
            isYield={config.isYield}
            compact={isShortViewport}
          />
        )}

        {/* Source Footer */}
        <div
          className={cn(
            'flex items-center justify-between border-t border-border/40 px-4 text-[10px] text-muted-foreground/50',
            isShortViewport ? 'py-1.5' : 'py-2',
          )}
        >
          <span>Historical 1Y–5Y series via Citadel Wire archive</span>
          <a
            href={config.sourceUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 hover:text-foreground transition-colors"
          >
            <span>{config.sourceLabel}</span>
            <ExternalLink className="h-2.5 w-2.5" />
          </a>
        </div>
      </DialogContent>
    </Dialog>
  );
}
