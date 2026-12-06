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
