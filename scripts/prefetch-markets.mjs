import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs';
import { resolve } from 'path';

const HYPERLIQUID_INFO_URL = 'https://api.hyperliquid.xyz/info';
const DAY_MS = 24 * 60 * 60 * 1000;

const MARKET_DEFS = [
  { key: 'BTC', coin: 'BTC', yahoo: 'BTC-USD', decimals: 2 },
  { key: 'SP500', coin: 'xyz:SP500', dex: 'xyz', yahoo: '^GSPC', decimals: 2 },
  { key: 'XAUT', coin: 'xyz:GOLD', dex: 'xyz', yahoo: 'GC=F', decimals: 2 },
  { key: 'BRENTOIL', coin: 'xyz:BRENTOIL', dex: 'xyz', yahoo: 'BZ=F', decimals: 2 },
  { key: 'US10Y', coin: 'para:10Y', dex: 'para', yahoo: '^TNX', decimals: 4 },
];

const CORE_COINS_SET = new Set(MARKET_DEFS.map((m) => m.coin));

// Curated swappable Hyperliquid markets with one-time Yahoo 5Y backfill symbols
// (mirrors MARKET_CATALOG in src/lib/chartUtils.ts). After one-time backfill,
// Hyperliquid is the sole ongoing daily source.
const CURATED_SWAPPABLE_ORDER = [
  { coin: 'xyz:XYZ100', yahoo: '^NDX' },
  { coin: 'para:2Y', yahoo: '^IRX' },
  { coin: 'para:30Y', yahoo: '^TYX' },
  { coin: 'para:BTCD' },
  { coin: 'xyz:EUR', yahoo: 'EURUSD=X' },
  { coin: 'xyz:JPY', yahoo: 'JPY=X' },
  { coin: 'xyz:SILVER', yahoo: 'SI=F' },
  { coin: 'xyz:CL', yahoo: 'CL=F' },
  { coin: 'xyz:COPPER', yahoo: 'HG=F' },
  { coin: 'xyz:NATGAS', yahoo: 'NG=F' },
  { coin: 'xyz:URANIUM', yahoo: 'URA' },
  { coin: 'xyz:PLATINUM', yahoo: 'PL=F' },
  { coin: 'xyz:PALLADIUM', yahoo: 'PA=F' },
  { coin: 'xyz:ALUMINIUM', yahoo: 'ALI=F' },
  { coin: 'xyz:NVDA', yahoo: 'NVDA' },
  { coin: 'xyz:TSLA', yahoo: 'TSLA' },
  { coin: 'xyz:AAPL', yahoo: 'AAPL' },
  { coin: 'xyz:MSFT', yahoo: 'MSFT' },
  { coin: 'xyz:GOOGL', yahoo: 'GOOGL' },
  { coin: 'xyz:AMZN', yahoo: 'AMZN' },
  { coin: 'xyz:META', yahoo: 'META' },
  { coin: 'xyz:AMD', yahoo: 'AMD' },
  { coin: 'xyz:INTC', yahoo: 'INTC' },
  { coin: 'xyz:MU', yahoo: 'MU' },
  { coin: 'xyz:ORCL', yahoo: 'ORCL' },
  { coin: 'xyz:MSTR', yahoo: 'MSTR' },
  { coin: 'xyz:COIN', yahoo: 'COIN' },
  { coin: 'xyz:HOOD', yahoo: 'HOOD' },
  { coin: 'xyz:PLTR', yahoo: 'PLTR' },
  { coin: 'xyz:TSM', yahoo: 'TSM' },
  { coin: 'xyz:CRWV', yahoo: 'CRWV' },
  { coin: 'xyz:CRCL', yahoo: 'CRCL' },
  { coin: 'xyz:NBIS', yahoo: 'NBIS' },
  { coin: 'xyz:ANT' },
  { coin: 'xyz:SPCX' },
  { coin: 'xyz:SOXL', yahoo: 'SOXL' },
  { coin: 'HYPE', yahoo: 'HYPE32196-USD' },
  { coin: 'ZEC', yahoo: 'ZEC-USD' },
  { coin: 'XMR', yahoo: 'XMR-USD' },
  { coin: 'ETH', yahoo: 'ETH-USD' },
  { coin: 'SOL', yahoo: 'SOL-USD' },
  { coin: 'XRP', yahoo: 'XRP-USD' },
  { coin: 'NEAR', yahoo: 'NEAR-USD' },
  { coin: 'DOGE', yahoo: 'DOGE-USD' },
  { coin: 'BNB', yahoo: 'BNB-USD' },
  { coin: 'AAVE', yahoo: 'AAVE-USD' },
  { coin: 'LTC', yahoo: 'LTC-USD' },
  { coin: 'BCH', yahoo: 'BCH-USD' },
];

const CURATED_INDEX_BY_COIN = new Map(
  CURATED_SWAPPABLE_ORDER.map((item, idx) => [item.coin, { idx, yahoo: item.yahoo }]),
);

const DEFAULT_MAX_SHARD_BACKFILLS_PER_RUN = 8;
const SHARD_STAGGER_DELAY_MS = 250;

function getPriceShardSlug(coin) {
  return String(coin)
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function roundSmart(value) {
  if (!Number.isFinite(value)) return value;
  const abs = Math.abs(value);
  if (abs >= 100) return roundVal(value, 2);
  if (abs >= 1) return roundVal(value, 4);
  if (abs >= 0.01) return roundVal(value, 5);
  return Number(value.toPrecision(6));
}

function sleep(ms) {
  return new Promise((resolvePromise) => setTimeout(resolvePromise, ms));
}

const SHORT_SPANS = [
  { days: 1, interval: '1h' },
  { days: 7, interval: '4h' },
  { days: 30, interval: '12h' },
];

const MEMPOOL_HASHRATE_SPANS = [
  { days: 1, apiSpan: '1d' },
  { days: 7, apiSpan: '1w' },
  { days: 30, apiSpan: '1m' },
  { days: 180, apiSpan: '6m' },
  { days: 365, apiSpan: '1y' },
];

function roundVal(value, decimals = 2) {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

function parseNumber(value) {
  if (value === null || value === undefined || value === '') return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function pctChange(current, previous) {
  if (current === null || previous === null || previous === 0) return null;
  return roundVal(((current - previous) / previous) * 100, 4);
}

function utcDateKey(tsMs) {
  const d = new Date(tsMs);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function startOfUtcDayMs(tsMs) {
  const d = new Date(tsMs);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
}

async function postHyperliquid(body, timeoutMs = 9000) {
  const res = await fetch(HYPERLIQUID_INFO_URL, {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) throw new Error(`Hyperliquid HTTP ${res.status}`);
  return res.json();
}

async function fetchYahooDaily(symbol, range = '2y') {
  try {
    const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?range=${range}&interval=1d`;
    const res = await fetch(url, {
      headers: {
        Accept: 'application/json',
        'User-Agent': 'Mozilla/5.0 (compatible; CitadelWireBot/1.0; +https://citadelwire.com)',
      },
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return [];
    const data = await res.json();
    const result = data?.chart?.result?.[0];
    const timestamps = result?.timestamp;
    const closes = result?.indicators?.quote?.[0]?.close;
    if (!Array.isArray(timestamps) || !Array.isArray(closes)) return [];

    const points = [];
    for (let i = 0; i < timestamps.length; i++) {
      const ts = timestamps[i];
      const close = closes[i];
      if (typeof ts === 'number' && typeof close === 'number' && Number.isFinite(close) && close > 0) {
        points.push([startOfUtcDayMs(ts * 1000), close]);
      }
    }
    return points;
  } catch {
    return [];
  }
}

async function fetchHyperliquidCandles(coin, interval, startTime, endTime) {
  try {
    const candles = await postHyperliquid({
      type: 'candleSnapshot',
      req: { coin, interval, startTime, endTime },
    });
    if (!Array.isArray(candles)) return [];
    return candles;
  } catch {
    return [];
  }
}

function mergeDailySeries(existingPoints, yahooPoints, primaryPoints, decimals = 2) {
  const byDay = new Map();

  // Layer 1: existing permanent archive (preserves multi-year history forever)
  for (const pt of existingPoints || []) {
    if (Array.isArray(pt) && typeof pt[0] === 'number' && typeof pt[1] === 'number' && pt[1] > 0) {
      byDay.set(utcDateKey(pt[0]), [startOfUtcDayMs(pt[0]), roundVal(pt[1], decimals)]);
    }
  }

  // Layer 2: Yahoo Finance daily backfill (fills full 1Y-2Y window prior to Hyperliquid launch)
  for (const [tsMs, val] of yahooPoints || []) {
    const key = utcDateKey(tsMs);
    if (!byDay.has(key)) {
      byDay.set(key, [startOfUtcDayMs(tsMs), roundVal(val, decimals)]);
    }
  }

  // Layer 3: Primary live source (Hyperliquid 1d / mempool.space 1y) overrides on matching UTC days
  for (const [tsMs, val] of primaryPoints || []) {
    if (typeof tsMs === 'number' && typeof val === 'number' && Number.isFinite(val) && val > 0) {
      byDay.set(utcDateKey(tsMs), [startOfUtcDayMs(tsMs), roundVal(val, decimals)]);
    }
  }

  return Array.from(byDay.values()).sort((a, b) => a[0] - b[0]);
}

function readExistingPriceArchive(archiveDir) {
  const archivePath = resolve(archiveDir, 'prices.json');
  if (!existsSync(archivePath)) return {};
  try {
    const parsed = JSON.parse(readFileSync(archivePath, 'utf-8'));
    return parsed && typeof parsed === 'object' && parsed.daily && typeof parsed.daily === 'object'
      ? parsed.daily
      : {};
  } catch {
    return {};
  }
}

function sliceByDays(points, days, nowMs) {
  const cutoff = nowMs - days * DAY_MS;
  const sliced = points.filter(([ts]) => ts >= cutoff);
  return sliced.length >= 2 ? sliced : points.slice(-Math.min(points.length, days));
}

/**
 * Downsample a multi-year daily series to ~weekly intervals for fast CDN delivery
 * in markets.json while preserving the exact first/last points and 5Y high/low.
 */
function downsampleSeries(points, intervalDays = 7) {
  if (!Array.isArray(points) || points.length <= 2) return points || [];

  const intervalMs = intervalDays * DAY_MS;
  const keepIndices = new Set([0, points.length - 1]);

  let minIdx = 0;
  let maxIdx = 0;
  for (let i = 1; i < points.length; i++) {
    if (points[i][1] < points[minIdx][1]) minIdx = i;
    if (points[i][1] > points[maxIdx][1]) maxIdx = i;
  }
  keepIndices.add(minIdx);
  keepIndices.add(maxIdx);

  let lastKeptTs = points[0][0];
  for (let i = 1; i < points.length - 1; i++) {
    if (points[i][0] - lastKeptTs >= intervalMs) {
      keepIndices.add(i);
      lastKeptTs = points[i][0];
    }
  }

  return Array.from(keepIndices)
    .sort((a, b) => a - b)
    .map((idx) => points[idx]);
}

function needsFiveYearBackfill(existingPoints, nowMs) {
  if (!Array.isArray(existingPoints) || existingPoints.length < 1000) return true;
  const earliest = existingPoints[0]?.[0];
  if (typeof earliest !== 'number') return true;
  return earliest > nowMs - 1805 * DAY_MS;
}

function findCloseDaysAgo(dailySeries, daysAgo, nowMs) {
  const targetMs = nowMs - daysAgo * DAY_MS;
  const maxDiffMs = daysAgo >= 365 ? 7 * DAY_MS : 4 * DAY_MS;
  let best = null;
  let bestDiff = Infinity;
  for (const [ts, close] of dailySeries) {
    const diff = Math.abs(ts - targetMs);
    if (diff < bestDiff && diff <= maxDiffMs) {
      bestDiff = diff;
      best = close;
    }
  }
  return best;
}

async function fetchMempoolData(needsHashrate5yBackfill = false, nowMs = Date.now()) {
  const spansToFetch = needsHashrate5yBackfill
    ? [...MEMPOOL_HASHRATE_SPANS, { days: 1825, apiSpan: 'all' }]
    : MEMPOOL_HASHRATE_SPANS;

  const [heightRes, feesRes, diffRes, rewardRes, ...hashrateResults] = await Promise.all([
    fetch('https://mempool.space/api/blocks/tip/height', { signal: AbortSignal.timeout(6000) }).catch(() => null),
    fetch('https://mempool.space/api/v1/fees/recommended', { signal: AbortSignal.timeout(6000) }).catch(() => null),
    fetch('https://mempool.space/api/v1/difficulty-adjustment', { signal: AbortSignal.timeout(6000) }).catch(() => null),
    fetch('https://mempool.space/api/v1/mining/reward-stats/1m', { signal: AbortSignal.timeout(6000) }).catch(() => null),
    ...spansToFetch.map(async ({ days, apiSpan }) => {
      try {
        const res = await fetch(`https://mempool.space/api/v1/mining/hashrate/${apiSpan}`, {
          signal: AbortSignal.timeout(apiSpan === 'all' ? 12000 : 8000),
        });
        if (!res.ok) return { days, points: [] };
        const data = await res.json();
        const hashrates = Array.isArray(data?.hashrates) ? data.hashrates : [];
        const cutoffMs = apiSpan === 'all' ? nowMs - 1900 * DAY_MS : 0;
        const points = hashrates
          .filter((e) => e && typeof e.timestamp === 'number' && typeof e.avgHashrate === 'number' && e.avgHashrate > 0 && e.timestamp * 1000 >= cutoffMs)
          .map((e) => [e.timestamp * 1000, roundVal(e.avgHashrate / 1e18, 2)]);
        return { days, points };
      } catch {
        return { days, points: [] };
      }
    }),
  ]);

  let blockHeight = null;
  if (heightRes?.ok) {
    const h = parseInt(await heightRes.text(), 10);
    if (Number.isFinite(h) && h > 0) blockHeight = h;
  }

  const fees = feesRes?.ok ? await feesRes.json().catch(() => null) : null;
  const difficulty = diffRes?.ok ? await diffRes.json().catch(() => null) : null;
  const reward = rewardRes?.ok ? await rewardRes.json().catch(() => null) : null;

  const fastestFee = typeof fees?.fastestFee === 'number' ? fees.fastestFee : null;
  const difficultyChange = typeof difficulty?.difficultyChange === 'number' ? difficulty.difficultyChange : null;
  const difficultyRemainingDays =
    typeof difficulty?.remainingTime === 'number'
      ? roundVal(difficulty.remainingTime / DAY_MS, 2)
      : null;

  const totalFee = typeof reward?.totalFee === 'string' ? Number(reward.totalFee) : NaN;
  const totalTx = typeof reward?.totalTx === 'string' ? Number(reward.totalTx) : NaN;
  const startBlock = typeof reward?.startBlock === 'number' ? reward.startBlock : NaN;
  const endBlock = typeof reward?.endBlock === 'number' ? reward.endBlock : NaN;
  const blockCount = Number.isFinite(startBlock) && Number.isFinite(endBlock) && endBlock >= startBlock
    ? endBlock - startBlock + 1
    : NaN;

  const avgBlockFeesBtc =
    Number.isFinite(totalFee) && Number.isFinite(blockCount) && blockCount > 0
      ? roundVal(totalFee / blockCount / 100_000_000, 6)
      : null;
  const avgTxFeeSats =
    Number.isFinite(totalFee) && Number.isFinite(totalTx) && totalTx > 0
      ? roundVal(totalFee / totalTx, 2)
      : null;

  const hashrateCharts = {};
  for (const { days, points } of hashrateResults) {
    if (points.length >= 2) {
      hashrateCharts[String(days)] = points;
    }
  }

  return {
    blockHeight,
    mempoolStats: {
      fastestFee,
      difficultyChange,
      difficultyRemainingDays,
      avgBlockFeesBtc,
      avgTxFeeSats,
    },
    hashrateCharts,
  };
}

const FALLBACK_PERP_DEXES = ['', 'xyz', 'para'];

/**
 * Dynamically discover all active Hyperliquid perp DEXes (main + all HIP-3
 * builder DEXes like xyz, para, flx, vntl, hyna, km, etc.) via `{ type: "perpDexs" }`.
 * Automatically picks up any future DEX or market Hyperliquid adds.
 */
async function discoverHyperliquidDexes() {
  const dexes = new Set(FALLBACK_PERP_DEXES);
  try {
    const res = await postHyperliquid({ type: 'perpDexs' }, 7000);
    if (Array.isArray(res)) {
      for (const entry of res) {
        if (entry === null) {
          dexes.add('');
        } else if (entry && typeof entry === 'object' && typeof entry.name === 'string') {
          const name = entry.name.trim();
          if (name) dexes.add(name);
        }
      }
    }
  } catch {
    // Fall back to core DEX list if perpDexs fails transiently
  }
  return Array.from(dexes);
}

/** Fetch metaAndAssetCtxs for all discovered DEXes in small gentle batches. */
async function fetchAllPerpMetaByDex(dexes) {
  const perpByDex = {};
  const batchSize = 4;

  for (let i = 0; i < dexes.length; i += batchSize) {
    const slice = dexes.slice(i, i + batchSize);
    if (i > 0) await sleep(150);
    const results = await Promise.all(
      slice.map(async (dex) => {
        const body = dex ? { type: 'metaAndAssetCtxs', dex } : { type: 'metaAndAssetCtxs' };
        const data = await postHyperliquid(body, 9000).catch(() => null);
        return [dex, data];
      }),
    );
    for (const [dex, data] of results) {
      if (data) perpByDex[dex] = data;
    }
  }

  return perpByDex;
}

/**
 * Prefetch all market charts (24H, 7D, 30D, 6M, 1Y, 5Y), Key Stats, live ticker,
 * mempool stats, and permanently backfill daily price series into public/archive/prices.json
 * plus sharded daily archives for all discovered Hyperliquid markets.
 */
export async function prefetchMarkets(publicDir, archiveDir) {
  const nowMs = Date.now();
  mkdirSync(archiveDir, { recursive: true });
  const existingDaily = readExistingPriceArchive(archiveDir);
  const nextDaily = { ...existingDaily };

  // 1. Dynamically discover all Hyperliquid perp DEXes + fetch meta snapshots & mempool data
  const [discoveredDexes, mempoolData] = await Promise.all([
    discoverHyperliquidDexes(),
    fetchMempoolData(needsFiveYearBackfill(existingDaily.HASHRATE, nowMs), nowMs),
  ]);
  const perpByDex = await fetchAllPerpMetaByDex(discoveredDexes);

  const getPerpContext = (coin, dex = '') => {
    const pair = perpByDex[dex];
    if (!Array.isArray(pair) || !pair[0]?.universe || !Array.isArray(pair[1])) return undefined;
    const idx = pair[0].universe.findIndex((item) => item.name === coin);
    return idx >= 0 ? pair[1][idx] : undefined;
  };

  const sp500Ctx = getPerpContext('xyz:SP500', 'xyz');
  const brentCtx = getPerpContext('xyz:BRENTOIL', 'xyz');
  const us10yCtx = getPerpContext('para:10Y', 'para');
  const btcPerpCtx = getPerpContext('BTC', '');
  const goldPerpCtx = getPerpContext('xyz:GOLD', 'xyz');

  const btcPrice = parseNumber(btcPerpCtx?.midPx ?? btcPerpCtx?.markPx ?? btcPerpCtx?.oraclePx);
  const goldPrice = parseNumber(goldPerpCtx?.midPx ?? goldPerpCtx?.markPx ?? goldPerpCtx?.oraclePx);
  const sp500Price = parseNumber(sp500Ctx?.midPx ?? sp500Ctx?.markPx ?? sp500Ctx?.oraclePx);
  const brentOilPrice = parseNumber(brentCtx?.midPx ?? brentCtx?.markPx ?? brentCtx?.oraclePx);
  const us10yPrice = parseNumber(us10yCtx?.midPx ?? us10yCtx?.markPx ?? us10yCtx?.oraclePx);

  const ticker = {
    btcPrice,
    goldPrice,
    sp500Price,
    brentOilPrice,
    us10yPrice,
    btcChange24hPct: pctChange(btcPrice, parseNumber(btcPerpCtx?.prevDayPx)),
    goldChange24hPct: pctChange(goldPrice, parseNumber(goldPerpCtx?.prevDayPx)),
    sp500Change24hPct: pctChange(sp500Price, parseNumber(sp500Ctx?.prevDayPx)),
    brentOilChange24hPct: pctChange(brentOilPrice, parseNumber(brentCtx?.prevDayPx)),
    us10yChange24hPct: pctChange(us10yPrice, parseNumber(us10yCtx?.prevDayPx)),
    blockHeight: mempoolData.blockHeight,
  };

  // 2. Fetch intraday + 1Y daily candles for all 5 markets + Yahoo 5Y backfill when needed
  const charts = {};
  const stats = {};

  await Promise.all(
    MARKET_DEFS.map(async (market) => {
      const [shortResults, hlDailyRaw, yahooDaily] = await Promise.all([
        Promise.all(
          SHORT_SPANS.map(async ({ days, interval }) => {
            const raw = await fetchHyperliquidCandles(market.coin, interval, nowMs - days * DAY_MS, nowMs);
            const points = raw
              .map((c) => [c.t, roundVal(Number(c.c), market.decimals)])
              .filter(([, close]) => Number.isFinite(close) && close > 0);
            return { days, raw, points };
          }),
        ),
        fetchHyperliquidCandles(market.coin, '1d', nowMs - 366 * DAY_MS, nowMs),
        // Backfill full 5Y history from Yahoo once until archive spans ~5 years
        needsFiveYearBackfill(existingDaily[market.key], nowMs)
          ? fetchYahooDaily(market.yahoo, '5y')
          : Promise.resolve([]),
      ]);

      const hlDailyPoints = hlDailyRaw
        .map((c) => [c.t, Number(c.c)])
        .filter(([, close]) => Number.isFinite(close) && close > 0);

      const mergedDaily = mergeDailySeries(
        existingDaily[market.key],
        yahooDaily,
        hlDailyPoints,
        market.decimals,
      );
      if (mergedDaily.length > 0) {
        nextDaily[market.key] = mergedDaily;
      }

      const marketCharts = {};
      let raw1hCandles = [];
      for (const { days, raw, points } of shortResults) {
        if (days === 1) raw1hCandles = raw;
        if (points.length >= 2) {
          marketCharts[String(days)] = points;
        }
      }

      // Build seamless 6M (180d), 1Y (365d), and weekly-sampled 5Y (1825d) series from the daily archive
      if (mergedDaily.length >= 2) {
        marketCharts['180'] = sliceByDays(mergedDaily, 180, nowMs);
        marketCharts['365'] = sliceByDays(mergedDaily, 365, nowMs);
        marketCharts['1825'] = downsampleSeries(sliceByDays(mergedDaily, 1825, nowMs), 7);
      }
      charts[market.key] = marketCharts;

      // Compute Key Stats from perp context + 1h candles + daily archive (zero extra API calls!)
      const context = getPerpContext(market.coin, market.dex ?? '');
      const currentPrice =
        parseNumber(context?.midPx) ??
        parseNumber(context?.markPx) ??
        parseNumber(context?.oraclePx) ??
        (mergedDaily.length > 0 ? mergedDaily[mergedDaily.length - 1][1] : null);
      const prevDayPrice = parseNumber(context?.prevDayPx);
      const highs = raw1hCandles.map((c) => Number(c.h)).filter((v) => Number.isFinite(v) && v > 0);
      const lows = raw1hCandles.map((c) => Number(c.l)).filter((v) => Number.isFinite(v) && v > 0);

      const close7dAgo =
        shortResults.find((s) => s.days === 7)?.points?.[0]?.[1] ??
        findCloseDaysAgo(mergedDaily, 7, nowMs);
      const close30dAgo =
        findCloseDaysAgo(mergedDaily, 30, nowMs) ??
        shortResults.find((s) => s.days === 30)?.points?.[0]?.[1] ??
        null;
      const close1yAgo =
        findCloseDaysAgo(mergedDaily, 365, nowMs) ??
        (marketCharts['365']?.[0]?.[1] ?? null);
      const close5yAgo =
        findCloseDaysAgo(mergedDaily, 1825, nowMs) ??
        (marketCharts['1825']?.[0]?.[1] ?? null);

      stats[market.key] = {
        currentPrice: currentPrice !== null ? roundVal(currentPrice, market.decimals) : null,
        marketCap: null,
        volume24h: parseNumber(context?.dayNtlVlm),
        high24h: highs.length > 0 ? roundVal(Math.max(...highs), market.decimals) : null,
        low24h: lows.length > 0 ? roundVal(Math.min(...lows), market.decimals) : null,
        ath: null,
        athDate: null,
        athChangePercent: null,
        circulatingSupply: null,
        totalSupply: null,
        maxSupply: null,
        priceChange24h: currentPrice !== null && prevDayPrice !== null ? roundVal(currentPrice - prevDayPrice, market.decimals) : null,
        priceChangePct24h: pctChange(currentPrice, prevDayPrice),
        priceChangePct7d: pctChange(currentPrice, close7dAgo),
        priceChangePct30d: pctChange(currentPrice, close30dAgo),
        priceChangePct1y: pctChange(currentPrice, close1yAgo),
        priceChangePct5y: pctChange(currentPrice, close5yAgo),
      };
    }),
  );

  // Merge mempool 5y backfill + 1y hashrate into permanent daily price archive
  const mergedHashrateDaily = mergeDailySeries(
    existingDaily.HASHRATE,
    mempoolData.hashrateCharts['1825'],
    mempoolData.hashrateCharts['365'],
    2,
  );
  if (mergedHashrateDaily.length > 0) {
    nextDaily.HASHRATE = mergedHashrateDaily;
  }

  charts.HASHRATE = { ...mempoolData.hashrateCharts };
  delete charts.HASHRATE['1825'];
  if ((!charts.HASHRATE['365'] || charts.HASHRATE['365'].length < 2) && nextDaily.HASHRATE?.length >= 2) {
    charts.HASHRATE['365'] = sliceByDays(nextDaily.HASHRATE, 365, nowMs);
  }
  if ((!charts.HASHRATE['180'] || charts.HASHRATE['180'].length < 2) && nextDaily.HASHRATE?.length >= 2) {
    charts.HASHRATE['180'] = sliceByDays(nextDaily.HASHRATE, 180, nowMs);
  }
  if (nextDaily.HASHRATE?.length >= 2) {
    charts.HASHRATE['1825'] = downsampleSeries(sliceByDays(nextDaily.HASHRATE, 1825, nowMs), 7);
  }

  // Persist permanent daily price archive (stored on orphan `archive` branch by deploy.yml)
  const dailyArchivePayload = {
    version: 1,
    updatedAt: nowMs,
    daily: nextDaily,
  };
  writeFileSync(resolve(archiveDir, 'prices.json'), JSON.stringify(dailyArchivePayload), 'utf-8');

  // Persist fast CDN snapshot for charts, stats, ticker & mempool
  const marketsPayload = {
    version: 1,
    updatedAt: nowMs,
    ticker,
    charts,
    stats,
    mempool: mempoolData.mempoolStats,
  };
  const marketsOutPath = resolve(publicDir, 'markets.json');
  const populatedMarkets = Object.keys(charts).filter((k) => Object.keys(charts[k] || {}).length > 0).length;
  if (populatedMarkets > 0 || !existsSync(marketsOutPath)) {
    writeFileSync(marketsOutPath, JSON.stringify(marketsPayload), 'utf-8');
    const summaryCounts = MARKET_DEFS.map((m) => `${m.key}:${nextDaily[m.key]?.length ?? 0}d`).join(', ');
    console.log(`Wrote public/markets.json + public/archive/prices.json (${summaryCounts}, HASHRATE:${nextDaily.HASHRATE?.length ?? 0}d)`);
  }

  // Update sharded daily archives for all remaining Hyperliquid markets (staggered 1-time backfill + 0-extra-call UTC rollover)
  await updateAllHyperliquidPriceShards(archiveDir, perpByDex, nowMs);
}

function mergeDailySeriesSmart(existingPoints, yahooPoints, primaryPoints) {
  const byDay = new Map();

  for (const pt of existingPoints || []) {
    if (Array.isArray(pt) && typeof pt[0] === 'number' && typeof pt[1] === 'number' && pt[1] > 0) {
      byDay.set(utcDateKey(pt[0]), [startOfUtcDayMs(pt[0]), roundSmart(pt[1])]);
    }
  }

  for (const [tsMs, val] of yahooPoints || []) {
    if (typeof tsMs === 'number' && typeof val === 'number' && Number.isFinite(val) && val > 0) {
      const key = utcDateKey(tsMs);
      if (!byDay.has(key)) {
        byDay.set(key, [startOfUtcDayMs(tsMs), roundSmart(val)]);
      }
    }
  }

  for (const [tsMs, val] of primaryPoints || []) {
    if (typeof tsMs === 'number' && typeof val === 'number' && Number.isFinite(val) && val > 0) {
      byDay.set(utcDateKey(tsMs), [startOfUtcDayMs(tsMs), roundSmart(val)]);
    }
  }

  return Array.from(byDay.values()).sort((a, b) => a[0] - b[0]);
}

function readShardFile(shardPath) {
  if (!existsSync(shardPath)) return null;
  try {
    const parsed = JSON.parse(readFileSync(shardPath, 'utf-8'));
    if (parsed && typeof parsed === 'object' && Array.isArray(parsed.daily)) {
      return parsed;
    }
  } catch {
    // Corrupted shard will be regenerated cleanly
  }
  return null;
}

async function fetchHyperliquidDailyAll(coin, nowMs) {
  try {
    const candles = await postHyperliquid(
      {
        type: 'candleSnapshot',
        req: {
          coin,
          interval: '1d',
          startTime: nowMs - 1825 * DAY_MS,
          endTime: nowMs,
        },
      },
      9000,
    );
    if (!Array.isArray(candles)) return { ok: false, points: [] };
    const points = candles
      .map((c) => [c.t, Number(c.c)])
      .filter(([ts, close]) => typeof ts === 'number' && Number.isFinite(close) && close > 0);
    return { ok: true, points };
  } catch {
    return { ok: false, points: [] };
  }
}

async function fetchYahooDailyWithStatus(symbol, range = '5y') {
  try {
    const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?range=${range}&interval=1d`;
    const res = await fetch(url, {
      headers: {
        Accept: 'application/json',
        'User-Agent': 'Mozilla/5.0 (compatible; CitadelWireBot/1.0; +https://citadelwire.com)',
      },
      signal: AbortSignal.timeout(8000),
    });
    if (res.status === 404 || res.status === 400) {
      return { ok: true, points: [] };
    }
    if (!res.ok) return { ok: false, points: [] };
    const data = await res.json();
    const result = data?.chart?.result?.[0];
    const timestamps = result?.timestamp;
    const closes = result?.indicators?.quote?.[0]?.close;
    if (!Array.isArray(timestamps) || !Array.isArray(closes)) {
      return { ok: true, points: [] };
    }

    const points = [];
    for (let i = 0; i < timestamps.length; i++) {
      const ts = timestamps[i];
      const close = closes[i];
      if (typeof ts === 'number' && typeof close === 'number' && Number.isFinite(close) && close > 0) {
        points.push([startOfUtcDayMs(ts * 1000), close]);
      }
    }
    return { ok: true, points };
  } catch {
    return { ok: false, points: [] };
  }
}

/**
 * Maintain sharded per-market daily archives in public/archive/prices/<slug>.json
 * for ALL Hyperliquid markets across main, xyz, and para DEXes:
 * - Pass 1 (0 extra API calls): once a UTC day completes, appends yesterday's
 *   prevDayPx from the already-fetched metaAndAssetCtxs response to every indexed shard.
 * - Pass 2 (staggered 1-time backfill): backfills up to MAX_SHARD_BACKFILLS_PER_RUN
 *   unindexed markets per build (curated first, then by 24h volume) with a 250ms delay
 *   so we never hit Hyperliquid or Yahoo rate limits. Once backfilled, Yahoo and
 *   candleSnapshot are never called again for that market.
 */
async function updateAllHyperliquidPriceShards(archiveDir, perpByDex, nowMs) {
  const shardsDir = resolve(archiveDir, 'prices');
  mkdirSync(shardsDir, { recursive: true });

  const envLimit = Number.parseInt(process.env.BACKFILL_PRICES_LIMIT || '', 10);
  const maxBackfills =
    Number.isFinite(envLimit) && envLimit >= 0 ? envLimit : DEFAULT_MAX_SHARD_BACKFILLS_PER_RUN;

  // Collect all live non-core Hyperliquid markets from the 3 already-fetched DEX snapshots
  const liveMarkets = [];
  const seenCoins = new Set();

  for (const [dex, pair] of Object.entries(perpByDex)) {
    if (!Array.isArray(pair) || !Array.isArray(pair[0]?.universe) || !Array.isArray(pair[1])) continue;
    const [meta, contexts] = pair;
    for (let i = 0; i < meta.universe.length; i++) {
      const coin = meta.universe[i]?.name;
      if (!coin || CORE_COINS_SET.has(coin) || seenCoins.has(coin)) continue;
      seenCoins.add(coin);

      const ctx = contexts[i];
      const markPx = parseNumber(ctx?.midPx) ?? parseNumber(ctx?.markPx) ?? parseNumber(ctx?.oraclePx);
      const prevDayPx = parseNumber(ctx?.prevDayPx);
      const volume24h = parseNumber(ctx?.dayNtlVlm) ?? 0;
      if ((markPx === null || markPx <= 0) && (prevDayPx === null || prevDayPx <= 0)) continue;

      const curated = CURATED_INDEX_BY_COIN.get(coin);
      // Skip untraded zero-volume non-curated test/delisted contracts until they actually trade
      if (!curated && volume24h <= 0) continue;

      liveMarkets.push({
        coin,
        slug: getPriceShardSlug(coin),
        dex,
        markPx,
        prevDayPx,
        volume24h,
        yahoo: curated?.yahoo ?? null,
        curatedIdx: curated ? curated.idx : Number.MAX_SAFE_INTEGER,
      });
    }
  }

  if (liveMarkets.length === 0) return;

  const yesterdayUtcMs = startOfUtcDayMs(nowMs) - DAY_MS;
  const yesterdayKey = utcDateKey(yesterdayUtcMs);

  let rolledOverCount = 0;
  let backfilledCount = 0;
  let indexedCount = 0;
  const pendingBackfill = [];
  const manifestMarkets = [];

  // Pass 1: zero-API-call UTC daily rollover for existing shards + collect backfill queue
  for (const market of liveMarkets) {
    const shardPath = resolve(shardsDir, `${market.slug}.json`);
    const shard = readShardFile(shardPath);

    const needsHl = !shard?.hlBackfilledAt;
    const needsYahoo = Boolean(market.yahoo && !shard?.yahooBackfilledAt);

    if (needsHl || needsYahoo) {
      pendingBackfill.push({ market, shardPath, shard, needsHl, needsYahoo });
    }

    if (shard && shard.daily.length > 0) {
      indexedCount++;
      // Only write when yesterday's completed UTC day isn't recorded yet (max 1 write/day)
      const hasYesterday = shard.daily.some(([ts]) => utcDateKey(ts) === yesterdayKey);
      const dayPrice = market.prevDayPx ?? market.markPx;
      if (!hasYesterday && dayPrice !== null && dayPrice > 0) {
        const updatedDaily = mergeDailySeriesSmart(shard.daily, [], [[yesterdayUtcMs, dayPrice]]);
        const updatedShard = {
          ...shard,
          coin: market.coin,
          ...(market.yahoo ? { yahoo: market.yahoo } : {}),
          updatedAt: nowMs,
          daily: updatedDaily,
        };
        writeFileSync(shardPath, JSON.stringify(updatedShard), 'utf-8');
        rolledOverCount++;
      }
    }
  }

  // Sort backfill queue: curated markets in catalog order first, then highest 24h volume
  pendingBackfill.sort((a, b) => {
    if (a.market.curatedIdx !== b.market.curatedIdx) {
      return a.market.curatedIdx - b.market.curatedIdx;
    }
    return b.market.volume24h - a.market.volume24h;
  });

  // Pass 2: Staggered 1-time historical backfill within per-build budget
  const batch = pendingBackfill.slice(0, maxBackfills);
  for (let i = 0; i < batch.length; i++) {
    const { market, shardPath, shard, needsHl, needsYahoo } = batch[i];
    if (i > 0) await sleep(SHARD_STAGGER_DELAY_MS);

    let hlPoints = [];
    let hlDone = Boolean(shard?.hlBackfilledAt);
    if (needsHl) {
      const hlRes = await fetchHyperliquidDailyAll(market.coin, nowMs);
      if (hlRes.ok) {
        hlPoints = hlRes.points;
        hlDone = true;
      }
    }

    let yahooPoints = [];
    let yahooDone = Boolean(shard?.yahooBackfilledAt);
    if (needsYahoo && market.yahoo) {
      await sleep(150);
      const yahooRes = await fetchYahooDailyWithStatus(market.yahoo, '5y');
      if (yahooRes.ok) {
        yahooPoints = yahooRes.points;
        yahooDone = true;
      }
    }

    // Include yesterday's finalized price from metaAndAssetCtxs as fallback anchor
    const dayPrice = market.prevDayPx ?? market.markPx;
    const anchorPoints = dayPrice !== null && dayPrice > 0 ? [[yesterdayUtcMs, dayPrice]] : [];
    const mergedDaily = mergeDailySeriesSmart(
      shard?.daily ?? [],
      yahooPoints,
      [...anchorPoints, ...hlPoints],
    );

    if (mergedDaily.length > 0 || hlDone || yahooDone) {
      const wasNew = !shard || shard.daily.length === 0;
      const nextShard = {
        version: 1,
        coin: market.coin,
        ...(market.yahoo ? { yahoo: market.yahoo } : {}),
        updatedAt: nowMs,
        ...(hlDone ? { hlBackfilledAt: shard?.hlBackfilledAt ?? nowMs } : {}),
        ...(yahooDone ? { yahooBackfilledAt: shard?.yahooBackfilledAt ?? nowMs } : {}),
        daily: mergedDaily,
      };
      writeFileSync(shardPath, JSON.stringify(nextShard), 'utf-8');
      backfilledCount++;
      if (wasNew && mergedDaily.length > 0) indexedCount++;
    }
  }

  // Write compact shard manifest only when shards were added/updated (avoids noisy 15m archive commits)
  const manifestPath = resolve(shardsDir, 'index.json');
  if (backfilledCount > 0 || rolledOverCount > 0 || !existsSync(manifestPath)) {
    for (const market of liveMarkets) {
      const shard = readShardFile(resolve(shardsDir, `${market.slug}.json`));
      if (shard && shard.daily.length > 0) {
        manifestMarkets.push({
          coin: market.coin,
          slug: market.slug,
          days: shard.daily.length,
          from: shard.daily[0][0],
          to: shard.daily[shard.daily.length - 1][0],
        });
      }
    }

    writeFileSync(
      manifestPath,
      JSON.stringify({
        version: 1,
        updatedAt: nowMs,
        dexes: Object.keys(perpByDex).map((d) => d || 'main'),
        totalLiveMarkets: liveMarkets.length,
        indexedCount: manifestMarkets.length,
        pendingBackfillCount: Math.max(0, pendingBackfill.length - backfilledCount),
        markets: manifestMarkets,
      }),
      'utf-8',
    );
  }

  console.log(
    `Hyperliquid price shards (${Object.keys(perpByDex).length} DEXes): ${indexedCount}/${liveMarkets.length} indexed ` +
      `(+${backfilledCount} backfilled, ${rolledOverCount} daily rollovers, ` +
      `${Math.max(0, pendingBackfill.length - backfilledCount)} pending)`,
  );
}
