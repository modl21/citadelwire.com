import { useQuery, useQueryClient } from '@tanstack/react-query';
import { postHyperliquidInfo } from '@/lib/chartUtils';
import { fetchMarketsSnapshot } from '@/lib/marketsSnapshot';

const CORS_PROXY = 'https://proxy.shakespeare.diy/?url=';

export interface MarketData {
  btcPrice: number | null;
  goldPrice: number | null;
  sp500Price: number | null;
  brentOilPrice: number | null;
  us10yPrice: number | null;
  btcChange24hPct?: number | null;
  goldChange24hPct?: number | null;
  sp500Change24hPct?: number | null;
  brentOilChange24hPct?: number | null;
  us10yChange24hPct?: number | null;
  blockHeight: number | null;
}

interface HyperliquidPerpUniverseItem {
  name: string;
}

interface HyperliquidPerpAssetContext {
  midPx?: string | null;
  markPx?: string;
  oraclePx?: string;
  prevDayPx?: string;
}

interface HyperliquidPerpMeta {
  universe: HyperliquidPerpUniverseItem[];
}

type HyperliquidMetaAndAssetCtxs = [HyperliquidPerpMeta, HyperliquidPerpAssetContext[]];

function withTimeout(ms: number): AbortSignal {
  return AbortSignal.timeout(ms);
}

async function fetchWithProxyFallback(url: string, timeoutMs: number): Promise<Response> {
  try {
    const direct = await fetch(url, { signal: withTimeout(timeoutMs) });
    if (direct.ok) return direct;
  } catch {
    // Fall back to the configured proxy below.
  }

  return fetch(`${CORS_PROXY}${encodeURIComponent(url)}`, { signal: withTimeout(timeoutMs) });
}

function parsePrice(value: string | null | undefined): number | null {
  if (!value) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

function findPerpContext(
  data: HyperliquidMetaAndAssetCtxs,
  coin: string,
): HyperliquidPerpAssetContext | undefined {
  const [meta, contexts] = data;
  const index = meta.universe.findIndex((item) => item.name === coin);
  return index >= 0 ? contexts[index] : undefined;
}

function extractPriceAndChange(context: HyperliquidPerpAssetContext | undefined): {
  price: number | null;
  change24hPct: number | null;
} {
  const price = parsePrice(context?.midPx ?? context?.markPx ?? context?.oraclePx);
  const prevDay = parsePrice(context?.prevDayPx);
  const change24hPct =
    price !== null && prevDay !== null && prevDay > 0
      ? ((price - prevDay) / prevDay) * 100
      : null;
  return { price, change24hPct };
}

type HyperliquidPricesPayload = Omit<MarketData, 'blockHeight'>;

async function fetchHyperliquidPrices(): Promise<HyperliquidPricesPayload> {
  try {
    // Quote the exact same Hyperliquid perp markets used by charts & Key Stats
    // (BTC, xyz:GOLD, xyz:SP500, xyz:BRENTOIL, para:10Y) so ticker and charts stay 1:1 aligned.
    const [mainPerpData, xyzPerpData, paraPerpData] = await Promise.all([
      postHyperliquidInfo<HyperliquidMetaAndAssetCtxs>(
        { type: 'metaAndAssetCtxs' },
        5000,
      ),
      postHyperliquidInfo<HyperliquidMetaAndAssetCtxs>(
        { type: 'metaAndAssetCtxs', dex: 'xyz' },
        5000,
      ),
      postHyperliquidInfo<HyperliquidMetaAndAssetCtxs>(
        { type: 'metaAndAssetCtxs', dex: 'para' },
        5000,
      ),
    ]);

    const btc = extractPriceAndChange(findPerpContext(mainPerpData, 'BTC'));
    const gold = extractPriceAndChange(findPerpContext(xyzPerpData, 'xyz:GOLD'));
    const sp500 = extractPriceAndChange(findPerpContext(xyzPerpData, 'xyz:SP500'));
    const brent = extractPriceAndChange(findPerpContext(xyzPerpData, 'xyz:BRENTOIL'));
    const us10y = extractPriceAndChange(findPerpContext(paraPerpData, 'para:10Y'));

    return {
      btcPrice: btc.price,
      goldPrice: gold.price,
      sp500Price: sp500.price,
      brentOilPrice: brent.price,
      us10yPrice: us10y.price,
      btcChange24hPct: btc.change24hPct,
      goldChange24hPct: gold.change24hPct,
      sp500Change24hPct: sp500.change24hPct,
      brentOilChange24hPct: brent.change24hPct,
      us10yChange24hPct: us10y.change24hPct,
    };
  } catch {
    return {
      btcPrice: null,
      goldPrice: null,
      sp500Price: null,
      brentOilPrice: null,
      us10yPrice: null,
      btcChange24hPct: null,
      goldChange24hPct: null,
      sp500Change24hPct: null,
      brentOilChange24hPct: null,
      us10yChange24hPct: null,
    };
  }
}

export async function fetchBlockHeight(): Promise<number | null> {
  try {
    const res = await fetchWithProxyFallback('https://mempool.space/api/blocks/tip/height', 5000);
    if (!res.ok) throw new Error('Failed to fetch block height');
    const text = await res.text();
    const height = parseInt(text, 10);
    return isNaN(height) ? null : height;
  } catch {
    return null;
  }
}

export function useMarketData(live = true) {
  const queryClient = useQueryClient();

  return useQuery<MarketData>({
    queryKey: ['market-data'],
    queryFn: async () => {
      // Hydrate ticker immediately from static /markets.json on first paint if cache is empty
      const hasCached = Boolean(queryClient.getQueryData<MarketData>(['market-data']));
      const snapshotPromise = fetchMarketsSnapshot();
      if (!hasCached) {
        void snapshotPromise.then((snap) => {
          if (snap?.ticker && !queryClient.getQueryData<MarketData>(['market-data'])) {
            queryClient.setQueryData(['market-data'], snap.ticker);
          }
        });
      }

      const [prices, blockHeight, snapshot] = await Promise.all([
        fetchHyperliquidPrices(),
        fetchBlockHeight(),
        snapshotPromise,
      ]);

      const fallback = snapshot?.ticker;
      const fallbackStats = snapshot?.stats;
      return {
        btcPrice: prices.btcPrice ?? fallback?.btcPrice ?? null,
        goldPrice: prices.goldPrice ?? fallback?.goldPrice ?? null,
        sp500Price: prices.sp500Price ?? fallback?.sp500Price ?? null,
        brentOilPrice: prices.brentOilPrice ?? fallback?.brentOilPrice ?? null,
        us10yPrice: prices.us10yPrice ?? fallback?.us10yPrice ?? null,
        btcChange24hPct: prices.btcChange24hPct ?? fallback?.btcChange24hPct ?? fallbackStats?.BTC?.priceChangePct24h ?? null,
        goldChange24hPct: prices.goldChange24hPct ?? fallback?.goldChange24hPct ?? fallbackStats?.XAUT?.priceChangePct24h ?? null,
        sp500Change24hPct: prices.sp500Change24hPct ?? fallback?.sp500Change24hPct ?? fallbackStats?.SP500?.priceChangePct24h ?? null,
        brentOilChange24hPct: prices.brentOilChange24hPct ?? fallback?.brentOilChange24hPct ?? fallbackStats?.BRENTOIL?.priceChangePct24h ?? null,
        us10yChange24hPct: prices.us10yChange24hPct ?? fallback?.us10yChange24hPct ?? fallbackStats?.US10Y?.priceChangePct24h ?? null,
        blockHeight: blockHeight ?? fallback?.blockHeight ?? null,
      };
    },
    staleTime: 60 * 1000,
    gcTime: 30 * 60 * 1000,
    // Non-live tickers still fetch once on mount when the cache is empty,
    // they just don't poll on an interval.
    refetchInterval: live ? 60 * 1000 : false,
    retry: 1,
    refetchOnMount: false,
    refetchIntervalInBackground: false,
  });
}
