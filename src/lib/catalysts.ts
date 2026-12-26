import type { NostrEvent } from '@nostrify/nostrify';
import { getPostType } from '@/hooks/useCitadelFeed';
import { pad2 } from '@/lib/marketSessions';
import { encodePostPath } from '@/lib/nostrPost';
import {
  extractWireMetaHeader,
  getSectionHeadingText,
  parseLabeledBullet,
} from '@/lib/wireFormatting';

const DAY_MS = 24 * 60 * 60 * 1000;
const MORNING_WIRE_MAX_AGE_MS = 32 * 60 * 60 * 1000;
const TIMED_EVENT_GRACE_MS = 45 * 60 * 1000;

const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;
const DAYS_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

const MONTH_NAME_TO_INDEX: Record<string, number> = {
  jan: 0, january: 0,
  feb: 1, february: 1,
  mar: 2, march: 2,
  apr: 3, april: 3,
  may: 4,
  jun: 5, june: 5,
  jul: 6, july: 6,
  aug: 7, august: 7,
  sep: 8, sept: 8, september: 8,
  oct: 9, october: 9,
  nov: 10, november: 10,
  dec: 11, december: 11,
};

const WEEKDAY_NAME_TO_INDEX: Record<string, number> = {
  sun: 0, sunday: 0,
  mon: 1, monday: 1,
  tue: 2, tues: 2, tuesday: 2,
  wed: 3, wednesday: 3,
  thu: 4, thur: 4, thurs: 4, thursday: 4,
  fri: 5, friday: 5,
  sat: 6, saturday: 6,
};

export interface CatalystItem {
  source: 'morning' | 'forward';
  /** Short pill label, e.g. "13:30 UTC", "Today", "Sun 01:30 UTC", "Sun Dec 27". */
  badgeLabel: string;
  /** Sortable UTC timestamp in ms. */
  sortMs: number;
  /** Timestamp in ms after which the event is treated as elapsed. */
  expiresMs: number;
  /** Whether the event falls on today's UTC date. */
  isToday: boolean;
  /** Optional bold event title (used for structured Morning Wire items). */
  title?: string;
  /** Event description / body text. */
  summary: string;
}

export interface CombinedCatalysts {
  morningPost: NostrEvent | null;
  morningPostPath: string | null;
  morningCatalysts: CatalystItem[];
  forwardPost: NostrEvent | null;
  forwardPostPath: string | null;
  forwardCatalysts: CatalystItem[];
  lead: CatalystItem;
  totalCount: number;
}

function cleanText(raw: string): string {
  return raw
    .replace(/\*\*(.+?)\*\*/g, '$1')
    .replace(/(?<!\*)\*(?!\*)(.+?)(?<!\*)\*(?!\*)/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

// ── Morning Wire Intraday Catalyst Parser ────────────────────────────────────

const MORNING_UPCOMING_SECTIONS = new Set(['ON DECK', 'CALENDAR', 'WATCHLIST', 'OUTLOOK', 'FORWARD']);
const MORNING_RETROSPECTIVE_SECTIONS = new Set(['OVERNIGHT', 'THE DAY', 'NEWS', 'SOFTWARE', 'WEEK IN MARKETS']);

const MORNING_LABEL_TIME_RE = /^(.+?)\s*\(([^()]{2,48})\)\s*$/;
const WEEKDAY_RE = /\b(sun(?:day)?|mon(?:day)?|tue(?:s|sday)?|wed(?:nesday)?|thu(?:r|rs|rsday)?|fri(?:day)?|sat(?:urday)?)\b/i;
const HHMM_RE = /\b(\d{1,2}):(\d{2})\b/;
const FORWARD_CUE_RE = /\b(?:utc|today|tomorrow|tonight|morning|afternoon|evening|overnight|after\s+close|pre-market|sun(?:day)?|mon(?:day)?|tue(?:s|sday)?|wed(?:nesday)?|thu(?:r|rs|rsday)?|fri(?:day)?|sat(?:urday)?)\b/i;

function parseMorningTimeCue(
  cueRaw: string,
  postUtcDayMs: number,
  postDow: number,
  postUtcMinutes: number,
  todayUtcMs: number,
): { badgeLabel: string; sortMs: number; expiresMs: number; isToday: boolean } | null {
  const cue = cueRaw.trim();
  if (!FORWARD_CUE_RE.test(cue) && !HHMM_RE.test(cue)) return null;

  const lower = cue.toLowerCase();
  const weekdayMatch = lower.match(WEEKDAY_RE);
  const timeMatch = cue.match(HHMM_RE);

  // Determine day offset relative to the Morning Wire's UTC publication date
  let dayOffset = 0;
  if (/\btomorrow\b/i.test(lower)) {
    dayOffset = 1;
  } else if (weekdayMatch) {
    const targetDow = WEEKDAY_NAME_TO_INDEX[weekdayMatch[1].toLowerCase()];
    if (targetDow !== undefined) {
      dayOffset = (targetDow - postDow + 7) % 7;
    }
  } else if (timeMatch) {
    // Bare "01:00 UTC" in a 12:30 UTC Morning Wire refers to the upcoming night/next UTC day
    const hh = Number.parseInt(timeMatch[1], 10);
    const mm = Number.parseInt(timeMatch[2], 10);
    if (Number.isFinite(hh) && Number.isFinite(mm) && hh <= 23 && mm <= 59) {
      const eventMinutes = hh * 60 + mm;
      if (eventMinutes + 120 < postUtcMinutes) {
        dayOffset = 1;
      }
    }
  }

  const targetDayMs = postUtcDayMs + dayOffset * DAY_MS;
  const targetDate = new Date(targetDayMs);
  const targetDowShort = DAYS_SHORT[targetDate.getUTCDay()];
  const targetMonthShort = MONTHS_SHORT[targetDate.getUTCMonth()];
  const targetDayNum = targetDate.getUTCDate();
  const isToday = targetDayMs === todayUtcMs;

  if (timeMatch) {
    const hh = Number.parseInt(timeMatch[1], 10);
    const mm = Number.parseInt(timeMatch[2], 10);
    if (!Number.isFinite(hh) || !Number.isFinite(mm) || hh > 23 || mm > 59) return null;

    const eventMs = targetDayMs + (hh * 60 + mm) * 60_000;
    const hhmm = `${pad2(hh)}:${pad2(mm)} UTC`;
    const badgeLabel = isToday ? hhmm : `${targetDowShort} ${hhmm}`;

    return {
      badgeLabel,
      sortMs: eventMs,
      expiresMs: eventMs + TIMED_EVENT_GRACE_MS,
      isToday,
    };
  }

  // Day-only cue ("Today", "Sunday Morning UTC", "Tomorrow", "After Close")
  const approxHour = /\bmorning\b/i.test(lower)
    ? 10
    : /\bafternoon\b/i.test(lower)
      ? 16
      : /\bevening|after\s+close|tonight\b/i.test(lower)
        ? 21
        : 23;

  const badgeLabel = isToday
    ? 'Today'
    : `${targetDowShort} ${targetMonthShort} ${targetDayNum}`;

  return {
    badgeLabel,
    sortMs: targetDayMs + approxHour * 3600_000,
    expiresMs: targetDayMs + DAY_MS,
    isToday,
  };
}

function extractMorningCatalysts(
  posts: NostrEvent[],
  nowMs: number,
  todayUtcMs: number,
): { post: NostrEvent; postPath: string; items: CatalystItem[] } | null {
  let latestMorning: NostrEvent | null = null;
  for (const post of posts) {
    if (getPostType(post) === 'morning-wire') {
      if (!latestMorning || post.created_at > latestMorning.created_at) {
        latestMorning = post;
      }
    }
  }
  if (!latestMorning) return null;

  const postMs = latestMorning.created_at * 1000;
  if (nowMs - postMs > MORNING_WIRE_MAX_AGE_MS) return null;

  const postDate = new Date(postMs);
  const postUtcDayMs = Date.UTC(
    postDate.getUTCFullYear(),
    postDate.getUTCMonth(),
    postDate.getUTCDate(),
  );
  const postDow = postDate.getUTCDay();
  const postUtcMinutes = postDate.getUTCHours() * 60 + postDate.getUTCMinutes();

  const { bodyContent } = extractWireMetaHeader(latestMorning.content);
  const lines = bodyContent.split('\n');

  let currentSection: string | null = null;
  const items: CatalystItem[] = [];

  for (let i = 0; i < lines.length; i++) {
    const trimmed = lines[i].trim();
    if (!trimmed || /^--\s*/.test(trimmed)) continue;

    const section = getSectionHeadingText(trimmed, i, lines);
    if (section) {
      currentSection = section;
      continue;
    }

    if (!/^(?:[-•–]\s+|\d+[.)]\s+)/.test(trimmed)) continue;
    // Skip clearly retrospective sections unless inside an upcoming section
    if (currentSection && MORNING_RETROSPECTIVE_SECTIONS.has(currentSection) && !MORNING_UPCOMING_SECTIONS.has(currentSection)) {
      continue;
    }

    const stripped = trimmed.replace(/^(?:[-•–]\s+|\d+[.)]\s+)/, '').trim();
    const labeled = parseLabeledBullet(stripped);
    if (!labeled) continue;

    const labelClean = cleanText(labeled.label);
    const bodyClean = cleanText(labeled.body);
    if (!labelClean || !bodyClean) continue;

    const timeMatch = labelClean.match(MORNING_LABEL_TIME_RE);
    if (!timeMatch) continue;

    const eventTitle = timeMatch[1].trim();
    const timeCue = timeMatch[2].trim();
    const parsedTime = parseMorningTimeCue(
      timeCue,
      postUtcDayMs,
      postDow,
      postUtcMinutes,
      todayUtcMs,
    );
    if (!parsedTime) continue;

    // Drop elapsed intraday events so the bar automatically advances to what's next
    if (parsedTime.expiresMs <= nowMs) continue;

    items.push({
      source: 'morning',
      badgeLabel: parsedTime.badgeLabel,
      sortMs: parsedTime.sortMs,
      expiresMs: parsedTime.expiresMs,
      isToday: parsedTime.isToday,
      title: eventTitle,
      summary: bodyClean,
    });
  }

  if (items.length === 0) return null;

  items.sort((a, b) => a.sortMs - b.sortMs);

  return {
    post: latestMorning,
    postPath: encodePostPath(latestMorning),
    items: items.slice(0, 6),
  };
}

// ── Forward Wire Weekly Catalyst Parser ──────────────────────────────────────

const FORWARD_CATALYST_LINE_RE =
  /^(?:[-•–]\s+|\d+[.)]\s+)?\*{0,2}(?:(Mon|Tue|Wed|Thu|Fri|Sat|Sun),?\s+)?(Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t|tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\s+(\d{1,2})\*{0,2}\s*[:–—-]\s+(.+)$/i;

function extractForwardCatalysts(
  posts: NostrEvent[],
  todayUtcMs: number,
): { post: NostrEvent; postPath: string; items: CatalystItem[] } | null {
  let latestForward: NostrEvent | null = null;
  for (const post of posts) {
    if (getPostType(post) === 'forward-wire') {
      if (!latestForward || post.created_at > latestForward.created_at) {
        latestForward = post;
      }
    }
  }
  if (!latestForward) return null;

  const { bodyContent } = extractWireMetaHeader(latestForward.content);
  const postDate = new Date(latestForward.created_at * 1000);
  const postYear = postDate.getUTCFullYear();
  const postMonth = postDate.getUTCMonth();

  const allParsed: CatalystItem[] = [];
  for (const rawLine of bodyContent.split('\n')) {
    const trimmed = rawLine.trim();
    if (!trimmed || /^--\s*/.test(trimmed)) continue;

    const match = trimmed.match(FORWARD_CATALYST_LINE_RE);
    if (!match) continue;

    const [, dowPart, monthRaw, dayRaw, bodyRaw] = match;
    const monthIdx = MONTH_NAME_TO_INDEX[monthRaw.toLowerCase()];
    const dayNum = Number.parseInt(dayRaw, 10);
    if (monthIdx === undefined || !Number.isFinite(dayNum) || dayNum < 1 || dayNum > 31) continue;

    // Handle December -> January year rollover cleanly
    let year = postYear;
    if (postMonth >= 10 && monthIdx <= 1) year += 1;
    else if (postMonth <= 1 && monthIdx >= 10) year -= 1;

    const dateMs = Date.UTC(year, monthIdx, dayNum);
    const cleanedBody = cleanText(bodyRaw);
    if (!cleanedBody) continue;

    const shortMonth = MONTHS_SHORT[monthIdx];
    const dateLabel = dowPart
      ? `${dowPart.slice(0, 3)} ${shortMonth} ${dayNum}`
      : `${shortMonth} ${dayNum}`;

    allParsed.push({
      source: 'forward',
      badgeLabel: dateLabel,
      sortMs: dateMs + 12 * 3600_000,
      expiresMs: dateMs + DAY_MS,
      isToday: dateMs === todayUtcMs,
      summary: cleanedBody,
    });
  }

  if (allParsed.length === 0) return null;

  const upcoming = allParsed.filter((item) => item.expiresMs > todayUtcMs);
  const items = (upcoming.length > 0 ? upcoming : allParsed.slice(-4)).slice(0, 8);

  return {
    post: latestForward,
    postPath: encodePostPath(latestForward),
    items,
  };
}

// ── Combined Merger & Deduplicator ───────────────────────────────────────────

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'with', 'that', 'this', 'from', 'into', 'amid', 'over',
  'after', 'before', 'holds', 'today', 'tomorrow', 'scheduled', 'expected',
  'releases', 'publishes', 'announces', 'reports', 'data', 'report', 'vote',
]);

function significantTokens(text: string): Set<string> {
  const words = text.toLowerCase().match(/[a-z0-9]{4,}/g) ?? [];
  const out = new Set<string>();
  for (const w of words) {
    if (!STOP_WORDS.has(w)) out.add(w);
  }
  return out;
}

function isLikelyDuplicateOfMorning(forwardItem: CatalystItem, morningItems: CatalystItem[]): boolean {
  const forwardDayMs = Math.floor(forwardItem.sortMs / DAY_MS) * DAY_MS;
  const fTokens = significantTokens(forwardItem.summary);
  if (fTokens.size === 0) return false;

  for (const m of morningItems) {
    const mDayMs = Math.floor(m.sortMs / DAY_MS) * DAY_MS;
    if (Math.abs(mDayMs - forwardDayMs) > DAY_MS) continue;
    const mTokens = significantTokens(`${m.title ?? ''} ${m.summary}`);
    let overlap = 0;
    for (const tok of fTokens) {
      if (mTokens.has(tok)) overlap++;
    }
    if (overlap >= 2) return true;
  }
  return false;
}

export function extractCombinedCatalysts(
  posts: NostrEvent[] | undefined,
  nowMs: number,
): CombinedCatalysts | null {
  if (!posts || posts.length === 0) return null;

  const now = new Date(nowMs);
  const todayUtcMs = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());

  const morning = extractMorningCatalysts(posts, nowMs, todayUtcMs);
  const forward = extractForwardCatalysts(posts, todayUtcMs);

  const morningCatalysts = morning?.items ?? [];
  const morningHasToday = morningCatalysts.some((item) => item.isToday);

  // Deduplicate Forward Wire items already covered more freshly by Morning Wire
  const forwardCatalysts = (forward?.items ?? []).filter((item) => {
    if (morningHasToday && item.isToday) return false;
    if (morningCatalysts.length > 0 && isLikelyDuplicateOfMorning(item, morningCatalysts)) {
      return false;
    }
    return true;
  });

  const lead = morningCatalysts[0] ?? forwardCatalysts[0] ?? null;
  if (!lead) return null;

  return {
    morningPost: morning?.post ?? null,
    morningPostPath: morning?.postPath ?? null,
    morningCatalysts,
    forwardPost: forward?.post ?? null,
    forwardPostPath: forward?.postPath ?? null,
    forwardCatalysts,
    lead,
    totalCount: morningCatalysts.length + forwardCatalysts.length,
  };
}
