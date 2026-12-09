import { existsSync, readFileSync, writeFileSync } from 'fs';
import { resolve } from 'path';

const MAX_EPISODE_AGE_MS = 3 * 24 * 60 * 60 * 1000;

const PODCAST_SHOWS = [
  { id: 'dispatch', feedUrl: 'https://serve.podhome.fm/rss/c90e609a-df1e-596a-bd5e-57bcc8aad6cc' },
  {
    id: 'rhr',
    feedUrl: 'https://feeds.fountain.fm/0EAzqUaM4qqanDr1qNuK',
    titleTransform: (title) => title.replace(/RABBIT HOLE RECAP/gi, 'RHR'),
  },
  {
    id: 'jms',
    feedUrl: 'https://anchor.fm/s/e29097f4/podcast/rss',
    predicate: (ep) => {
      const t = ep.title.trim();
      return !/^lesson\b/i.test(t) && !/^ask jack\b/i.test(t);
    },
  },
  {
    id: 'tftc',
    feedUrl: 'https://feeds.fountain.fm/ZwwaDULvAj0yZvJ5kdB9',
    predicate: (ep) => ep.title.toLowerCase().includes('ten31 timestamp'),
    titleTransform: (title) => title.replace(/^Ten31 Timestamp:\s*/i, ''),
  },
  { id: 'no-solutions', feedUrl: 'https://sovereignengineering.io/dialogues.xml' },
  { id: 'hell-money', feedUrl: 'https://anchor.fm/s/9968c7a4/podcast/rss' },
  { id: 'blockspace', feedUrl: 'https://rss.beehiiv.com/podcasts/019dbc32-d0bc-72d2-a970-951247013bb3.xml' },
  { id: 'ungovernable', feedUrl: 'https://serve.podhome.fm/rss/23c0e268-b6a5-4ae7-b73a-1bb0cf853978' },
  {
    id: 'all-in',
    feedUrl: 'https://allinchamathjason.libsyn.com/rss',
    predicate: (ep) => !/^\s*[^:]{2,80}\s*:\s+/u.test(ep.title),
  },
  {
    id: 'tbpn',
    feedUrl: 'https://feeds.transistor.fm/technology-brother',
    predicate: (ep) => ep.title.toLowerCase().includes('diet tbpn'),
    titleTransform: (title) => title.replace(/\s*\|\s*Diet TBPN\s*$/i, ''),
  },
  { id: 'pbj', feedUrl: 'https://feeds.fountain.fm/UnefO3pkSLLDwIGz0Xq1' },
  { id: 'this-week-in-bitcoin', feedUrl: 'https://feeds.jupiterbroadcasting.com/twib' },
  { id: 'bitcast', feedUrl: 'https://serve.podhome.fm/rss/50244b8d-e1ba-4474-8ae2-86b9688e5c78' },
  { id: 'tangents', feedUrl: 'https://serve.podhome.fm/rss/9cae0ad6-8f59-493e-b74b-85e389eccada' },
  { id: 'opt-out', feedUrl: 'https://rss.buzzsprout.com/1790481.rss' },
  { id: 'watchman-privacy', feedUrl: 'https://watchmanprivacy.libsyn.com/rss' },
  {
    id: 'fifth-column',
    feedUrl: 'https://api.substack.com/feed/podcast/815642.rss',
    predicate: (ep) => !ep.title.toLowerCase().includes('members only'),
  },
  { id: 'dwarkesh', feedUrl: 'https://api.substack.com/feed/podcast/69345.rss' },
  { id: 'what-bitcoin-did', feedUrl: 'https://feeds.fountain.fm/UZSKQcrOnhqYS1JopxGg' },
  { id: 'slp', feedUrl: 'https://anchor.fm/s/7d083a4/podcast/rss' },
  { id: 'btc-sessions', feedUrl: 'https://anchor.fm/s/11e95d20/podcast/rss' },
  {
    id: 'tftc-main',
    feedUrl: 'https://feeds.fountain.fm/ZwwaDULvAj0yZvJ5kdB9',
    predicate: (ep) => !ep.title.toLowerCase().includes('ten31 timestamp'),
  },
  { id: 'the-bitcoin-podcast', feedUrl: 'https://media.rss.com/bitcoinpodcast/feed.xml' },
];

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

function decodeXmlEntities(str) {
  return String(str)
    .replace(/^<!\[CDATA\[([\s\S]*?)\]\]>$/, '$1')
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_m, dec) => String.fromCodePoint(parseInt(dec, 10)))
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .trim();
}

function extractTagText(itemXml, tagName) {
  const regex = new RegExp(`<${tagName}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tagName}>`, 'i');
  const match = regex.exec(itemXml);
  return match ? decodeXmlEntities(match[1]) : '';
}

function extractEnclosureUrl(itemXml) {
  const tagMatch = /<enclosure\b([^>]*?)\/?>/i.exec(itemXml);
  if (!tagMatch) return '';
  const urlMatch = /\burl\s*=\s*(?:"([^"]+)"|'([^']+)')/i.exec(tagMatch[1]);
  return urlMatch ? decodeXmlEntities(urlMatch[1] || urlMatch[2] || '') : '';
}

function parseRssItems(xmlText) {
  const now = Date.now();
  const episodes = [];
  const itemMatches = xmlText.matchAll(/<item\b[^>]*>([\s\S]*?)<\/item>/gi);

  for (const match of itemMatches) {
    const itemXml = match[1];
    const mp3Url = extractEnclosureUrl(itemXml);
    if (!mp3Url) continue;

    const pubDate = extractTagText(itemXml, 'pubDate');
    const publishedAt = Date.parse(pubDate);
    if (!Number.isFinite(publishedAt) || now - publishedAt > MAX_EPISODE_AGE_MS) {
      // RSS items are newest-first; once we pass 3-day items we can stop scanning older ones.
      if (episodes.length > 0 && Number.isFinite(publishedAt) && now - publishedAt > MAX_EPISODE_AGE_MS * 2) {
        break;
      }
      continue;
    }

    const title = extractTagText(itemXml, 'title') || 'Latest Episode';
    const guid = extractTagText(itemXml, 'guid') || mp3Url;
    episodes.push({ title, mp3Url, pubDate, guid });
  }

  return episodes;
}

async function prefetchPodcasts(publicDir) {
  const uniqueUrls = Array.from(new Set(PODCAST_SHOWS.map((s) => s.feedUrl)));
  const feedResults = new Map();

  await Promise.all(
    uniqueUrls.map(async (url) => {
      try {
        const res = await fetch(url, {
          headers: { 'User-Agent': 'CitadelWireBot/1.0 (+https://citadelwire.com)' },
          signal: AbortSignal.timeout(7000),
        });
        if (!res.ok) return;
        const xml = await res.text();
        feedResults.set(url, parseRssItems(xml));
      } catch {
        // Ignore individual feed failures; remaining shows still succeed
      }
    }),
  );

  const episodesByShow = {};
  for (const show of PODCAST_SHOWS) {
    const items = feedResults.get(show.feedUrl);
    if (!items || items.length === 0) continue;
    const match = show.predicate ? items.find(show.predicate) : items[0];
    if (!match) continue;
    episodesByShow[show.id] = {
      title: show.titleTransform ? show.titleTransform(match.title) : match.title,
      mp3Url: match.mp3Url,
      pubDate: match.pubDate,
      guid: match.guid,
    };
  }

  const outPath = resolve(publicDir, 'podcasts.json');
  const count = Object.keys(episodesByShow).length;
  if (count > 0 || !existsSync(outPath)) {
    writeFileSync(
      outPath,
      JSON.stringify({ updatedAt: Date.now(), episodes: episodesByShow }, null, 2),
      'utf-8',
    );
    console.log(`Wrote public/podcasts.json (${count} active shows from ${feedResults.size}/${uniqueUrls.length} feeds)`);
  }
}

function isGeopolitics(title) {
  const lower = title.toLowerCase();
  return GEO_KEYWORDS.some((kw) => lower.includes(kw));
}

function isSportsOrEsports(event) {
  const tags = Array.isArray(event.tags) ? event.tags : [];
  const labels = tags.flatMap((t) =>
    t && typeof t === 'object'
      ? [t.label, t.name, t.slug].filter((v) => typeof v === 'string').map((v) => v.trim().toLowerCase())
      : [],
  );
  if (labels.some((l) => l === 'sports' || l === 'sport' || l === 'esports' || l === 'e-sports')) return true;
  if (event.gameId !== undefined || event.sportsMarketType !== undefined) return true;
  const markets = Array.isArray(event.markets) ? event.markets : [];
  return markets.some((m) => m && typeof m === 'object' && (m.gameId !== undefined || m.sportsMarketType !== undefined));
}

function isStaleMarket(title) {
  const now = new Date();
  const currentYear = now.getUTCFullYear();
  const currentMonth = now.getUTCMonth();
  const months = [
    'january', 'february', 'march', 'april', 'may', 'june',
    'july', 'august', 'september', 'october', 'november', 'december',
  ];
  const shortMonths = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
  const lower = title.toLowerCase();

  for (let i = 0; i < months.length; i++) {
    if (!lower.includes(months[i])) continue;
    const yearMatch = lower.match(new RegExp(`${months[i]}\\s*(\\d{4})`));
    if (yearMatch) {
      const year = parseInt(yearMatch[1], 10);
      if (year < currentYear || (year === currentYear && i < currentMonth)) return true;
    } else if (i < currentMonth) {
      return true;
    }
  }
  for (let i = 0; i < shortMonths.length; i++) {
    if (!new RegExp(`\\b${shortMonths[i]}\\b`).test(lower)) continue;
    if (lower.includes(months[i])) continue;
    if (i < currentMonth) return true;
  }
  return false;
}

function parseJsonArray(raw) {
  if (Array.isArray(raw)) return raw;
  if (typeof raw !== 'string') return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function parseNum(v) {
  if (typeof v === 'number') return v;
  if (typeof v === 'string') return parseFloat(v) || 0;
  return 0;
}

function hasEnded(value, graceMs = 24 * 60 * 60 * 1000) {
  if (typeof value !== 'string' || !value.trim()) return false;
  const ms = Date.parse(value);
  return Number.isFinite(ms) && Date.now() > ms + graceMs;
}

function isTrue(v) {
  return v === true || v === 'true';
}

function extractOptionName(market) {
  if (typeof market.groupItemTitle === 'string' && market.groupItemTitle.trim()) {
    return market.groupItemTitle.trim();
  }
  const q = typeof market.question === 'string' ? market.question.trim() : '';
  return q.replace(/^Will\s+/i, '').replace(/\s+win.*$/i, '').replace(/\?$/, '').trim() || 'Yes';
}

async function prefetchPolymarkets(publicDir) {
  const outPath = resolve(publicDir, 'polymarkets.json');
  try {
    const url = new URL('https://gamma-api.polymarket.com/events');
    url.searchParams.set('limit', '30');
    url.searchParams.set('active', 'true');
    url.searchParams.set('closed', 'false');
    url.searchParams.set('order', 'volume24hr');
    url.searchParams.set('ascending', 'false');
    url.searchParams.set('tag', 'Politics');

    const res = await fetch(url.toString(), {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const events = await res.json();
    if (!Array.isArray(events)) throw new Error('Unexpected response');

    const parsed = [];
    for (const event of events) {
      if (!Array.isArray(event.markets) || event.markets.length === 0) continue;
      const title = event.title || '';
      if (isSportsOrEsports(event) || !isGeopolitics(title) || isStaleMarket(title) || hasEnded(event.endDate)) continue;

      const openMarkets = event.markets.filter((m) => isTrue(m.active) && !isTrue(m.closed) && !hasEnded(m.endDate));
      if (openMarkets.length === 0) continue;

      const activeMarkets = openMarkets.filter((m) => {
        const prices = parseJsonArray(m.outcomePrices).map(parseNum);
        const maxPrice = prices.length > 0 ? Math.max(...prices) : 0;
        return Math.round(maxPrice * 100) < 100;
      });
      if (activeMarkets.length === 0) continue;

      const isMultiChoice = activeMarkets.some((m) => typeof m.groupItemTitle === 'string' && m.groupItemTitle.trim().length > 0);
      const totalVolume = openMarkets.reduce((sum, m) => sum + parseNum(m.volume24hr), 0);
      if (totalVolume < 1000) continue;

      const eventVol = parseNum(event.volume);
      const lifetimeVolume = eventVol > 0 ? eventVol : event.markets.reduce((sum, m) => sum + parseNum(m.volume), 0);

      let leadName = '';
      let leadPrice = 0;

      if (isMultiChoice) {
        for (const m of activeMarkets) {
          const names = parseJsonArray(m.outcomes).map(String);
          const prices = parseJsonArray(m.outcomePrices).map(parseNum);
          const yesIdx = names.indexOf('Yes');
          const yesPrice = yesIdx >= 0 ? prices[yesIdx] : (prices[0] ?? 0);
          if (yesPrice > leadPrice) {
            leadPrice = yesPrice;
            leadName = extractOptionName(m);
          }
        }
      } else {
        const m = activeMarkets[0];
        const names = parseJsonArray(m.outcomes).map(String);
        const prices = parseJsonArray(m.outcomePrices).map(parseNum);
        for (let i = 0; i < names.length; i++) {
          const price = prices[i] ?? 0;
          if (price > leadPrice) {
            leadPrice = price;
            leadName = names[i] || 'Yes';
          }
        }
      }

      if (Math.round(leadPrice * 100) >= 100 || !leadName || leadPrice <= 0) continue;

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

    parsed.sort((a, b) => b.volume24hr - a.volume24hr);

    if (parsed.length > 0 || !existsSync(outPath)) {
      writeFileSync(
        outPath,
        JSON.stringify({ updatedAt: Date.now(), markets: parsed }, null, 2),
        'utf-8',
      );
      console.log(`Wrote public/polymarkets.json (${parsed.length} geopolitics markets)`);
    }
  } catch (err) {
    console.warn('Prefetch Polymarket failed (keeping existing snapshot if present):', err?.message ?? err);
    if (!existsSync(outPath)) {
      writeFileSync(outPath, JSON.stringify({ updatedAt: 0, markets: [] }, null, 2), 'utf-8');
    } else {
      // Keep existing file intact
      readFileSync(outPath, 'utf-8');
    }
  }
}

export async function prefetchWidgets(publicDir) {
  await Promise.all([
    prefetchPodcasts(publicDir),
    prefetchPolymarkets(publicDir),
  ]);
}
