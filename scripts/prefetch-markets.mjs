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

function findSpotPairIndex(meta, tokenName) {
  const token = meta?.tokens?.find((item) => item.name === tokenName);
  if (!token) return null;
  const pair = meta?.universe?.find((item) => item.tokens?.[0] === token.index && item.tokens?.[1] === 0);
  return pair?.index ?? null;
}

/**
 * Prefetch all market charts (24H, 7D, 30D, 6M, 1Y, 5Y), Key Stats, live ticker,
 * mempool stats, and permanently backfill daily price series into public/archive/prices.json.
 */
export async function prefetchMarkets(publicDir, archiveDir) {
  const nowMs = Date.now();
  mkdirSync(archiveDir, { recursive: true });
  const existingDaily = readExistingPriceArchive(archiveDir);
  const nextDaily = { ...existingDaily };

  // 1. Fetch Hyperliquid meta snapshots + mempool data in parallel
  const [spotMetaRes, mainPerpRes, xyzPerpRes, paraPerpRes, mempoolData] = await Promise.all([
    postHyperliquid({ type: 'spotMetaAndAssetCtxs' }).catch(() => null),
    postHyperliquid({ type: 'metaAndAssetCtxs' }).catch(() => null),
    postHyperliquid({ type: 'metaAndAssetCtxs', dex: 'xyz' }).catch(() => null),
    postHyperliquid({ type: 'metaAndAssetCtxs', dex: 'para' }).catch(() => null),
    fetchMempoolData(needsFiveYearBackfill(existingDaily.HASHRATE, nowMs), nowMs),
  ]);

  const perpByDex = {
    '': mainPerpRes,
    xyz: xyzPerpRes,
    para: paraPerpRes,
  };

  // Extract ticker spot prices
  const spotMeta = spotMetaRes?.[0];
  const spotContexts = spotMetaRes?.[1] || [];
  const btcSpotIdx = findSpotPairIndex(spotMeta, 'UBTC');
  const goldSpotIdx = findSpotPairIndex(spotMeta, 'XAUT0');
  const btcSpotCtx = btcSpotIdx !== null ? spotContexts.find((c) => c.coin === `@${btcSpotIdx}`) : undefined;
  const goldSpotCtx = goldSpotIdx !== null ? spotContexts.find((c) => c.coin === `@${goldSpotIdx}`) : undefined;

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

  const ticker = {
    btcPrice: parseNumber(btcSpotCtx?.midPx ?? btcSpotCtx?.markPx ?? btcPerpCtx?.midPx ?? btcPerpCtx?.markPx),
    goldPrice: parseNumber(goldSpotCtx?.midPx ?? goldSpotCtx?.markPx ?? goldPerpCtx?.midPx ?? goldPerpCtx?.markPx),
    sp500Price: parseNumber(sp500Ctx?.midPx ?? sp500Ctx?.markPx ?? sp500Ctx?.oraclePx),
    brentOilPrice: parseNumber(brentCtx?.midPx ?? brentCtx?.markPx ?? brentCtx?.oraclePx),
    us10yPrice: parseNumber(us10yCtx?.midPx ?? us10yCtx?.markPx ?? us10yCtx?.oraclePx),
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
}
