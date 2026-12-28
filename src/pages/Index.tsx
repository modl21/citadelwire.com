import { Fragment, lazy, memo, Suspense, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useSeoMeta } from '@unhead/react';
import { format } from 'date-fns';
import { useInView } from 'react-intersection-observer';
import { Skeleton } from '@/components/ui/skeleton';
import { Avatar, AvatarImage, AvatarFallback } from '@/components/ui/avatar';
import { PostCard, type FeedDensity } from '@/components/PostCard';
import { PodcastLineup } from '@/components/PodcastLineup';
import { TickerBar } from '@/components/TickerBar';
import { MarketChartModal, type ActiveChartKey } from '@/components/MarketChartModal';
import {
  TerminalCommandBar,
  buildTerminalCommands,
  matchTerminalCommands,
} from '@/components/TerminalCommandBar';
import { getPostType, useCitadelFeed, CITADEL_FEED_LIMIT, CITADEL_PUBKEY, type PostType } from '@/hooks/useCitadelFeed';
import { useAuthor } from '@/hooks/useAuthor';
import { DonateButton } from '@/components/DonateButton';
import { RssButton } from '@/components/RssButton';
import { usePageViewCount, HOME_PAGE_VIEW_ID } from '@/hooks/usePageViewCount';
import { ArrowUp, Bookmark, BookOpen, Check, ChevronDown, CornerDownLeft, List, Loader2, RefreshCw, Eye, Radio, Moon, Sun, Search, SlidersHorizontal, RotateCcw, Terminal } from 'lucide-react';
import { DeskStatusBar } from '@/components/DeskStatusBar';
import { PolymarketSection } from '@/components/PolymarketSection';
import { SiteGuideModal } from '@/components/SiteGuideModal';
import { StickyAudioBar } from '@/components/StickyAudioBar';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { useTheme } from '@/hooks/useTheme';
import { useIsMobile, useMediaQuery } from '@/hooks/useIsMobile';
import { useLocalStorage } from '@/hooks/useLocalStorage';
import { useSavedWires } from '@/hooks/useSavedWires';
import { fetchArchiveIndex, fetchArchiveSearchIndex, type ArchiveSearchEntry } from '@/lib/archiveClient';
import { useChartSlots, useSharedChartSpan } from '@/lib/chartUtils';
import { EDITION_BY_SLUG, EDITIONS, type EditionSlug } from '@/lib/editions';

const BTCSidebarCharts = lazy(() =>
  import('@/components/SidebarCharts').then((module) => ({ default: module.BTCSidebarCharts })),
);
const XAUTSidebarCharts = lazy(() =>
  import('@/components/SidebarCharts').then((module) => ({ default: module.XAUTSidebarCharts })),
);

const CHART_SIDEBAR_QUERY = '(min-width: 1280px), (orientation: landscape) and (min-width: 768px) and (pointer: coarse)';
const INITIAL_RENDER_COUNT = 30;
const RENDER_BATCH_SIZE = 40;
const LAST_SEEN_WIRE_KEY = 'citadel-wire:last-seen-wire-ts';

// Breakpoint updates stay inside these rails, not the entire news feed.
const ChartSidebar = memo(function ChartSidebar({ side }: { side: 'left' | 'right' }) {
  const visible = useMediaQuery(CHART_SIDEBAR_QUERY);
  const [armed, setArmed] = useState(false);
  const railRef = useRef<HTMLElement>(null);
  const Charts = side === 'left' ? BTCSidebarCharts : XAUTSidebarCharts;

  useEffect(() => {
    if (!visible) {
      // Drop the rails entirely on portrait so the feed repaints alone.
      setArmed(false);
      return;
    }
    // Let the rotation/unfold animation finish before mounting charts and their
    // requests. Cached data means this does not refetch.
    const timer = setTimeout(() => setArmed(true), 150);
    return () => clearTimeout(timer);
  }, [visible]);

  // iOS home-screen standalone PWAs (WKWebView) can keep a stale viewport height
  // or fail to attach a native UIScrollView to a fixed rail when unfolding a
  // foldable display directly into landscape without a portrait->landscape flip.
  // Sync height to live visualViewport/innerHeight and force a layout-flushed
  // scroll-layer rebind once the unfold transition settles.
  useEffect(() => {
    if (!visible) return;

    const syncScrollLayer = (rebind: boolean) => {
      const el = railRef.current;
      if (!el) return;
      const vvHeight = window.visualViewport?.height;
      const innerHeight = window.innerHeight;
      const liveHeight = Math.round(
        vvHeight && vvHeight > 0
          ? innerHeight > 0
            ? Math.min(vvHeight, innerHeight)
            : vvHeight
          : innerHeight,
      );
      if (liveHeight > 0) {
        el.style.height = `${liveHeight}px`;
      }
      if (rebind) {
        const prevTop = el.scrollTop;
        el.style.overflowY = 'hidden';
        void el.offsetHeight;
        el.style.overflowY = 'scroll';
        if (prevTop > 0) el.scrollTop = prevTop;
      }
    };

    let timerShort = 0;
    let timerLong = 0;
    const clearPendingTimers = () => {
      window.clearTimeout(timerShort);
      window.clearTimeout(timerLong);
    };

    const scheduleSettleSync = () => {
      clearPendingTimers();
      syncScrollLayer(false);
      timerShort = window.setTimeout(() => syncScrollLayer(true), 180);
      timerLong = window.setTimeout(() => syncScrollLayer(true), 450);
    };

    scheduleSettleSync();

    const onViewportChange = () => scheduleSettleSync();
    const onVisibility = () => {
      if (!document.hidden) scheduleSettleSync();
    };

    window.addEventListener('resize', onViewportChange, { passive: true });
    window.addEventListener('orientationchange', onViewportChange, { passive: true });
    window.addEventListener('pageshow', onViewportChange, { passive: true });
    window.visualViewport?.addEventListener('resize', onViewportChange, { passive: true });
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      clearPendingTimers();
      window.removeEventListener('resize', onViewportChange);
      window.removeEventListener('orientationchange', onViewportChange);
      window.removeEventListener('pageshow', onViewportChange);
      window.visualViewport?.removeEventListener('resize', onViewportChange);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [visible, armed]);

  if (!visible) return null;

  const railFallback = (
    <div className="chart-rail-stack">
      <Skeleton className="h-7 w-full rounded-xl shrink-0" />
      <Skeleton className="chart-rail-card h-[214px] w-full rounded-xl" />
      <Skeleton className="chart-rail-card h-[214px] w-full rounded-xl" />
      <Skeleton className="chart-rail-card h-[214px] w-full rounded-xl" />
    </div>
  );

  return (
    <>
      <div aria-hidden="true" className="w-[170px] xl:w-[260px] 2xl:w-[300px] shrink-0" />
      <aside
        ref={railRef}
        data-nosnippet=""
        aria-label={side === 'left' ? 'Bitcoin and financial charts' : 'Gold, oil and mining charts'}
        className={`chart-rail-fixed ${side === 'left' ? 'chart-rail-left' : 'chart-rail-right'} scrollbar-none`}
      >
        {armed ? (
          <Suspense fallback={railFallback}>
            <Charts enabled={visible} />
          </Suspense>
        ) : (
          railFallback
        )}
      </aside>
    </>
  );
});

function formatCompactVisitors(count: number): string {
  if (count >= 1_000_000) return `${(count / 1_000_000).toFixed(2)}M`;
  if (count >= 10_000) return `${(count / 1_000).toFixed(1)}K`;
  return count.toLocaleString('en-US');
}

/** Isolated so page-view fetches/updates never re-render the feed or header siblings. */
const VisitorCounter = memo(function VisitorCounter() {
  const {
    count: pageViews,
    activeReaders30m,
    visitsPerHour,
    isLoading: isPageViewsLoading,
  } = usePageViewCount(HOME_PAGE_VIEW_ID, 'https://citadelwire.com/');

  const formattedExact = pageViews.toLocaleString('en-US');
  const formattedMobile = formatCompactVisitors(pageViews);

  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          className="inline-flex items-center gap-1 sm:gap-1.5 rounded-full border border-border/50 bg-muted/30 px-2 sm:px-2.5 py-1 text-[10px] sm:text-[11px] font-medium text-muted-foreground/80 transition-colors hover:border-sky-400/40 hover:bg-muted/50 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/40 touch-manipulation"
          title="Desk activity & visitors"
          aria-label={`Visitors ${formattedExact}`}
        >
          <Eye className="h-3 w-3 sm:h-3.5 sm:w-3.5 text-sky-400 shrink-0" />
          <span className="hidden sm:inline">Visitors</span>
          <span className="tabular-nums text-foreground/90 font-semibold">
            {isPageViewsLoading ? (
              '…'
            ) : (
              <>
                <span className="sm:hidden">{formattedMobile}</span>
                <span className="hidden sm:inline">{formattedExact}</span>
              </>
            )}
          </span>
        </button>
      </PopoverTrigger>
      <PopoverContent
        side="bottom"
        align="end"
        sideOffset={8}
        collisionPadding={16}
        className="w-56 rounded-xl border-border/70 bg-popover p-3 shadow-2xl"
      >
        <div className="flex items-center justify-between pb-2 border-b border-border/40">
          <span className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground/70">
            Desk Activity
          </span>
          <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-400">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
            Live
          </span>
        </div>

        <div className="mt-2.5 space-y-2 text-xs">
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-muted-foreground/75">Total Visits</span>
            <span className="font-bold tabular-nums text-foreground">
              {isPageViewsLoading ? '—' : formattedExact}
            </span>
          </div>

          <div className="flex items-baseline justify-between gap-2">
            <span className="text-muted-foreground/75">Active (30m)</span>
            <span className="font-bold tabular-nums text-emerald-400">
              {isPageViewsLoading ? '—' : activeReaders30m.toLocaleString('en-US')}
            </span>
          </div>

          {visitsPerHour !== null && (
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-muted-foreground/75">Current Pace</span>
              <span className="font-bold tabular-nums text-sky-400">
                ~{visitsPerHour.toLocaleString('en-US')}/hr
              </span>
            </div>
          )}
        </div>

        <p className="mt-2.5 pt-2 border-t border-border/30 text-[9.5px] text-muted-foreground/55 leading-snug">
          Privacy-preserving counter · deduplicated per 30m · no cookies or tracking
        </p>
      </PopoverContent>
    </Popover>
  );
});

/** Isolated so profile metadata resolution only re-renders the small brand link. */
const BrandIdentity = memo(function BrandIdentity() {
  const author = useAuthor(CITADEL_PUBKEY);
  const metadata = author.data?.metadata;

  return (
    <Link
      to="/"
      onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
      className="flex items-center gap-2 sm:gap-3 hover:opacity-80 transition-opacity shrink-0"
    >
      <Avatar className="h-7 w-7 sm:h-8 sm:w-8 ring-2 ring-border/40 shrink-0">
        {metadata?.picture ? (
          <AvatarImage src={metadata.picture} alt={metadata?.display_name ?? 'CITADEL WIRE'} />
        ) : null}
        <AvatarFallback className="text-[10px] font-bold bg-primary text-primary-foreground">CW</AvatarFallback>
      </Avatar>
      <h1 className="text-xs sm:text-sm font-bold tracking-tight whitespace-nowrap">
        CITADEL WIRE
      </h1>
    </Link>
  );
});

/** Isolated so theme toggles don't re-render the feed tree. */
const ThemeToggleButton = memo(function ThemeToggleButton() {
  const { theme, setTheme } = useTheme();
  const isLightMode = theme === 'light';

  return (
    <button
      type="button"
      onClick={() => setTheme(isLightMode ? 'dark' : 'light')}
      className="p-1.5 sm:p-2 rounded-full hover:bg-muted/60 transition-colors text-muted-foreground/55 hover:text-amber-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300/40"
      title={isLightMode ? 'Switch to dark mode' : 'Switch to light mode'}
      aria-label={isLightMode ? 'Switch to dark mode' : 'Switch to light mode'}
      aria-pressed={isLightMode}
    >
      {isLightMode ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
    </button>
  );
});

/** Compact editorial meta bar below the sticky header. */
const ProfileMetaBar = memo(function ProfileMetaBar({ onOpenGuide }: { onOpenGuide: () => void }) {
  return (
    <div className="px-4 sm:px-6">
      <div className="py-1.5 sm:py-2 border-b border-border/40 flex flex-wrap sm:flex-nowrap items-center gap-x-1.5 gap-y-1 sm:gap-1.5 text-[9.5px] sm:text-[10.5px]">
        <a href="https://odell.xyz" target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 shrink-0 group/odell">
          <Avatar className="h-3.5 w-3.5 sm:h-4 sm:w-4">
            <AvatarImage src="https://primaldata.s3.us-east-005.backblazeb2.com/cache/2/c7/ce/2c7ce06799d9a1226680f19826b8fc18ea5df5e2702bcf681e267e0977069e44.jpg" alt="ODELL" />
            <AvatarFallback className="text-[6px] bg-muted">O</AvatarFallback>
          </Avatar>
          <span className="text-white/70 whitespace-nowrap">
            <span className="hidden md:inline">Curated </span>by{' '}
            <span className="text-white group-hover/odell:text-white font-medium transition-colors">ODELL</span>
          </span>
        </a>
        <span className="text-muted-foreground/30 shrink-0">·</span>
        <span className="text-white font-bold min-w-0 sm:whitespace-nowrap">independent global news, markets, and tech</span>
        <Link
          to="/simplex"
          className="inline-flex shrink-0 items-center rounded-full border border-sky-300/45 bg-sky-300/15 px-1.5 py-0.5 text-[7.5px] font-bold uppercase leading-none tracking-normal text-sky-200 transition-colors hover:border-sky-200/70 hover:bg-sky-300/25 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300/60 sm:px-2 sm:text-[9.5px] sm:tracking-normal"
        >
          Join our SimpleX channel
        </Link>
        <button
          type="button"
          onClick={onOpenGuide}
          title="Desk Guide & Keyboard Shortcuts (?)"
          aria-label="Open Desk Guide & Keyboard Shortcuts"
          className="inline-flex shrink-0 items-center gap-1 rounded-full border border-amber-400/50 bg-amber-400/15 px-1.5 py-0.5 text-[7.5px] font-bold uppercase leading-none tracking-normal text-amber-400 transition-colors hover:border-amber-300/70 hover:bg-amber-400/25 hover:text-amber-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300/60 sm:px-2 sm:text-[9.5px] sm:tracking-normal"
        >
          <BookOpen className="h-2.5 w-2.5 shrink-0" />
          <span>Guide</span>
        </button>
      </div>
    </div>
  );
});

/** Live status badge that also doubles as a 1-click force-refresh button. */
const LiveRefreshButton = memo(function LiveRefreshButton() {
  const [refreshing, setRefreshing] = useState(false);

  return (
    <button
      type="button"
      onClick={() => {
        setRefreshing(true);
        window.location.reload();
      }}
      className="group inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-1.5 sm:px-2.5 py-1 text-[11px] font-semibold text-emerald-400 transition-colors hover:border-emerald-400/55 hover:bg-emerald-500/20 hover:text-emerald-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400/50 cursor-pointer touch-manipulation"
      title="Auto-refresh enabled — click to force refresh now"
      aria-label="Live auto-refresh enabled — click to force refresh"
    >
      {refreshing ? (
        <RefreshCw className="h-3.5 w-3.5 animate-spin shrink-0" />
      ) : (
        <>
          <Radio className="h-3.5 w-3.5 animate-pulse shrink-0 group-hover:hidden" />
          <RefreshCw className="h-3.5 w-3.5 shrink-0 hidden group-hover:inline-block" />
        </>
      )}
      <span className="hidden sm:inline">Live</span>
      <span className="hidden md:inline text-emerald-300/80 group-hover:hidden">Auto-refresh</span>
      <span className="hidden md:group-hover:inline text-emerald-200">Force refresh</span>
    </button>
  );
});

const POST_TYPE_FILTERS: {
  type: PostType;
  label: string;
  shortLabel: string;
  urlSlug: string;
  description: string;
  accentClassName: string;
}[] = [
  { type: 'standard', label: 'MAIN WIRE', shortLabel: 'Main', urlSlug: 'main', description: '140+ global sources', accentClassName: 'text-zinc-200' },
  { type: 'editor-wire', label: 'EDITOR WIRE', shortLabel: 'Editor', urlSlug: 'editor', description: 'Hand-picked by the editor', accentClassName: 'text-cyan-300' },
  { type: 'code-wire', label: 'CODE WIRE', shortLabel: 'Code', urlSlug: 'code', description: '400+ open source projects', accentClassName: 'text-emerald-300' },
  { type: 'morning-wire', label: 'MORNING WIRE', shortLabel: 'Morning', urlSlug: 'morning', description: 'Tue–Sun at 12:30 UTC · Sat/Sun: 24/7 crypto, geopolitics, deadlines & Sun futures', accentClassName: 'text-amber-300' },
  { type: 'daily-wire', label: 'DAILY WIRE', shortLabel: 'Daily', urlSlug: 'daily', description: 'Daily at 21:30 UTC', accentClassName: 'text-orange-300' },
  { type: 'weekly-wire', label: 'WEEKLY WIRE', shortLabel: 'Weekly', urlSlug: 'weekly', description: 'Fridays at 21:45 UTC', accentClassName: 'text-purple-300' },
  { type: 'forward-wire', label: 'FORWARD WIRE', shortLabel: 'Forward', urlSlug: 'forward', description: 'Mondays at 11:15 UTC', accentClassName: 'text-rose-300' },
];
const POST_TYPE_FILTER_STORAGE_KEY = 'citadel-wire:visible-post-types';
const POST_TYPE_FILTER_MIGRATED_MORNING_KEY = 'citadel-wire:visible-post-types-v2-morning';

const POST_TYPE_BY_URL_ALIAS: Record<string, PostType> = {
  main: 'standard',
  standard: 'standard',
  editor: 'editor-wire',
  'editor-wire': 'editor-wire',
  code: 'code-wire',
  'code-wire': 'code-wire',
  morning: 'morning-wire',
  'morning-wire': 'morning-wire',
  daily: 'daily-wire',
  'daily-wire': 'daily-wire',
  weekly: 'weekly-wire',
  'weekly-wire': 'weekly-wire',
  forward: 'forward-wire',
  'forward-wire': 'forward-wire',
};

const POST_TYPE_TO_URL_SLUG: Record<PostType, string> = {
  standard: 'main',
  'live-wire': 'live',
  'editor-wire': 'editor',
  'code-wire': 'code',
  'morning-wire': 'morning',
  'daily-wire': 'daily',
  'weekly-wire': 'weekly',
  'forward-wire': 'forward',
};

function parsePostTypeParam(part: string): PostType | null {
  return POST_TYPE_BY_URL_ALIAS[part.trim().toLowerCase()] ?? null;
}

function getDefaultVisiblePostTypes(): Set<PostType> {
  return new Set(POST_TYPE_FILTERS.map(({ type }) => type));
}

function isAllPostTypesActive(set: Set<PostType>): boolean {
  return POST_TYPE_FILTERS.every(({ type }) => set.has(type));
}

function getStoredVisiblePostTypes(): Set<PostType> {
  if (typeof window === 'undefined') return getDefaultVisiblePostTypes();

  try {
    const raw = window.localStorage.getItem(POST_TYPE_FILTER_STORAGE_KEY);
    if (!raw) return getDefaultVisiblePostTypes();

    const storedTypes: unknown = JSON.parse(raw);
    if (!Array.isArray(storedTypes)) return getDefaultVisiblePostTypes();

    const allowedTypes = getDefaultVisiblePostTypes();
    const visibleTypes = storedTypes
      // Migrate legacy stored sets: the old LIVE WIRE toggle slot is now EDITOR WIRE.
      .map((type) => (type === 'live-wire' ? 'editor-wire' : type))
      .filter((type): type is PostType =>
        typeof type === 'string' && allowedTypes.has(type as PostType),
      );

    const nextSet = new Set(visibleTypes);

    // One-time migration for returning visitors who had all 6 pre-Morning-Wire types enabled:
    // automatically enable morning-wire so new Morning Wires aren't silently hidden.
    if (!window.localStorage.getItem(POST_TYPE_FILTER_MIGRATED_MORNING_KEY)) {
      const legacyDefaultTypes: PostType[] = [
        'standard',
        'editor-wire',
        'code-wire',
        'daily-wire',
        'weekly-wire',
        'forward-wire',
      ];
      if (legacyDefaultTypes.every((t) => nextSet.has(t))) {
        nextSet.add('morning-wire');
        saveStoredVisiblePostTypes(nextSet);
      }
      window.localStorage.setItem(POST_TYPE_FILTER_MIGRATED_MORNING_KEY, '1');
    }

    return nextSet;
  } catch {
    return getDefaultVisiblePostTypes();
  }
}

function saveStoredVisiblePostTypes(visiblePostTypes: Set<PostType>): void {
  if (typeof window === 'undefined') return;

  try {
    window.localStorage.setItem(POST_TYPE_FILTER_STORAGE_KEY, JSON.stringify(Array.from(visiblePostTypes)));
    window.localStorage.setItem(POST_TYPE_FILTER_MIGRATED_MORNING_KEY, '1');
  } catch {
    // Ignore storage failures; filters should still work for the current session.
  }
}

function readPreviousSeenTimestamp(): number | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(LAST_SEEN_WIRE_KEY);
    if (!raw) return null;
    const parsed = Number.parseInt(raw, 10);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
  } catch {
    return null;
  }
}

function writeLastSeenTimestamp(ts: number): void {
  if (typeof window === 'undefined' || !Number.isFinite(ts) || ts <= 0) return;
  try {
    window.localStorage.setItem(LAST_SEEN_WIRE_KEY, String(ts));
  } catch {
    // Ignore storage failures
  }
}

function PostSkeleton() {
  return (
    <div className="py-5 px-4 sm:px-6 border-t border-border/60">
      <div className="flex items-center gap-2 mb-3">
        <Skeleton className="h-3 w-28" />
        <Skeleton className="h-3 w-16" />
      </div>
      <div className="space-y-2">
        <Skeleton className="h-4 w-full" />
        <Skeleton className="h-4 w-11/12" />
        <Skeleton className="h-4 w-3/4" />
      </div>
    </div>
  );
}

interface IndexProps {
  editionSlug?: EditionSlug;
}

const Index = ({ editionSlug }: IndexProps = {}) => {
  const activeEdition = editionSlug ? EDITION_BY_SLUG[editionSlug] : null;
  const [searchParams, setSearchParams] = useSearchParams();
  const {
    data: posts,
    isLoading,
    isError,
    refetch,
  } = useCitadelFeed();
  const { savedIds, savedCount, toggleSaved } = useSavedWires();

  // Initialize filters from edition route or URL (?only=morning, ?saved=1, ?q=...) with localStorage fallback
  const [visiblePostTypes, setVisiblePostTypes] = useState<Set<PostType>>(() => {
    if (activeEdition) return new Set(activeEdition.postTypes);
    const onlyParam = searchParams.get('only');
    if (onlyParam) {
      const requested = onlyParam
        .split(',')
        .map(parsePostTypeParam)
        .filter((part): part is PostType => part !== null);
      if (requested.length > 0) return new Set(requested);
    }
    return getStoredVisiblePostTypes();
  });

  // Sync visible post types when navigating between / and /<edition> routes
  useEffect(() => {
    if (activeEdition) {
      setSavedOnly(false);
      setVisiblePostTypes(new Set(activeEdition.postTypes));
    } else if (!searchParams.get('only')) {
      setVisiblePostTypes(getStoredVisiblePostTypes());
    }
  }, [activeEdition, searchParams]);
  const navigate = useNavigate();
  const { theme, setTheme } = useTheme();
  const [, setSharedSpanIdx] = useSharedChartSpan();
  const { resetSlots } = useChartSlots();
  const [savedOnly, setSavedOnly] = useState<boolean>(() => searchParams.get('saved') === '1');
  const [feedDensity, setFeedDensity] = useLocalStorage<FeedDensity>('citadel-wire:feed-density', 'tape');
  const [filterMenuOpen, setFilterMenuOpen] = useState(false);
  const [commandBarOpen, setCommandBarOpen] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const handleOpenGuide = useCallback(() => setGuideOpen(true), []);
  const [commandChartKey, setCommandChartKey] = useState<ActiveChartKey | null>(null);
  const [searchFocused, setSearchFocused] = useState(false);
  const isMobile = useIsMobile();
  const [searchQuery, setSearchQuery] = useState(() => searchParams.get('q') ?? '');
  const [renderedCount, setRenderedCount] = useState(INITIAL_RENDER_COUNT);
  const [selectedIndex, setSelectedIndex] = useState<number>(-1);
  const searchInputRef = useRef<HTMLInputElement>(null);

  // Unread "caught up to here" marker from previous session + live arrival pill while scrolled down
  const [previousVisitNewestTs] = useState<number | null>(() => readPreviousSeenTimestamp());
  const sessionBaselineTsRef = useRef<number | null>(null);
  const [pendingNewWiresCount, setPendingNewWiresCount] = useState(0);

  const [archiveTotalPosts, setArchiveTotalPosts] = useState<number>(0);
  const [archiveSearchIndex, setArchiveSearchIndex] = useState<ArchiveSearchEntry[] | null>(null);
  const [isLoadingArchiveSearch, setIsLoadingArchiveSearch] = useState(false);
  const [archiveRenderedCount, setArchiveRenderedCount] = useState(25);
  const archiveSearchRequestedRef = useRef(false);

  // Fetch tiny ~1.9 KB /archive/index.json on mount so the search box displays the true total wire count.
  useEffect(() => {
    let cancelled = false;
    void fetchArchiveIndex().then((index) => {
      if (!cancelled && index && index.totalPosts > 0) {
        setArchiveTotalPosts(index.totalPosts);
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const warmArchiveSearchIndex = useCallback(() => {
    if (archiveSearchRequestedRef.current || archiveSearchIndex !== null) return;
    archiveSearchRequestedRef.current = true;
    setIsLoadingArchiveSearch(true);
    void fetchArchiveSearchIndex()
      .then((entries) => {
        setArchiveSearchIndex(entries);
        if (entries.length > 0) {
          setArchiveTotalPosts((prev) => Math.max(prev, entries.length));
        }
      })
      .finally(() => {
        setIsLoadingArchiveSearch(false);
      });
  }, [archiveSearchIndex]);

  const visiblePosts = useMemo(() => posts ?? [], [posts]);
  const searchableTotalCount = Math.max(visiblePosts.length, archiveTotalPosts, archiveSearchIndex?.length ?? 0);
  const indexedCountLabel = (searchableTotalCount > 0 ? searchableTotalCount : CITADEL_FEED_LIMIT).toLocaleString('en-US');
  const newestPostTs = visiblePosts[0]?.created_at ?? null;

  // Record session baseline once initial posts arrive, and detect live arrivals while scrolled down
  useEffect(() => {
    if (!newestPostTs) return;

    if (sessionBaselineTsRef.current === null) {
      sessionBaselineTsRef.current = newestPostTs;
      writeLastSeenTimestamp(newestPostTs);
      return;
    }

    if (newestPostTs > sessionBaselineTsRef.current) {
      const arrivedCount = visiblePosts.filter((post) => post.created_at > (sessionBaselineTsRef.current ?? 0)).length;
      if (typeof window !== 'undefined' && window.scrollY > 240) {
        setPendingNewWiresCount((prev) => Math.max(prev, arrivedCount));
      } else {
        sessionBaselineTsRef.current = newestPostTs;
        writeLastSeenTimestamp(newestPostTs);
        setPendingNewWiresCount(0);
      }
    }
  }, [newestPostTs, visiblePosts]);

  // Clear the floating "new wires" pill automatically if the user scrolls back to top
  useEffect(() => {
    if (pendingNewWiresCount === 0) return;
    const onScroll = () => {
      if (window.scrollY <= 160) {
        if (newestPostTs) {
          sessionBaselineTsRef.current = newestPostTs;
          writeLastSeenTimestamp(newestPostTs);
        }
        setPendingNewWiresCount(0);
      }
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, [pendingNewWiresCount, newestPostTs]);

  const scrollToNewWires = useCallback(() => {
    if (newestPostTs) {
      sessionBaselineTsRef.current = newestPostTs;
      writeLastSeenTimestamp(newestPostTs);
    }
    setPendingNewWiresCount(0);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [newestPostTs]);

  const normalizedSearchQuery = useDeferredValue(searchQuery.trim().toLowerCase());
  const searchTerms = useMemo(
    () => normalizedSearchQuery.split(/\s+/).filter(Boolean),
    [normalizedSearchQuery],
  );

  // Trigger full-archive search index load if page opened with ?q=... or user starts typing.
  useEffect(() => {
    if (searchQuery.trim().length > 0 && !savedOnly) {
      warmArchiveSearchIndex();
    }
  }, [searchQuery, savedOnly, warmArchiveSearchIndex]);

  const searchIndex = useMemo(
    () => visiblePosts.map((post) => {
      const type = getPostType(post);
      const typeLabel = type === 'standard' ? 'main wire' : type.replace('-', ' ');
      return { post, type, text: `${post.content}\n${typeLabel}`.toLowerCase() };
    }),
    [visiblePosts],
  );
  const filteredEntries = useMemo(
    () => searchIndex
      .filter(({ post, type, text }) => {
        if (savedOnly && !savedIds.has(post.id)) return false;
        // Live wires bypass the Show-bar filters entirely; search still applies.
        if (!savedOnly && type !== 'live-wire' && !visiblePostTypes.has(type)) return false;
        if (searchTerms.length > 0 && !searchTerms.every((term) => text.includes(term))) return false;
        return true;
      }),
    [searchIndex, visiblePostTypes, searchTerms, savedOnly, savedIds],
  );

  // Full-history matches from /archive/search-index.json beyond the loaded feed window
  const archiveSearchMatches = useMemo(() => {
    if (savedOnly || searchTerms.length === 0 || !archiveSearchIndex || archiveSearchIndex.length === 0) {
      return [];
    }
    const loadedIds = new Set(visiblePosts.map((p) => p.id));
    const matches: ArchiveSearchEntry[] = [];
    for (const entry of archiveSearchIndex) {
      if (loadedIds.has(entry.id)) continue;
      if (entry.type !== 'live-wire' && !visiblePostTypes.has(entry.type)) continue;
      const titleLower = entry.title.toLowerCase();
      if (!searchTerms.every((term) => entry.text.includes(term) || titleLower.includes(term))) {
        continue;
      }
      matches.push(entry);
    }
    return matches;
  }, [savedOnly, searchTerms, archiveSearchIndex, visiblePosts, visiblePostTypes]);

  const totalSearchMatches = filteredEntries.length + archiveSearchMatches.length;

  // Reset archive pagination when query/filter changes
  useEffect(() => {
    setArchiveRenderedCount(25);
  }, [normalizedSearchQuery, visiblePostTypes, savedOnly]);

  // Sync active search/filter state to URL query params for shareable links
  useEffect(() => {
    const next = new URLSearchParams();
    const trimmedSearch = searchQuery.trim();
    if (trimmedSearch) next.set('q', trimmedSearch);
    const matchesEditionDefault =
      activeEdition !== null &&
      visiblePostTypes.size === activeEdition.postTypes.length &&
      activeEdition.postTypes.every((type) => visiblePostTypes.has(type));
    if (savedOnly) {
      next.set('saved', '1');
    } else if (!matchesEditionDefault && !isAllPostTypesActive(visiblePostTypes) && visiblePostTypes.size > 0) {
      const slugs = Array.from(visiblePostTypes).map((type) => POST_TYPE_TO_URL_SLUG[type] ?? type);
      next.set('only', slugs.join(','));
    }
    const nextStr = next.toString();
    const curStr = searchParams.toString();
    if (nextStr !== curStr) {
      setSearchParams(next, { replace: true });
    }
  }, [activeEdition, searchQuery, visiblePostTypes, savedOnly, searchParams, setSearchParams]);

  // Reset rendered batch & keyboard selection when filter/search changes
  useEffect(() => {
    setRenderedCount(INITIAL_RENDER_COUNT);
    setSelectedIndex(-1);
  }, [visiblePostTypes, normalizedSearchQuery, savedOnly]);

  const hasMoreToRender = renderedCount < filteredEntries.length;
  const { ref: loadMoreRef, inView: loadMoreInView } = useInView({
    rootMargin: '800px 0px',
    skip: !hasMoreToRender,
  });

  useEffect(() => {
    if (loadMoreInView && hasMoreToRender) {
      setRenderedCount((count) => Math.min(count + RENDER_BATCH_SIZE, filteredEntries.length));
    }
  }, [loadMoreInView, hasMoreToRender, filteredEntries.length]);

  const renderedEntries = useMemo(
    () => filteredEntries.slice(0, renderedCount),
    [filteredEntries, renderedCount],
  );

  // Index of the first wire older than or equal to what the user saw on their previous visit
  const unreadDividerIndex = useMemo(() => {
    if (!previousVisitNewestTs || savedOnly || normalizedSearchQuery) return -1;
    const idx = renderedEntries.findIndex(({ post }) => post.created_at <= previousVisitNewestTs);
    // Only show divider if there is at least 1 genuinely newer wire above it
    return idx > 0 ? idx : -1;
  }, [previousVisitNewestTs, renderedEntries, savedOnly, normalizedSearchQuery]);

  // Keyboard shortcuts: '⌘K'/'Ctrl+K' opens Command Bar, '/' focuses search, 'j'/'k' step through wires, 'Enter' opens focused wire, 'Escape' clears
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setCommandBarOpen((open) => !open);
        return;
      }
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      const isTyping = Boolean(
        target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable),
      );

      if (event.key === '/' && !isTyping) {
        event.preventDefault();
        searchInputRef.current?.focus();
        searchInputRef.current?.select();
        return;
      }

      if (event.key === '?' && !isTyping) {
        event.preventDefault();
        setGuideOpen((open) => !open);
        return;
      }

      if (event.key === 'Escape') {
        if (isTyping && target === searchInputRef.current) {
          searchInputRef.current?.blur();
        } else if (selectedIndex >= 0) {
          setSelectedIndex(-1);
        }
        return;
      }

      if (isTyping || renderedEntries.length === 0) return;

      if (event.key === 'j' || event.key === 'k') {
        event.preventDefault();
        setSelectedIndex((current) => {
          const next = event.key === 'j'
            ? Math.min(current + 1, renderedEntries.length - 1)
            : Math.max(current - 1, 0);
          const targetId = renderedEntries[next]?.post.id;
          if (targetId) {
            const el = document.querySelector<HTMLElement>(`article[data-wire-id="${targetId}"]`);
            el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
          }
          return next;
        });
      } else if (event.key === 'Enter' && selectedIndex >= 0 && selectedIndex < renderedEntries.length) {
        const targetId = renderedEntries[selectedIndex]?.post.id;
        if (targetId) {
          const el = document.querySelector<HTMLElement>(`article[data-wire-id="${targetId}"]`);
          el?.click();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [renderedEntries, selectedIndex]);

  const soloPostType = useCallback((type: PostType) => {
    setSavedOnly(false);
    setVisiblePostTypes((current) => {
      // If already soloed on this type, restore all types
      const next = current.size === 1 && current.has(type)
        ? getDefaultVisiblePostTypes()
        : new Set<PostType>([type]);
      saveStoredVisiblePostTypes(next);
      return next;
    });
  }, []);

  const togglePostType = useCallback((type: PostType, altKey = false) => {
    if (altKey) {
      soloPostType(type);
      return;
    }
    setSavedOnly(false);
    setVisiblePostTypes((current) => {
      const next = new Set(current);
      if (next.has(type)) {
        next.delete(type);
      } else {
        next.add(type);
      }
      saveStoredVisiblePostTypes(next);
      return next;
    });
  }, [soloPostType]);

  const resetFilters = useCallback(() => {
    const all = getDefaultVisiblePostTypes();
    setSavedOnly(false);
    setVisiblePostTypes(all);
    saveStoredVisiblePostTypes(all);
    if (activeEdition) navigate('/');
  }, [activeEdition, navigate]);

  const hasCustomFilter = savedOnly || !isAllPostTypesActive(visiblePostTypes);

  const terminalCommands = useMemo(
    () =>
      buildTerminalCommands({
        onOpenMarket: (key) => setCommandChartKey(key),
        onSelectSpanIdx: (idx) => setSharedSpanIdx(idx),
        onSoloPostType: soloPostType,
        onResetFilters: resetFilters,
        onToggleSavedOnly: () => setSavedOnly((v) => !v),
        onSetDensity: (density) => setFeedDensity(density),
        onToggleTheme: () => setTheme(theme === 'light' ? 'dark' : 'light'),
        onResetChartSlots: resetSlots,
        onApplyFeedSearch: (q) => setSearchQuery(q),
        onOpenArchiveWire: (slug) => navigate(`/posts/${slug}`),
        onOpenGuide: () => window.setTimeout(() => setGuideOpen(true), 220),
        currentDensity: feedDensity,
        savedOnly,
        isLightMode: theme === 'light',
      }),
    [
      setSharedSpanIdx,
      soloPostType,
      resetFilters,
      setFeedDensity,
      setTheme,
      theme,
      resetSlots,
      navigate,
      feedDensity,
      savedOnly,
    ],
  );

  const inlineCommands = useMemo(
    () => matchTerminalCommands(terminalCommands, searchQuery, true).slice(0, 4),
    [terminalCommands, searchQuery],
  );

  const filterBadgeLabel = useMemo(() => {
    if (savedOnly) return 'Saved';
    if (isAllPostTypesActive(visiblePostTypes)) return 'All';
    if (visiblePostTypes.size === 1) {
      const only = Array.from(visiblePostTypes)[0];
      return POST_TYPE_FILTERS.find((item) => item.type === only)?.shortLabel ?? '1/6';
    }
    return `${visiblePostTypes.size}/${POST_TYPE_FILTERS.length}`;
  }, [savedOnly, visiblePostTypes]);

  const siteTitle = activeEdition
    ? activeEdition.pageTitle
    : 'CITADEL WIRE — Independent Global News and Markets';
  const siteDescription = activeEdition
    ? activeEdition.description
    : 'Independent, high signal global news wire covering geopolitics, markets, and tech — live 24/7 coverage.';
  const siteUrl = activeEdition
    ? `https://citadelwire.com${activeEdition.path}`
    : 'https://citadelwire.com';

  useSeoMeta({
    title: siteTitle,
    description: siteDescription,
    ogSiteName: 'CITADEL WIRE',
    ogTitle: siteTitle,
    ogDescription: siteDescription,
    ogUrl: siteUrl,
    ogImage: 'https://citadelwire.com/og-default.png?v=9',
    ogImageWidth: 1200,
    ogImageHeight: 630,
    ogType: 'website',
    twitterCard: 'summary_large_image',
    twitterTitle: siteTitle,
    twitterDescription: siteDescription,
    twitterImage: 'https://citadelwire.com/og-default.png?v=9',
  });

  return (
    <div className="min-h-screen bg-background safe-x">
      {/* Floating pill when live wires arrive while scrolled down */}
      {pendingNewWiresCount > 0 && (
        <div className="fixed top-[92px] sm:top-[146px] left-1/2 -translate-x-1/2 z-40">
          <button
            type="button"
            onClick={scrollToNewWires}
            className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/50 bg-background/95 px-3.5 py-1.5 text-xs font-bold text-amber-400 shadow-lg shadow-amber-500/15 hover:bg-amber-500/15 transition-colors"
          >
            <ArrowUp className="h-3.5 w-3.5" />
            <span>{pendingNewWiresCount} new {pendingNewWiresCount === 1 ? 'wire' : 'wires'}</span>
          </button>
        </div>
      )}

      {/* Three-column desktop layout: left & right chart rails start flush at the top beside the center header */}
      <div className="flex justify-center gap-6 xl:px-6">
        <ChartSidebar side="left" />

        {/* Center column — sticky header + main content */}
        <div className="w-full max-w-2xl min-w-0">
          {/* Sticky header: brand + live price ticker stay pinned; schedule sits below on mobile for extra reading room */}
          <header className="sticky top-0 z-50 safe-top bg-background/95 md:bg-background/85 md:backdrop-blur-md border-b border-border/40">
            {/* Top row: identity + refresh */}
            <div className="px-3 sm:px-6 pt-3 pb-2 flex items-center justify-between gap-1.5">
              <BrandIdentity />
              <div data-nosnippet="" className="flex items-center gap-1 sm:gap-2 shrink-0">
                <VisitorCounter />
                <LiveRefreshButton />
                <RssButton />
                <ThemeToggleButton />
                <DonateButton />
              </div>
            </div>

            {/* Ticker row */}
            <div data-nosnippet="" className="px-4 sm:px-6 pb-2 sm:pb-1.5 overflow-x-auto scrollbar-none">
              <TickerBar />
            </div>

            {/* Desktop/tablet global sessions + upcoming catalysts bar — pinned inside header */}
            <div data-nosnippet="" className="hidden sm:block">
              <DeskStatusBar
                posts={posts}
                onOpenForwardWire={(path, event) => navigate(path, { state: { event, fromFeed: true } })}
              />
            </div>
          </header>

          {/* Mobile global sessions + upcoming catalysts — scrolls away to preserve mobile reading viewport */}
          <div data-nosnippet="" className="sm:hidden border-b border-border/30 bg-background/60">
            <DeskStatusBar
              posts={posts}
              onOpenForwardWire={(path, event) => navigate(path, { state: { event, fromFeed: true } })}
            />
          </div>

          {/* Profile info — compact on mobile, full on desktop */}
          <ProfileMetaBar onOpenGuide={handleOpenGuide} />

          {/* Prediction Markets */}
          <div data-nosnippet="">
            <PolymarketSection />
          </div>

          {/* Podcast players */}
          <div data-nosnippet="">
            <PodcastLineup />
          </div>

          {/* Feed */}
          <main>
            {activeEdition && (
              <section className="border-b border-border/40 bg-muted/15 px-4 sm:px-6 py-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider leading-none ${activeEdition.badgeClassName}`}
                    >
                      {activeEdition.label}
                    </span>
                    <span className="font-mono text-[10.5px] text-muted-foreground/75">
                      {activeEdition.schedule}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 text-[11px]">
                    <a
                      href={activeEdition.rssPath}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-semibold text-muted-foreground hover:text-amber-400 transition-colors"
                    >
                      RSS
                    </a>
                    <span className="text-muted-foreground/30">·</span>
                    <Link
                      to="/"
                      className="font-semibold text-amber-500 dark:text-amber-400 hover:underline"
                    >
                      All Wires
                    </Link>
                  </div>
                </div>
                <p className="mt-1.5 text-xs text-muted-foreground leading-relaxed">
                  {activeEdition.description}
                </p>
              </section>
            )}
            {(() => {
              const filterMenuBody = (
                <div className="min-w-0 space-y-1.5">
                  {POST_TYPE_FILTERS.map(({ type, label, description, accentClassName }) => {
                    const isActive = !savedOnly && visiblePostTypes.has(type);
                    const isSoloed = !savedOnly && visiblePostTypes.size === 1 && visiblePostTypes.has(type);
                    return (
                      <div
                        key={type}
                        className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 transition-colors ${
                          isActive
                            ? 'border-amber-500/35 bg-amber-500/[0.06]'
                            : 'border-border/40 bg-muted/20 opacity-65'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => togglePostType(type)}
                          aria-pressed={isActive}
                          className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                        >
                          <span
                            className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border transition-colors ${
                              isActive
                                ? 'border-amber-400 bg-amber-400 text-zinc-950'
                                : 'border-border/70 bg-background'
                            }`}
                          >
                            {isActive && <Check className="h-3 w-3 stroke-[3]" />}
                          </span>
                          <div className="min-w-0">
                            <div className={`text-xs font-bold tracking-tight ${accentClassName}`}>
                              {label}
                            </div>
                            <div className="text-[11px] text-muted-foreground leading-snug">
                              {description}
                            </div>
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            soloPostType(type);
                            setFilterMenuOpen(false);
                          }}
                          className={`shrink-0 rounded-full border px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide transition-colors ${
                            isSoloed
                              ? 'border-amber-400/60 bg-amber-400/20 text-amber-300'
                              : 'border-border/50 bg-background/60 text-muted-foreground hover:border-amber-400/40 hover:text-foreground'
                          }`}
                        >
                          {isSoloed ? 'All' : 'Only'}
                        </button>
                      </div>
                    );
                  })}

                  {/* Saved wires row */}
                  <button
                    type="button"
                    onClick={() => {
                      setSavedOnly((v) => !v);
                      setFilterMenuOpen(false);
                    }}
                    aria-pressed={savedOnly}
                    className={`mt-2 flex w-full items-center justify-between rounded-xl border px-3 py-2 text-left transition-colors ${
                      savedOnly
                        ? 'border-amber-500/50 bg-amber-500/15'
                        : 'border-border/50 bg-muted/25 hover:bg-muted/40'
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
                      <Bookmark className={`h-4 w-4 text-amber-400 ${savedOnly ? 'fill-current' : ''}`} />
                      <div>
                        <div className="text-xs font-bold text-foreground">
                          Saved Wires{savedCount > 0 ? ` (${savedCount})` : ''}
                        </div>
                        <div className="text-[11px] text-muted-foreground">
                          Show only wires you bookmarked on this device
                        </div>
                      </div>
                    </div>
                    {savedOnly && <Check className="h-4 w-4 text-amber-400 shrink-0" />}
                  </button>
                </div>
              );

              const filterTriggerClassName = `inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[10px] sm:text-[11px] font-semibold leading-none transition-colors ${
                hasCustomFilter && !savedOnly
                  ? 'border-amber-500/50 bg-amber-500/15 text-amber-300'
                  : 'border-border/60 bg-muted/30 text-foreground/85 hover:bg-muted/50'
              }`;

              return (
                <div className="px-4 sm:px-6 py-2.5 border-b border-border/30">
                  {/* Search / Command Bar + Tape | Full toggle + Filters + Saved (2 tidy rows on mobile, 1 row on desktop) */}
                  <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                    <div className="flex min-w-0 flex-1 items-center gap-1.5">
                      <Search className="h-3.5 w-3.5 shrink-0 text-muted-foreground/50" />
                      <input
                        ref={searchInputRef}
                        type="search"
                        value={searchQuery}
                        onFocus={() => {
                          setSearchFocused(true);
                          warmArchiveSearchIndex();
                        }}
                        onBlur={() => setSearchFocused(false)}
                        onKeyDown={(event) => {
                          if (event.key === 'Enter' && inlineCommands.length > 0) {
                            event.preventDefault();
                            inlineCommands[0].run();
                            setSearchQuery('');
                            searchInputRef.current?.blur();
                          }
                        }}
                        onChange={(event) => setSearchQuery(event.target.value)}
                        placeholder={
                          isMobile
                            ? `Search ${indexedCountLabel} wires or BTC, 5Y, tape…`
                            : `Search ${indexedCountLabel} wires or command (BTC, NVDA, 5Y, tape, editor…)`
                        }
                        aria-label={`Search ${indexedCountLabel} wires or enter a terminal command`}
                        title={`Search all ${indexedCountLabel} wires or type a command like BTC, 5Y, tape, editor (press / or ⌘K)`}
                        className="h-7 min-w-0 flex-1 border-0 bg-transparent p-0 text-xs text-foreground/90 outline-none ring-0 placeholder:text-muted-foreground/45 focus:outline-none focus:ring-0"
                      />
                      {normalizedSearchQuery && (
                        <span className="inline-flex shrink-0 items-center gap-1 text-[10px] font-semibold tabular-nums text-amber-400/90">
                          {isLoadingArchiveSearch && <Loader2 className="h-2.5 w-2.5 animate-spin" />}
                          <span>
                            {totalSearchMatches.toLocaleString('en-US')} {totalSearchMatches === 1 ? 'match' : 'matches'}
                          </span>
                        </span>
                      )}
                      {searchQuery && (
                        <button
                          type="button"
                          onClick={() => setSearchQuery('')}
                          className="shrink-0 rounded-full px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-muted-foreground/60 transition-colors hover:bg-muted/40 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300/40"
                          aria-label="Clear post search"
                        >
                          Clear
                        </button>
                      )}
                    </div>

                    <div className="flex items-center justify-between sm:justify-end gap-1.5 shrink-0">
                      {/* Explicit Tape | Full segmented density switch (always labeled on mobile & desktop) */}
                      <div
                        role="group"
                        aria-label="Wire display mode"
                        className="inline-flex items-center rounded-full border border-border/60 bg-muted/30 p-0.5 shrink-0"
                      >
                        <button
                          type="button"
                          onClick={() => setFeedDensity('tape')}
                          aria-pressed={feedDensity === 'tape'}
                          title="Headline-only Tape view (click any row to expand)"
                          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[10.5px] font-bold leading-none transition-colors touch-manipulation select-none ${
                            feedDensity === 'tape'
                              ? 'bg-amber-500/20 text-amber-300 shadow-sm'
                              : 'text-muted-foreground/70 hover:text-foreground'
                          }`}
                        >
                          <List className="h-2.5 w-2.5 shrink-0" />
                          <span>Tape</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setFeedDensity('full')}
                          aria-pressed={feedDensity === 'full'}
                          title="Full editorial cards"
                          className={`inline-flex items-center rounded-full px-2.5 py-1 text-[10.5px] font-bold leading-none transition-colors touch-manipulation select-none ${
                            feedDensity === 'full'
                              ? 'bg-foreground/15 text-foreground shadow-sm'
                              : 'text-muted-foreground/70 hover:text-foreground'
                          }`}
                        >
                          <span>Full</span>
                        </button>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => setCommandBarOpen(true)}
                          aria-label="Open command bar (⌘K)"
                          title="Open Command Bar (⌘K / Ctrl+K)"
                          className="hidden sm:inline-flex items-center gap-1 rounded-full border border-border/60 bg-muted/30 px-2 py-1 font-mono text-[10px] font-bold leading-none text-muted-foreground hover:border-amber-400/50 hover:text-foreground transition-colors"
                        >
                          <Terminal className="h-2.5 w-2.5 text-amber-400/80" />
                          <span>⌘K</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => setFilterMenuOpen(true)}
                          aria-label={`Wire filters (${filterBadgeLabel})`}
                          aria-expanded={filterMenuOpen}
                          className={filterTriggerClassName}
                        >
                          <SlidersHorizontal className="h-3 w-3" />
                          <span>{filterBadgeLabel}</span>
                          <ChevronDown className={`h-3 w-3 opacity-60 transition-transform ${filterMenuOpen ? 'rotate-180' : ''}`} />
                        </button>

                        <button
                          type="button"
                          onClick={() => setSavedOnly((v) => !v)}
                          aria-pressed={savedOnly}
                          aria-label={savedCount > 0 ? `Saved wires (${savedCount})` : 'Saved wires'}
                          title="Show bookmarked wires"
                          className={`inline-flex items-center gap-1 rounded-full border px-2 py-1 text-[10px] sm:text-[11px] font-semibold leading-none transition-colors ${
                            savedOnly
                              ? 'border-amber-500/50 bg-amber-500/20 text-amber-300'
                              : 'border-border/60 bg-muted/30 text-muted-foreground hover:text-foreground'
                          }`}
                        >
                          <Bookmark className={`h-3 w-3 ${savedOnly ? 'fill-current' : ''}`} />
                          {savedCount > 0 && <span className="tabular-nums">{savedCount}</span>}
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Inline command chips when search text matches a command */}
                  {inlineCommands.length > 0 && (
                    <div className="mt-2 flex flex-wrap items-center gap-1.5">
                      {inlineCommands.map((cmd, idx) => (
                        <button
                          key={cmd.id}
                          type="button"
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => {
                            cmd.run();
                            setSearchQuery('');
                            searchInputRef.current?.blur();
                          }}
                          className={`inline-flex items-center gap-1.5 rounded-lg border px-2 py-1 text-[10.5px] font-semibold transition-colors touch-manipulation ${
                            idx === 0
                              ? 'border-amber-500/45 bg-amber-500/15 text-amber-300 hover:bg-amber-500/25'
                              : 'border-border/50 bg-muted/25 text-foreground/85 hover:bg-muted/50'
                          }`}
                        >
                          <CornerDownLeft className="h-2.5 w-2.5 shrink-0 opacity-75" />
                          <span>{cmd.label}</span>
                          <span className="rounded bg-background/50 px-1 py-0.5 font-mono text-[9px] text-muted-foreground">
                            {cmd.badge}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}

                  {/* Contextual command help hint when search bar is focused & empty */}
                  {searchFocused && !searchQuery && (
                    <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-[10px] text-muted-foreground/55">
                      <span>
                        Commands:{' '}
                        <span className="font-mono text-foreground/70">BTC</span> ·{' '}
                        <span className="font-mono text-foreground/70">NVDA</span> ·{' '}
                        <span className="font-mono text-foreground/70">5Y</span> ·{' '}
                        <span className="font-mono text-foreground/70">tape</span> ·{' '}
                        <span className="font-mono text-foreground/70">editor</span> ·{' '}
                        <span className="font-mono text-foreground/70">saved</span> — press{' '}
                        <span className="font-mono text-foreground/70">↵</span> to run
                      </span>
                      <button
                        type="button"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => setCommandBarOpen(true)}
                        className="font-mono text-[9.5px] text-amber-400/80 hover:text-amber-300 transition-colors"
                      >
                        ⌘K full palette
                      </button>
                    </div>
                  )}

                  {/* Mobile: Bottom Sheet · Desktop/Tablet/Landscape: Centered Dialog (never clipped on short screens) */}
                  {isMobile ? (
                    <Sheet open={filterMenuOpen} onOpenChange={setFilterMenuOpen}>
                      <SheetContent
                        side="bottom"
                        className="rounded-t-2xl max-h-[85dvh] overflow-y-auto px-4 pb-8 pt-5"
                        onOpenAutoFocus={(event) => event.preventDefault()}
                      >
                        <SheetHeader className="pb-3 text-left">
                          <div className="flex items-center justify-between pr-8">
                            <SheetTitle className="text-base font-bold">Filter Wires</SheetTitle>
                            {hasCustomFilter && (
                              <button
                                type="button"
                                onClick={resetFilters}
                                className="inline-flex items-center gap-1 rounded-full border border-border/60 bg-muted/40 px-2.5 py-1 text-[11px] font-semibold text-foreground hover:bg-muted/70 transition-colors"
                              >
                                <RotateCcw className="h-3 w-3" />
                                <span>Reset All</span>
                              </button>
                            )}
                          </div>
                        </SheetHeader>
                        {filterMenuBody}
                      </SheetContent>
                    </Sheet>
                  ) : (
                    <Dialog open={filterMenuOpen} onOpenChange={setFilterMenuOpen}>
                      <DialogContent
                        className="sm:max-w-[380px] max-h-[85dvh] overflow-y-auto rounded-2xl p-5"
                        onOpenAutoFocus={(event) => event.preventDefault()}
                      >
                        <DialogHeader className="pb-1 text-left">
                          <div className="flex items-center justify-between pr-8">
                            <DialogTitle className="text-base font-bold">Filter Wires</DialogTitle>
                            {hasCustomFilter && (
                              <button
                                type="button"
                                onClick={resetFilters}
                                className="inline-flex items-center gap-1 rounded-full border border-border/60 bg-muted/40 px-2.5 py-1 text-[11px] font-semibold text-foreground hover:bg-muted/70 transition-colors"
                              >
                                <RotateCcw className="h-3 w-3" />
                                <span>Reset All</span>
                              </button>
                            )}
                          </div>
                        </DialogHeader>
                        {filterMenuBody}
                        <p className="pt-2 border-t border-border/30 text-[11px] text-muted-foreground/70">
                          Shortcuts: <kbd className="font-mono text-foreground/80">/</kbd> search · <kbd className="font-mono text-foreground/80">j</kbd>/<kbd className="font-mono text-foreground/80">k</kbd> navigate
                        </p>
                      </DialogContent>
                    </Dialog>
                  )}
                </div>
              );
            })()}
            {isError && visiblePosts.length > 0 && (
              <div role="status" className="px-4 py-2 text-xs text-muted-foreground sm:px-6">
                Showing saved wires. Live sync could not finish.{' '}
                <button onClick={() => refetch()} className="font-medium text-primary underline underline-offset-2">Retry</button>
              </div>
            )}
            {isLoading ? (
              <div>
                {Array.from({ length: 8 }).map((_, i) => (
                  <PostSkeleton key={i} />
                ))}
              </div>
            ) : isError && visiblePosts.length === 0 ? (
              <div className="py-16 px-4 text-center">
                <p className="text-muted-foreground text-sm">
                  Failed to load posts. Please try again.
                </p>
                <button
                  onClick={() => refetch()}
                  className="mt-3 text-sm font-medium text-primary hover:underline"
                >
                  Retry
                </button>
              </div>
            ) : visiblePosts.length > 0 ? (
              renderedEntries.length > 0 || archiveSearchMatches.length > 0 ? (
                <div>
                  {renderedEntries.map(({ post, type }, index) => (
                    <Fragment key={post.id}>
                      {index === unreadDividerIndex && (
                        <div className="flex items-center gap-3 px-4 sm:px-6 py-2 bg-amber-500/[0.06] border-y border-amber-500/25">
                          <span className="h-px flex-1 bg-amber-500/25" />
                          <span className="text-[9px] font-bold uppercase tracking-widest text-amber-400">
                            Caught up to your last visit
                          </span>
                          <span className="h-px flex-1 bg-amber-500/25" />
                        </div>
                      )}
                      <PostCard
                        event={post}
                        postType={type}
                        isFirst={index === 0}
                        highlightQuery={normalizedSearchQuery}
                        isSaved={savedIds.has(post.id)}
                        onToggleSaved={toggleSaved}
                        isSelected={index === selectedIndex}
                        density={feedDensity}
                      />
                    </Fragment>
                  ))}
                  {hasMoreToRender && (
                    <div ref={loadMoreRef} className="py-6 text-center">
                      <button
                        type="button"
                        onClick={() => setRenderedCount((count) => Math.min(count + RENDER_BATCH_SIZE, filteredEntries.length))}
                        className="text-xs font-semibold text-muted-foreground/60 hover:text-foreground transition-colors"
                      >
                        Show more wires ({filteredEntries.length - renderedEntries.length} remaining)
                      </button>
                    </div>
                  )}
                  {archiveSearchMatches.length > 0 && (
                    <section className="border-t border-border/50 px-4 py-5 sm:px-6">
                      <div className="mb-3 flex items-center justify-between gap-2">
                        <span className="text-[10px] font-bold uppercase tracking-widest text-amber-400/90">
                          Older Archive Matches ({archiveSearchMatches.length.toLocaleString('en-US')})
                        </span>
                        <span className="text-[10px] text-muted-foreground/60">
                          Full {indexedCountLabel}-wire archive
                        </span>
                      </div>
                      <div className="space-y-2">
                        {archiveSearchMatches.slice(0, archiveRenderedCount).map((entry) => {
                          const accentClass =
                            POST_TYPE_FILTERS.find((f) => f.type === entry.type)?.accentClassName ?? 'text-amber-300';
                          return (
                            <Link
                              key={entry.id}
                              to={`/posts/${entry.slug}`}
                              className="block rounded-xl border border-border/50 bg-muted/20 px-3.5 py-2.5 transition-colors hover:border-amber-400/40 hover:bg-muted/40"
                            >
                              <div className="flex items-center justify-between gap-2 text-[10px] text-muted-foreground">
                                <span className={`font-bold uppercase tracking-wider ${accentClass}`}>
                                  {entry.type === 'standard' ? 'MAIN WIRE' : entry.type.replace('-', ' ').toUpperCase()}
                                </span>
                                <span className="tabular-nums">
                                  {format(new Date(entry.created_at * 1000), 'MMM d, yyyy')}
                                </span>
                              </div>
                              <p className="mt-1 text-xs font-bold text-foreground leading-snug">
                                {entry.title}
                              </p>
                              {entry.snippet && (
                                <p className="mt-0.5 line-clamp-2 text-[11px] text-muted-foreground leading-relaxed">
                                  {entry.snippet}
                                </p>
                              )}
                            </Link>
                          );
                        })}
                      </div>
                      {archiveRenderedCount < archiveSearchMatches.length && (
                        <div className="mt-4 text-center">
                          <button
                            type="button"
                            onClick={() => setArchiveRenderedCount((count) => count + 50)}
                            className="inline-flex items-center gap-1.5 rounded-full border border-border/60 bg-muted/25 px-4 py-1.5 text-xs font-semibold text-foreground hover:border-amber-500/40 hover:bg-amber-500/10 transition-colors"
                          >
                            Show more archive matches ({(archiveSearchMatches.length - archiveRenderedCount).toLocaleString('en-US')} remaining)
                          </button>
                        </div>
                      )}
                    </section>
                  )}
                </div>
              ) : (
                <div className="py-16 px-4 text-center space-y-3">
                  <p className="text-muted-foreground text-sm">
                    {savedOnly
                      ? 'No saved wires yet. Click the bookmark icon on any wire to save it here.'
                      : normalizedSearchQuery
                        ? isLoadingArchiveSearch
                          ? `Searching all ${indexedCountLabel} wires…`
                          : `No matches across ${indexedCountLabel} wires.`
                        : 'No posts match the selected filters.'}
                  </p>
                  {hasCustomFilter && (
                    <div className="flex flex-wrap items-center justify-center gap-3">
                      <button
                        type="button"
                        onClick={resetFilters}
                        className="text-xs font-semibold text-amber-400 hover:underline"
                      >
                        Show all wires
                      </button>
                    </div>
                  )}
                </div>
              )
            ) : (
              <div className="py-16 px-4 text-center">
                <p className="text-muted-foreground text-sm">
                  No posts yet. Check back later.
                </p>
              </div>
            )}
          </main>

          {/* Footer — extra bottom padding so content clears the floating mini audio player */}
          <footer className="px-4 sm:px-6 pt-7 pb-20 mt-4 border-t border-border/20 space-y-3">
            <nav
              aria-label="CITADEL WIRE editions and feeds"
              className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1.5 text-[11px] font-medium text-muted-foreground/60"
            >
              {EDITIONS.map((edition) => (
                <Link
                  key={edition.slug}
                  to={edition.path}
                  className={
                    activeEdition?.slug === edition.slug
                      ? 'text-foreground font-semibold'
                      : 'hover:text-foreground transition-colors'
                  }
                >
                  {edition.shortLabel}
                </Link>
              ))}
              <span className="text-muted-foreground/25" aria-hidden="true">·</span>
              <Link to="/about" className="hover:text-foreground transition-colors">
                About
              </Link>
              <a href="/llms.txt" className="hover:text-foreground transition-colors">
                llms.txt
              </a>
              <a href="/latest.md" className="hover:text-foreground transition-colors">
                Markdown
              </a>
              <a href="/feed.xml" className="hover:text-foreground transition-colors">
                RSS
              </a>
            </nav>
            <p className="text-[11px] text-muted-foreground/30 text-center">
              Vibed with{' '}
              <a
                href="https://shakespeare.diy"
                target="_blank"
                rel="noopener noreferrer"
                className="hover:text-muted-foreground/50 transition-colors underline underline-offset-2"
              >
                Shakespeare
              </a>
            </p>
          </footer>
        </div>

        <ChartSidebar side="right" />
      </div>

      {/* Floating mini podcast player when an episode is playing */}
      <StickyAudioBar />

      {/* ⌘K Command Bar & Command-triggered Chart Modal */}
      <TerminalCommandBar
        open={commandBarOpen}
        onOpenChange={setCommandBarOpen}
        commands={terminalCommands}
        archiveIndex={archiveSearchIndex}
        onWarmArchive={warmArchiveSearchIndex}
        onOpenMarket={(key) => setCommandChartKey(key)}
        onApplyFeedSearch={(q) => setSearchQuery(q)}
        onOpenArchiveWire={(slug) => navigate(`/posts/${slug}`)}
        indexedCountLabel={indexedCountLabel}
      />
      <MarketChartModal
        activeKey={commandChartKey}
        onActiveKeyChange={setCommandChartKey}
      />
      <SiteGuideModal
        open={guideOpen}
        onOpenChange={setGuideOpen}
        indexedCountLabel={indexedCountLabel}
        currentDensity={feedDensity}
        onOpenCommandBar={() => setCommandBarOpen(true)}
        onOpenBtcChart={() => setCommandChartKey('BTC')}
        onOpenFilters={() => setFilterMenuOpen(true)}
        onFocusSearch={() => {
          searchInputRef.current?.focus();
          searchInputRef.current?.select();
        }}
        onToggleDensity={() => setFeedDensity((prev) => (prev === 'tape' ? 'full' : 'tape'))}
      />
    </div>
  );
};

export default Index;
