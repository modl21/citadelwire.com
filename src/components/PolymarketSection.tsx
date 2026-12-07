import { memo, useState } from 'react';
import { usePolymarkets, type ParsedMarket } from '@/hooks/usePolymarkets';
import { useIsMobile } from '@/hooks/useIsMobile';
import { useLocalStorage } from '@/hooks/useLocalStorage';
import { Skeleton } from '@/components/ui/skeleton';
import { ChevronDown, TrendingUp } from 'lucide-react';

function formatVolume(usd: number): string {
  if (usd >= 1_000_000_000) return `$${(usd / 1_000_000_000).toFixed(1)}B`;
  if (usd >= 1_000_000) return `$${(usd / 1_000_000).toFixed(1)}M`;
  if (usd >= 1_000) return `$${(usd / 1_000).toFixed(0)}K`;
  return `$${usd.toFixed(0)}`;
}

function MarketRow({ market }: { market: ParsedMarket }) {
  const pct = Math.round(market.leadPrice * 100);

  return (
    <a
      href={`https://polymarket.com/event/${market.eventSlug}`}
      target="_blank"
      rel="noopener noreferrer"
      className="group flex items-center gap-2.5 py-2 px-3 sm:px-4 rounded-lg transition-colors hover:bg-muted/40"
    >
      {/* Probability badge */}
      <div className="shrink-0 min-w-[3rem] text-center rounded px-1.5 py-0.5 text-[11px] font-extrabold tabular-nums bg-foreground/10 text-amber-400">
        {pct}%
      </div>

      {/* Question + leading option */}
      <div className="flex-1 min-w-0">
        <div className="flex flex-col sm:flex-row sm:items-baseline sm:gap-1.5">
          <span className="text-[13px] sm:text-sm text-foreground/90 leading-snug group-hover:text-foreground transition-colors truncate">
            {market.question}
          </span>
          {market.isMultiChoice && market.leadName && (
            <span className="text-[11px] sm:text-[11px] text-amber-400 font-semibold shrink-0">
              {market.leadName}
            </span>
          )}
        </div>
      </div>

      {/* Volume: lifetime (primary) with 24h activity underneath */}
      <div
        className="shrink-0 text-right leading-tight"
        title={`${formatVolume(market.volumeTotal)} total volume · ${formatVolume(market.volume24hr)} in the last 24h`}
      >
        <div className="text-[11px] sm:text-xs font-bold tabular-nums text-foreground/80">
          {formatVolume(market.volumeTotal)}
        </div>
        <div className="text-[9px] tabular-nums text-amber-400/90">
          <span className="font-semibold">24h</span> {formatVolume(market.volume24hr)}
        </div>
      </div>
    </a>
  );
}

function MarketSkeleton() {
  return (
    <div className="flex items-center gap-2.5 py-2 px-3 sm:px-4">
      <Skeleton className="h-5 w-12 rounded" />
      <Skeleton className="h-4 flex-1" />
      <Skeleton className="h-3 w-10 hidden sm:block" />
    </div>
  );
}

export const PolymarketSection = memo(function PolymarketSection() {
  const [expanded, setExpanded] = useState(false);
  const [collapsed, setCollapsed] = useLocalStorage<boolean>('citadel-wire:section-collapsed:markets', true);
  const { data: markets, isLoading, isError } = usePolymarkets(!collapsed);
  const isMobile = useIsMobile();

  if (!collapsed && isError) return null;
  if (!collapsed && !isLoading && (!markets || markets.length === 0)) return null;

  const previewCount = isMobile ? 1 : 2;
  const hasMore = !isLoading && markets && markets.length > previewCount;

  return (
    <section aria-label="Prediction Markets" className="max-w-2xl mx-auto px-4 sm:px-6 py-2 border-b border-border/30">
      <div className="flex items-center justify-between gap-2 pb-1">
        <div className="flex items-center gap-1.5">
          <TrendingUp className="h-3 w-3 text-amber-400/80" />
          <span className="text-[9px] font-bold uppercase tracking-widest text-muted-foreground/60">
            Prediction Markets
          </span>
          <span className="text-[9px] text-muted-foreground/40 hidden sm:inline">· Polymarket</span>
        </div>
        <button
          type="button"
          onClick={() => setCollapsed((v) => !v)}
          aria-expanded={!collapsed}
          className="inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wider text-muted-foreground/55 hover:bg-muted/40 hover:text-foreground transition-colors"
        >
          <span>{collapsed ? 'Show' : 'Hide'}</span>
          <ChevronDown className={`h-3 w-3 transition-transform duration-200 ${collapsed ? '' : 'rotate-180'}`} />
        </button>
      </div>

      {!collapsed && (
        <>
          {/* Always-visible preview markets */}
          <div className="-mx-3 sm:-mx-4">
            {isLoading ? (
              <>
                <MarketSkeleton />
                {!isMobile && <MarketSkeleton />}
              </>
            ) : (
              markets!.slice(0, previewCount).map((market) => (
                <MarketRow key={market.id} market={market} />
              ))
            )}
          </div>

          {/* Expanded markets */}
          {expanded && !isLoading && markets && (
            <div className="-mx-3 sm:-mx-4">
              {markets.slice(previewCount, 15).map((market) => (
                <MarketRow key={market.id} market={market} />
              ))}
            </div>
          )}

          {/* Show more / Show less button */}
          {hasMore && (
            <button
              onClick={() => setExpanded((v) => !v)}
              className="w-full mt-1.5 py-2 rounded-lg border border-border/40 bg-muted/20 hover:bg-muted/40 transition-colors flex items-center justify-center gap-1.5"
            >
              <span className="text-xs font-semibold text-muted-foreground/70">
                {expanded ? 'Show Less' : `Show ${Math.min(markets!.length, 15) - previewCount} More Markets`}
              </span>
              <ChevronDown
                className={`h-3.5 w-3.5 text-muted-foreground/50 transition-transform duration-200 ${expanded ? 'rotate-180' : ''}`}
              />
            </button>
          )}
        </>
      )}
    </section>
  );
});
