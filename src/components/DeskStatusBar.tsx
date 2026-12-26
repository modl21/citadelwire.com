import { memo, useEffect, useMemo, useState } from 'react';
import type { NostrEvent } from '@nostrify/nostrify';
import { ArrowUpRight, CalendarClock, ChevronDown, Clock, Globe } from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { useIsMobile } from '@/hooks/useIsMobile';
import { extractCombinedCatalysts } from '@/lib/catalysts';
import {
  formatDurationMinutes,
  formatMarketCap,
  getSessionStatus,
  MARKET_SESSIONS,
  pad2,
  sortSessionsByActivity,
  summarizeMarketCaps,
  type SessionPhase,
} from '@/lib/marketSessions';
import { cn } from '@/lib/utils';

// ── Phase Visual Styles (accessible in both light & dark themes) ─────────────

interface PhaseStyle {
  dotClass: string;
  barTextClass: string;
  badgeClass: string;
  progressClass: string;
}

const PHASE_STYLES: Record<SessionPhase, PhaseStyle> = {
  open: {
    dotClass: 'bg-emerald-500 dark:bg-emerald-400 shadow-[0_0_5px_rgba(52,211,153,0.7)]',
    barTextClass: 'text-foreground/95',
    badgeClass: 'text-emerald-700 dark:text-emerald-400 bg-emerald-500/15 border-emerald-500/25',
    progressClass: 'bg-emerald-500/80 dark:bg-emerald-400/85',
  },
  'closing-soon': {
    dotClass: 'bg-amber-500 dark:bg-amber-400 shadow-[0_0_5px_rgba(251,191,36,0.75)] animate-pulse',
    barTextClass: 'text-amber-700 dark:text-amber-300',
    badgeClass: 'text-amber-700 dark:text-amber-300 bg-amber-500/15 border-amber-500/30',
    progressClass: 'bg-amber-500/85 dark:bg-amber-400/90',
  },
  lunch: {
    dotClass: 'bg-amber-500/80 dark:bg-amber-400/85',
    barTextClass: 'text-amber-700/90 dark:text-amber-300/85',
    badgeClass: 'text-amber-700 dark:text-amber-300 bg-amber-500/10 border-amber-500/20',
    progressClass: 'bg-amber-500/55 dark:bg-amber-400/60',
  },
  'opening-soon': {
    dotClass: 'bg-sky-500 dark:bg-sky-400 shadow-[0_0_5px_rgba(56,189,248,0.65)] animate-pulse',
    barTextClass: 'text-sky-700 dark:text-sky-300',
    badgeClass: 'text-sky-700 dark:text-sky-300 bg-sky-500/15 border-sky-500/25',
    progressClass: 'bg-sky-500/75 dark:bg-sky-400/75',
  },
  'pre-market': {
    dotClass: 'bg-sky-500/90 dark:bg-sky-400 shadow-[0_0_4px_rgba(56,189,248,0.55)]',
    barTextClass: 'text-sky-700/90 dark:text-sky-300/90',
    badgeClass: 'text-sky-700 dark:text-sky-300 bg-sky-500/15 border-sky-500/25',
    progressClass: 'bg-sky-500/65 dark:bg-sky-400/65',
  },
  'after-hours': {
    dotClass: 'bg-violet-500/90 dark:bg-violet-400 shadow-[0_0_4px_rgba(167,139,250,0.55)]',
    barTextClass: 'text-violet-700/90 dark:text-violet-300/90',
    badgeClass: 'text-violet-700 dark:text-violet-300 bg-violet-500/15 border-violet-500/25',
    progressClass: 'bg-violet-500/65 dark:bg-violet-400/65',
  },
  holiday: {
    dotClass: 'bg-rose-500/85 dark:bg-rose-400/85',
    barTextClass: 'text-rose-700/80 dark:text-rose-300/80',
    badgeClass: 'text-rose-700 dark:text-rose-300 bg-rose-500/15 border-rose-500/25',
    progressClass: 'bg-rose-500/50 dark:bg-rose-400/50',
  },
  closed: {
    dotClass: 'bg-muted-foreground/30',
    barTextClass: 'text-muted-foreground/45',
    badgeClass: 'text-muted-foreground/60 bg-muted/45 border-border/40',
    progressClass: 'bg-muted-foreground/30',
  },
};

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

// ── Isolated 1-Second Live UTC Clock ─────────────────────────────────────────

const LiveUtcClock = memo(function LiveUtcClock() {
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const tick = () => {
      if (typeof document !== 'undefined' && document.hidden) return;
      setNow(new Date());
    };
    const id = window.setInterval(tick, 1000);
    const onVisibilityChange = () => {
      if (!document.hidden) setNow(new Date());
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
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
  const [popoverSort, setPopoverSort] = useState<'activity' | 'globe'>('activity');
  const isMobile = useIsMobile();

  // 15-second tick keeps sessions & briefing countdowns accurate without re-rendering every second
  useEffect(() => {
    const tick = () => {
      if (typeof document !== 'undefined' && document.hidden) return;
      setNow(new Date());
    };
    const id = window.setInterval(tick, 15_000);
    const onVisibilityChange = () => {
      if (!document.hidden) setNow(new Date());
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, []);

  const nowMs = now.getTime();
  const utcDateHeader = `${MONTHS_SHORT[now.getUTCMonth()]} ${now.getUTCDate()} · ${pad2(now.getUTCHours())}:${pad2(now.getUTCMinutes())} UTC`;

  const sessions = useMemo(
    () => MARKET_SESSIONS.map((def) => getSessionStatus(def, now)),
    [now],
  );

  const prioritizedSessions = useMemo(
    () => sortSessionsByActivity(sessions),
    [sessions],
  );

  const capSummary = useMemo(
    () => summarizeMarketCaps(sessions),
    [sessions],
  );

  // In the compact bar, prioritize active sessions (open/closing -> lunch -> extended -> holiday -> closed), then market cap.
  const barLimit = isMobile ? 4 : 9;
  const barSessions = prioritizedSessions.slice(0, barLimit);
  const hiddenSessionCount = Math.max(0, prioritizedSessions.length - barLimit);
  const popoverSessions = popoverSort === 'activity' ? prioritizedSessions : sessions;

  const openBarWidthPct = capSummary.totalCapUsdT > 0
    ? (capSummary.openCapUsdT / capSummary.totalCapUsdT) * 100
    : 0;
  const lunchBarWidthPct = capSummary.totalCapUsdT > 0
    ? (capSummary.lunchCapUsdT / capSummary.totalCapUsdT) * 100
    : 0;
  const extBarWidthPct = capSummary.totalCapUsdT > 0
    ? (capSummary.extendedCapUsdT / capSummary.totalCapUsdT) * 100
    : 0;

  const triggerSummaryParts = [
    `${capSummary.openCount}/${sessions.length} open`,
    ...(capSummary.lunchCount > 0 ? [`${capSummary.lunchCount} lunch`] : []),
    ...(capSummary.extendedCount > 0 ? [`${capSummary.extendedCount} ext`] : []),
    ...(capSummary.holidayCount > 0 ? [`${capSummary.holidayCount} holiday`] : []),
  ].join(' · ');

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

  const catalystData = useMemo(
    () => extractCombinedCatalysts(posts, nowMs),
    [posts, nowMs],
  );
  const leadCatalyst = catalystData?.lead ?? null;
  const extraCatalystCount = catalystData ? Math.max(0, catalystData.totalCount - 1) : 0;
  const leadPrefix = leadCatalyst
    ? leadCatalyst.source === 'morning'
      ? leadCatalyst.badgeLabel === 'Today'
        ? 'On Deck'
        : leadCatalyst.isToday
          ? 'Today'
          : 'On Deck'
      : leadCatalyst.isToday
        ? 'Today'
        : 'Up Next'
    : 'Up Next';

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
                title={`Global market sessions (${triggerSummaryParts} — click for market caps & hours)`}
                aria-label={`Global market sessions (${triggerSummaryParts})`}
              >
                {barSessions.map((s) => {
                  const style = PHASE_STYLES[s.phase];
                  return (
                    <span
                      key={s.def.id}
                      title={`${s.def.city} (${s.def.exchange} · ${formatMarketCap(s.def.marketCapUsdT)}) — ${s.phaseLabel}: ${s.detail}`}
                      className={cn(
                        'inline-flex items-center gap-0.5 sm:gap-1 font-mono text-[8.5px] sm:text-[9px] font-bold tracking-wide shrink-0',
                        style.barTextClass,
                      )}
                    >
                      <span
                        className={cn(
                          'h-1.5 w-1.5 rounded-full shrink-0',
                          style.dotClass,
                        )}
                      />
                      <span>{s.def.shortLabel}</span>
                    </span>
                  );
                })}
                {hiddenSessionCount > 0 && (
                  <span className="font-mono text-[8.5px] font-bold text-muted-foreground/50 shrink-0">
                    +{hiddenSessionCount}
                  </span>
                )}
              </button>
            </PopoverTrigger>
            <PopoverContent
              side="bottom"
              align="start"
              sideOffset={6}
              collisionPadding={16}
              className="flex flex-col w-[min(calc(100vw-2rem),22rem)] max-h-[min(75dvh,calc(var(--radix-popover-content-available-height,75dvh)-16px))] overflow-hidden rounded-xl border-border/70 bg-popover p-3 shadow-2xl"
            >
              {/* Popover Header */}
              <div className="shrink-0 flex items-center justify-between pb-2 border-b border-border/40">
                <span className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-widest text-muted-foreground/85">
                  <Globe className="h-3 w-3 text-sky-400" />
                  Global Sessions
                </span>
                <span className="font-mono text-[9.5px] tabular-nums text-muted-foreground/75">
                  {utcDateHeader}
                </span>
              </div>

              {/* Active Global Equity Market Cap Meter */}
              <div className="shrink-0 mt-2 rounded-lg border border-border/45 bg-muted/35 px-2.5 py-2">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-[9.5px] font-bold uppercase tracking-wider text-muted-foreground/80">
                    Active Equity Cap
                  </span>
                  <div className="font-mono tabular-nums text-right">
                    <span className="text-[11px] font-bold text-foreground">
                      {formatMarketCap(capSummary.openCapUsdT)}
                    </span>
                    <span className="text-[9.5px] text-muted-foreground/70">
                      {' '}/ {formatMarketCap(capSummary.totalCapUsdT)} ({capSummary.openPct}%)
                    </span>
                  </div>
                </div>

                {/* Segmented open + lunch + extended market cap bar */}
                <div className="mt-1.5 flex h-1.5 w-full overflow-hidden rounded-full bg-muted/80">
                  {openBarWidthPct > 0 && (
                    <div
                      className="h-full bg-emerald-500 dark:bg-emerald-400 transition-all duration-500"
                      style={{ width: `${openBarWidthPct}%` }}
                      title={`Regular trading open: ${formatMarketCap(capSummary.openCapUsdT)} (${capSummary.openPct}%)`}
                    />
                  )}
                  {lunchBarWidthPct > 0 && (
                    <div
                      className="h-full bg-amber-500/85 dark:bg-amber-400/85 transition-all duration-500"
                      style={{ width: `${lunchBarWidthPct}%` }}
                      title={`Midday lunch recess: ${formatMarketCap(capSummary.lunchCapUsdT)} (${capSummary.lunchPct}%)`}
                    />
                  )}
                  {extBarWidthPct > 0 && (
                    <div
                      className="h-full bg-sky-500/85 dark:bg-sky-400/85 transition-all duration-500"
                      style={{ width: `${extBarWidthPct}%` }}
                      title={`Extended hours: ${formatMarketCap(capSummary.extendedCapUsdT)} (${capSummary.extendedPct}%)`}
                    />
                  )}
                </div>

                {/* Phase breakdown + sort toggle */}
                <div className="mt-1.5 flex items-center justify-between gap-2 text-[9.5px]">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-muted-foreground/80">
                    <span className={cn('font-semibold', capSummary.openCount > 0 ? 'text-emerald-600 dark:text-emerald-400' : '')}>
                      {capSummary.openCount}/{sessions.length} open
                    </span>
                    {capSummary.lunchCount > 0 && (
                      <span className="font-semibold text-amber-600 dark:text-amber-400">
                        {capSummary.lunchCount} lunch
                      </span>
                    )}
                    {capSummary.extendedCount > 0 && (
                      <span className="font-semibold text-sky-600 dark:text-sky-400">
                        +{capSummary.extendedCount} ext
                      </span>
                    )}
                    {capSummary.holidayCount > 0 && (
                      <span className="font-semibold text-rose-600 dark:text-rose-400">
                        {capSummary.holidayCount} holiday
                      </span>
                    )}
                  </div>

                  <div
                    className="inline-flex items-center rounded-md border border-border/60 bg-muted/70 p-0.5 text-[8.5px] font-bold uppercase tracking-wider shrink-0"
                    role="group"
                    aria-label="Sort sessions"
                  >
                    <button
                      type="button"
                      onClick={() => setPopoverSort('activity')}
                      className={cn(
                        'rounded px-1.5 py-0.5 transition-colors',
                        popoverSort === 'activity'
                          ? 'bg-background text-foreground shadow-sm'
                          : 'text-muted-foreground hover:text-foreground',
                      )}
                    >
                      Live
                    </button>
                    <button
                      type="button"
                      onClick={() => setPopoverSort('globe')}
                      className={cn(
                        'rounded px-1.5 py-0.5 transition-colors',
                        popoverSort === 'globe'
                          ? 'bg-background text-foreground shadow-sm'
                          : 'text-muted-foreground hover:text-foreground',
                      )}
                    >
                      E→W
                    </button>
                  </div>
                </div>
              </div>

              {/* Exchange List */}
              <div className="mt-2 min-h-0 flex-1 overflow-y-auto overscroll-contain space-y-1 text-[11px] scrollbar-none">
                {popoverSessions.map((s) => {
                  const style = PHASE_STYLES[s.phase];
                  return (
                    <div
                      key={s.def.id}
                      className="rounded-lg px-2 py-1.5 hover:bg-muted/35 transition-colors"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span
                              className={cn(
                                'h-1.5 w-1.5 rounded-full shrink-0',
                                style.dotClass,
                              )}
                            />
                            <span className="font-bold text-foreground leading-tight">
                              {s.def.city}
                            </span>
                            <span className="text-[9.5px] text-muted-foreground/60 leading-tight">
                              {s.def.exchange}
                            </span>
                            <span
                              className="rounded border border-border/45 bg-muted/50 px-1 py-px font-mono text-[9px] font-semibold tabular-nums text-foreground/80 leading-tight"
                              title={`Approx. ${s.def.exchange} listed equity market cap`}
                            >
                              {formatMarketCap(s.def.marketCapUsdT)}
                            </span>
                          </div>
                          <div className="mt-0.5 pl-3 text-[10px] text-muted-foreground/70 leading-snug truncate">
                            {s.detail}
                          </div>
                        </div>

                        <div className="text-right shrink-0 flex flex-col items-end gap-0.5">
                          <div className="font-mono text-[10.5px] font-semibold tabular-nums text-foreground/90 leading-none">
                            {s.localTime}
                          </div>
                          <span
                            className={cn(
                              'inline-flex items-center rounded border px-1.5 py-px text-[8px] font-bold uppercase tracking-wider leading-tight',
                              style.badgeClass,
                            )}
                          >
                            {s.phaseLabel}
                          </span>
                        </div>
                      </div>

                      {s.sessionProgress !== null && (
                        <div className="mt-1.5 pl-3">
                          <div className="h-[2px] w-full overflow-hidden rounded-full bg-muted/70">
                            <div
                              className={cn('h-full rounded-full transition-all duration-500', style.progressClass)}
                              style={{ width: `${Math.round(s.sessionProgress * 100)}%` }}
                            />
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Footer: 24/7 Crypto + Data Note */}
              <div className="shrink-0 mt-2 pt-2 border-t border-border/35 space-y-1">
                <div className="flex items-center justify-between text-[10px] text-muted-foreground/70">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-1.5 w-1.5 rounded-full bg-amber-400 shadow-[0_0_5px_rgba(251,191,36,0.65)]" />
                    <span className="font-semibold text-foreground/85">BTC · Hyperliquid Perps</span>
                  </span>
                  <span className="font-mono font-bold text-amber-500 dark:text-amber-400">24/7</span>
                </div>
                <div className="text-[9px] text-muted-foreground/50">
                  Approx. domestic equity market caps (USD) · Holiday-aware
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
            side="bottom"
            align="end"
            sideOffset={6}
            collisionPadding={16}
            className="w-60 rounded-xl border-border/70 bg-popover p-3 shadow-2xl"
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

      {/* Row 2: Live Upcoming Catalyst Strip (Morning Wire intraday + Forward Wire week-ahead) */}
      {leadCatalyst && catalystData && (
        <Popover>
          <PopoverTrigger asChild>
            <button
              type="button"
              className="group flex w-full items-center gap-1.5 rounded-md bg-muted/20 hover:bg-muted/40 border border-border/30 px-2 py-1 text-left transition-colors touch-manipulation"
              title="Upcoming catalysts from Morning Wire & Forward Wire (click to view all)"
            >
              <span
                className={cn(
                  'inline-flex items-center gap-1 shrink-0 text-[8.5px] font-extrabold uppercase tracking-wider',
                  leadCatalyst.source === 'morning'
                    ? 'text-amber-500 dark:text-amber-300'
                    : 'text-rose-500 dark:text-rose-300',
                )}
              >
                <CalendarClock className="h-2.5 w-2.5 shrink-0" />
                <span>{leadPrefix}</span>
              </span>
              <span
                className={cn(
                  'shrink-0 rounded px-1.5 py-[1px] font-mono text-[9px] font-bold tabular-nums',
                  leadCatalyst.source === 'morning'
                    ? 'bg-amber-500/15 text-amber-700 dark:text-amber-200'
                    : 'bg-rose-500/15 text-rose-700 dark:text-rose-200',
                )}
              >
                {leadCatalyst.badgeLabel}
              </span>
              <span className="min-w-0 flex-1 truncate text-[10.5px] font-medium text-foreground/85 group-hover:text-foreground">
                {leadCatalyst.title ? (
                  <>
                    <span className="font-bold text-foreground">{leadCatalyst.title}</span>
                    <span className="text-muted-foreground/80"> — {leadCatalyst.summary}</span>
                  </>
                ) : (
                  leadCatalyst.summary
                )}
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
            side="bottom"
            align="start"
            sideOffset={6}
            collisionPadding={16}
            className="flex flex-col w-[min(calc(100vw-2rem),26rem)] max-h-[min(65dvh,calc(var(--radix-popover-content-available-height,65dvh)-16px))] overflow-hidden rounded-xl border-border/70 bg-popover p-3 shadow-2xl"
          >
            <div className="shrink-0 flex items-center justify-between gap-2 pb-2 border-b border-border/40">
              <span className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-widest text-foreground/85">
                <CalendarClock className="h-3 w-3 text-amber-400" />
                Upcoming Catalysts ({catalystData.totalCount})
              </span>
              <span className="font-mono text-[9.5px] text-muted-foreground/65">
                {utcDateHeader}
              </span>
            </div>

            <div className="mt-2.5 min-h-0 flex-1 overflow-y-auto overscroll-contain space-y-3.5 scrollbar-none">
              {/* Morning Wire: Intraday / Next 24h */}
              {catalystData.morningCatalysts.length > 0 && catalystData.morningPost && catalystData.morningPostPath && (
                <section className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[9.5px] font-extrabold uppercase tracking-widest text-amber-500 dark:text-amber-300">
                      On Deck · Morning Wire
                    </span>
                    <button
                      type="button"
                      onClick={() => onOpenForwardWire(catalystData.morningPostPath!, catalystData.morningPost!)}
                      className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-amber-500 dark:text-amber-400 hover:underline transition-colors"
                    >
                      <span>Open Morning</span>
                      <ArrowUpRight className="h-3 w-3" />
                    </button>
                  </div>
                  <ul className="space-y-2">
                    {catalystData.morningCatalysts.map((item, idx) => (
                      <li
                        key={`m-${item.badgeLabel}-${idx}`}
                        className="flex items-start gap-2 text-[11px] leading-snug"
                      >
                        <span className="mt-0.5 shrink-0 rounded bg-amber-500/15 px-1.5 py-0.5 font-mono text-[9px] font-bold tabular-nums text-amber-700 dark:text-amber-200">
                          {item.badgeLabel}
                        </span>
                        <span className="text-foreground/90">
                          {item.title && (
                            <span className="font-bold text-foreground">{item.title}: </span>
                          )}
                          {item.summary}
                        </span>
                      </li>
                    ))}
                  </ul>
                </section>
              )}

              {/* Forward Wire: Week Ahead */}
              {catalystData.forwardCatalysts.length > 0 && catalystData.forwardPost && catalystData.forwardPostPath && (
                <section
                  className={cn(
                    'space-y-2',
                    catalystData.morningCatalysts.length > 0 && 'pt-3 border-t border-border/35',
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[9.5px] font-extrabold uppercase tracking-widest text-rose-500 dark:text-rose-300">
                      Ahead This Week · Forward Wire
                    </span>
                    <button
                      type="button"
                      onClick={() => onOpenForwardWire(catalystData.forwardPostPath!, catalystData.forwardPost!)}
                      className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-rose-500 dark:text-rose-300 hover:underline transition-colors"
                    >
                      <span>Open Forward</span>
                      <ArrowUpRight className="h-3 w-3" />
                    </button>
                  </div>
                  <ul className="space-y-2">
                    {catalystData.forwardCatalysts.map((item, idx) => (
                      <li
                        key={`f-${item.badgeLabel}-${idx}`}
                        className="flex items-start gap-2 text-[11px] leading-snug"
                      >
                        <span
                          className={cn(
                            'mt-0.5 shrink-0 rounded px-1.5 py-0.5 font-mono text-[9px] font-bold tabular-nums',
                            item.isToday
                              ? 'bg-amber-500/20 text-amber-700 dark:text-amber-300'
                              : 'bg-rose-500/15 text-rose-700 dark:text-rose-200',
                          )}
                        >
                          {item.badgeLabel}
                        </span>
                        <span className="text-foreground/90">{item.summary}</span>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
            </div>
          </PopoverContent>
        </Popover>
      )}
    </div>
  );
});
