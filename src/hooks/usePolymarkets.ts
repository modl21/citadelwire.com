import { useQuery } from '@tanstack/react-query';

const CORS_PROXY = 'https://proxy.shakespeare.diy/?url=';

export interface ParsedMarket {
  id: string;
  eventSlug: string;
  question: string;
  /** Leading outcome name (e.g. "Yes", "Trump", "China") */
  leadName: string;
  /** Leading outcome probability 0–1 */
  leadPrice: number;
  /** Whether this is a simple Yes/No market vs multi-choice */
  isMultiChoice: boolean;
  /** Lifetime volume in USD across all markets in the event (open and closed) */
  volumeTotal: number;
  /** Aggregate 24h volume across all open markets in the event */
  volume24hr: number;
}

// Geopolitics keyword filter — applied to event title to ensure relevance
const GEO_KEYWORDS = [
  'war', 'ceasefire', 'peace', 'nato', 'sanction', 'tariff', 'trade',
  'invasion', 'annex', 'treaty', 'nuclear', 'missile', 'military',
  'ukraine', 'russia', 'china', 'taiwan', 'iran', 'israel', 'gaza',
  'palestine', 'korea', 'syria', 'iraq', 'afghanistan', 'india',
  'pakistan', 'eu ', 'european union', 'un ', 'united nations',
  'diplomat', 'geopolitic', 'conflict', 'border', 'territorial',
  'embargo', 'coup', 'regime', 'election', 'president', 'prime minister',
  'congress', 'senate', 'government', 'federal', 'policy', 'executive order',
  'trump', 'biden', 'zelensky', 'putin', 'xi jinping', 'modi',
  'summit', 'g7', 'g20', 'brics', 'opec', 'imf', 'world bank',
  'refugee', 'migration', 'asylum', 'deport', 'immigration',
  'recession', 'inflation', 'debt ceiling', 'default', 'treasury',
  'fed ', 'federal reserve', 'interest rate', 'gdp',
  'assassination', 'terror', 'attack', 'threat',
];

function isGeopolitics(title: string): boolean {
  const lower = title.toLowerCase();
  return GEO_KEYWORDS.some((kw) => lower.includes(kw));
}

/** Exclude sports and esports even when Polymarket returns them for a politics query. */
function isSportsOrEsports(event: Record<string, unknown>): boolean {
  const tags = Array.isArray(event.tags) ? event.tags : [];
  const categoryLabels = tags.flatMap((tag) => {
    if (!tag || typeof tag !== 'object') return [];
    const record = tag as Record<string, unknown>;
    return [record.label, record.name, record.slug]
      .filter((value): value is string => typeof value === 'string')
      .map((value) => value.trim().toLowerCase());
  });

  if (categoryLabels.some((label) => label === 'sports' || label === 'sport' || label === 'esports' || label === 'e-sports')) {
    return true;
  }

  if (event.gameId !== undefined || event.sportsMarketType !== undefined) return true;

  const markets = Array.isArray(event.markets) ? event.markets : [];
  return markets.some((market) => {
    if (!market || typeof market !== 'object') return false;
    const record = market as Record<string, unknown>;
    return record.gameId !== undefined || record.sportsMarketType !== undefined;
  });
}

/** Filter out events referencing past months/dates that are no longer relevant. */
function isStale(title: string): boolean {
  const now = new Date();
  const currentYear = now.getFullYear();
  const currentMonth = now.getMonth(); // 0-indexed

  const months = [
    'january', 'february', 'march', 'april', 'may', 'june',
    'july', 'august', 'september', 'october', 'november', 'december',
  ];

  const lower = title.toLowerCase();

  for (let i = 0; i < months.length; i++) {
    if (!lower.includes(months[i])) continue;

    // Check if a year is mentioned alongside the month
    const yearMatch = lower.match(new RegExp(`${months[i]}\\s*(\\d{4})`));
    if (yearMatch) {
      const year = parseInt(yearMatch[1], 10);
      if (year < currentYear || (year === currentYear && i < currentMonth)) return true;
    } else {
      // No year specified — assume current year, so past months are stale
      if (i < currentMonth) return true;
    }
  }

  // Also catch short forms like "in Mar", "by Feb"
  const shortMonths = [
    'jan', 'feb', 'mar', 'apr', 'may', 'jun',
    'jul', 'aug', 'sep', 'oct', 'nov', 'dec',
  ];
  for (let i = 0; i < shortMonths.length; i++) {
    // Match short month as a whole word (not as part of another word like "march")
    const regex = new RegExp(`\\b${shortMonths[i]}\\b`);
    if (!regex.test(lower)) continue;
    // Skip if the full month name was already checked above
    if (lower.includes(months[i])) continue;
    if (i < currentMonth) return true;
  }

  return false;
}

function parseOutcome(raw: unknown): string[] {
  if (Array.isArray(raw)) return raw.map((v) => String(v));
  if (typeof raw !== 'string') return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.map((v) => String(v)) : [];
  } catch {
    return [];
  }
}

function parsePrices(raw: unknown): number[] {
  const arr: unknown = Array.isArray(raw) ? raw : (() => {
    if (typeof raw !== 'string') return [];
    try { return JSON.parse(raw); } catch { return []; }
  })();

  if (!Array.isArray(arr)) return [];
  return arr.map((v) => typeof v === 'number' ? v : parseFloat(String(v)) || 0);
}

function parseVolume(v: unknown): number {
  if (typeof v === 'number') return v;
  if (typeof v === 'string') return parseFloat(v) || 0;
  return 0;
}

function parseDateMs(value: unknown): number | null {
  if (typeof value !== 'string' || !value.trim()) return null;
  const time = Date.parse(value);
  return Number.isFinite(time) ? time : null;
}

function hasEnded(value: unknown, graceMs = 24 * 60 * 60 * 1000): boolean {
  const endTime = parseDateMs(value);
  return endTime !== null && Date.now() > endTime + graceMs;
}

function isTrue(value: unknown): boolean {
  return value === true || value === 'true';
}

function hasGroupItemTitle(market: Record<string, unknown>): boolean {
  return typeof market.groupItemTitle === 'string' && market.groupItemTitle.trim().length > 0;
}

/**
 * Extract the option label from a multi-choice market's question.
 * Polymarket multi-choice markets have questions like "Will X win the election?"
 * or sometimes the groupItemTitle is just the option name.
 */
function extractOptionName(market: Record<string, unknown>): string {
  // groupItemTitle is the cleanest source for multi-choice option names
  if (typeof market.groupItemTitle === 'string' && market.groupItemTitle.trim()) {
    return market.groupItemTitle.trim();
  }
  // Fall back to the market question, stripped of common prefixes
  const q = typeof market.question === 'string' ? market.question.trim() : '';
  return q
    .replace(/^Will\s+/i, '')
    .replace(/\s+win.*$/i, '')
    .replace(/\?$/, '')
    .trim() || 'Yes';
}

async function fetchFromGammaAPI(useProxy: boolean): Promise<ParsedMarket[]> {
  const url = new URL('https://gamma-api.polymarket.com/events');
  url.searchParams.set('limit', '30');
  url.searchParams.set('active', 'true');
  url.searchParams.set('closed', 'false');
  url.searchParams.set('order', 'volume24hr');
  url.searchParams.set('ascending', 'false');
  url.searchParams.set('tag', 'Politics');

  const fetchUrl = useProxy
    ? `${CORS_PROXY}${encodeURIComponent(url.toString())}`
    : url.toString();

  const res = await fetch(fetchUrl, {
    headers: { 'Accept': 'application/json' },
    signal: AbortSignal.timeout(10000),
  });

  if (!res.ok) throw new Error(`Polymarket API error: ${res.status}`);

  const events = await res.json();
  if (!Array.isArray(events)) throw new Error('Unexpected API response format');

  const parsed: ParsedMarket[] = [];

  for (const event of events) {
    if (!event.markets || !Array.isArray(event.markets) || event.markets.length === 0) continue;

    const title: string = event.title || '';

    // Filter to geopolitics-relevant events, skip sports, esports, stale, or
    // already-ended events. Polymarket can return unrelated tagged events even
    // when the API request is scoped to politics, so category metadata is checked
    // before applying the title-based relevance filter.
    if (isSportsOrEsports(event)) continue;
    if (!isGeopolitics(title)) continue;
    if (isStale(title)) continue;
    if (hasEnded(event.endDate)) continue;

    const openMarkets = event.markets.filter(
      (m: Record<string, unknown>) => isTrue(m.active) && !isTrue(m.closed) && !hasEnded(m.endDate),
    );
    if (openMarkets.length === 0) continue;

    const activeMarkets = openMarkets.filter((m: Record<string, unknown>) => {
      const prices = parsePrices(m.outcomePrices);
      const maxPrice = prices.length > 0 ? Math.max(...prices) : 0;
      return Math.round(maxPrice * 100) < 100;
    });
    if (activeMarkets.length === 0) continue;

    const isMultiChoice = activeMarkets.some(hasGroupItemTitle);

    // Aggregate 24h volume across all open markets in the event
    let totalVolume = 0;
    for (const m of openMarkets) {
      totalVolume += parseVolume(m.volume24hr);
    }

    if (totalVolume < 1000) continue;

    // Lifetime volume: prefer the event-level field Polymarket's own pages use,
    // falling back to summing every market (open and closed) in the event.
    const eventVolume = parseVolume(event.volume);
    const lifetimeVolume = eventVolume > 0
      ? eventVolume
      : event.markets.reduce(
        (sum: number, m: Record<string, unknown>) => sum + parseVolume(m.volume),
        0,
      );

    let leadName = '';
    let leadPrice = 0;

    if (isMultiChoice) {
      // Grouped date/candidate/category markets are represented as several Yes/No
      // markets under one event. Polymarket displays the most likely outcome as
      // the group item with the highest Yes price, not the higher side within
      // each binary market. This prevents showing "No 91%" for a date bucket
      // where the actual grouped frontrunner is "June 30 9%".
      for (const m of activeMarkets) {
        const names = parseOutcome(m.outcomes);
        const prices = parsePrices(m.outcomePrices);
        const yesIdx = names.indexOf('Yes');
        const yesPrice = yesIdx >= 0 ? prices[yesIdx] : (prices[0] ?? 0);

        if (yesPrice > leadPrice) {
          leadPrice = yesPrice;
          leadName = extractOptionName(m);
        }
      }
    } else {
      // Single binary market: show whichever side is actually more likely.
      const market = activeMarkets[0];
      const names = parseOutcome(market.outcomes);
      const prices = parsePrices(market.outcomePrices);
      for (let i = 0; i < names.length; i++) {
        const price = prices[i] ?? 0;
        if (price > leadPrice) {
          leadPrice = price;
          leadName = names[i] || 'Yes';
        }
      }
    }

    // Skip resolved/settled markets showing 100% (or rounding to it)
    if (Math.round(leadPrice * 100) >= 100) continue;

    // Skip markets where we couldn't determine a leading outcome
    if (!leadName || leadPrice <= 0) continue;

    parsed.push({
      id: event.id ?? activeMarkets[0].id ?? String(parsed.length),
      eventSlug: event.slug ?? event.id ?? '',
      question: title || activeMarkets[0].question || 'Untitled Market',
      leadName,
      leadPrice,
      isMultiChoice,
      volumeTotal: lifetimeVolume,
      volume24hr: totalVolume,
    });
  }

  // Sort by volume descending
  parsed.sort((a, b) => b.volume24hr - a.volume24hr);

  return parsed;
}

const STATIC_POLYMARKET_MAX_AGE_MS = 45 * 60 * 1000;

async function fetchStaticPolymarkets(): Promise<ParsedMarket[] | null> {
  try {
    const res = await fetch('/polymarkets.json', { signal: AbortSignal.timeout(3000) });
    if (!res.ok) return null;
    const data: unknown = await res.json();
    if (!data || typeof data !== 'object') return null;
    const payload = data as { updatedAt?: number; markets?: unknown };
    if (
      typeof payload.updatedAt === 'number' &&
      Date.now() - payload.updatedAt <= STATIC_POLYMARKET_MAX_AGE_MS &&
      Array.isArray(payload.markets) &&
      payload.markets.length > 0
    ) {
      return payload.markets as ParsedMarket[];
    }
    return null;
  } catch {
    return null;
  }
}

async function fetchPolymarkets(): Promise<ParsedMarket[]> {
  // Prefer the build-time CDN snapshot (/polymarkets.json) for instant zero-CORS load
  const staticMarkets = await fetchStaticPolymarkets();
  if (staticMarkets && staticMarkets.length > 0) {
    return staticMarkets;
  }

  // Try direct fetch first (gamma API may allow CORS)
  try {
    const result = await fetchFromGammaAPI(false);
    if (result.length > 0) return result;
  } catch {
    // Direct fetch failed, try via proxy
  }

  // Fallback: via CORS proxy
  return await fetchFromGammaAPI(true);
}

export function usePolymarkets(enabled = true) {
  return useQuery<ParsedMarket[]>({
    queryKey: ['polymarkets'],
    enabled,
    queryFn: fetchPolymarkets,
    staleTime: 5 * 60 * 1000,
    gcTime: 60 * 60 * 1000,
    refetchInterval: enabled ? 5 * 60 * 1000 : false,
    retry: 1,
    refetchOnMount: false,
  });
}
