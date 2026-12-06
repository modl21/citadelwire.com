import { useState, useEffect, useRef } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { fetchBlockHeight, useMarketData, type MarketData } from '@/hooks/useMarketData';
import { Skeleton } from '@/components/ui/skeleton';
import { Bitcoin, Box, TrendingUp, Droplets, Landmark } from 'lucide-react';
import { MarketChartModal, type ActiveChartKey } from '@/components/MarketChartModal';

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

interface TickerBarProps {
  live?: boolean;
}

export function TickerBar({ live = true }: TickerBarProps) {
  const { data, isLoading } = useMarketData(live);
  const queryClient = useQueryClient();
  const [activeChart, setActiveChart] = useState<ActiveChartKey | null>(null);
  const lastSeenHeightRef = useRef<number | null>(data?.blockHeight ?? null);

  if (data?.blockHeight && data.blockHeight > (lastSeenHeightRef.current ?? 0)) {
    lastSeenHeightRef.current = data.blockHeight;
  }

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

  return (
    <>
      <div className="flex items-center gap-1 sm:gap-3 text-[9px] sm:text-[11px] font-medium">
        {/* Block Height */}
        <div className="flex items-center gap-0.5 sm:gap-1.5 shrink-0">
          <Box className="h-3 w-3 sm:h-3.5 sm:w-3.5 text-purple-400" />
          {isLoading || !data?.blockHeight ? (
            <Skeleton className="h-3 sm:h-3.5 w-14 sm:w-20" />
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

        <div className="w-px h-3 bg-border/50 shrink-0" />

        {/* BTC Price */}
        <div className="flex items-center gap-0.5 sm:gap-1.5 shrink-0">
          <Bitcoin className="h-3 w-3 sm:h-3.5 sm:w-3.5 text-amber-500" />
          <span className="hidden sm:inline text-muted-foreground/60">BTC</span>
          {isLoading || !data?.btcPrice ? (
            <Skeleton className="h-3 sm:h-3.5 w-12 sm:w-16" />
          ) : (
            <button
              onClick={() => setActiveChart('BTC')}
              className="text-foreground font-semibold tabular-nums hover:text-amber-500 transition-colors cursor-pointer underline decoration-dotted decoration-muted-foreground/30 underline-offset-2 hover:decoration-amber-500/50"
            >
              {formatPrice(data.btcPrice)}
            </button>
          )}
        </div>

        <div className="w-px h-3 bg-border/50 shrink-0" />

        {/* Gold (XAUT) Price */}
        <div className="flex items-center gap-0.5 sm:gap-1.5 shrink-0">
          <span className="text-yellow-500 text-[11px] sm:text-sm leading-none">Au</span>
          <span className="hidden sm:inline text-muted-foreground/60">GOLD</span>
          {isLoading || !data?.goldPrice ? (
            <Skeleton className="h-3 sm:h-3.5 w-12 sm:w-16" />
          ) : (
            <button
              onClick={() => setActiveChart('XAUT')}
              className="text-foreground font-semibold tabular-nums hover:text-yellow-500 transition-colors cursor-pointer underline decoration-dotted decoration-muted-foreground/30 underline-offset-2 hover:decoration-yellow-500/50"
            >
              {formatPrice(data.goldPrice)}
            </button>
          )}
        </div>

        <div className="w-px h-3 bg-border/50 shrink-0" />

        {/* Brent Oil Price */}
        <div className="flex items-center gap-0.5 sm:gap-1.5 shrink-0">
          <Droplets className="h-3 w-3 sm:h-3.5 sm:w-3.5 text-orange-400" />
          <span className="hidden sm:inline text-muted-foreground/60">OIL</span>
          {isLoading || !data?.brentOilPrice ? (
            <Skeleton className="h-3 sm:h-3.5 w-8 sm:w-12" />
          ) : (
            <button
              onClick={() => setActiveChart('BRENTOIL')}
              className="text-foreground font-semibold tabular-nums hover:text-orange-400 transition-colors cursor-pointer underline decoration-dotted decoration-muted-foreground/30 underline-offset-2 hover:decoration-orange-400/50"
            >
              {formatPriceTwoDecimals(data.brentOilPrice)}
            </button>
          )}
        </div>

        <div className="w-px h-3 bg-border/50 shrink-0" />

        {/* S&P 500 Price */}
        <div className="flex items-center gap-0.5 sm:gap-1.5 shrink-0">
          <TrendingUp className="h-3 w-3 sm:h-3.5 sm:w-3.5 text-sky-400" />
          <span className="hidden sm:inline text-muted-foreground/60">SPX</span>
          {isLoading || !data?.sp500Price ? (
            <Skeleton className="h-3 sm:h-3.5 w-10 sm:w-14" />
          ) : (
            <button
              onClick={() => setActiveChart('SP500')}
              className="text-foreground font-semibold tabular-nums hover:text-sky-400 transition-colors cursor-pointer underline decoration-dotted decoration-muted-foreground/30 underline-offset-2 hover:decoration-sky-400/50"
            >
              {formatPrice(data.sp500Price)}
            </button>
          )}
        </div>

        <div className="w-px h-3 bg-border/50 shrink-0" />

        {/* US 10Y Treasury Yield */}
        <div className="flex items-center gap-0.5 sm:gap-1.5 shrink-0">
          <Landmark className="h-2.5 w-2.5 sm:h-3.5 sm:w-3.5 text-violet-400" />
          <span className="hidden sm:inline text-muted-foreground/60">10Y</span>
          {isLoading || !data?.us10yPrice ? (
            <Skeleton className="h-3 sm:h-3.5 w-8 sm:w-12" />
          ) : (
            <button
              onClick={() => setActiveChart('US10Y')}
              className="text-foreground font-semibold tabular-nums tracking-tighter hover:text-violet-400 transition-colors cursor-pointer underline decoration-dotted decoration-muted-foreground/30 underline-offset-2 hover:decoration-violet-400/50 sm:tracking-normal"
            >
              {formatYield(data.us10yPrice)}
            </button>
          )}
        </div>
      </div>

      <MarketChartModal activeKey={activeChart} onActiveKeyChange={setActiveChart} />
    </>
  );
}
