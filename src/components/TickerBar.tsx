import { useState, useEffect, useRef } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { fetchBlockHeight, useMarketData, type MarketData } from '@/hooks/useMarketData';
import { Skeleton } from '@/components/ui/skeleton';
import { Bitcoin, Box, TrendingUp, Droplets, Landmark } from 'lucide-react';
import { MarketChartModal, type ActiveChartKey } from '@/components/MarketChartModal';
import { cn } from '@/lib/utils';

function formatPrice(value: number): string {
  return value.toLocaleString('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  });
}

function formatPriceTwoDecimals(value: number): string {
  return value.toLocaleString('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function formatYield(value: number): string {
  return `${value.toFixed(2)}%`;
}

function formatBlockHeight(value: number): string {
  return value.toLocaleString('en-US');
}

function formatTickerPct(value: number | null | undefined): string | null {
  if (value === null || value === undefined || !Number.isFinite(value)) return null;
  const sign = value >= 0 ? '+' : '';
  return `${sign}${Math.abs(value) >= 10 ? value.toFixed(1) : value.toFixed(2)}%`;
}

type TickerAssetKey = 'BTC' | 'XAUT' | 'BRENTOIL' | 'SP500' | 'US10Y';
type FlashDirection = 'up' | 'down' | null;
type TickerFlashMap = Partial<Record<TickerAssetKey, FlashDirection>>;

function TickerPctSub({ value }: { value: number | null | undefined }) {
  const formatted = formatTickerPct(value);
  const isUp = (value ?? 0) >= 0;
  return (
    <span
      className={cn(
        'text-[8px] sm:text-[9px] font-bold tabular-nums leading-none mt-0.5',
        !formatted
          ? 'text-muted-foreground/30'
          : isUp
            ? 'text-emerald-400/90'
            : 'text-red-400/90',
      )}
    >
      {formatted ?? '—'}
    </span>
  );
}

interface TickerBarProps {
  live?: boolean;
}

export function TickerBar({ live = true }: TickerBarProps) {
  const { data, isLoading } = useMarketData(live);
  const queryClient = useQueryClient();
  const [activeChart, setActiveChart] = useState<ActiveChartKey | null>(null);
  const lastSeenHeightRef = useRef<number | null>(data?.blockHeight ?? null);
  const prevPricesRef = useRef<Partial<Record<TickerAssetKey, number | null>>>({});
  const [flashes, setFlashes] = useState<TickerFlashMap>({});

  if (data?.blockHeight && data.blockHeight > (lastSeenHeightRef.current ?? 0)) {
    lastSeenHeightRef.current = data.blockHeight;
  }

  // Trigger a subtle 400ms emerald/red tick flash whenever a live poll moves a ticker price
  useEffect(() => {
    if (!data) return;
    const currentPrices: Record<TickerAssetKey, number | null> = {
      BTC: data.btcPrice,
      XAUT: data.goldPrice,
      BRENTOIL: data.brentOilPrice,
      SP500: data.sp500Price,
      US10Y: data.us10yPrice,
    };

    const nextFlashes: TickerFlashMap = {};
    let hasAnyFlash = false;

    for (const key of Object.keys(currentPrices) as TickerAssetKey[]) {
      const nextVal = currentPrices[key];
      const prevVal = prevPricesRef.current[key];
      if (
        prevVal !== undefined &&
        prevVal !== null &&
        nextVal !== null &&
        Math.abs(nextVal - prevVal) > 1e-6
      ) {
        nextFlashes[key] = nextVal > prevVal ? 'up' : 'down';
        hasAnyFlash = true;
      }
      if (nextVal !== null) {
        prevPricesRef.current[key] = nextVal;
      }
    }

    if (!hasAnyFlash) return;
    setFlashes(nextFlashes);
    const timer = window.setTimeout(() => setFlashes({}), 420);
    return () => window.clearTimeout(timer);
  }, [data?.btcPrice, data?.goldPrice, data?.brentOilPrice, data?.sp500Price, data?.us10yPrice, data]);

  useEffect(() => {
    if (!live) return;

    let cancelled = false;

    const applyBlockHeight = (height: number) => {
      if (!Number.isSafeInteger(height) || height <= (lastSeenHeightRef.current ?? 0)) return;
      lastSeenHeightRef.current = height;
      queryClient.setQueryData<MarketData>(['market-data'], (current) => ({
        btcPrice: current?.btcPrice ?? null,
        goldPrice: current?.goldPrice ?? null,
        sp500Price: current?.sp500Price ?? null,
        brentOilPrice: current?.brentOilPrice ?? null,
        us10yPrice: current?.us10yPrice ?? null,
        btcChange24hPct: current?.btcChange24hPct ?? null,
        goldChange24hPct: current?.goldChange24hPct ?? null,
        sp500Change24hPct: current?.sp500Change24hPct ?? null,
        brentOilChange24hPct: current?.brentOilChange24hPct ?? null,
        us10yChange24hPct: current?.us10yChange24hPct ?? null,
        blockHeight: height,
      }));
    };

    const pollBlockHeight = async () => {
      if (typeof document !== 'undefined' && document.hidden) return;
      const height = await fetchBlockHeight();
      if (!cancelled && height !== null) applyBlockHeight(height);
    };

    const handleVisibilityChange = () => {
      if (!document.hidden) void pollBlockHeight();
    };

    const intervalId = setInterval(() => {
      void pollBlockHeight();
    }, 10 * 1000);

    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      cancelled = true;
      clearInterval(intervalId);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [live, queryClient]);

  const flashClass = (key: TickerAssetKey) => {
    const dir = flashes[key];
    if (dir === 'up') return 'bg-emerald-500/20 text-emerald-300';
    if (dir === 'down') return 'bg-red-500/20 text-red-300';
    return '';
  };

  return (
    <>
      <div className="flex items-center justify-between gap-1 sm:gap-2 text-[9.5px] sm:text-[11px] font-medium">
        {/* Block Height */}
        <div className="flex flex-col items-start shrink-0 leading-none">
          <div className="flex items-center gap-0.5 sm:gap-1">
            <Box className="h-2.5 w-2.5 sm:h-3.5 sm:w-3.5 text-purple-400 shrink-0" />
            {isLoading || !data?.blockHeight ? (
              <Skeleton className="h-3 sm:h-3.5 w-11 sm:w-14" />
            ) : (
              <a
                href="https://mempool.space"
                target="_blank"
                rel="noopener noreferrer"
                className="text-foreground font-semibold tabular-nums hover:text-purple-400 transition-colors"
              >
                {formatBlockHeight(data.blockHeight)}
              </a>
            )}
          </div>
          <span className="text-[7.5px] sm:text-[8.5px] font-semibold uppercase tracking-wider text-muted-foreground/45 leading-none mt-0.5">
            Block
          </span>
        </div>

        <div className="w-px h-5 bg-border/45 shrink-0" />

        {/* BTC Price */}
        {isLoading || !data?.btcPrice ? (
          <div className="flex flex-col items-end shrink-0 gap-1">
            <Skeleton className="h-3 sm:h-3.5 w-11 sm:w-16" />
            <Skeleton className="h-2 w-8" />
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setActiveChart('BTC')}
            className={cn(
              'group flex flex-col items-end shrink-0 rounded px-1 -mx-1 py-0.5 leading-none text-foreground transition-colors duration-300 cursor-pointer touch-manipulation',
              flashClass('BTC'),
            )}
          >
            <span className="inline-flex items-center gap-0.5 sm:gap-1 font-semibold tabular-nums group-hover:text-amber-500 transition-colors">
              <Bitcoin className="h-2.5 w-2.5 sm:h-3.5 sm:w-3.5 text-amber-500 shrink-0" />
              <span className="hidden sm:inline text-muted-foreground/60 font-medium">BTC</span>
              <span className="underline decoration-dotted decoration-muted-foreground/30 underline-offset-2 group-hover:decoration-amber-500/50">
                {formatPrice(data.btcPrice)}
              </span>
            </span>
            <TickerPctSub value={data.btcChange24hPct} />
          </button>
        )}

        <div className="w-px h-5 bg-border/45 shrink-0" />

        {/* Gold Price */}
        {isLoading || !data?.goldPrice ? (
          <div className="flex flex-col items-end shrink-0 gap-1">
            <Skeleton className="h-3 sm:h-3.5 w-10 sm:w-14" />
            <Skeleton className="h-2 w-8" />
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setActiveChart('XAUT')}
            className={cn(
              'group flex flex-col items-end shrink-0 rounded px-1 -mx-1 py-0.5 leading-none text-foreground transition-colors duration-300 cursor-pointer touch-manipulation',
              flashClass('XAUT'),
            )}
          >
            <span className="inline-flex items-center gap-0.5 sm:gap-1 font-semibold tabular-nums group-hover:text-yellow-500 transition-colors">
              <span className="text-yellow-500 text-[10px] sm:text-xs font-bold leading-none shrink-0">Au</span>
              <span className="hidden sm:inline text-muted-foreground/60 font-medium">GOLD</span>
              <span className="underline decoration-dotted decoration-muted-foreground/30 underline-offset-2 group-hover:decoration-yellow-500/50">
                {formatPrice(data.goldPrice)}
              </span>
            </span>
            <TickerPctSub value={data.goldChange24hPct} />
          </button>
        )}

        <div className="w-px h-5 bg-border/45 shrink-0" />

        {/* Brent Oil Price */}
        {isLoading || !data?.brentOilPrice ? (
          <div className="flex flex-col items-end shrink-0 gap-1">
            <Skeleton className="h-3 sm:h-3.5 w-9 sm:w-12" />
            <Skeleton className="h-2 w-8" />
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setActiveChart('BRENTOIL')}
            className={cn(
              'group flex flex-col items-end shrink-0 rounded px-1 -mx-1 py-0.5 leading-none text-foreground transition-colors duration-300 cursor-pointer touch-manipulation',
              flashClass('BRENTOIL'),
            )}
          >
            <span className="inline-flex items-center gap-0.5 sm:gap-1 font-semibold tabular-nums group-hover:text-orange-400 transition-colors">
              <Droplets className="h-2.5 w-2.5 sm:h-3.5 sm:w-3.5 text-orange-400 shrink-0" />
              <span className="hidden sm:inline text-muted-foreground/60 font-medium">OIL</span>
              <span className="underline decoration-dotted decoration-muted-foreground/30 underline-offset-2 group-hover:decoration-orange-400/50">
                {formatPriceTwoDecimals(data.brentOilPrice)}
              </span>
            </span>
            <TickerPctSub value={data.brentOilChange24hPct} />
          </button>
        )}

        <div className="w-px h-5 bg-border/45 shrink-0" />

        {/* S&P 500 Price */}
        {isLoading || !data?.sp500Price ? (
          <div className="flex flex-col items-end shrink-0 gap-1">
            <Skeleton className="h-3 sm:h-3.5 w-10 sm:w-14" />
            <Skeleton className="h-2 w-8" />
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setActiveChart('SP500')}
            className={cn(
              'group flex flex-col items-end shrink-0 rounded px-1 -mx-1 py-0.5 leading-none text-foreground transition-colors duration-300 cursor-pointer touch-manipulation',
              flashClass('SP500'),
            )}
          >
            <span className="inline-flex items-center gap-0.5 sm:gap-1 font-semibold tabular-nums group-hover:text-sky-400 transition-colors">
              <TrendingUp className="h-2.5 w-2.5 sm:h-3.5 sm:w-3.5 text-sky-400 shrink-0" />
              <span className="hidden sm:inline text-muted-foreground/60 font-medium">SPX</span>
              <span className="underline decoration-dotted decoration-muted-foreground/30 underline-offset-2 group-hover:decoration-sky-400/50">
                {formatPrice(data.sp500Price)}
              </span>
            </span>
            <TickerPctSub value={data.sp500Change24hPct} />
          </button>
        )}

        <div className="w-px h-5 bg-border/45 shrink-0" />

        {/* US 10Y Treasury Yield */}
        {isLoading || !data?.us10yPrice ? (
          <div className="flex flex-col items-end shrink-0 gap-1">
            <Skeleton className="h-3 sm:h-3.5 w-9 sm:w-12" />
            <Skeleton className="h-2 w-8" />
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setActiveChart('US10Y')}
            className={cn(
              'group flex flex-col items-end shrink-0 rounded px-1 -mx-1 py-0.5 leading-none text-foreground transition-colors duration-300 cursor-pointer touch-manipulation',
              flashClass('US10Y'),
            )}
          >
            <span className="inline-flex items-center gap-0.5 sm:gap-1 font-semibold tabular-nums tracking-tighter sm:tracking-normal group-hover:text-violet-400 transition-colors">
              <Landmark className="h-2.5 w-2.5 sm:h-3.5 sm:w-3.5 text-violet-400 shrink-0" />
              <span className="hidden sm:inline text-muted-foreground/60 font-medium">10Y</span>
              <span className="underline decoration-dotted decoration-muted-foreground/30 underline-offset-2 group-hover:decoration-violet-400/50">
                {formatYield(data.us10yPrice)}
              </span>
            </span>
            <TickerPctSub value={data.us10yChange24hPct} />
          </button>
        )}
      </div>

      <MarketChartModal activeKey={activeChart} onActiveKeyChange={setActiveChart} />
    </>
  );
}
