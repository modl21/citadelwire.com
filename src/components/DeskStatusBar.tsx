import { memo, useEffect, useMemo, useState } from 'react';
import type { NostrEvent } from '@nostrify/nostrify';
import { ArrowUpRight, CalendarClock, ChevronDown, Clock, Globe } from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { getPostType } from '@/hooks/useCitadelFeed';
import { useIsMobile } from '@/hooks/useIsMobile';
import { encodePostPath } from '@/lib/nostrPost';
import { extractWireMetaHeader } from '@/lib/wireFormatting';
import { cn } from '@/lib/utils';

// ── Global Market Sessions (DST-aware via Intl.DateTimeFormat) ───────────────

interface SessionDef {
  id: 'SYD' | 'TKY' | 'SEL' | 'SHA' | 'HKG' | 'TPE' | 'IND' | 'DXB' | 'JNB' | 'FRA' | 'LON' | 'SAO' | 'NYC';
  shortLabel: string;
  city: string;
  exchange: string;
  timeZone: string;
  openMinute: number;  // minutes from local midnight
  closeMinute: number; // minutes from local midnight
  /** Relative size rank (1 = largest global market cap) for bar prioritization. */
  sizeRank: number;
}

// Ordered East -> West around the globe for the full popover view.
const MARKET_SESSIONS: SessionDef[] = [
  {
    id: 'SYD',
    shortLabel: 'SYD',
    city: 'Sydney',
    exchange: 'ASX',
    timeZone: 'Australia/Sydney',
    openMinute: 10 * 60,       // 10:00 AEST/AEDT
    closeMinute: 16 * 60,      // 16:00 AEST/AEDT
    sizeRank: 10,
  },
  {
    id: 'TKY',
    shortLabel: 'TKY',
    city: 'Tokyo',
    exchange: 'TSE',
    timeZone: 'Asia/Tokyo',
    openMinute: 9 * 60,        // 09:00 JST
    closeMinute: 15 * 60 + 30, // 15:30 JST
    sizeRank: 3,
  },
  {
    id: 'SEL',
    shortLabel: 'SEL',
    city: 'Seoul',
    exchange: 'KRX',
    timeZone: 'Asia/Seoul',
    openMinute: 9 * 60,        // 09:00 KST
    closeMinute: 15 * 60 + 30, // 15:30 KST
    sizeRank: 9,
  },
  {
    id: 'SHA',
    shortLabel: 'SHA',
    city: 'Shanghai',
    exchange: 'SSE',
    timeZone: 'Asia/Shanghai',
    openMinute: 9 * 60 + 30,   // 09:30 CST
    closeMinute: 15 * 60,      // 15:00 CST
    sizeRank: 2,
  },
  {
    id: 'HKG',
    shortLabel: 'HKG',
    city: 'Hong Kong',
    exchange: 'HKEX',
    timeZone: 'Asia/Hong_Kong',
    openMinute: 9 * 60 + 30,   // 09:30 HKT
    closeMinute: 16 * 60,      // 16:00 HKT
    sizeRank: 5,
  },
  {
    id: 'TPE',
    shortLabel: 'TPE',
    city: 'Taipei',
    exchange: 'TWSE',
    timeZone: 'Asia/Taipei',
    openMinute: 9 * 60,        // 09:00 CST
    closeMinute: 13 * 60 + 30, // 13:30 CST
    sizeRank: 8,
  },
  {
    id: 'IND',
    shortLabel: 'IND',
    city: 'Mumbai',
    exchange: 'NSE / BSE',
    timeZone: 'Asia/Kolkata',
    openMinute: 9 * 60 + 15,   // 09:15 IST
    closeMinute: 15 * 60 + 30, // 15:30 IST
    sizeRank: 4,
  },
  {
    id: 'DXB',
    shortLabel: 'DXB',
    city: 'Dubai',
    exchange: 'DFM',
    timeZone: 'Asia/Dubai',
    openMinute: 10 * 60,       // 10:00 GST (Mon-Fri)
    closeMinute: 15 * 60,      // 15:00 GST
    sizeRank: 11,
  },
  {
    id: 'JNB',
    shortLabel: 'JNB',
    city: 'Johannesburg',
    exchange: 'JSE',
    timeZone: 'Africa/Johannesburg',
    openMinute: 9 * 60,        // 09:00 SAST
    closeMinute: 17 * 60,      // 17:00 SAST
    sizeRank: 12,
  },
  {
    id: 'FRA',
    shortLabel: 'FRA',
    city: 'Frankfurt',
    exchange: 'Xetra',
    timeZone: 'Europe/Berlin',
    openMinute: 9 * 60,        // 09:00 CET/CEST
    closeMinute: 17 * 60 + 30, // 17:30 CET/CEST
    sizeRank: 7,
  },
  {
    id: 'LON',
    shortLabel: 'LON',
    city: 'London',
    exchange: 'LSE',
    timeZone: 'Europe/London',
    openMinute: 8 * 60,        // 08:00 GMT/BST
    closeMinute: 16 * 60 + 30, // 16:30 GMT/BST
    sizeRank: 6,
  },
  {
    id: 'SAO',
    shortLabel: 'SAO',
    city: 'São Paulo',
    exchange: 'B3',
    timeZone: 'America/Sao_Paulo',
    openMinute: 10 * 60,       // 10:00 BRT
    closeMinute: 17 * 60,      // 17:00 BRT
    sizeRank: 13,
  },
  {
    id: 'NYC',
    shortLabel: 'NYC',
    city: 'New York',
    exchange: 'NYSE / Nasdaq',
    timeZone: 'America/New_York',
    openMinute: 9 * 60 + 30,   // 09:30 EST/EDT
    closeMinute: 16 * 60,      // 16:00 EST/EDT
    sizeRank: 1,
  },
];

const WEEKDAY_TO_INDEX: Record<string, number> = {
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
};

interface SessionStatus {
  def: SessionDef;
  isOpen: boolean;
  localTime: string;
  detail: string;
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function formatDurationMinutes(totalMinutes: number): string {
  const clamped = Math.max(1, Math.round(totalMinutes));
  const days = Math.floor(clamped / (24 * 60));
  const hours = Math.floor((clamped % (24 * 60)) / 60);
  const mins = clamped % 60;
  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${mins}m`;
  return `${mins}m`;
}

function getSessionStatus(def: SessionDef, now: Date): SessionStatus {
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: def.timeZone,
      weekday: 'short',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).formatToParts(now);

    const weekdayStr = parts.find((p) => p.type === 'weekday')?.value ?? 'Mon';
    const rawHour = Number.parseInt(parts.find((p) => p.type === 'hour')?.value ?? '0', 10);
    const minute = Number.parseInt(parts.find((p) => p.type === 'minute')?.value ?? '0', 10);
    const hour = rawHour === 24 ? 0 : rawHour;
    const dow = WEEKDAY_TO_INDEX[weekdayStr] ?? 1;
    const localMinutes = hour * 60 + minute;
    const localTime = `${pad2(hour)}:${pad2(minute)}`;

    const isWeekday = dow >= 1 && dow <= 5;
    if (isWeekday && localMinutes >= def.openMinute && localMinutes < def.closeMinute) {
      return {
        def,
        isOpen: true,
        localTime,
        detail: `Closes in ${formatDurationMinutes(def.closeMinute - localMinutes)}`,
      };
    }

    // Calculate minutes until next weekday open
    let daysUntilOpen = 0;
    if (dow === 6) {
      daysUntilOpen = 2; // Sat -> Mon
    } else if (dow === 0) {
      daysUntilOpen = 1; // Sun -> Mon
    } else if (localMinutes >= def.closeMinute) {
      daysUntilOpen = dow === 5 ? 3 : 1; // Fri evening -> Mon, else tomorrow
    }

    const minsUntilOpen = daysUntilOpen * 24 * 60 + (def.openMinute - localMinutes);
    return {
      def,
      isOpen: false,
      localTime,
      detail: `Opens in ${formatDurationMinutes(minsUntilOpen)}`,
    };
  } catch {
    return { def, isOpen: false, localTime: '--:--', detail: 'Closed' };
  }
}

// ── Recurring Special Briefings Schedule (compact popover) ───────────────────

interface BriefingSlot {
  type: 'Morning' | 'Daily' | 'Weekly' | 'Forward';
  fullLabel: string;
  hour: number;
  minute: number;
  weekdays?: number[];
  scheduleLabel: string;
  accentClassName: string;
}

const BRIEFING_SLOTS: BriefingSlot[] = [
  {
    type: 'Morning',
    fullLabel: 'MORNING WIRE',
    weekdays: [0, 2, 3, 4, 5, 6],
    hour: 12,
    minute: 30,
    scheduleLabel: 'Tue–Sun 12:30 UTC',
    accentClassName: 'text-amber-300',
  },
  {
    type: 'Daily',
    fullLabel: 'DAILY WIRE',
    hour: 21,
    minute: 30,
    scheduleLabel: 'Daily 21:30 UTC',
    accentClassName: 'text-orange-300',
  },
  {
    type: 'Weekly',
    fullLabel: 'WEEKLY WIRE',
    weekdays: [5],
    hour: 21,
    minute: 45,
    scheduleLabel: 'Fri 21:45 UTC',
    accentClassName: 'text-sky-300',
  },
  {
    type: 'Forward',
    fullLabel: 'FORWARD WIRE',
    weekdays: [1],
    hour: 11,
    minute: 15,
    scheduleLabel: 'Mon 11:15 UTC',
    accentClassName: 'text-rose-300',
  },
];

const DAY_MS = 24 * 60 * 60 * 1000;
const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;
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

function getNextBriefingMs(slot: BriefingSlot, nowMs: number): number {
  const now = new Date(nowMs);
  const todayStart = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const todaySlot = todayStart + (slot.hour * 60 + slot.minute) * 60 * 1000;

  if (!slot.weekdays) {
    return todaySlot > nowMs ? todaySlot : todaySlot + DAY_MS;
  }

  const dow = now.getUTCDay();
  for (let offset = 0; offset <= 7; offset++) {
    const candidateDow = (dow + offset) % 7;
    if (!slot.weekdays.includes(candidateDow)) continue;
    const candidateMs = todaySlot + offset * DAY_MS;
    if (candidateMs > nowMs) return candidateMs;
  }
  return todaySlot + 7 * DAY_MS;
}

// ── Forward Wire Upcoming Catalyst Parser ────────────────────────────────────

export interface ForwardCatalyst {
  dateLabel: string;
  dateMs: number;
  isToday: boolean;
  summary: string;
}

interface ParsedForwardCatalysts {
  post: NostrEvent;
  postPath: string;
  catalysts: ForwardCatalyst[];
}

const CATALYST_LINE_RE =
  /^(?:[-•–]\s+|\d+[.)]\s+)?\*{0,2}(?:(Mon|Tue|Wed|Thu|Fri|Sat|Sun),?\s+)?(Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t|tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\s+(\d{1,2})\*{0,2}\s*[:–—-]\s+(.+)$/i;

function extractUpcomingCatalysts(posts: NostrEvent[] | undefined, nowMs: number): ParsedForwardCatalysts | null {
  if (!posts || posts.length === 0) return null;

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

  const now = new Date(nowMs);
  const todayUtcMs = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());

  const allParsed: ForwardCatalyst[] = [];
  for (const rawLine of bodyContent.split('\n')) {
    const trimmed = rawLine.trim();
    if (!trimmed || /^--\s*/.test(trimmed)) continue;

    const match = trimmed.match(CATALYST_LINE_RE);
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
    const cleanedBody = bodyRaw
      .replace(/\*\*(.+?)\*\*/g, '$1')
      .replace(/\s+/g, ' ')
      .trim();
    if (!cleanedBody) continue;

    const shortMonth = MONTHS_SHORT[monthIdx];
    const dateLabel = dowPart
      ? `${dowPart.slice(0, 3)} ${shortMonth} ${dayNum}`
      : `${shortMonth} ${dayNum}`;

    allParsed.push({
      dateLabel,
      dateMs,
      isToday: dateMs === todayUtcMs,
      summary: cleanedBody,
    });
  }

  if (allParsed.length === 0) return null;

  const upcoming = allParsed.filter((item) => item.dateMs >= todayUtcMs);
  const catalysts = (upcoming.length > 0 ? upcoming : allParsed.slice(-4)).slice(0, 8);

  return {
    post: latestForward,
    postPath: encodePostPath(latestForward),
    catalysts,
  };
}

// ── Isolated 1-Second Live UTC Clock ─────────────────────────────────────────

const LiveUtcClock = memo(function LiveUtcClock() {
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const id = window.setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      setNow(new Date());
    }, 1000);
    return () => window.clearInterval(id);
  }, []);

  const utcTime = `${pad2(now.getUTCHours())}:${pad2(now.getUTCMinutes())}:${pad2(now.getUTCSeconds())} UTC`;

  return (
    <span className="inline-flex items-center gap-1 font-mono font-semibold tabular-nums text-foreground/85 shrink-0">
      <Clock className="h-2.5 w-2.5 text-muted-foreground/60 shrink-0" />
      <span>{utcTime}</span>
    </span>
  );
});

// ── Main Component ───────────────────────────────────────────────────────────

interface DeskStatusBarProps {
  posts: NostrEvent[] | undefined;
  onOpenForwardWire: (path: string, event: NostrEvent) => void;
}

export const DeskStatusBar = memo(function DeskStatusBar({
  posts,
  onOpenForwardWire,
}: DeskStatusBarProps) {
  const [now, setNow] = useState(() => new Date());
  const isMobile = useIsMobile();

  // 15-second tick keeps sessions & briefing countdowns accurate without re-rendering every second
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 15_000);
    return () => window.clearInterval(id);
  }, []);

  const nowMs = now.getTime();
  const utcDateHeader = `${MONTHS_SHORT[now.getUTCMonth()]} ${now.getUTCDate()} · ${pad2(now.getUTCHours())}:${pad2(now.getUTCMinutes())} UTC`;

  const sessions = useMemo(
    () => MARKET_SESSIONS.map((def) => getSessionStatus(def, now)),
    [now],
  );

  // In the compact bar, prioritize currently OPEN markets first, then largest by market cap.
  const barLimit = isMobile ? 4 : 9;
  const { barSessions, hiddenSessionCount, openCount } = useMemo(() => {
    const prioritized = [...sessions].sort((a, b) => {
      if (a.isOpen !== b.isOpen) return a.isOpen ? -1 : 1;
      return a.def.sizeRank - b.def.sizeRank;
    });
    const openTotal = sessions.filter((s) => s.isOpen).length;
    return {
      barSessions: prioritized.slice(0, barLimit),
      hiddenSessionCount: Math.max(0, prioritized.length - barLimit),
      openCount: openTotal,
    };
  }, [sessions, barLimit]);

  const briefings = useMemo(() => {
    return BRIEFING_SLOTS.map((slot) => {
      const targetMs = getNextBriefingMs(slot, nowMs);
      return {
        ...slot,
        remainingLabel: formatDurationMinutes((targetMs - nowMs) / 60_000),
        targetMs,
      };
    }).sort((a, b) => a.targetMs - b.targetMs);
  }, [nowMs]);

  const nextBriefing = briefings[0];

  const forwardData = useMemo(
    () => extractUpcomingCatalysts(posts, nowMs),
    [posts, nowMs],
  );
  const leadCatalyst = forwardData?.catalysts[0] ?? null;
  const extraCatalystCount = forwardData ? Math.max(0, forwardData.catalysts.length - 1) : 0;

  return (
    <div className="border-t border-border/25 px-3 sm:px-6 py-1.5 space-y-1">
      {/* Row 1: Live UTC Clock (to the second) · Prioritized Global Market Sessions · Next Special Briefing */}
      <div className="flex items-center justify-between gap-2 text-[9.5px] sm:text-[10px]">
        <div className="flex items-center gap-1.5 sm:gap-2 min-w-0 overflow-hidden">
          {/* Live 1-second UTC Clock */}
          <LiveUtcClock />

          <span className="h-3 w-px bg-border/40 shrink-0" />

          {/* Global Desk Sessions Popover */}
          <Popover>
            <PopoverTrigger asChild>
              <button
                type="button"
                className="inline-flex items-center gap-1.5 rounded px-1 -mx-1 py-0.5 hover:bg-muted/40 transition-colors touch-manipulation min-w-0"
                title={`Global market sessions (${openCount} of ${sessions.length} open — click to view all)`}
                aria-label={`Global market sessions (${openCount} of ${sessions.length} open)`}
              >
                {barSessions.map((s) => (
                  <span
                    key={s.def.id}
                    className={cn(
                      'inline-flex items-center gap-0.5 sm:gap-1 font-mono text-[8.5px] sm:text-[9px] font-bold tracking-wide shrink-0',
                      s.isOpen ? 'text-foreground/95' : 'text-muted-foreground/45',
                    )}
                  >
                    <span
                      className={cn(
                        'h-1.5 w-1.5 rounded-full shrink-0',
                        s.isOpen ? 'bg-emerald-400 shadow-[0_0_5px_rgba(52,211,153,0.7)]' : 'bg-muted-foreground/30',
                      )}
                    />
                    <span>{s.def.shortLabel}</span>
                  </span>
                ))}
                {hiddenSessionCount > 0 && (
                  <span className="font-mono text-[8.5px] font-bold text-muted-foreground/50 shrink-0">
                    +{hiddenSessionCount}
                  </span>
                )}
              </button>
            </PopoverTrigger>
            <PopoverContent
              align="start"
              sideOffset={6}
              className="w-64 rounded-xl border-border/60 bg-background/95 p-3 shadow-xl backdrop-blur-md"
            >
              <div className="flex items-center justify-between pb-2 border-b border-border/40">
                <span className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-widest text-muted-foreground/70">
                  <Globe className="h-3 w-3 text-sky-400" />
                  Sessions ({openCount}/{sessions.length})
                </span>
                <span className="font-mono text-[9.5px] text-muted-foreground/60">{utcDateHeader}</span>
              </div>
              <div className="mt-2 max-h-[60dvh] overflow-y-auto space-y-2 text-[11px] scrollbar-none">
                {sessions.map((s) => (
                  <div key={s.def.id} className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span
                          className={cn(
                            'h-1.5 w-1.5 rounded-full shrink-0',
                            s.isOpen ? 'bg-emerald-400' : 'bg-muted-foreground/35',
                          )}
                        />
                        <span className="font-bold text-foreground">{s.def.city}</span>
                        <span className="text-[9.5px] text-muted-foreground/55">{s.def.exchange}</span>
                      </div>
                      <div className="pl-3 text-[10px] text-muted-foreground/65">{s.detail}</div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="font-mono text-[10.5px] font-semibold tabular-nums text-foreground/85">
                        {s.localTime}
                      </div>
                      <div
                        className={cn(
                          'text-[9px] font-bold uppercase tracking-wider',
                          s.isOpen ? 'text-emerald-400' : 'text-muted-foreground/45',
                        )}
                      >
                        {s.isOpen ? 'Open' : 'Closed'}
                      </div>
                    </div>
                  </div>
                ))}
                <div className="pt-1.5 border-t border-border/30 flex items-center justify-between text-[10px] text-muted-foreground/65">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-1.5 w-1.5 rounded-full bg-amber-400" />
                    <span className="font-semibold text-foreground/80">BTC · Hyperliquid Perps</span>
                  </span>
                  <span className="font-mono font-bold text-amber-400">24/7</span>
                </div>
              </div>
            </PopoverContent>
          </Popover>
        </div>

        {/* Right: Compact Next Briefing Pill (expands all 4 recurring editions on click) */}
        <Popover>
          <PopoverTrigger asChild>
            <button
              type="button"
              className="inline-flex items-center gap-1 rounded-full border border-border/45 bg-muted/25 px-2 py-0.5 text-[9px] sm:text-[9.5px] font-semibold text-muted-foreground/75 hover:border-amber-400/40 hover:text-foreground transition-colors shrink-0 touch-manipulation"
              title="Next scheduled special briefing (Main Wire publishes every hour)"
            >
              <span className={cn('font-bold', nextBriefing.accentClassName)}>
                {nextBriefing.type}
              </span>
              <span className="font-mono tabular-nums text-foreground/80">
                {nextBriefing.remainingLabel}
              </span>
              <ChevronDown className="h-2.5 w-2.5 opacity-55" />
            </button>
          </PopoverTrigger>
          <PopoverContent
            align="end"
            sideOffset={6}
            className="w-60 rounded-xl border-border/60 bg-background/95 p-3 shadow-xl backdrop-blur-md"
          >
            <div className="flex items-center justify-between pb-2 border-b border-border/40">
              <span className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground/70">
                Wire Schedule
              </span>
              <span className="text-[9.5px] font-semibold text-emerald-400">Main · Hourly</span>
            </div>
            <div className="mt-2 space-y-2 text-[11px]">
              {briefings.map((b) => (
                <div key={b.type} className="flex items-baseline justify-between gap-2">
                  <div className="min-w-0">
                    <div className={cn('text-[10px] font-extrabold tracking-wide', b.accentClassName)}>
                      {b.fullLabel}
                    </div>
                    <div className="text-[9.5px] text-muted-foreground/60">{b.scheduleLabel}</div>
                  </div>
                  <span className="font-mono text-[10.5px] font-bold tabular-nums text-foreground/90 shrink-0">
                    in {b.remainingLabel}
                  </span>
                </div>
              ))}
            </div>
          </PopoverContent>
        </Popover>
      </div>

      {/* Row 2: Live Upcoming Catalyst Strip (parsed automatically from latest FORWARD WIRE) */}
      {leadCatalyst && forwardData && (
        <Popover>
          <PopoverTrigger asChild>
            <button
              type="button"
              className="group flex w-full items-center gap-1.5 rounded-md bg-muted/20 hover:bg-muted/40 border border-border/30 px-2 py-1 text-left transition-colors touch-manipulation"
              title="Upcoming macro catalysts from the latest Forward Wire (click to view all)"
            >
              <span className="inline-flex items-center gap-1 shrink-0 text-[8.5px] font-extrabold uppercase tracking-wider text-rose-300">
                <CalendarClock className="h-2.5 w-2.5 shrink-0" />
                <span>{leadCatalyst.isToday ? 'Today' : 'Up Next'}</span>
              </span>
              <span className="shrink-0 rounded bg-rose-500/15 px-1.5 py-[1px] font-mono text-[9px] font-bold text-rose-200 tabular-nums">
                {leadCatalyst.dateLabel}
              </span>
              <span className="min-w-0 flex-1 truncate text-[10.5px] font-medium text-foreground/85 group-hover:text-foreground">
                {leadCatalyst.summary}
              </span>
              {extraCatalystCount > 0 && (
                <span className="inline-flex items-center gap-0.5 shrink-0 text-[9px] font-semibold text-muted-foreground/60 group-hover:text-foreground">
                  <span>+{extraCatalystCount}</span>
                  <ChevronDown className="h-2.5 w-2.5" />
                </span>
              )}
            </button>
          </PopoverTrigger>
          <PopoverContent
            align="start"
            sideOffset={6}
            className="w-[min(calc(100vw-2rem),26rem)] rounded-xl border-border/60 bg-background/95 p-3 shadow-xl backdrop-blur-md"
          >
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-border/40">
              <span className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-widest text-rose-300">
                <CalendarClock className="h-3 w-3" />
                Upcoming Catalysts · Forward Wire
              </span>
              <button
                type="button"
                onClick={() => onOpenForwardWire(forwardData.postPath, forwardData.post)}
                className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-amber-400 hover:text-amber-300 transition-colors"
              >
                <span>Open Wire</span>
                <ArrowUpRight className="h-3 w-3" />
              </button>
            </div>
            <ul className="mt-2.5 max-h-[45dvh] overflow-y-auto space-y-2 scrollbar-none">
              {forwardData.catalysts.map((item, idx) => (
                <li
                  key={`${item.dateLabel}-${idx}`}
                  className="flex items-start gap-2 text-[11px] leading-snug"
                >
                  <span
                    className={cn(
                      'mt-0.5 shrink-0 rounded px-1.5 py-0.5 font-mono text-[9px] font-bold tabular-nums',
                      item.isToday
                        ? 'bg-amber-500/20 text-amber-300'
                        : 'bg-rose-500/15 text-rose-200',
                    )}
                  >
                    {item.dateLabel}
                  </span>
                  <span className="text-foreground/90">{item.summary}</span>
                </li>
              ))}
            </ul>
          </PopoverContent>
        </Popover>
      )}
    </div>
  );
});
