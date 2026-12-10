import type { CoinStats } from '@/lib/chartUtils';
import type { MarketData } from '@/hooks/useMarketData';

export interface MempoolStatsSnapshot {
  fastestFee: number | null;
  difficultyChange: number | null;
  difficultyRemainingDays: number | null;
  avgBlockFeesBtc: number | null;
  avgTxFeeSats: number | null;
}

export interface MarketsSnapshot {
  version: number;
  updatedAt: number;
  ticker?: MarketData;
  charts: Record<string, Record<string, number[][]>>;
  stats: Record<string, CoinStats>;
  mempool?: MempoolStatsSnapshot;
}

const COIN_TO_SNAPSHOT_KEY: Record<string, string> = {
  BTC: 'BTC',
  'xyz:SP500': 'SP500',
  'xyz:GOLD': 'XAUT',
  'xyz:BRENTOIL': 'BRENTOIL',
  'para:10Y': 'US10Y',
};

export function getMarketSnapshotKey(coin: string): string | null {
  return COIN_TO_SNAPSHOT_KEY[coin] ?? null;
}

const MEMORY_CACHE_TTL_MS = 10 * 60 * 1000;

let cachedSnapshotPromise: Promise<MarketsSnapshot | null> | null = null;
let cachedSnapshotFetchedAt = 0;

/**
 * Fetch the build-time CDN snapshot (/markets.json) once and share it across
 * all sidebar charts, ticker modal charts, key stats, and mempool widgets.
 */
export function fetchMarketsSnapshot(): Promise<MarketsSnapshot | null> {
  const now = Date.now();
  if (cachedSnapshotPromise && now - cachedSnapshotFetchedAt < MEMORY_CACHE_TTL_MS) {
    return cachedSnapshotPromise;
  }

  cachedSnapshotFetchedAt = now;
  cachedSnapshotPromise = fetch('/markets.json', { signal: AbortSignal.timeout(4000) })
    .then((res) => (res.ok ? res.json() : null))
    .then((data: unknown) => {
      if (!data || typeof data !== 'object') return null;
      const candidate = data as Partial<MarketsSnapshot>;
      if (typeof candidate.updatedAt !== 'number' || candidate.updatedAt <= 0) return null;
      return {
        version: typeof candidate.version === 'number' ? candidate.version : 1,
        updatedAt: candidate.updatedAt,
        ticker: candidate.ticker,
        charts: candidate.charts && typeof candidate.charts === 'object' ? candidate.charts : {},
        stats: candidate.stats && typeof candidate.stats === 'object' ? candidate.stats : {},
        mempool: candidate.mempool,
      };
    })
    .catch(() => null);

  return cachedSnapshotPromise;
}

export function isMarketsSnapshotFresh(snapshot: MarketsSnapshot | null, maxAgeMs: number): boolean {
  return Boolean(snapshot && snapshot.updatedAt > 0 && Date.now() - snapshot.updatedAt <= maxAgeMs);
}

export interface DailyPriceArchive {
  version: number;
  updatedAt: number;
  daily: Record<string, number[][]>;
}

const ARCHIVE_CACHE_TTL_MS = 30 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

let cachedArchivePromise: Promise<DailyPriceArchive | null> | null = null;
let cachedArchiveFetchedAt = 0;

/**
 * Lazily fetch the full daily multi-year archive (/archive/prices.json) on demand
 * when a user opens the 5Y timeframe, upgrading the instant weekly preview from
 * /markets.json to daily granularity across all markets with a single shared request.
 */
export function fetchDailyPriceArchive(): Promise<DailyPriceArchive | null> {
  const now = Date.now();
  if (cachedArchivePromise && now - cachedArchiveFetchedAt < ARCHIVE_CACHE_TTL_MS) {
    return cachedArchivePromise;
  }

  cachedArchiveFetchedAt = now;
  cachedArchivePromise = fetch('/archive/prices.json', { signal: AbortSignal.timeout(8000) })
    .then((res) => (res.ok ? res.json() : null))
    .then((data: unknown) => {
      if (!data || typeof data !== 'object') return null;
      const candidate = data as Partial<DailyPriceArchive>;
      if (typeof candidate.updatedAt !== 'number' || candidate.updatedAt <= 0) return null;
      if (!candidate.daily || typeof candidate.daily !== 'object') return null;
      return {
        version: typeof candidate.version === 'number' ? candidate.version : 1,
        updatedAt: candidate.updatedAt,
        daily: candidate.daily,
      };
    })
    .catch(() => null);

  return cachedArchivePromise;
}

export function sliceArchiveDailySeries(
  archive: DailyPriceArchive | null,
  snapshotKey: string,
  days: number,
): number[][] | null {
  const raw = archive?.daily?.[snapshotKey];
  if (!Array.isArray(raw) || raw.length < 2) return null;

  const cutoff = Date.now() - days * DAY_MS;
  const sliced = raw.filter(
    (pt): pt is [number, number] =>
      Array.isArray(pt) &&
      typeof pt[0] === 'number' &&
      typeof pt[1] === 'number' &&
      Number.isFinite(pt[1]) &&
      pt[1] > 0 &&
      pt[0] >= cutoff,
  );

  return sliced.length >= 2 ? sliced : null;
}

export interface MarketPriceShard {
  version: number;
  coin: string;
  yahoo?: string;
  updatedAt: number;
  hlBackfilledAt?: number;
  yahooBackfilledAt?: number;
  daily: number[][];
}

export function getPriceShardSlug(coin: string): string {
  return coin
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

const SHARD_CACHE_TTL_MS = 30 * 60 * 1000;
const cachedShardPromises = new Map<string, { fetchedAt: number; promise: Promise<MarketPriceShard | null> }>();

/**
 * Lazily fetch an individual sharded Hyperliquid daily price archive
 * (/archive/prices/<slug>.json) on demand when a user swaps in a market.
 */
export function fetchMarketPriceShard(coin: string): Promise<MarketPriceShard | null> {
  const slug = getPriceShardSlug(coin);
  if (!slug) return Promise.resolve(null);

  const now = Date.now();
  const cached = cachedShardPromises.get(slug);
  if (cached && now - cached.fetchedAt < SHARD_CACHE_TTL_MS) {
    return cached.promise;
  }

  const promise = fetch(`/archive/prices/${encodeURIComponent(slug)}.json`, {
    signal: AbortSignal.timeout(5000),
  })
    .then((res) => (res.ok ? res.json() : null))
    .then((data: unknown) => {
      if (!data || typeof data !== 'object') return null;
      const candidate = data as Partial<MarketPriceShard>;
      if (!Array.isArray(candidate.daily) || candidate.daily.length < 2) return null;
      const validDaily = candidate.daily.filter(
        (pt): pt is [number, number] =>
          Array.isArray(pt) &&
          typeof pt[0] === 'number' &&
          typeof pt[1] === 'number' &&
          Number.isFinite(pt[1]) &&
          pt[1] > 0,
      );
      if (validDaily.length < 2) return null;
      return {
        version: typeof candidate.version === 'number' ? candidate.version : 1,
        coin: typeof candidate.coin === 'string' ? candidate.coin : coin,
        yahoo: typeof candidate.yahoo === 'string' ? candidate.yahoo : undefined,
        updatedAt: typeof candidate.updatedAt === 'number' ? candidate.updatedAt : 0,
        hlBackfilledAt: typeof candidate.hlBackfilledAt === 'number' ? candidate.hlBackfilledAt : undefined,
        yahooBackfilledAt: typeof candidate.yahooBackfilledAt === 'number' ? candidate.yahooBackfilledAt : undefined,
        daily: validDaily,
      };
    })
    .catch(() => null);

  cachedShardPromises.set(slug, { fetchedAt: now, promise });
  return promise;
}

export function sliceDailyPoints(points: number[][] | null | undefined, days: number): number[][] | null {
  if (!Array.isArray(points) || points.length < 2) return null;
  const cutoff = Date.now() - days * DAY_MS;
  const sliced = points.filter((pt) => pt[0] >= cutoff);
  return sliced.length >= 2 ? sliced : points.slice(-Math.min(points.length, days));
}

