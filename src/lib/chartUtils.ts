import { useCallback, useMemo, useSyncExternalStore } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { MarketData } from '@/hooks/useMarketData';
import {
  fetchDailyPriceArchive,
  fetchMarketPriceShard,
  fetchMarketsSnapshot,
  getMarketSnapshotKey,
  isMarketsSnapshotFresh,
  sliceArchiveDailySeries,
  sliceDailyPoints,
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

export type MarketCategory = 'Core' | 'Indices & Rates' | 'Commodities' | 'Equities' | 'Crypto';

export type CuratedMarketKey =
  | 'BTC'
  | 'XAUT'
  | 'BRENTOIL'
  | 'SP500'
  | 'US10Y'
  | 'HASHRATE'
  | 'NDX'
  | 'US2Y'
  | 'US30Y'
  | 'BTCD'
  | 'EUR'
  | 'JPY'
  | 'SILVER'
  | 'WTI'
  | 'COPPER'
  | 'NATGAS'
  | 'URANIUM'
  | 'PLATINUM'
  | 'PALLADIUM'
  | 'ALUMINIUM'
  | 'NVDA'
  | 'TSLA'
  | 'AAPL'
  | 'MSFT'
  | 'GOOGL'
  | 'AMZN'
  | 'META'
  | 'AMD'
  | 'INTC'
  | 'MU'
  | 'ORCL'
  | 'MSTR'
  | 'COIN'
  | 'HOOD'
  | 'PLTR'
  | 'TSM'
  | 'CRWV'
  | 'CRCL'
  | 'NBIS'
  | 'ANT'
  | 'SPCX'
  | 'SOXL'
  | 'HYPE'
  | 'ZEC'
  | 'XMR'
  | 'ETH'
  | 'SOL'
  | 'XRP'
  | 'NEAR'
  | 'DOGE'
  | 'BNB'
  | 'AAVE'
  | 'LTC'
  | 'BCH';

export type MarketCatalogKey = CuratedMarketKey | `hl:${string}`;

export interface MarketCatalogItem {
  key: MarketCatalogKey;
  title: string;
  shortLabel: string;
  category: MarketCategory;
  accentColor: string;
  activeAccent: string;
  sourceLabel: string;
  sourceUrl: string;
  unitLabel?: string;
  isYield?: boolean;
  isHashrate?: boolean;
  market?: HyperliquidMarketConfig;
}

export const MARKETS: Record<string, HyperliquidMarketConfig> = {
  BTC: { coin: 'BTC', yahooSymbol: 'BTC-USD' },
  SP500: { coin: 'xyz:SP500', dex: 'xyz', yahooSymbol: '^GSPC' },
  XAUT: { coin: 'xyz:GOLD', dex: 'xyz', yahooSymbol: 'GC=F' },
  BRENTOIL: { coin: 'xyz:BRENTOIL', dex: 'xyz', yahooSymbol: 'BZ=F' },
  US10Y: { coin: 'para:10Y', dex: 'para', yahooSymbol: '^TNX' },
};

export const MARKET_CATALOG: Record<CuratedMarketKey, MarketCatalogItem> = {
  // Core 6-market Citadel Wire default desk
  BTC: {
    key: 'BTC',
    title: 'Bitcoin',
    shortLabel: 'BTC',
    category: 'Core',
    accentColor: '#f59e0b',
    activeAccent: 'bg-amber-500/20 text-amber-400',
    sourceLabel: 'hyperliquid.xyz',
    sourceUrl: 'https://app.hyperliquid.xyz/trade/BTC',
    market: MARKETS.BTC,
  },
  XAUT: {
    key: 'XAUT',
    title: 'Gold',
    shortLabel: 'GOLD',
    category: 'Core',
    accentColor: '#eab308',
    activeAccent: 'bg-yellow-500/20 text-yellow-500',
    sourceLabel: 'hyperliquid.xyz',
    sourceUrl: 'https://app.hyperliquid.xyz/trade/xyz:GOLD',
    market: MARKETS.XAUT,
  },
  BRENTOIL: {
    key: 'BRENTOIL',
    title: 'Brent Oil',
    shortLabel: 'OIL',
    category: 'Core',
    accentColor: '#fb923c',
    activeAccent: 'bg-orange-500/20 text-orange-400',
    sourceLabel: 'hyperliquid.xyz',
    sourceUrl: 'https://app.hyperliquid.xyz/trade/xyz:BRENTOIL',
    market: MARKETS.BRENTOIL,
  },
  SP500: {
    key: 'SP500',
    title: 'S&P 500',
    shortLabel: 'SPX',
    category: 'Core',
    accentColor: '#38bdf8',
    activeAccent: 'bg-sky-500/20 text-sky-400',
    sourceLabel: 'hyperliquid.xyz',
    sourceUrl: 'https://app.hyperliquid.xyz/trade/xyz:SP500',
    market: MARKETS.SP500,
  },
  US10Y: {
    key: 'US10Y',
    title: 'US 10Y Treasury',
    shortLabel: '10Y',
    category: 'Core',
    accentColor: '#a78bfa',
    activeAccent: 'bg-violet-500/20 text-violet-300',
    sourceLabel: 'hyperliquid.xyz',
    sourceUrl: 'https://app.hyperliquid.xyz/trade/para:10Y',
    unitLabel: 'Yield',
    isYield: true,
    market: MARKETS.US10Y,
  },
  HASHRATE: {
    key: 'HASHRATE',
    title: 'Hashrate',
    shortLabel: 'HASH',
    category: 'Core',
    accentColor: '#34d399',
    activeAccent: 'bg-emerald-500/20 text-emerald-300',
    sourceLabel: 'mempool.space',
    sourceUrl: 'https://mempool.space/mining',
    unitLabel: 'EH/s',
    isHashrate: true,
  },
  // Indices, Rates & FX
  NDX: {
    key: 'NDX',
    title: 'Nasdaq 100',
    shortLabel: 'NDX',
    category: 'Indices & Rates',
    accentColor: '#22d3ee',
    activeAccent: 'bg-cyan-500/20 text-cyan-300',
    sourceLabel: 'hyperliquid.xyz',
    sourceUrl: 'https://app.hyperliquid.xyz/trade/xyz:XYZ100',
    market: { coin: 'xyz:XYZ100', dex: 'xyz', yahooSymbol: '^NDX' },
  },
  US2Y: {
    key: 'US2Y',
    title: 'US 2Y Treasury',
    shortLabel: '2Y',
    category: 'Indices & Rates',
    accentColor: '#c084fc',
    activeAccent: 'bg-purple-500/20 text-purple-300',
    sourceLabel: 'hyperliquid.xyz',
    sourceUrl: 'https://app.hyperliquid.xyz/trade/para:2Y',
    unitLabel: 'Yield',
    isYield: true,
    market: { coin: 'para:2Y', dex: 'para', yahooSymbol: '^IRX' },
  },
  US30Y: {
    key: 'US30Y',
    title: 'US 30Y Treasury',
    shortLabel: '30Y',
    category: 'Indices & Rates',
    accentColor: '#818cf8',
    activeAccent: 'bg-indigo-500/20 text-indigo-300',
    sourceLabel: 'hyperliquid.xyz',
    sourceUrl: 'https://app.hyperliquid.xyz/trade/para:30Y',
    unitLabel: 'Yield',
    isYield: true,
    market: { coin: 'para:30Y', dex: 'para', yahooSymbol: '^TYX' },
  },
  EUR: {
    key: 'EUR',
    title: 'EUR / USD',
    shortLabel: 'EUR',
    category: 'Indices & Rates',
    accentColor: '#60a5fa',
    activeAccent: 'bg-blue-500/20 text-blue-300',
    sourceLabel: 'hyperliquid.xyz',
    sourceUrl: 'https://app.hyperliquid.xyz/trade/xyz:EUR',
    market: { coin: 'xyz:EUR', dex: 'xyz', yahooSymbol: 'EURUSD=X' },
  },
  JPY: {
    key: 'JPY',
    title: 'USD / JPY',
    shortLabel: 'JPY',
    category: 'Indices & Rates',
    accentColor: '#f472b6',
    activeAccent: 'bg-pink-500/20 text-pink-300',
    sourceLabel: 'hyperliquid.xyz',
    sourceUrl: 'https://app.hyperliquid.xyz/trade/xyz:JPY',
    unitLabel: 'JPY',
    market: { coin: 'xyz:JPY', dex: 'xyz', yahooSymbol: 'JPY=X' },
  },
  // Commodities
  SILVER: {
    key: 'SILVER',
    title: 'Silver',
    shortLabel: 'Ag',
    category: 'Commodities',
    accentColor: '#cbd5e1',
    activeAccent: 'bg-slate-400/20 text-slate-200',
    sourceLabel: 'hyperliquid.xyz',
    sourceUrl: 'https://app.hyperliquid.xyz/trade/xyz:SILVER',
    market: { coin: 'xyz:SILVER', dex: 'xyz', yahooSymbol: 'SI=F' },
  },
  WTI: {
    key: 'WTI',
    title: 'WTI Crude',
    shortLabel: 'WTI',
    category: 'Commodities',
    accentColor: '#f97316',
    activeAccent: 'bg-orange-500/20 text-orange-300',
    sourceLabel: 'hyperliquid.xyz',
    sourceUrl: 'https://app.hyperliquid.xyz/trade/xyz:CL',
    market: { coin: 'xyz:CL', dex: 'xyz', yahooSymbol: 'CL=F' },
  },
  COPPER: {
    key: 'COPPER',
    title: 'Copper',
    shortLabel: 'Cu',
    category: 'Commodities',
    accentColor: '#fb7185',
    activeAccent: 'bg-rose-500/20 text-rose-300',
    sourceLabel: 'hyperliquid.xyz',
    sourceUrl: 'https://app.hyperliquid.xyz/trade/xyz:COPPER',
    market: { coin: 'xyz:COPPER', dex: 'xyz', yahooSymbol: 'HG=F' },
  },
  NATGAS: {
    key: 'NATGAS',
    title: 'Natural Gas',
    shortLabel: 'NG',
    category: 'Commodities',
    accentColor: '#38bdf8',
    activeAccent: 'bg-sky-500/20 text-sky-300',
    sourceLabel: 'hyperliquid.xyz',
    sourceUrl: 'https://app.hyperliquid.xyz/trade/xyz:NATGAS',
    market: { coin: 'xyz:NATGAS', dex: 'xyz', yahooSymbol: 'NG=F' },
  },
  URANIUM: {
    key: 'URANIUM',
    title: 'Uranium',
    shortLabel: 'U3O8',
    category: 'Commodities',
    accentColor: '#a3e635',
    activeAccent: 'bg-lime-500/20 text-lime-300',
    sourceLabel: 'hyperliquid.xyz',
    sourceUrl: 'https://app.hyperliquid.xyz/trade/xyz:URANIUM',
    market: { coin: 'xyz:URANIUM', dex: 'xyz', yahooSymbol: 'URA' },
  },
  PLATINUM: {
    key: 'PLATINUM',
    title: 'Platinum',
    shortLabel: 'Pt',
    category: 'Commodities',
    accentColor: '#e2e8f0',
    activeAccent: 'bg-slate-400/20 text-slate-200',
    sourceLabel: 'hyperliquid.xyz',
    sourceUrl: 'https://app.hyperliquid.xyz/trade/xyz:PLATINUM',
    market: { coin: 'xyz:PLATINUM', dex: 'xyz', yahooSymbol: 'PL=F' },
  },
  PALLADIUM: {
    key: 'PALLADIUM',
    title: 'Palladium',
    shortLabel: 'Pd',
    category: 'Commodities',
    accentColor: '#94a3b8',
    activeAccent: 'bg-slate-400/20 text-slate-300',
    sourceLabel: 'hyperliquid.xyz',
    sourceUrl: 'https://app.hyperliquid.xyz/trade/xyz:PALLADIUM',
    market: { coin: 'xyz:PALLADIUM', dex: 'xyz', yahooSymbol: 'PA=F' },
  },
  ALUMINIUM: {
    key: 'ALUMINIUM',
    title: 'Aluminium',
    shortLabel: 'Al',
    category: 'Commodities',
    accentColor: '#cbd5e1',
    activeAccent: 'bg-slate-400/20 text-slate-200',
    sourceLabel: 'hyperliquid.xyz',
    sourceUrl: 'https://app.hyperliquid.xyz/trade/xyz:ALUMINIUM',
    market: { coin: 'xyz:ALUMINIUM', dex: 'xyz', yahooSymbol: 'ALI=F' },
  },
  // Macro Equities & Pre-IPO
  NVDA: {
    key: 'NVDA',
    title: 'Nvidia',
    shortLabel: 'NVDA',
    category: 'Equities',
    accentColor: '#4ade80',
    activeAccent: 'bg-green-500/20 text-green-300',
    sourceLabel: 'hyperliquid.xyz',
    sourceUrl: 'https://app.hyperliquid.xyz/trade/xyz:NVDA',
    market: { coin: 'xyz:NVDA', dex: 'xyz', yahooSymbol: 'NVDA' },
  },
  TSLA: {
    key: 'TSLA',
    title: 'Tesla',
    shortLabel: 'TSLA',
    category: 'Equities',
    accentColor: '#f87171',
    activeAccent: 'bg-red-500/20 text-red-300',
    sourceLabel: 'hyperliquid.xyz',
    sourceUrl: 'https://app.hyperliquid.xyz/trade/xyz:TSLA',
    market: { coin: 'xyz:TSLA', dex: 'xyz', yahooSymbol: 'TSLA' },
  },
  AAPL: {
    key: 'AAPL',
    title: 'Apple',
    shortLabel: 'AAPL',
    category: 'Equities',
    accentColor: '#e2e8f0',
    activeAccent: 'bg-slate-400/20 text-slate-200',
    sourceLabel: 'hyperliquid.xyz',
    sourceUrl: 'https://app.hyperliquid.xyz/trade/xyz:AAPL',
    market: { coin: 'xyz:AAPL', dex: 'xyz', yahooSymbol: 'AAPL' },
  },
  MSFT: {
    key: 'MSFT',
    title: 'Microsoft',
    shortLabel: 'MSFT',
    category: 'Equities',
    accentColor: '#38bdf8',
    activeAccent: 'bg-sky-500/20 text-sky-300',
    sourceLabel: 'hyperliquid.xyz',
    sourceUrl: 'https://app.hyperliquid.xyz/trade/xyz:MSFT',
    market: { coin: 'xyz:MSFT', dex: 'xyz', yahooSymbol: 'MSFT' },
  },
  GOOGL: {
    key: 'GOOGL',
    title: 'Alphabet',
    shortLabel: 'GOOGL',
    category: 'Equities',
    accentColor: '#60a5fa',
    activeAccent: 'bg-blue-500/20 text-blue-300',
    sourceLabel: 'hyperliquid.xyz',
    sourceUrl: 'https://app.hyperliquid.xyz/trade/xyz:GOOGL',
    market: { coin: 'xyz:GOOGL', dex: 'xyz', yahooSymbol: 'GOOGL' },
  },
  AMZN: {
    key: 'AMZN',
    title: 'Amazon',
    shortLabel: 'AMZN',
    category: 'Equities',
    accentColor: '#fbbf24',
    activeAccent: 'bg-amber-500/20 text-amber-300',
    sourceLabel: 'hyperliquid.xyz',
    sourceUrl: 'https://app.hyperliquid.xyz/trade/xyz:AMZN',
    market: { coin: 'xyz:AMZN', dex: 'xyz', yahooSymbol: 'AMZN' },
  },
  META: {
    key: 'META',
    title: 'Meta',
    shortLabel: 'META',
    category: 'Equities',
    accentColor: '#38bdf8',
    activeAccent: 'bg-sky-500/20 text-sky-300',
    sourceLabel: 'hyperliquid.xyz',
    sourceUrl: 'https://app.hyperliquid.xyz/trade/xyz:META',
    market: { coin: 'xyz:META', dex: 'xyz', yahooSymbol: 'META' },
  },
  AMD: {
    key: 'AMD',
    title: 'AMD',
    shortLabel: 'AMD',
    category: 'Equities',
    accentColor: '#f87171',
    activeAccent: 'bg-red-500/20 text-red-300',
    sourceLabel: 'hyperliquid.xyz',
    sourceUrl: 'https://app.hyperliquid.xyz/trade/xyz:AMD',
    market: { coin: 'xyz:AMD', dex: 'xyz', yahooSymbol: 'AMD' },
  },
  INTC: {
    key: 'INTC',
    title: 'Intel',
    shortLabel: 'INTC',
    category: 'Equities',
    accentColor: '#60a5fa',
    activeAccent: 'bg-blue-500/20 text-blue-300',
    sourceLabel: 'hyperliquid.xyz',
    sourceUrl: 'https://app.hyperliquid.xyz/trade/xyz:INTC',
    market: { coin: 'xyz:INTC', dex: 'xyz', yahooSymbol: 'INTC' },
  },
  MU: {
    key: 'MU',
    title: 'Micron',
    shortLabel: 'MU',
    category: 'Equities',
    accentColor: '#22d3ee',
    activeAccent: 'bg-cyan-500/20 text-cyan-300',
    sourceLabel: 'hyperliquid.xyz',
    sourceUrl: 'https://app.hyperliquid.xyz/trade/xyz:MU',
    market: { coin: 'xyz:MU', dex: 'xyz', yahooSymbol: 'MU' },
  },
  ORCL: {
    key: 'ORCL',
    title: 'Oracle',
    shortLabel: 'ORCL',
    category: 'Equities',
    accentColor: '#fb7185',
    activeAccent: 'bg-rose-500/20 text-rose-300',
    sourceLabel: 'hyperliquid.xyz',
    sourceUrl: 'https://app.hyperliquid.xyz/trade/xyz:ORCL',
    market: { coin: 'xyz:ORCL', dex: 'xyz', yahooSymbol: 'ORCL' },
  },
  MSTR: {
    key: 'MSTR',
    title: 'Strategy',
    shortLabel: 'MSTR',
    category: 'Equities',
    accentColor: '#fb923c',
    activeAccent: 'bg-orange-500/20 text-orange-300',
    sourceLabel: 'hyperliquid.xyz',
    sourceUrl: 'https://app.hyperliquid.xyz/trade/xyz:MSTR',
    market: { coin: 'xyz:MSTR', dex: 'xyz', yahooSymbol: 'MSTR' },
  },
  COIN: {
    key: 'COIN',
    title: 'Coinbase',
    shortLabel: 'COIN',
    category: 'Equities',
    accentColor: '#60a5fa',
    activeAccent: 'bg-blue-500/20 text-blue-300',
    sourceLabel: 'hyperliquid.xyz',
    sourceUrl: 'https://app.hyperliquid.xyz/trade/xyz:COIN',
    market: { coin: 'xyz:COIN', dex: 'xyz', yahooSymbol: 'COIN' },
  },
  HOOD: {
    key: 'HOOD',
    title: 'Robinhood',
    shortLabel: 'HOOD',
    category: 'Equities',
    accentColor: '#4ade80',
    activeAccent: 'bg-green-500/20 text-green-300',
    sourceLabel: 'hyperliquid.xyz',
    sourceUrl: 'https://app.hyperliquid.xyz/trade/xyz:HOOD',
    market: { coin: 'xyz:HOOD', dex: 'xyz', yahooSymbol: 'HOOD' },
  },
  PLTR: {
    key: 'PLTR',
    title: 'Palantir',
    shortLabel: 'PLTR',
    category: 'Equities',
    accentColor: '#a78bfa',
    activeAccent: 'bg-violet-500/20 text-violet-300',
    sourceLabel: 'hyperliquid.xyz',
    sourceUrl: 'https://app.hyperliquid.xyz/trade/xyz:PLTR',
    market: { coin: 'xyz:PLTR', dex: 'xyz', yahooSymbol: 'PLTR' },
  },
  TSM: {
    key: 'TSM',
    title: 'TSMC',
    shortLabel: 'TSM',
    category: 'Equities',
    accentColor: '#2dd4bf',
    activeAccent: 'bg-teal-500/20 text-teal-300',
    sourceLabel: 'hyperliquid.xyz',
    sourceUrl: 'https://app.hyperliquid.xyz/trade/xyz:TSM',
    market: { coin: 'xyz:TSM', dex: 'xyz', yahooSymbol: 'TSM' },
  },
  CRWV: {
    key: 'CRWV',
    title: 'CoreWeave',
    shortLabel: 'CRWV',
    category: 'Equities',
    accentColor: '#818cf8',
    activeAccent: 'bg-indigo-500/20 text-indigo-300',
    sourceLabel: 'hyperliquid.xyz',
    sourceUrl: 'https://app.hyperliquid.xyz/trade/xyz:CRWV',
    market: { coin: 'xyz:CRWV', dex: 'xyz', yahooSymbol: 'CRWV' },
  },
  CRCL: {
    key: 'CRCL',
    title: 'Circle',
    shortLabel: 'CRCL',
    category: 'Equities',
    accentColor: '#34d399',
    activeAccent: 'bg-emerald-500/20 text-emerald-300',
    sourceLabel: 'hyperliquid.xyz',
    sourceUrl: 'https://app.hyperliquid.xyz/trade/xyz:CRCL',
    market: { coin: 'xyz:CRCL', dex: 'xyz', yahooSymbol: 'CRCL' },
  },
  NBIS: {
    key: 'NBIS',
    title: 'Nebius',
    shortLabel: 'NBIS',
    category: 'Equities',
    accentColor: '#c084fc',
    activeAccent: 'bg-purple-500/20 text-purple-300',
    sourceLabel: 'hyperliquid.xyz',
    sourceUrl: 'https://app.hyperliquid.xyz/trade/xyz:NBIS',
    market: { coin: 'xyz:NBIS', dex: 'xyz', yahooSymbol: 'NBIS' },
  },
  ANT: {
    key: 'ANT',
    title: 'Anthropic',
    shortLabel: 'ANT',
    category: 'Equities',
    accentColor: '#f59e0b',
    activeAccent: 'bg-amber-500/20 text-amber-300',
    sourceLabel: 'hyperliquid.xyz',
    sourceUrl: 'https://app.hyperliquid.xyz/trade/xyz:ANT',
    market: { coin: 'xyz:ANT', dex: 'xyz' },
  },
  SPCX: {
    key: 'SPCX',
    title: 'SpaceX',
    shortLabel: 'SPCX',
    category: 'Equities',
    accentColor: '#e2e8f0',
    activeAccent: 'bg-slate-400/20 text-slate-200',
    sourceLabel: 'hyperliquid.xyz',
    sourceUrl: 'https://app.hyperliquid.xyz/trade/xyz:SPCX',
    market: { coin: 'xyz:SPCX', dex: 'xyz' },
  },
  SOXL: {
    key: 'SOXL',
    title: 'Semis 3× (SOXL)',
    shortLabel: 'SOXL',
    category: 'Equities',
    accentColor: '#22d3ee',
    activeAccent: 'bg-cyan-500/20 text-cyan-300',
    sourceLabel: 'hyperliquid.xyz',
    sourceUrl: 'https://app.hyperliquid.xyz/trade/xyz:SOXL',
    market: { coin: 'xyz:SOXL', dex: 'xyz', yahooSymbol: 'SOXL' },
  },
  // Crypto
  HYPE: {
    key: 'HYPE',
    title: 'Hyperliquid',
    shortLabel: 'HYPE',
    category: 'Crypto',
    accentColor: '#34d399',
    activeAccent: 'bg-emerald-500/20 text-emerald-300',
    sourceLabel: 'hyperliquid.xyz',
    sourceUrl: 'https://app.hyperliquid.xyz/trade/HYPE',
    market: { coin: 'HYPE', yahooSymbol: 'HYPE32196-USD' },
  },
  ZEC: {
    key: 'ZEC',
    title: 'Zcash',
    shortLabel: 'ZEC',
    category: 'Crypto',
    accentColor: '#facc15',
    activeAccent: 'bg-yellow-500/20 text-yellow-300',
    sourceLabel: 'hyperliquid.xyz',
    sourceUrl: 'https://app.hyperliquid.xyz/trade/ZEC',
    market: { coin: 'ZEC', yahooSymbol: 'ZEC-USD' },
  },
  XMR: {
    key: 'XMR',
    title: 'Monero',
    shortLabel: 'XMR',
    category: 'Crypto',
    accentColor: '#f97316',
    activeAccent: 'bg-orange-500/20 text-orange-400',
    sourceLabel: 'hyperliquid.xyz',
    sourceUrl: 'https://app.hyperliquid.xyz/trade/XMR',
    market: { coin: 'XMR', yahooSymbol: 'XMR-USD' },
  },
  ETH: {
    key: 'ETH',
    title: 'Ethereum',
    shortLabel: 'ETH',
    category: 'Crypto',
    accentColor: '#818cf8',
    activeAccent: 'bg-indigo-500/20 text-indigo-300',
    sourceLabel: 'hyperliquid.xyz',
    sourceUrl: 'https://app.hyperliquid.xyz/trade/ETH',
    market: { coin: 'ETH', yahooSymbol: 'ETH-USD' },
  },
  SOL: {
    key: 'SOL',
    title: 'Solana',
    shortLabel: 'SOL',
    category: 'Crypto',
    accentColor: '#c084fc',
    activeAccent: 'bg-purple-500/20 text-purple-300',
    sourceLabel: 'hyperliquid.xyz',
    sourceUrl: 'https://app.hyperliquid.xyz/trade/SOL',
    market: { coin: 'SOL', yahooSymbol: 'SOL-USD' },
  },
  XRP: {
    key: 'XRP',
    title: 'XRP',
    shortLabel: 'XRP',
    category: 'Crypto',
    accentColor: '#38bdf8',
    activeAccent: 'bg-sky-500/20 text-sky-300',
    sourceLabel: 'hyperliquid.xyz',
    sourceUrl: 'https://app.hyperliquid.xyz/trade/XRP',
    market: { coin: 'XRP', yahooSymbol: 'XRP-USD' },
  },
  NEAR: {
    key: 'NEAR',
    title: 'NEAR',
    shortLabel: 'NEAR',
    category: 'Crypto',
    accentColor: '#2dd4bf',
    activeAccent: 'bg-teal-500/20 text-teal-300',
    sourceLabel: 'hyperliquid.xyz',
    sourceUrl: 'https://app.hyperliquid.xyz/trade/NEAR',
    market: { coin: 'NEAR', yahooSymbol: 'NEAR-USD' },
  },
  DOGE: {
    key: 'DOGE',
    title: 'Dogecoin',
    shortLabel: 'DOGE',
    category: 'Crypto',
    accentColor: '#fbbf24',
    activeAccent: 'bg-amber-500/20 text-amber-300',
    sourceLabel: 'hyperliquid.xyz',
    sourceUrl: 'https://app.hyperliquid.xyz/trade/DOGE',
    market: { coin: 'DOGE', yahooSymbol: 'DOGE-USD' },
  },
  BNB: {
    key: 'BNB',
    title: 'BNB',
    shortLabel: 'BNB',
    category: 'Crypto',
    accentColor: '#eab308',
    activeAccent: 'bg-yellow-500/20 text-yellow-400',
    sourceLabel: 'hyperliquid.xyz',
    sourceUrl: 'https://app.hyperliquid.xyz/trade/BNB',
    market: { coin: 'BNB', yahooSymbol: 'BNB-USD' },
  },
  AAVE: {
    key: 'AAVE',
    title: 'Aave',
    shortLabel: 'AAVE',
    category: 'Crypto',
    accentColor: '#a78bfa',
    activeAccent: 'bg-violet-500/20 text-violet-300',
    sourceLabel: 'hyperliquid.xyz',
    sourceUrl: 'https://app.hyperliquid.xyz/trade/AAVE',
    market: { coin: 'AAVE', yahooSymbol: 'AAVE-USD' },
  },
  LTC: {
    key: 'LTC',
    title: 'Litecoin',
    shortLabel: 'LTC',
    category: 'Crypto',
    accentColor: '#94a3b8',
    activeAccent: 'bg-slate-400/20 text-slate-200',
    sourceLabel: 'hyperliquid.xyz',
    sourceUrl: 'https://app.hyperliquid.xyz/trade/LTC',
    market: { coin: 'LTC', yahooSymbol: 'LTC-USD' },
  },
  BCH: {
    key: 'BCH',
    title: 'Bitcoin Cash',
    shortLabel: 'BCH',
    category: 'Crypto',
    accentColor: '#4ade80',
    activeAccent: 'bg-green-500/20 text-green-300',
    sourceLabel: 'hyperliquid.xyz',
    sourceUrl: 'https://app.hyperliquid.xyz/trade/BCH',
    market: { coin: 'BCH', yahooSymbol: 'BCH-USD' },
  },
  BTCD: {
    key: 'BTCD',
    title: 'BTC Dominance',
    shortLabel: 'BTC.D',
    category: 'Crypto',
    accentColor: '#fbbf24',
    activeAccent: 'bg-amber-500/20 text-amber-300',
    sourceLabel: 'hyperliquid.xyz',
    sourceUrl: 'https://app.hyperliquid.xyz/trade/para:BTCD',
    unitLabel: 'Dom',
    isYield: true,
    market: { coin: 'para:BTCD', dex: 'para' },
  },
};

export const MARKET_CATALOG_LIST: MarketCatalogItem[] = Object.values(MARKET_CATALOG);

const CURATED_COINS_SET = new Set(
  MARKET_CATALOG_LIST.map((item) => item.market?.coin).filter((c): c is string => Boolean(c)),
);

/** Resolve any curated key OR dynamic `hl:<coin>` Hyperliquid market key. */
export function resolveMarketCatalogItem(key: MarketCatalogKey): MarketCatalogItem | null {
  if (key in MARKET_CATALOG) {
    return MARKET_CATALOG[key as CuratedMarketKey];
  }
  if (key.startsWith('hl:')) {
    const coin = key.slice(3).trim();
    if (!coin) return null;
    const colonIdx = coin.indexOf(':');
    const dex = colonIdx > 0 ? coin.slice(0, colonIdx) : undefined;
    const symbol = colonIdx > 0 ? coin.slice(colonIdx + 1) : coin;
    return {
      key: `hl:${coin}`,
      title: symbol,
      shortLabel: symbol,
      category: dex === 'xyz' || dex === 'para' ? 'Equities' : 'Crypto',
      accentColor: '#38bdf8',
      activeAccent: 'bg-sky-500/20 text-sky-400',
      sourceLabel: 'hyperliquid.xyz',
      sourceUrl: `https://app.hyperliquid.xyz/trade/${coin}`,
      market: { coin, ...(dex ? { dex } : {}) },
    };
  }
  return null;
}

export interface LiveHyperliquidMarket {
  key: MarketCatalogKey;
  coin: string;
  symbol: string;
  dex?: string;
  markPx: number | null;
  volume24h: number;
}

interface HyperliquidPerpDexEntry {
  name?: string;
}

const FALLBACK_PERP_DEXES: Array<string | undefined> = [undefined, 'xyz', 'para'];

/**
 * Fetch all live Hyperliquid perp markets across main + ALL dynamically discovered
 * HIP-3 builder DEXes via `{ type: "perpDexs" }`, sorted by 24h volume (excluding
 * already-curated symbols so curated markets appear with rich metadata and every
 * current & future Hyperliquid market is searchable automatically).
 */
export function useAllHyperliquidMarkets(enabled: boolean) {
  return useQuery<LiveHyperliquidMarket[]>({
    queryKey: ['hyperliquid-all-markets'],
    enabled,
    queryFn: async () => {
      const dexSet = new Set<string>(['', 'xyz', 'para']);
      try {
        const perpDexs = await postHyperliquidInfo<Array<HyperliquidPerpDexEntry | null>>(
          { type: 'perpDexs' },
          6000,
        );
        if (Array.isArray(perpDexs)) {
          for (const entry of perpDexs) {
            if (entry === null) {
              dexSet.add('');
            } else if (entry && typeof entry.name === 'string' && entry.name.trim()) {
              dexSet.add(entry.name.trim());
            }
          }
        }
      } catch {
        // Fall back to core DEX list if perpDexs fails transiently
      }

      const dexList: Array<string | undefined> =
        dexSet.size > 0
          ? Array.from(dexSet).map((d) => (d ? d : undefined))
          : FALLBACK_PERP_DEXES;

      const sources: Array<{ dex?: string; data: HyperliquidMetaAndAssetCtxs | null }> = [];
      const batchSize = 4;
      for (let i = 0; i < dexList.length; i += batchSize) {
        const slice = dexList.slice(i, i + batchSize);
        const batchResults = await Promise.all(
          slice.map(async (dex) => {
            const body = dex ? { type: 'metaAndAssetCtxs', dex } : { type: 'metaAndAssetCtxs' };
            const data = await postHyperliquidInfo<HyperliquidMetaAndAssetCtxs>(body, 7000).catch(() => null);
            return { dex, data };
          }),
        );
        sources.push(...batchResults);
      }

      const seen = new Set<string>();
      const out: LiveHyperliquidMarket[] = [];

      for (const { dex, data } of sources) {
        if (!Array.isArray(data) || !Array.isArray(data[0]?.universe) || !Array.isArray(data[1])) continue;
        const [meta, contexts] = data;
        for (let i = 0; i < meta.universe.length; i++) {
          const item = meta.universe[i];
          const coin = item?.name;
          if (!coin || seen.has(coin) || CURATED_COINS_SET.has(coin)) continue;
          seen.add(coin);

          const ctx = contexts[i];
          const markPx = parseNumber(ctx?.midPx) ?? parseNumber(ctx?.markPx) ?? parseNumber(ctx?.oraclePx);
          const volume24h = parseNumber(ctx?.dayNtlVlm) ?? 0;
          if (markPx === null || markPx <= 0) continue;

          const colonIdx = coin.indexOf(':');
          const symbol = colonIdx > 0 ? coin.slice(colonIdx + 1) : coin;
          out.push({
            key: `hl:${coin}`,
            coin,
            symbol,
            dex,
            markPx,
            volume24h,
          });
        }
      }

      return out.sort((a, b) => b.volume24h - a.volume24h);
    },
    staleTime: 10 * 60 * 1000,
    gcTime: 30 * 60 * 1000,
    retry: 1,
    refetchOnMount: false,
  });
}

export type ChartSlotId = 'left0' | 'left1' | 'left2' | 'right0' | 'right1' | 'right2';
export type ChartSlotsConfig = Record<ChartSlotId, MarketCatalogKey>;

export const DEFAULT_CHART_SLOTS: ChartSlotsConfig = {
  left0: 'BTC',
  left1: 'SP500',
  left2: 'US10Y',
  right0: 'XAUT',
  right1: 'BRENTOIL',
  right2: 'HASHRATE',
};

const SLOTS_STORAGE_KEY = 'citadel-wire:chart-slots';
const slotListeners = new Set<() => void>();

function readStoredSlots(): ChartSlotsConfig {
  if (typeof window === 'undefined') return DEFAULT_CHART_SLOTS;
  try {
    const raw = localStorage.getItem(SLOTS_STORAGE_KEY);
    if (!raw) return DEFAULT_CHART_SLOTS;
    const parsed = JSON.parse(raw) as Partial<Record<ChartSlotId, string>>;
    const next: ChartSlotsConfig = { ...DEFAULT_CHART_SLOTS };
    for (const slotId of Object.keys(DEFAULT_CHART_SLOTS) as ChartSlotId[]) {
      const candidate = parsed?.[slotId];
      if (candidate && resolveMarketCatalogItem(candidate as MarketCatalogKey)) {
        next[slotId] = candidate as MarketCatalogKey;
      }
    }
    return next;
  } catch {
    return DEFAULT_CHART_SLOTS;
  }
}

let currentSlots: ChartSlotsConfig = readStoredSlots();

function subscribeChartSlots(listener: () => void): () => void {
  const onStorage = (event: StorageEvent) => {
    if (event.key === SLOTS_STORAGE_KEY) {
      currentSlots = readStoredSlots();
      listener();
    }
  };
  slotListeners.add(listener);
  window.addEventListener('storage', onStorage);
  return () => {
    slotListeners.delete(listener);
    window.removeEventListener('storage', onStorage);
  };
}

function getChartSlotsSnapshot(): ChartSlotsConfig {
  return currentSlots;
}

function getServerChartSlotsSnapshot(): ChartSlotsConfig {
  return DEFAULT_CHART_SLOTS;
}

export function useChartSlots() {
  const slots = useSyncExternalStore(
    subscribeChartSlots,
    getChartSlotsSnapshot,
    getServerChartSlotsSnapshot,
  );

  const setSlot = useCallback((slotId: ChartSlotId, marketKey: MarketCatalogKey) => {
    if (currentSlots[slotId] === marketKey) return;
    currentSlots = { ...currentSlots, [slotId]: marketKey };
    try {
      localStorage.setItem(SLOTS_STORAGE_KEY, JSON.stringify(currentSlots));
    } catch {
      // Ignore storage errors
    }
    slotListeners.forEach((fn) => fn());
  }, []);

  const resetSlots = useCallback(() => {
    currentSlots = { ...DEFAULT_CHART_SLOTS };
    try {
      localStorage.removeItem(SLOTS_STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }
    slotListeners.forEach((fn) => fn());
  }, []);

  return { slots, setSlot, resetSlots } as const;
}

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

      // Sharded daily archive path for all ~250+ swappable Hyperliquid markets on 6M/1Y/5Y:
      // load the tiny per-market shard (/archive/prices/<slug>.json) and top off only the last
      // 14 days from Hyperliquid so Yahoo Finance proxy fallback is never needed once indexed.
      if (!snapshotKey && days >= 180) {
        const shard = await fetchMarketPriceShard(market.coin);
        if (shard && shard.daily.length >= 2) {
          const endTime = Date.now();
          const recentHlCandles = await postHyperliquidInfo<HyperliquidCandle[]>({
            type: 'candleSnapshot',
            req: {
              coin: market.coin,
              interval: '1d',
              startTime: endTime - 14 * DAY_MS,
              endTime,
            },
          }).catch(() => [] as HyperliquidCandle[]);
          const recentHl = recentHlCandles
            .map((candle) => [candle.t, Number(candle.c)] as [number, number])
            .filter(([, close]) => Number.isFinite(close) && close > 0);
          const merged = stitchYahooWithHyperliquid(shard.daily, recentHl);
          const sliced = sliceDailyPoints(merged, days);
          const needsYahooFallback =
            days > 365 &&
            Boolean(market.yahooSymbol) &&
            !shard.yahooBackfilledAt &&
            merged.length < 365;
          if (sliced && sliced.length >= 2 && !needsYahooFallback) {
            return sliced;
          }
        }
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

function findShardCloseDaysAgo(daily: number[][], daysAgo: number, nowMs: number): number | null {
  const targetMs = nowMs - daysAgo * DAY_MS;
  const maxDiffMs = daysAgo >= 365 ? 7 * DAY_MS : 4 * DAY_MS;
  let best: number | null = null;
  let bestDiff = Infinity;
  for (const [ts, close] of daily) {
    const diff = Math.abs(ts - targetMs);
    if (diff < bestDiff && diff <= maxDiffMs) {
      bestDiff = diff;
      best = close;
    }
  }
  return best;
}

async function fetchStatsForMarket(market: HyperliquidMarketConfig, hasStatic5y: boolean): Promise<CoinStats> {
  const now = Date.now();
  const shard = !hasStatic5y && !getMarketSnapshotKey(market.coin)
    ? await fetchMarketPriceShard(market.coin)
    : null;
  const shardDaily = shard?.daily ?? null;
  const shardClose1y = shardDaily ? findShardCloseDaysAgo(shardDaily, 365, now) : null;
  const shardClose5y = shardDaily ? findShardCloseDaysAgo(shardDaily, 1825, now) : null;
  const shardHasFullLongHistory = Boolean(
    shard &&
      (shard.yahooBackfilledAt || (!market.yahooSymbol && shard.hlBackfilledAt)),
  );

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
    shardDaily
      ? Promise.resolve(findShardCloseDaysAgo(shardDaily, 30, now))
      : fetchHistoricalClose(market, now - (31 * DAY_MS), now - (27 * DAY_MS), '1d'),
    shardClose1y !== null || shardHasFullLongHistory
      ? Promise.resolve(shardClose1y)
      : fetchHistoricalClose(market, now - (366 * DAY_MS), now - (360 * DAY_MS), '1d'),
    !hasStatic5y && !shardHasFullLongHistory && market.yahooSymbol
      ? fetchYahooDaily5y(market.yahooSymbol)
      : Promise.resolve([]),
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
    shardClose1y ??
    (yahoo5y.length >= 2
      ? yahoo5y.find(([ts]) => ts >= now - 372 * DAY_MS)?.[1] ?? null
      : null);
  const close5yAgo =
    shardClose5y ??
    (yahoo5y.length >= 2 ? yahoo5y[0][1] : null);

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
