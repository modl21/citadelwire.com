import { useCallback, useMemo, useSyncExternalStore } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { MarketData } from '@/hooks/useMarketData';
import {
  fetchDailyPriceArchive,
  fetchMarketsSnapshot,
  getMarketSnapshotKey,
  isMarketsSnapshotFresh,
  sliceArchiveDailySeries,
} from '@/lib/marketsSnapshot';

const CORS_PROXY = 'https://proxy.shakespeare.diy/?url=';
const HYPERLIQUID_INFO_URL = 'https://api.hyperliquid.xyz/info';

export const CHART_SPANS = [
  { label: '24H', days: 1 },
  { label: '7D', days: 7 },
  { label: '30D', days: 30 },
  { label: '6M', days: 180 },
  { label: '1Y', days: 365 },
  { label: '5Y', days: 1825 },
] as const;

const SPAN_STORAGE_KEY = 'citadel-wire:chart-span-idx';
const spanListeners = new Set<() => void>();

function readStoredSpanIdx(): number {
  if (typeof window === 'undefined') return 2;
  try {
    const raw = localStorage.getItem(SPAN_STORAGE_KEY);
    if (raw === null) return 2;
    const parsed = Number(JSON.parse(raw));
    return Number.isInteger(parsed) && parsed >= 0 && parsed < CHART_SPANS.length ? parsed : 2;
  } catch {
    return 2;
  }
}

let currentSpanIdx = readStoredSpanIdx();

function subscribeChartSpan(listener: () => void): () => void {
  const onStorage = (event: StorageEvent) => {
    if (event.key === SPAN_STORAGE_KEY) {
      currentSpanIdx = readStoredSpanIdx();
      listener();
    }
  };
  spanListeners.add(listener);
  window.addEventListener('storage', onStorage);
  return () => {
    spanListeners.delete(listener);
    window.removeEventListener('storage', onStorage);
  };
}

function getChartSpanSnapshot(): number {
  return currentSpanIdx;
}

function getServerChartSpanSnapshot(): number {
  return 2;
}

/** Shared timeframe state synced instantaneously across sidebars and chart modals. */
export function useSharedChartSpan(): readonly [number, (nextIdx: number) => void] {
  const activeIdx = useSyncExternalStore(
    subscribeChartSpan,
    getChartSpanSnapshot,
    getServerChartSpanSnapshot,
  );

  const selectIdx = useCallback((nextIdx: number) => {
    const safe = Number.isInteger(nextIdx) && nextIdx >= 0 && nextIdx < CHART_SPANS.length ? nextIdx : 2;
    if (safe === currentSpanIdx) return;
    currentSpanIdx = safe;
    try {
      localStorage.setItem(SPAN_STORAGE_KEY, JSON.stringify(safe));
    } catch {
      // Ignore storage write errors
    }
    spanListeners.forEach((fn) => fn());
  }, []);

  return [activeIdx, selectIdx] as const;
}

export interface HyperliquidMarketConfig {
  coin: string;
  dex?: string;
  yahooSymbol?: string;
}

export const MARKETS: Record<string, HyperliquidMarketConfig> = {
  BTC: { coin: 'BTC', yahooSymbol: 'BTC-USD' },
  SP500: { coin: 'xyz:SP500', dex: 'xyz', yahooSymbol: '^GSPC' },
  XAUT: { coin: 'xyz:GOLD', dex: 'xyz', yahooSymbol: 'GC=F' },
  BRENTOIL: { coin: 'xyz:BRENTOIL', dex: 'xyz', yahooSymbol: 'BZ=F' },
  US10Y: { coin: 'para:10Y', dex: 'para', yahooSymbol: '^TNX' },
};

const DAY_MS = 24 * 60 * 60 * 1000;

interface HyperliquidCandle {
  t: number;
  T: number;
  s: string;
  i: string;
  o: string;
  c: string;
  h: string;
  l: string;
  v: string;
  n: number;
}

interface HyperliquidPerpUniverseItem {
  name: string;
}

interface HyperliquidPerpAssetContext {
  funding?: string;
  openInterest?: string;
  prevDayPx?: string;
  dayNtlVlm?: string;
  premium?: string | null;
  oraclePx?: string;
  markPx?: string;
  midPx?: string | null;
  dayBaseVlm?: string;
}

interface HyperliquidPerpMeta {
  universe: HyperliquidPerpUniverseItem[];
}

type HyperliquidMetaAndAssetCtxs = [HyperliquidPerpMeta, HyperliquidPerpAssetContext[]];

const pendingInfoRequests = new Map<string, Promise<unknown>>();
const cachedMetaResponses = new Map<string, { expiresAt: number; data: unknown }>();
const META_CACHE_TTL_MS = 30 * 1000;

/** Share concurrent identical API requests and briefly reuse meta snapshots across ticker & stats. */
export function postHyperliquidInfo<T>(body: Record<string, unknown>, timeoutMs = 8000): Promise<T> {
  const key = JSON.stringify(body);
  const isMetaRequest = body.type === 'metaAndAssetCtxs' || body.type === 'spotMetaAndAssetCtxs';

  if (isMetaRequest) {
    const cached = cachedMetaResponses.get(key);
    if (cached && cached.expiresAt > Date.now()) {
      return Promise.resolve(cached.data as T);
    }
  }

  const existing = pendingInfoRequests.get(key);
  if (existing) return existing as Promise<T>;

  const pending = requestHyperliquidInfo<T>(body, timeoutMs)
    .then((data) => {
      if (isMetaRequest) {
        cachedMetaResponses.set(key, { expiresAt: Date.now() + META_CACHE_TTL_MS, data });
      }
      return data;
    })
    .finally(() => {
      pendingInfoRequests.delete(key);
    });
  pendingInfoRequests.set(key, pending);
  return pending;
}

async function requestHyperliquidInfo<T>(body: Record<string, unknown>, timeoutMs: number): Promise<T> {
  const request = async (url: string) => fetch(url, {
    method: 'POST',
    headers: {
      'Accept': 'application/json',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(timeoutMs),
  });

  try {
    const direct = await request(HYPERLIQUID_INFO_URL);
    if (direct.ok) return direct.json();
  } catch {
    // Fall back to the configured proxy below.
  }

  const proxied = await request(`${CORS_PROXY}${encodeURIComponent(HYPERLIQUID_INFO_URL)}`);
  if (!proxied.ok) throw new Error(`Hyperliquid error: ${proxied.status}`);
  return proxied.json();
}

function getChartInterval(days: number): string {
  if (days <= 1) return '1h';
  if (days <= 7) return '4h';
  if (days <= 30) return '12h';
  return '1d';
}

interface YahooChartResponse {
  chart?: {
    result?: Array<{
      timestamp?: unknown[];
      indicators?: {
        quote?: Array<{
          close?: unknown[];
        }>;
      };
    }>;
  };
}

const pendingYahooRequests = new Map<string, Promise<number[][]>>();
const cachedYahooResponses = new Map<string, { expiresAt: number; data: number[][] }>();
const YAHOO_CACHE_TTL_MS = 30 * 60 * 1000;

/**
 * Live fallback for multi-year (>1Y) daily series when the build-time
 * /markets.json and /archive/prices.json snapshots are absent or incomplete.
 */
async function fetchYahooDaily5y(symbol: string): Promise<number[][]> {
  const cached = cachedYahooResponses.get(symbol);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }

  const existing = pendingYahooRequests.get(symbol);
  if (existing) return existing;

  const targetUrl = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?range=5y&interval=1d`;
  const parsePayload = (payload: YahooChartResponse): number[][] => {
    const result = payload.chart?.result?.[0];
    const timestamps = result?.timestamp;
    const closes = result?.indicators?.quote?.[0]?.close;
    if (!Array.isArray(timestamps) || !Array.isArray(closes)) return [];

    const points: number[][] = [];
    for (let i = 0; i < timestamps.length; i++) {
      const ts = timestamps[i];
      const close = closes[i];
      if (typeof ts === 'number' && typeof close === 'number' && Number.isFinite(close) && close > 0) {
        points.push([ts * 1000, close]);
      }
    }
    return points;
  };

  const pending = (async (): Promise<number[][]> => {
    for (const url of [targetUrl, `${CORS_PROXY}${encodeURIComponent(targetUrl)}`]) {
      try {
        const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
        if (!res.ok) continue;
        const json = (await res.json()) as YahooChartResponse;
        const points = parsePayload(json);
        if (points.length >= 2) {
          cachedYahooResponses.set(symbol, { expiresAt: Date.now() + YAHOO_CACHE_TTL_MS, data: points });
          return points;
        }
      } catch {
        // Try next endpoint
      }
    }
    return [];
  })().finally(() => {
    pendingYahooRequests.delete(symbol);
  });

  pendingYahooRequests.set(symbol, pending);
  return pending;
}

const STATIC_INTRADAY_MAX_AGE_MS = 45 * 60 * 1000;
const STATIC_DAILY_MAX_AGE_MS = 6 * 60 * 60 * 1000;

function getLiveTickerPriceForCoin(marketData: MarketData | undefined, coin: string): number | null {
  if (!marketData) return null;
  switch (coin) {
    case 'BTC':
      return marketData.btcPrice;
    case 'xyz:GOLD':
      return marketData.goldPrice;
    case 'xyz:SP500':
      return marketData.sp500Price;
    case 'xyz:BRENTOIL':
      return marketData.brentOilPrice;
    case 'para:10Y':
      return marketData.us10yPrice;
    default:
      return null;
  }
}

/** Subscribe to the live 60s Hyperliquid ticker cache without triggering extra fetches. */
function useLiveMarketPrice(coin: string): number | null {
  const { data } = useQuery<MarketData>({
    queryKey: ['market-data'],
    queryFn: () => {
      throw new Error('market-data cache observer only');
    },
    enabled: false,
  });
  return getLiveTickerPriceForCoin(data, coin);
}

function utcDayKey(tsMs: number): string {
  const d = new Date(tsMs);
  return `${d.getUTCFullYear()}-${d.getUTCMonth() + 1}-${d.getUTCDate()}`;
}

/** Stitch Yahoo historical backfill with Hyperliquid daily candles (Hyperliquid always wins on overlapping days). */
function stitchYahooWithHyperliquid(yahooPoints: number[][], hlPoints: number[][]): number[][] {
  const byDay = new Map<string, [number, number]>();
  for (const pt of yahooPoints) {
    if (pt.length >= 2 && Number.isFinite(pt[1]) && pt[1] > 0) {
      byDay.set(utcDayKey(pt[0]), [pt[0], pt[1]]);
    }
  }
  for (const pt of hlPoints) {
    if (pt.length >= 2 && Number.isFinite(pt[1]) && pt[1] > 0) {
      byDay.set(utcDayKey(pt[0]), [pt[0], pt[1]]);
    }
  }
  return Array.from(byDay.values()).sort((a, b) => a[0] - b[0]);
}

/** Pin the live Hyperliquid ticker price onto the rightmost point so charts & ticker always match 1:1. */
function pinLivePriceToSeries(
  series: number[][] | undefined,
  livePrice: number | null,
  days: number,
): number[][] | undefined {
  if (!series || series.length < 2 || livePrice === null || !Number.isFinite(livePrice) || livePrice <= 0) {
    return series;
  }
  const last = series[series.length - 1];
  if (Math.abs(last[1] - livePrice) < 1e-9) {
    return series;
  }

  const now = Date.now();
  const sameBucketMs =
    days <= 1
      ? 60 * 60 * 1000
      : days <= 7
        ? 4 * 60 * 60 * 1000
        : days <= 30
          ? 12 * 60 * 60 * 1000
          : DAY_MS;

  if (now - last[0] <= sameBucketMs) {
    return [...series.slice(0, -1), [Math.max(last[0], now), livePrice]];
  }
  return [...series, [now, livePrice]];
}

export function useCoinChart(market: HyperliquidMarketConfig, days: number, enabled: boolean) {
  const snapshotKey = getMarketSnapshotKey(market.coin);
  const livePrice = useLiveMarketPrice(market.coin);

  const baseQuery = useQuery<number[][]>({
    queryKey: ['coin-chart', market.coin, market.dex ?? '', days],
    queryFn: async () => {
      const snapshot = snapshotKey ? await fetchMarketsSnapshot() : null;
      const staticSeries = snapshotKey ? snapshot?.charts?.[snapshotKey]?.[String(days)] : undefined;
      const maxAge = days >= 180 ? STATIC_DAILY_MAX_AGE_MS : STATIC_INTRADAY_MAX_AGE_MS;

      // Fast path: serve stitched build-time CDN snapshot immediately (Option A instant paint
      // for 5Y weekly preview, plus full 6M/1Y backfill without Hyperliquid fan-out).
      if (staticSeries && staticSeries.length >= 2 && isMarketsSnapshotFresh(snapshot, maxAge)) {
        return staticSeries;
      }

      // Multi-year spans (>1Y): stitch Hyperliquid 1d candles on top of Yahoo 5Y backfill
      // so Hyperliquid is used for all available history and Yahoo only fills older gaps.
      if (days > 365 && market.yahooSymbol) {
        const endTime = Date.now();
        const [yahooSeries, hlCandles] = await Promise.all([
          fetchYahooDaily5y(market.yahooSymbol),
          postHyperliquidInfo<HyperliquidCandle[]>({
            type: 'candleSnapshot',
            req: {
              coin: market.coin,
              interval: '1d',
              startTime: endTime - 366 * DAY_MS,
              endTime,
            },
          }).catch(() => [] as HyperliquidCandle[]),
        ]);
        const hlDaily = hlCandles
          .map((candle) => [candle.t, Number(candle.c)] as [number, number])
          .filter(([, close]) => Number.isFinite(close) && close > 0);
        const stitched = stitchYahooWithHyperliquid(yahooSeries, hlDaily);
        if (stitched.length >= 2) {
          return stitched;
        }
        if (staticSeries && staticSeries.length >= 2) {
          return staticSeries;
        }
      }

      try {
        const endTime = Date.now();
        const startTime = endTime - days * DAY_MS;
        const candles = await postHyperliquidInfo<HyperliquidCandle[]>({
          type: 'candleSnapshot',
          req: {
            coin: market.coin,
            interval: getChartInterval(days),
            startTime,
            endTime,
          },
        });

        const liveSeries = candles
          .map((candle) => [candle.t, Number(candle.c)] as [number, number])
          .filter(([, close]) => Number.isFinite(close) && close > 0);

        // If static 6M/1Y/5Y series has deeper historical coverage than live Hyperliquid, prefer stitched static.
        if (days >= 180 && staticSeries && staticSeries.length > liveSeries.length) {
          return staticSeries;
        }
        // In live fallback for 6M/1Y on newer Hyperliquid perps, backfill missing earlier days from Yahoo.
        if (days >= 180 && liveSeries.length < Math.floor(days * 0.5) && market.yahooSymbol) {
          const yahooSeries = await fetchYahooDaily5y(market.yahooSymbol);
          const yahooWindow = yahooSeries.filter(([ts]) => ts >= startTime);
          const stitched = stitchYahooWithHyperliquid(yahooWindow, liveSeries);
          if (stitched.length > liveSeries.length) {
            return stitched;
          }
        }
        if (liveSeries.length >= 2) return liveSeries;
      } catch {
        // Fall through to static snapshot if Hyperliquid is rate-limited or unreachable
      }

      if (staticSeries && staticSeries.length >= 2) {
        return staticSeries;
      }
      throw new Error(`No chart data available for ${market.coin}`);
    },
    enabled,
    staleTime: 15 * 60 * 1000,
    gcTime: 60 * 60 * 1000,
    retry: 1,
    refetchOnMount: false,
  });

  // On-demand Option B upgrade: when viewing 5Y, lazily fetch /archive/prices.json once
  // (shared across all charts) and upgrade the instant weekly preview to full daily granularity.
  const dailyArchiveQuery = useQuery<number[][] | null>({
    queryKey: ['coin-chart-daily-archive', snapshotKey ?? market.coin, days],
    queryFn: async () => {
      if (!snapshotKey) return null;
      const archive = await fetchDailyPriceArchive();
      return sliceArchiveDailySeries(archive, snapshotKey, days);
    },
    enabled: enabled && days > 365 && Boolean(snapshotKey),
    staleTime: 30 * 60 * 1000,
    gcTime: 60 * 60 * 1000,
    retry: 0,
    refetchOnMount: false,
  });

  const data = useMemo(() => {
    const base = baseQuery.data;
    const daily = days > 365 ? dailyArchiveQuery.data : null;
    let resolved = base;
    if (daily && daily.length > (base?.length ?? 0)) {
      const latestBase = base?.[base.length - 1];
      const latestDaily = daily[daily.length - 1];
      resolved =
        latestBase && latestDaily && latestBase[0] > latestDaily[0]
          ? [...daily, latestBase]
          : daily;
    }
    return pinLivePriceToSeries(resolved, livePrice, days);
  }, [baseQuery.data, dailyArchiveQuery.data, days, livePrice]);

  return {
    ...baseQuery,
    data,
  };
}

export interface PriceChange {
  first: number;
  last: number;
  change: number;
  pct: number;
  isUp: boolean;
}

export function getChange(prices: number[][], endIdx?: number | null): PriceChange {
  const first = prices[0][1];
  const safeEnd =
    endIdx !== undefined && endIdx !== null && endIdx >= 0 && endIdx < prices.length
      ? endIdx
      : prices.length - 1;
  const last = prices[safeEnd][1];
  const change = last - first;
  const pct = first !== 0 ? (change / first) * 100 : 0;
  return { first, last, change, pct, isUp: change >= 0 };
}

export function formatPricePrecise(value: number): string {
  return value.toLocaleString('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export function formatYield(value: number): string {
  return `${value.toFixed(2)}%`;
}

export function formatYieldChange(value: number): string {
  return `${value >= 0 ? '+' : ''}${value.toFixed(2)}%`;
}

// ── Coin Stats ───────────────────────────────────────────────

export interface CoinStats {
  currentPrice?: number | null;
  marketCap: number | null;
  volume24h: number | null;
  high24h: number | null;
  low24h: number | null;
  ath: number | null;
  athDate: string | null;
  athChangePercent: number | null;
  circulatingSupply: number | null;
  totalSupply: number | null;
  maxSupply: number | null;
  priceChange24h: number | null;
  priceChangePct24h: number | null;
  priceChangePct7d: number | null;
  priceChangePct30d: number | null;
  priceChangePct1y?: number | null;
  priceChangePct5y?: number | null;
}

function parseNumber(value: string | undefined | null): number | null {
  if (!value) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function pctChange(current: number | null, previous: number | null): number | null {
  if (current === null || previous === null || previous === 0) return null;
  return ((current - previous) / previous) * 100;
}

async function fetchHistoricalClose(
  market: HyperliquidMarketConfig,
  startTime: number,
  endTime: number,
  interval: '1h' | '1d' = '1h',
): Promise<number | null> {
  try {
    const candles = await postHyperliquidInfo<HyperliquidCandle[]>({
      type: 'candleSnapshot',
      req: {
        coin: market.coin,
        interval,
        startTime,
        endTime,
      },
    });

    const firstClose = candles
      .map((candle) => Number(candle.c))
      .find((close) => Number.isFinite(close) && close > 0);

    return firstClose ?? null;
  } catch {
    return null;
  }
}

async function fetchStatsForMarket(market: HyperliquidMarketConfig, hasStatic5y: boolean): Promise<CoinStats> {
  const now = Date.now();
  const [metaAndContexts, candles, close7dAgo, close30dAgo, close1yAgo, yahoo5y] = await Promise.all([
    postHyperliquidInfo<HyperliquidMetaAndAssetCtxs>({
      type: 'metaAndAssetCtxs',
      ...(market.dex !== undefined ? { dex: market.dex } : {}),
    }),
    postHyperliquidInfo<HyperliquidCandle[]>({
      type: 'candleSnapshot',
      req: {
        coin: market.coin,
        interval: '1h',
        startTime: now - DAY_MS,
        endTime: now,
      },
    }),
    fetchHistoricalClose(market, now - (7 * DAY_MS) - (60 * 60 * 1000), now - (7 * DAY_MS) + (60 * 60 * 1000), '1h'),
    // Fetch a small daily slice around 30 days ago (handles weekend gaps) instead of 720 hourly candles.
    fetchHistoricalClose(market, now - (31 * DAY_MS), now - (27 * DAY_MS), '1d'),
    fetchHistoricalClose(market, now - (366 * DAY_MS), now - (360 * DAY_MS), '1d'),
    !hasStatic5y && market.yahooSymbol ? fetchYahooDaily5y(market.yahooSymbol) : Promise.resolve([]),
  ]);

  const [meta, contexts] = metaAndContexts;
  const marketIndex = meta.universe.findIndex((item) => item.name === market.coin);
  const context = marketIndex >= 0 ? contexts[marketIndex] : undefined;

  const currentPrice = parseNumber(context?.midPx) ?? parseNumber(context?.markPx) ?? parseNumber(context?.oraclePx);
  const prevDayPrice = parseNumber(context?.prevDayPx);
  const priceChangePct24h = pctChange(currentPrice, prevDayPrice);
  const priceChange24h = currentPrice !== null && prevDayPrice !== null ? currentPrice - prevDayPrice : null;

  const highs = candles.map((candle) => Number(candle.h)).filter((value) => Number.isFinite(value) && value > 0);
  const lows = candles.map((candle) => Number(candle.l)).filter((value) => Number.isFinite(value) && value > 0);
  const effectiveClose1yAgo =
    close1yAgo ??
    (yahoo5y.length >= 2
      ? yahoo5y.find(([ts]) => ts >= now - 372 * DAY_MS)?.[1] ?? null
      : null);
  const close5yAgo = yahoo5y.length >= 2 ? yahoo5y[0][1] : null;

  return {
    currentPrice,
    marketCap: null,
    volume24h: parseNumber(context?.dayNtlVlm),
    high24h: highs.length > 0 ? Math.max(...highs) : null,
    low24h: lows.length > 0 ? Math.min(...lows) : null,
    ath: null,
    athDate: null,
    athChangePercent: null,
    circulatingSupply: null,
    totalSupply: null,
    maxSupply: null,
    priceChange24h,
    priceChangePct24h,
    priceChangePct7d: pctChange(currentPrice, close7dAgo),
    priceChangePct30d: pctChange(currentPrice, close30dAgo),
    priceChangePct1y: pctChange(currentPrice, effectiveClose1yAgo),
    priceChangePct5y: pctChange(currentPrice, close5yAgo),
  };
}

function enrichStatsFromSnapshot(
  stats: CoinStats,
  series1y: number[][] | undefined,
  series5y: number[][] | undefined,
): CoinStats {
  let next = stats;
  if ((next.priceChangePct1y === undefined || next.priceChangePct1y === null) && series1y && series1y.length >= 2) {
    const first = series1y[0][1];
    const last = next.currentPrice ?? series1y[series1y.length - 1][1];
    next = { ...next, priceChangePct1y: pctChange(last, first) };
  }
  if ((next.priceChangePct5y === undefined || next.priceChangePct5y === null) && series5y && series5y.length >= 2) {
    const first = series5y[0][1];
    const last = next.currentPrice ?? series5y[series5y.length - 1][1];
    next = { ...next, priceChangePct5y: pctChange(last, first) };
  }
  if ((next.currentPrice === undefined || next.currentPrice === null) && series1y && series1y.length > 0) {
    next = { ...next, currentPrice: series1y[series1y.length - 1][1] };
  }
  return next;
}

export function useCoinStats(market: HyperliquidMarketConfig, enabled: boolean) {
  const livePrice = useLiveMarketPrice(market.coin);

  const query = useQuery<CoinStats>({
    queryKey: ['coin-stats', market.coin, market.dex ?? ''],
    queryFn: async () => {
      const snapshotKey = getMarketSnapshotKey(market.coin);
      const snapshot = snapshotKey ? await fetchMarketsSnapshot() : null;
      const staticStats = snapshotKey ? snapshot?.stats?.[snapshotKey] : undefined;
      const static1y = snapshotKey ? snapshot?.charts?.[snapshotKey]?.['365'] : undefined;
      const static5y = snapshotKey ? snapshot?.charts?.[snapshotKey]?.['1825'] : undefined;

      if (staticStats && isMarketsSnapshotFresh(snapshot, STATIC_INTRADAY_MAX_AGE_MS)) {
        return enrichStatsFromSnapshot(staticStats, static1y, static5y);
      }

      try {
        const liveStats = await fetchStatsForMarket(market, Boolean(static5y && static5y.length >= 2));
        return enrichStatsFromSnapshot(liveStats, static1y, static5y);
      } catch (err) {
        if (staticStats) return enrichStatsFromSnapshot(staticStats, static1y, static5y);
        throw err;
      }
    },
    enabled,
    staleTime: 15 * 60 * 1000,
    gcTime: 60 * 60 * 1000,
    retry: 1,
    refetchOnMount: false,
  });

  const data = useMemo(() => {
    const base = query.data;
    if (!base || livePrice === null || !Number.isFinite(livePrice) || livePrice <= 0) {
      return base;
    }
    return {
      ...base,
      currentPrice: livePrice,
      high24h: base.high24h !== null ? Math.max(base.high24h, livePrice) : null,
      low24h: base.low24h !== null ? Math.min(base.low24h, livePrice) : null,
    };
  }, [query.data, livePrice]);

  return {
    ...query,
    data,
  };
}
