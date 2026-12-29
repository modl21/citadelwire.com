import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Bitcoin, Check, Droplets, ExternalLink, ImageDown, Landmark, Layers, Loader2, TrendingDown, TrendingUp } from 'lucide-react';
import { VisuallyHidden } from '@radix-ui/react-visually-hidden';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/skeleton';
import {
  MarketChartCanvas,
  formatChartTimestamp,
  type CompareChartSeries,
} from '@/components/MarketChartCanvas';
import {
  CHART_SPANS,
  MARKETS,
  MARKET_CATALOG,
  resolveMarketCatalogItem,
  formatPricePrecise,
  formatYield,
  formatYieldChange,
  getChange,
  useCoinChart,
  useCoinStats,
  useSharedChartSpan,
  type CoinStats,
  type HyperliquidMarketConfig,
  type MarketCatalogKey,
} from '@/lib/chartUtils';
import { downloadChartScreenshot } from '@/lib/chartScreenshot';
import { useMediaQuery } from '@/hooks/useIsMobile';
import { useToast } from '@/hooks/useToast';
import { cn } from '@/lib/utils';

export type ActiveChartKey = Exclude<MarketCatalogKey, 'HASHRATE'>;
type DenominationUnit = 'USD' | 'BTC' | 'AU';
type CompareAssetKey = 'BTC' | 'XAUT' | 'SP500' | 'BRENTOIL';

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
const COMPARE_ASSET_ORDER: CompareAssetKey[] = ['BTC', 'XAUT', 'SP500', 'BRENTOIL'];

/**
 * High-contrast, maximally separated 4-quadrant palette for Compare Mode so
 * BTC, Gold, Oil, and S&P 500 never blend into similar warm amber/yellow hues.
 */
const COMPARE_ASSET_STYLES: Record<CompareAssetKey, { color: string; activeAccent: string }> = {
  BTC: {
    color: '#f97316', // Vivid Bitcoin Orange
    activeAccent: 'bg-orange-500/20 text-orange-400',
  },
  XAUT: {
    color: '#34d399', // Crisp Emerald Green
    activeAccent: 'bg-emerald-500/20 text-emerald-400',
  },
  BRENTOIL: {
    color: '#f43f5e', // Vivid Rose / Crimson
    activeAccent: 'bg-rose-500/20 text-rose-400',
  },
  SP500: {
    color: '#38bdf8', // Bright Sky Blue
    activeAccent: 'bg-sky-500/20 text-sky-400',
  },
};

export const MARKET_MODAL_CONFIGS: Record<string, MarketModalMeta> = {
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

function getMarketModalMeta(key: ActiveChartKey): MarketModalMeta {
  const builtin = MARKET_MODAL_CONFIGS[key];
  if (builtin) return builtin;
  const catalog = resolveMarketCatalogItem(key) ?? MARKET_CATALOG.BTC;
  return {
    key,
    shortLabel: catalog.shortLabel,
    market: catalog.market ?? MARKETS.BTC,
    title: catalog.title,
    icon: (
      <span
        className="inline-flex h-4 min-w-4 items-center justify-center rounded px-1 text-[9px] font-black leading-none"
        style={{ backgroundColor: `${catalog.accentColor}28`, color: catalog.accentColor }}
      >
        {catalog.shortLabel}
      </span>
    ),
    accentColor: catalog.accentColor,
    activeAccent: catalog.activeAccent,
    sourceLabel: catalog.sourceLabel,
    sourceUrl: catalog.sourceUrl,
    isYield: catalog.isYield,
  };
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

function formatDenominatedValue(value: number, unit: DenominationUnit, isYield = false): string {
  if (isYield) return formatYield(value);
  if (unit === 'USD') return formatPricePrecise(value);
  if (unit === 'BTC') {
    if (Math.abs(value) < 0.01) {
      return `${Math.round(value * 100_000_000).toLocaleString('en-US')} sats`;
    }
    if (Math.abs(value) < 1) {
      return `${value.toFixed(4)} BTC`;
    }
    return `${value.toFixed(3)} BTC`;
  }
  // AU (troy ounces of gold)
  if (Math.abs(value) >= 1) return `${value.toFixed(2)} oz Au`;
  return `${value.toFixed(4)} oz Au`;
}

function formatDenominatedDelta(
  delta: number,
  unit: DenominationUnit,
  referenceValue: number,
  isYield = false,
): string {
  if (isYield) return formatYieldChange(delta);
  const sign = delta >= 0 ? '+' : '';
  if (unit === 'USD') return `${sign}${formatPricePrecise(delta)}`;
  if (unit === 'BTC') {
    if (Math.abs(referenceValue) < 0.01) {
      return `${sign}${Math.round(delta * 100_000_000).toLocaleString('en-US')} sats`;
    }
    return `${sign}${delta.toFixed(4)} BTC`;
  }
  return `${sign}${Math.abs(referenceValue) >= 1 ? delta.toFixed(2) : delta.toFixed(4)} oz Au`;
}

/**
 * Align a secondary series onto a reference series' timestamps using an O(N+M)
 * nearest-timestamp pointer walk so ratios and multi-asset overlays match cleanly
 * across 24/7 crypto vs TradFi trading-day schedules.
 */
function alignToTimestamps(reference: number[][], target: number[][]): number[][] {
  if (reference.length < 2 || target.length < 2) return [];
  const aligned: number[][] = [];
  let j = 0;

  for (let i = 0; i < reference.length; i++) {
    const ts = reference[i][0];
    while (j + 1 < target.length && Math.abs(target[j + 1][0] - ts) <= Math.abs(target[j][0] - ts)) {
      j++;
    }
    aligned.push([ts, target[j][1]]);
  }
  return aligned;
}

function buildRatioSeries(numerator: number[][] | undefined, denominator: number[][] | undefined): number[][] | undefined {
  if (!numerator || numerator.length < 2 || !denominator || denominator.length < 2) return undefined;
  const alignedDen = alignToTimestamps(numerator, denominator);
  const ratio: number[][] = [];
  for (let i = 0; i < numerator.length; i++) {
    const denVal = alignedDen[i]?.[1];
    if (denVal && Number.isFinite(denVal) && denVal > 0) {
      ratio.push([numerator[i][0], numerator[i][1] / denVal]);
    }
  }
  return ratio.length >= 2 ? ratio : undefined;
}

function rebaseToPct(points: number[][]): number[][] {
  if (points.length < 2) return [];
  const base = points[0][1];
  if (!Number.isFinite(base) || base === 0) return [];
  return points.map(([ts, val]) => [ts, ((val - base) / base) * 100]);
}

function combineRatioPct(
  numPct: number | null | undefined,
  denPct: number | null | undefined,
): number | null {
  if (
    numPct === null ||
    numPct === undefined ||
    denPct === null ||
    denPct === undefined ||
    !Number.isFinite(numPct) ||
    !Number.isFinite(denPct)
  ) {
    return null;
  }
  const denFactor = 1 + denPct / 100;
  if (denFactor <= 0) return null;
  return ((1 + numPct / 100) / denFactor - 1) * 100;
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
  unit = 'USD',
  compact = false,
}: {
  stats: CoinStats;
  currentPrice: number | null | undefined;
  isYield?: boolean;
  unit?: DenominationUnit;
  compact?: boolean;
}) {
  const showUsdRange = unit === 'USD' && stats.low24h !== null && stats.high24h !== null;

  return (
    <div
      className={cn(
        'border-t border-border/40 bg-muted/15 px-4',
        compact ? 'py-2 space-y-1.5' : 'py-3 space-y-2.5',
      )}
    >
      {showUsdRange && (
        <RangePositionBar
          low={stats.low24h!}
          high={stats.high24h!}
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

      {unit === 'USD' && stats.volume24h !== null && (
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

const SHORT_VIEWPORT_QUERY = '(max-height: 560px)';

/**
 * Touch-first button for modal controls on iOS Mobile Safari:
 * fires immediately on touchend (when finger moved <= 18px) and suppresses Safari's
 * flaky synthetic click / hover-before-click heuristic inside fixed scrollable modals,
 * while preserving normal mouse & keyboard click behavior on desktop.
 */
function ModalTapButton({
  onActivate,
  disabled,
  className,
  children,
  ...rest
}: Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, 'onClick'> & {
  onActivate: () => void;
}) {
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);
  const lastTouchActivatedRef = useRef(0);

  return (
    <button
      type="button"
      disabled={disabled}
      onTouchStart={(event) => {
        if (disabled || event.touches.length !== 1) return;
        event.stopPropagation();
        const t = event.touches[0];
        touchStartRef.current = { x: t.clientX, y: t.clientY };
      }}
      onTouchCancel={() => {
        touchStartRef.current = null;
      }}
      onTouchEnd={(event) => {
        const start = touchStartRef.current;
        touchStartRef.current = null;
        if (disabled || !start || event.changedTouches.length === 0) return;
        const t = event.changedTouches[0];
        const dist = Math.hypot(t.clientX - start.x, t.clientY - start.y);
        if (dist <= 18) {
          event.preventDefault();
          event.stopPropagation();
          lastTouchActivatedRef.current = Date.now();
          onActivate();
        }
      }}
      onClick={() => {
        if (disabled) return;
        if (Date.now() - lastTouchActivatedRef.current < 450) return;
        onActivate();
      }}
      className={cn('touch-manipulation select-none', className)}
      {...rest}
    >
      {children}
    </button>
  );
}

interface MarketChartModalProps {
  activeKey: ActiveChartKey | null;
  onActiveKeyChange: (key: ActiveChartKey | null) => void;
}

export function MarketChartModal({ activeKey, onActiveKeyChange }: MarketChartModalProps) {
  const [safeSpanIdx, setStoredSpanIdx] = useSharedChartSpan();
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const [compareMode, setCompareMode] = useState(false);
  const [compareKeys, setCompareKeys] = useState<CompareAssetKey[]>(COMPARE_ASSET_ORDER);
  const [denomination, setDenomination] = useState<DenominationUnit>('USD');
  const [shareState, setShareState] = useState<'idle' | 'generating' | 'done'>('idle');
  const isShortViewport = useMediaQuery(SHORT_VIEWPORT_QUERY);
  const { toast } = useToast();

  const open = activeKey !== null;
  const config = getMarketModalMeta(activeKey ?? 'BTC');
  const switcherOrder: ActiveChartKey[] = useMemo(() => {
    if (!activeKey || MARKET_MODAL_ORDER.includes(activeKey)) return MARKET_MODAL_ORDER;
    return [activeKey, ...MARKET_MODAL_ORDER];
  }, [activeKey]);
  const span = CHART_SPANS[safeSpanIdx];
  const chartHeight = isShortViewport ? 132 : 210;

  // Ensure denomination stays valid when switching assets (no BTC/BTC, Au/Au, or Yield/BTC)
  const effectiveUnit: DenominationUnit = useMemo(() => {
    if (compareMode || config.isYield) return 'USD';
    if (denomination === 'BTC' && config.key === 'BTC') return 'USD';
    if (denomination === 'AU' && config.key === 'XAUT') return 'USD';
    return denomination;
  }, [compareMode, config.isYield, config.key, denomination]);

  const { data: primaryPrices, isLoading: primaryLoading } = useCoinChart(
    config.market,
    span.days,
    open && !compareMode,
  );
  const { data: primaryStats } = useCoinStats(config.market, open && !compareMode);

  // Denominator series & stats (only enabled when actively denominating in BTC or Au)
  const needBtcDenom = open && !compareMode && effectiveUnit === 'BTC';
  const needAuDenom = open && !compareMode && effectiveUnit === 'AU';
  const { data: denomBtcPrices, isLoading: denomBtcLoading } = useCoinChart(MARKETS.BTC, span.days, needBtcDenom);
  const { data: denomAuPrices, isLoading: denomAuLoading } = useCoinChart(MARKETS.XAUT, span.days, needAuDenom);
  const { data: denomBtcStats } = useCoinStats(MARKETS.BTC, needBtcDenom);
  const { data: denomAuStats } = useCoinStats(MARKETS.XAUT, needAuDenom);

  // Compare mode series (only enabled when Compare Mode is toggled on)
  const { data: cmpBtc, isLoading: cmpBtcLoading } = useCoinChart(MARKETS.BTC, span.days, open && compareMode);
  const { data: cmpGold, isLoading: cmpGoldLoading } = useCoinChart(MARKETS.XAUT, span.days, open && compareMode);
  const { data: cmpSpx, isLoading: cmpSpxLoading } = useCoinChart(MARKETS.SP500, span.days, open && compareMode);
  const { data: cmpOil, isLoading: cmpOilLoading } = useCoinChart(MARKETS.BRENTOIL, span.days, open && compareMode);

  useEffect(() => {
    setHoverIdx(null);
    setShareState('idle');
  }, [activeKey, safeSpanIdx, compareMode, effectiveUnit]);

  // Reset compare mode when modal closes
  useEffect(() => {
    if (!open) {
      setCompareMode(false);
      setShareState('idle');
    }
  }, [open]);

  // Build single-asset prices (either USD or denominated in BTC / Au)
  const singlePrices = useMemo(() => {
    if (effectiveUnit === 'USD') return primaryPrices;
    const denom = effectiveUnit === 'BTC' ? denomBtcPrices : denomAuPrices;
    return buildRatioSeries(primaryPrices, denom);
  }, [effectiveUnit, primaryPrices, denomBtcPrices, denomAuPrices]);

  // Cross-denominated Key Stats using exact ratio return identity
  const effectiveStats = useMemo<CoinStats | undefined>(() => {
    if (!primaryStats) return undefined;
    if (effectiveUnit === 'USD') return primaryStats;
    const denStats = effectiveUnit === 'BTC' ? denomBtcStats : denomAuStats;
    if (!denStats) return primaryStats;

    return {
      ...primaryStats,
      priceChangePct24h: combineRatioPct(primaryStats.priceChangePct24h, denStats.priceChangePct24h),
      priceChangePct7d: combineRatioPct(primaryStats.priceChangePct7d, denStats.priceChangePct7d),
      priceChangePct30d: combineRatioPct(primaryStats.priceChangePct30d, denStats.priceChangePct30d),
      priceChangePct1y: combineRatioPct(primaryStats.priceChangePct1y, denStats.priceChangePct1y),
      priceChangePct5y: combineRatioPct(primaryStats.priceChangePct5y, denStats.priceChangePct5y),
    };
  }, [primaryStats, effectiveUnit, denomBtcStats, denomAuStats]);

  // Build aligned, rebased-to-0% compare series
  const { compareReference, compareSeriesList } = useMemo(() => {
    if (!compareMode) {
      return { compareReference: undefined, compareSeriesList: undefined };
    }
    const rawByAsset: Record<CompareAssetKey, number[][] | undefined> = {
      BTC: cmpBtc,
      XAUT: cmpGold,
      SP500: cmpSpx,
      BRENTOIL: cmpOil,
    };

    const available = compareKeys
      .map((key) => ({ key, points: rawByAsset[key] }))
      .filter((item): item is { key: CompareAssetKey; points: number[][] } => Boolean(item.points && item.points.length >= 2));

    if (available.length === 0) {
      return { compareReference: undefined, compareSeriesList: undefined };
    }

    // Use BTC (24/7 continuous) or longest active series as shared timeline reference
    const reference =
      available.find((a) => a.key === 'BTC')?.points ??
      available.reduce((best, item) => (item.points.length > best.length ? item.points : best), available[0].points);

    const seriesList: CompareChartSeries[] = available.map(({ key, points }) => {
      const meta = MARKET_MODAL_CONFIGS[key];
      const aligned = points === reference ? points : alignToTimestamps(reference, points);
      return {
        key,
        label: meta.shortLabel,
        color: COMPARE_ASSET_STYLES[key].color,
        points: rebaseToPct(aligned),
      };
    });

    return { compareReference: reference, compareSeriesList: seriesList };
  }, [compareMode, compareKeys, cmpBtc, cmpGold, cmpSpx, cmpOil]);

  const prices = compareMode ? compareReference : singlePrices;
  const isLoading = compareMode
    ? (cmpBtcLoading || cmpGoldLoading || cmpSpxLoading || cmpOilLoading) && !compareReference
    : primaryLoading || (needBtcDenom && denomBtcLoading) || (needAuDenom && denomAuLoading);

  const hasSeries = Boolean(prices && prices.length >= 2);
  const effectiveIdx =
    hasSeries && hoverIdx !== null && hoverIdx >= 0 && hoverIdx < prices!.length
      ? hoverIdx
      : hasSeries
        ? prices!.length - 1
        : null;
  const activePoint = hasSeries && effectiveIdx !== null ? prices![effectiveIdx] : null;
  const activeChange = !compareMode && hasSeries ? getChange(prices!, effectiveIdx) : null;
  const currentPriceForRange =
    effectiveStats?.currentPrice ?? (hasSeries ? prices![prices!.length - 1][1] : null);

  const singleValueFormatter = useMemo(() => {
    if (effectiveUnit === 'USD') return undefined;
    return (val: number) => formatDenominatedValue(val, effectiveUnit, false);
  }, [effectiveUnit]);

  const toggleCompareAsset = (key: CompareAssetKey) => {
    setCompareKeys((current) => {
      if (current.includes(key)) {
        return current.length > 1 ? current.filter((k) => k !== key) : current;
      }
      return COMPARE_ASSET_ORDER.filter((k) => k === key || current.includes(k));
    });
  };

  const unitLabel = config.isYield
    ? 'Yield'
    : effectiveUnit === 'USD'
      ? 'USD'
      : effectiveUnit === 'BTC'
        ? 'in BTC'
        : 'in Gold (oz)';

  const handleShareScreenshot = useCallback(async () => {
    if (!hasSeries || !prices || shareState === 'generating') return;
    setShareState('generating');
    try {
      const result = await downloadChartScreenshot({
        compareMode,
        title: config.title,
        shortLabel: config.shortLabel,
        accentColor: config.accentColor,
        spanLabel: span.label,
        spanDays: span.days,
        isYield: config.isYield,
        unit: effectiveUnit,
        unitLabel,
        prices,
        compareSeries: compareMode ? compareSeriesList : undefined,
        stats: effectiveStats,
        activeIndex: effectiveIdx,
      });
      if (result === 'cancelled') {
        setShareState('idle');
        return;
      }
      setShareState('done');
      toast({
        title: result === 'shared' ? 'Chart screenshot ready' : 'Chart screenshot downloaded',
        description: `2× high-res PNG (${compareMode ? 'Compare' : config.shortLabel} · ${span.label}).`,
      });
      window.setTimeout(() => setShareState('idle'), 2000);
    } catch {
      setShareState('idle');
      toast({ title: 'Could not generate chart image', variant: 'destructive' });
    }
  }, [
    hasSeries,
    prices,
    shareState,
    compareMode,
    config.title,
    config.shortLabel,
    config.accentColor,
    config.isYield,
    span.label,
    span.days,
    effectiveUnit,
    unitLabel,
    compareSeriesList,
    effectiveStats,
    effectiveIdx,
    toast,
  ]);

  const shareButton = (
    <button
      type="button"
      onClick={() => void handleShareScreenshot()}
      disabled={!hasSeries || isLoading || shareState === 'generating'}
      aria-label="Share chart screenshot"
      title="Share or download 2× chart PNG"
      className={cn(
        'shrink-0 inline-flex items-center gap-1 rounded-full border px-2.5 py-1 min-h-[30px] text-[10.5px] font-bold transition-colors touch-manipulation select-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300/50 disabled:opacity-45 disabled:cursor-not-allowed',
        shareState === 'done'
          ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-300'
          : 'border-amber-400/40 bg-amber-400/10 text-amber-400 active:bg-amber-400/25 [@media(hover:hover)]:hover:border-amber-300/65 [@media(hover:hover)]:hover:bg-amber-400/20 [@media(hover:hover)]:hover:text-amber-300',
      )}
    >
      {shareState === 'generating' ? (
        <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" />
      ) : shareState === 'done' ? (
        <Check className="h-3.5 w-3.5 shrink-0" />
      ) : (
        <ImageDown className="h-3.5 w-3.5 shrink-0" />
      )}
      <span>{shareState === 'done' ? 'Saved' : 'Share'}</span>
    </button>
  );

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
          <DialogTitle>
            {compareMode ? 'Cross-Asset Compare Chart' : `${config.title} Price Chart`}
          </DialogTitle>
          <DialogDescription>
            Interactive historical chart, relative performance comparison, and key market statistics.
          </DialogDescription>
        </VisuallyHidden>

        {/* 1-Tap Asset Switcher + Rebased Compare Toggle */}
        <div
          className={cn(
            'flex items-center gap-1 border-b border-border/40 bg-muted/20 px-3 pr-10 overflow-x-auto scrollbar-none',
            isShortViewport ? 'py-1.5' : 'py-2',
          )}
        >
          {switcherOrder.map((key) => {
            const item = getMarketModalMeta(key);
            const isComparable = COMPARE_ASSET_ORDER.includes(key as CompareAssetKey);
            const compareStyle = isComparable ? COMPARE_ASSET_STYLES[key as CompareAssetKey] : null;
            const isSelected = compareMode
              ? isComparable && compareKeys.includes(key as CompareAssetKey)
              : key === config.key;
            return (
              <ModalTapButton
                key={key}
                onActivate={() => {
                  if (compareMode) {
                    if (isComparable) {
                      toggleCompareAsset(key as CompareAssetKey);
                    } else {
                      setCompareMode(false);
                      onActiveKeyChange(key);
                    }
                  } else {
                    onActiveKeyChange(key);
                  }
                }}
                className={cn(
                  'shrink-0 inline-flex items-center gap-1 rounded-full px-2.5 py-1 min-h-[30px] text-[11px] font-bold tracking-wide transition-colors',
                  isSelected
                    ? compareMode && compareStyle
                      ? compareStyle.activeAccent
                      : item.activeAccent
                    : 'text-muted-foreground/55 active:bg-muted/60 [@media(hover:hover)]:hover:bg-muted/50 [@media(hover:hover)]:hover:text-foreground',
                )}
              >
                {compareMode && isComparable && compareStyle && (
                  <span
                    className="h-1.5 w-1.5 rounded-full shrink-0"
                    style={{
                      backgroundColor: isSelected ? compareStyle.color : 'currentColor',
                      opacity: isSelected ? 1 : 0.35,
                    }}
                  />
                )}
                <span>{item.shortLabel}</span>
              </ModalTapButton>
            );
          })}

          <div className="w-px h-4 bg-border/50 mx-0.5 shrink-0" />

          <ModalTapButton
            aria-pressed={compareMode}
            onActivate={() => setCompareMode((prev) => !prev)}
            className={cn(
              'shrink-0 inline-flex items-center gap-1 rounded-full border px-2.5 py-1 min-h-[30px] text-[10.5px] font-bold tracking-wide transition-colors',
              compareMode
                ? 'border-emerald-500/45 bg-emerald-500/20 text-emerald-300'
                : 'border-border/50 bg-background/50 text-muted-foreground/70 active:bg-muted/60 [@media(hover:hover)]:hover:text-foreground [@media(hover:hover)]:hover:bg-muted/40',
            )}
          >
            <Layers className="h-3 w-3 shrink-0" />
            <span>Compare</span>
          </ModalTapButton>
        </div>

        {/* Asset Header + Denomination Toggle + Live Scrub Readout + Span Selector */}
        <div
          className={cn(
            'px-4 border-b border-border/40',
            isShortViewport ? 'py-2' : 'pt-3.5 pb-3',
          )}
        >
          {compareMode ? (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-1.5 min-w-0">
                  <Layers className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
                  <span className="text-sm font-bold text-foreground truncate">
                    Relative Performance
                  </span>
                  <span className="text-[10px] font-medium text-muted-foreground/50 uppercase">
                    Rebased 0%
                  </span>
                </div>

                {isShortViewport && (
                  <div className="flex items-center gap-1.5 shrink-0">
                    <div
                      role="tablist"
                      aria-label="Chart timeframe"
                      className="flex items-center gap-0.5 sm:gap-1 shrink-0"
                    >
                      {CHART_SPANS.map((s, i) => (
                        <ModalTapButton
                          key={s.label}
                          role="tab"
                          aria-selected={i === safeSpanIdx}
                          onActivate={() => setStoredSpanIdx(i)}
                          className={cn(
                            'rounded-md px-2 sm:px-2.5 py-1.5 min-h-[34px] text-[11px] font-bold transition-colors',
                            i === safeSpanIdx
                              ? 'bg-emerald-500/20 text-emerald-300'
                              : 'text-muted-foreground/55 active:bg-muted/60 [@media(hover:hover)]:hover:bg-muted/40 [@media(hover:hover)]:hover:text-foreground',
                          )}
                        >
                          {s.label}
                        </ModalTapButton>
                      ))}
                    </div>
                    {shareButton}
                  </div>
                )}
              </div>

              {/* Live multi-asset % legend readout */}
              {compareSeriesList && compareSeriesList.length > 0 && effectiveIdx !== null ? (
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 min-h-[24px]">
                  {compareSeriesList.map((series) => {
                    const pt = series.points[Math.min(effectiveIdx, series.points.length - 1)];
                    const val = pt?.[1] ?? 0;
                    const isUp = val >= 0;
                    return (
                      <span
                        key={series.key}
                        className="inline-flex items-center gap-1 text-xs font-bold tabular-nums"
                      >
                        <span
                          className="h-2 w-2 rounded-full shrink-0"
                          style={{ backgroundColor: series.color }}
                        />
                        <span className="text-foreground/85">{series.label}</span>
                        <span className={isUp ? 'text-emerald-400' : 'text-red-400'}>
                          {formatPctCompact(val)}
                        </span>
                      </span>
                    );
                  })}
                </div>
              ) : (
                <Skeleton className="h-6 w-56" />
              )}

              <p className="text-[10px] font-medium text-muted-foreground/60 tabular-nums h-3.5">
                {hoverIdx !== null && activePoint
                  ? formatChartTimestamp(activePoint[0], span.days, false)
                  : `${span.label} · tap assets above to toggle · drag chart to compare`}
              </p>

              {!isShortViewport && (
                <div className="pt-1 flex items-center justify-between gap-2">
                  <div
                    role="tablist"
                    aria-label="Chart timeframe"
                    className="flex items-center gap-0.5 sm:gap-1"
                  >
                    {CHART_SPANS.map((s, i) => (
                      <ModalTapButton
                        key={s.label}
                        role="tab"
                        aria-selected={i === safeSpanIdx}
                        onActivate={() => setStoredSpanIdx(i)}
                        className={cn(
                          'rounded-md px-2 sm:px-2.5 py-1.5 min-h-[34px] text-[11px] font-bold transition-colors',
                          i === safeSpanIdx
                            ? 'bg-emerald-500/20 text-emerald-300'
                            : 'text-muted-foreground/55 active:bg-muted/60 [@media(hover:hover)]:hover:bg-muted/40 [@media(hover:hover)]:hover:text-foreground',
                        )}
                      >
                        {s.label}
                      </ModalTapButton>
                    ))}
                  </div>
                  {shareButton}
                </div>
              )}
            </div>
          ) : (
            <>
              <div
                className={cn(
                  'flex gap-2',
                  isShortViewport ? 'items-center justify-between flex-wrap' : 'items-start justify-between',
                )}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                      {config.icon}
                      <span className="text-sm font-bold text-foreground truncate">{config.title}</span>
                      <span className="text-[10px] font-medium text-muted-foreground/50 uppercase shrink-0">
                        {unitLabel}
                      </span>
                    </div>

                    {/* USD / BTC / Au Denomination Segmented Control */}
                    {!config.isYield && (
                      <div
                        role="group"
                        aria-label="Price denomination"
                        className="inline-flex items-center rounded-lg border border-border/50 bg-muted/25 p-0.5 shrink-0"
                      >
                        {(['USD', 'BTC', 'AU'] as const).map((unit) => {
                          const disabled =
                            (unit === 'BTC' && config.key === 'BTC') ||
                            (unit === 'AU' && config.key === 'XAUT');
                          const selected = effectiveUnit === unit;
                          const label = unit === 'AU' ? 'Au' : unit;
                          return (
                            <ModalTapButton
                              key={unit}
                              disabled={disabled}
                              aria-pressed={selected}
                              onActivate={() => setDenomination(unit)}
                              className={cn(
                                'rounded-md px-2 py-1 min-h-[26px] text-[10px] font-bold transition-colors',
                                disabled
                                  ? 'text-muted-foreground/25 cursor-not-allowed'
                                  : selected
                                    ? unit === 'BTC'
                                      ? 'bg-amber-500/25 text-amber-400'
                                      : unit === 'AU'
                                        ? 'bg-yellow-500/25 text-yellow-400'
                                        : 'bg-foreground/15 text-foreground'
                                    : 'text-muted-foreground/60 active:bg-muted/60 [@media(hover:hover)]:hover:text-foreground',
                              )}
                            >
                              {label}
                            </ModalTapButton>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {activePoint ? (
                    <div className="mt-0.5 h-7 flex items-baseline gap-2 whitespace-nowrap overflow-hidden">
                      <span className="text-lg sm:text-xl font-black tracking-tight tabular-nums text-foreground shrink-0">
                        {formatDenominatedValue(activePoint[1], effectiveUnit, config.isYield)}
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
                            {formatDenominatedDelta(
                              activeChange.change,
                              effectiveUnit,
                              activePoint[1],
                              config.isYield,
                            )}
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
                  <div className="flex items-center gap-1.5 shrink-0">
                    <div
                      role="tablist"
                      aria-label="Chart timeframe"
                      className="flex items-center gap-0.5 sm:gap-1 shrink-0"
                    >
                      {CHART_SPANS.map((s, i) => (
                        <ModalTapButton
                          key={s.label}
                          role="tab"
                          aria-selected={i === safeSpanIdx}
                          onActivate={() => setStoredSpanIdx(i)}
                          className={cn(
                            'rounded-md px-2 sm:px-2.5 py-1.5 min-h-[34px] text-[11px] font-bold transition-colors',
                            i === safeSpanIdx
                              ? config.activeAccent
                              : 'text-muted-foreground/55 active:bg-muted/60 [@media(hover:hover)]:hover:bg-muted/40 [@media(hover:hover)]:hover:text-foreground',
                          )}
                        >
                          {s.label}
                        </ModalTapButton>
                      ))}
                    </div>
                    {shareButton}
                  </div>
                )}
              </div>

              {/* Time Span Tabs + Share Screenshot (portrait mobile & desktop) */}
              {!isShortViewport && (
                <div className="mt-2.5 flex items-center justify-between gap-2">
                  <div
                    role="tablist"
                    aria-label="Chart timeframe"
                    className="flex items-center gap-0.5 sm:gap-1"
                  >
                    {CHART_SPANS.map((s, i) => (
                      <ModalTapButton
                        key={s.label}
                        role="tab"
                        aria-selected={i === safeSpanIdx}
                        onActivate={() => setStoredSpanIdx(i)}
                        className={cn(
                          'rounded-md px-2 sm:px-2.5 py-1.5 min-h-[34px] text-[11px] font-bold transition-colors',
                          i === safeSpanIdx
                            ? config.activeAccent
                            : 'text-muted-foreground/55 active:bg-muted/60 [@media(hover:hover)]:hover:bg-muted/40 [@media(hover:hover)]:hover:text-foreground',
                        )}
                      >
                        {s.label}
                      </ModalTapButton>
                    ))}
                  </div>
                  {shareButton}
                </div>
              )}
            </>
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
              valueFormatter={singleValueFormatter}
              compareSeries={compareMode ? compareSeriesList : undefined}
              expanded
              enabled={open}
              onHoverIndexChange={setHoverIdx}
            />
          )}
        </div>

        {/* Key Stats Strip (Single-Asset Mode — supports USD, BTC, and Au denominations) */}
        {!compareMode && effectiveStats && (
          <ModalStatsStrip
            stats={effectiveStats}
            currentPrice={currentPriceForRange}
            isYield={config.isYield}
            unit={effectiveUnit}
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
          <span>
            {compareMode
              ? 'Normalized from 0% · Hyperliquid + Citadel Wire archive'
              : effectiveUnit === 'USD'
                ? 'Historical 1Y–5Y series via Citadel Wire archive'
                : `Ratio priced ${unitLabel} · Hyperliquid + archive`}
          </span>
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
