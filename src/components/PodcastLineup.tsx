import { memo, useCallback, useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ChevronDown, Headphones } from 'lucide-react';
import { formatDistanceToNow } from 'date-fns';
import { useRSSEpisode, type RSSEpisode } from '@/hooks/useRSSEpisode';
import { useLocalStorage } from '@/hooks/useLocalStorage';
import { AudioPlayer, AudioPlayerSkeleton } from '@/components/AudioPlayer';
import { cn } from '@/lib/utils';

type AccentColor = React.ComponentProps<typeof AudioPlayer>['accentColor'];

interface PodcastConfig {
  id: string;
  feedUrl: string;
  label: string;
  allEpisodesUrl: string;
  accentColor: AccentColor;
  predicate?: (episode: RSSEpisode) => boolean;
  titleTransform?: (title: string) => string;
}

const PODCASTS: PodcastConfig[] = [
  {
    id: 'dispatch',
    feedUrl: 'https://serve.podhome.fm/rss/c90e609a-df1e-596a-bd5e-57bcc8aad6cc',
    label: 'Latest Dispatch',
    allEpisodesUrl: 'https://citadeldispatch.com',
    accentColor: 'purple',
  },
  {
    id: 'rhr',
    feedUrl: 'https://feeds.fountain.fm/0EAzqUaM4qqanDr1qNuK',
    label: 'Latest Recap',
    allEpisodesUrl: 'https://rhr.tv',
    accentColor: 'orange',
    titleTransform: (title) => title.replace(/RABBIT HOLE RECAP/gi, 'RHR'),
  },
  {
    id: 'jms',
    feedUrl: 'https://anchor.fm/s/e29097f4/podcast/rss',
    label: 'Latest JMS',
    allEpisodesUrl: 'https://podcasters.spotify.com/pod/show/thejackmallersshow',
    accentColor: 'emerald',
    predicate: (episode) => {
      const title = episode.title.trim();
      return !/^lesson\b/i.test(title) && !/^ask jack\b/i.test(title);
    },
  },
  {
    id: 'tftc',
    feedUrl: 'https://feeds.fountain.fm/ZwwaDULvAj0yZvJ5kdB9',
    label: 'Latest Ten31',
    allEpisodesUrl: 'https://fountain.fm/show/V71wG3DhMtF9fDqaJRWX',
    accentColor: 'sky',
    predicate: (episode) => episode.title.toLowerCase().includes('ten31 timestamp'),
    titleTransform: (title) => title.replace(/^Ten31 Timestamp:\s*/i, ''),
  },
  {
    id: 'no-solutions',
    feedUrl: 'https://sovereignengineering.io/dialogues.xml',
    label: 'Latest No Solutions',
    allEpisodesUrl: 'https://sovereignengineering.io/podcast',
    accentColor: 'emerald',
  },
  {
    id: 'hell-money',
    feedUrl: 'https://anchor.fm/s/9968c7a4/podcast/rss',
    label: 'Latest Hell Money',
    allEpisodesUrl: 'https://hellpodcast.money',
    accentColor: 'rose',
  },
  {
    id: 'blockspace',
    feedUrl: 'https://rss.beehiiv.com/podcasts/019dbc32-d0bc-72d2-a970-951247013bb3.xml',
    label: 'Latest Blockspace',
    allEpisodesUrl: 'https://newsletter.blockspacemedia.com/',
    accentColor: 'amber',
  },
  {
    id: 'ungovernable',
    feedUrl: 'https://serve.podhome.fm/rss/23c0e268-b6a5-4ae7-b73a-1bb0cf853978',
    label: 'Latest Ungovernable',
    allEpisodesUrl: 'https://serve.podhome.fm/ungovernable',
    accentColor: 'emerald',
  },
  {
    id: 'all-in',
    feedUrl: 'https://allinchamathjason.libsyn.com/rss',
    label: 'Latest All-In',
    allEpisodesUrl: 'http://allinchamathjason.libsyn.com/website',
    accentColor: 'rose',
    predicate: (episode) => !/^\s*[^:]{2,80}\s*:\s+/u.test(episode.title),
  },
  {
    id: 'tbpn',
    feedUrl: 'https://feeds.transistor.fm/technology-brother',
    label: 'Latest TBPN',
    allEpisodesUrl: 'https://www.tbpn.com',
    accentColor: 'lime',
    predicate: (episode) => episode.title.toLowerCase().includes('diet tbpn'),
    titleTransform: (title) => title.replace(/\s*\|\s*Diet TBPN\s*$/i, ''),
  },
  {
    id: 'pbj',
    feedUrl: 'https://feeds.fountain.fm/UnefO3pkSLLDwIGz0Xq1',
    label: 'Latest PBJ',
    allEpisodesUrl: 'https://presidiobitcoin.substack.com/podcast',
    accentColor: 'amber',
  },
  {
    id: 'this-week-in-bitcoin',
    feedUrl: 'https://feeds.jupiterbroadcasting.com/twib',
    label: 'Latest This Week in Bitcoin',
    allEpisodesUrl: 'https://www.thisweekinbitcoin.show',
    accentColor: 'orange',
  },
  {
    id: 'bitcast',
    feedUrl: 'https://serve.podhome.fm/rss/50244b8d-e1ba-4474-8ae2-86b9688e5c78',
    label: 'Latest Bitcast',
    allEpisodesUrl: 'https://btcsessions.live/',
    accentColor: 'sky',
  },
  {
    id: 'tangents',
    feedUrl: 'https://serve.podhome.fm/rss/9cae0ad6-8f59-493e-b74b-85e389eccada',
    label: 'Latest Tangents',
    allEpisodesUrl: 'https://tangentsdaily.substack.com',
    accentColor: 'sky',
  },
  {
    id: 'opt-out',
    feedUrl: 'https://rss.buzzsprout.com/1790481.rss',
    label: 'Latest Opt Out',
    allEpisodesUrl: 'https://optoutpod.com/',
    accentColor: 'purple',
  },
  {
    id: 'watchman-privacy',
    feedUrl: 'https://watchmanprivacy.libsyn.com/rss',
    label: 'Latest Escape The Technocracy',
    allEpisodesUrl: 'https://watchmanprivacy.com',
    accentColor: 'sky',
  },
  {
    id: 'fifth-column',
    feedUrl: 'https://api.substack.com/feed/podcast/815642.rss',
    label: 'Latest Fifth Column',
    allEpisodesUrl: 'https://www.wethefifth.com/podcast',
    accentColor: 'zinc',
    predicate: (episode) => !episode.title.toLowerCase().includes('members only'),
  },
  {
    id: 'dwarkesh',
    feedUrl: 'https://api.substack.com/feed/podcast/69345.rss',
    label: 'Latest Dwarkesh',
    allEpisodesUrl: 'https://www.dwarkesh.com/podcast',
    accentColor: 'zinc',
  },
  {
    id: 'what-bitcoin-did',
    feedUrl: 'https://feeds.fountain.fm/UZSKQcrOnhqYS1JopxGg',
    label: 'Latest WBD',
    allEpisodesUrl: 'https://www.whatbitcoindid.com',
    accentColor: 'orange',
  },
  {
    id: 'slp',
    feedUrl: 'https://anchor.fm/s/7d083a4/podcast/rss',
    label: 'Latest SLP',
    allEpisodesUrl: 'https://www.stephanlivera.com/',
    accentColor: 'amber',
  },
  {
    id: 'btc-sessions',
    feedUrl: 'https://anchor.fm/s/11e95d20/podcast/rss',
    label: 'Latest BTC Sessions',
    allEpisodesUrl: 'https://www.btcsessions.ca/',
    accentColor: 'orange',
  },
  {
    id: 'tftc-main',
    feedUrl: 'https://feeds.fountain.fm/ZwwaDULvAj0yZvJ5kdB9',
    label: 'Latest TFTC',
    allEpisodesUrl: 'https://tftc.io',
    accentColor: 'purple',
    predicate: (episode) => !episode.title.toLowerCase().includes('ten31 timestamp'),
  },
  {
    id: 'the-bitcoin-podcast',
    feedUrl: 'https://media.rss.com/bitcoinpodcast/feed.xml',
    label: 'LATEST TBP',
    allEpisodesUrl: 'https://podcastindex.org/podcast/6443613',
    accentColor: 'orange',
  },
];

// Priority shows fetch immediately to populate the top 2 preview slots quickly;
// remaining shows wait briefly until the browser is idle (or the user expands)
// so 20+ RSS fetches don't contend with the initial news feed render.
const PRIORITY_PODCAST_COUNT = 6;
const STATIC_PODCASTS_MAX_AGE_MS = 2 * 60 * 60 * 1000;

interface StaticPodcastsPayload {
  updatedAt: number;
  episodes: Record<string, RSSEpisode>;
}

function useStaticPodcastsSnapshot(enabled: boolean) {
  return useQuery<StaticPodcastsPayload | null>({
    queryKey: ['static-podcasts-snapshot'],
    enabled,
    queryFn: async ({ signal }) => {
      try {
        const res = await fetch('/podcasts.json', {
          signal: AbortSignal.any([signal, AbortSignal.timeout(3000)]),
        });
        if (!res.ok) return null;
        const data: unknown = await res.json();
        if (!data || typeof data !== 'object') return null;
        const payload = data as Partial<StaticPodcastsPayload>;
        if (
          typeof payload.updatedAt === 'number' &&
          Date.now() - payload.updatedAt <= STATIC_PODCASTS_MAX_AGE_MS &&
          payload.episodes &&
          typeof payload.episodes === 'object' &&
          Object.keys(payload.episodes).length > 0
        ) {
          return {
            updatedAt: payload.updatedAt,
            episodes: payload.episodes,
          };
        }
        return null;
      } catch {
        return null;
      }
    },
    staleTime: 15 * 60 * 1000,
    gcTime: 60 * 60 * 1000,
    retry: 0,
    refetchOnMount: false,
  });
}

interface PodcastShowPlayerProps {
  config: PodcastConfig;
  onVisibilityChange: (id: string, visible: boolean) => void;
  preloadMetadata: boolean;
  fetchEnabled: boolean;
  /** When static /podcasts.json is fresh, use its pre-fetched episode (or null if show has no recent ep). */
  staticMode: boolean;
  staticEpisode?: RSSEpisode | null;
}

const PodcastShowPlayer = memo(function PodcastShowPlayer({
  config,
  onVisibilityChange,
  preloadMetadata,
  fetchEnabled,
  staticMode,
  staticEpisode,
}: PodcastShowPlayerProps) {
  const { data: liveEpisode, isLoading: liveLoading } = useRSSEpisode(
    config.feedUrl,
    config.predicate,
    config.id,
    !staticMode && fetchEnabled,
  );
  const episode = staticMode ? (staticEpisode ?? null) : (liveEpisode ?? null);
  const isLoading = staticMode ? false : liveLoading;
  const isVisible = (!staticMode && !fetchEnabled) || isLoading || Boolean(episode);

  useEffect(() => {
    onVisibilityChange(config.id, isVisible);
  }, [config.id, isVisible, onVisibilityChange]);

  if ((!staticMode && !fetchEnabled) || isLoading) {
    return (
      <div className="px-4 sm:px-6 py-1.5">
        <AudioPlayerSkeleton />
      </div>
    );
  }

  if (!episode) return null;

  const timeLabel = episode.pubDate
    ? formatDistanceToNow(new Date(episode.pubDate), { addSuffix: true })
    : '';

  return (
    <div className="px-4 sm:px-6 py-1.5">
      <AudioPlayer
        label={config.label}
        title={staticMode ? episode.title : (config.titleTransform ? config.titleTransform(episode.title) : episode.title)}
        mp3Url={episode.mp3Url}
        timeLabel={timeLabel}
        allEpisodesUrl={config.allEpisodesUrl}
        accentColor={config.accentColor}
        storageKey={`${config.id}:${episode.guid}`}
        preloadMetadata={preloadMetadata}
      />
    </div>
  );
});

export const PodcastLineup = memo(function PodcastLineup() {
  const [expanded, setExpanded] = useState(false);
  const [collapsed, setCollapsed] = useLocalStorage<boolean>('citadel-wire:section-collapsed:podcasts', true);
  const [deferredReady, setDeferredReady] = useState(false);
  const [visibleIds, setVisibleIds] = useState<Set<string>>(() => new Set(PODCASTS.map(({ id }) => id)));
  const staticSnapshot = useStaticPodcastsSnapshot(!collapsed);
  const hasFreshStaticSnapshot = Boolean(staticSnapshot.data);
  const snapshotResolved = !staticSnapshot.isPending;

  useEffect(() => {
    if (collapsed) return;
    if (expanded) {
      setDeferredReady(true);
      return;
    }
    if (deferredReady) return;

    const ric = typeof window !== 'undefined'
      ? (window as Window & { requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number; cancelIdleCallback?: (id: number) => void })
      : undefined;

    if (ric?.requestIdleCallback) {
      const idleId = ric.requestIdleCallback(() => setDeferredReady(true), { timeout: 2500 });
      return () => ric.cancelIdleCallback?.(idleId);
    }

    const timer = setTimeout(() => setDeferredReady(true), 1200);
    return () => clearTimeout(timer);
  }, [expanded, deferredReady, collapsed]);

  const setPodcastVisibility = useCallback((id: string, visible: boolean) => {
    setVisibleIds((current) => {
      if (current.has(id) === visible) return current;
      const next = new Set(current);
      if (visible) {
        next.add(id);
      } else {
        next.delete(id);
      }
      return next;
    });
  }, []);

  const visibleOrder = useMemo(
    () => PODCASTS.filter((podcast) => visibleIds.has(podcast.id)).map((podcast) => podcast.id),
    [visibleIds],
  );
  const hiddenPodcastIds = useMemo(() => new Set(visibleOrder.slice(2)), [visibleOrder]);
  const firstHiddenPodcastId = visibleOrder[2];
  const hiddenCount = Math.max(visibleOrder.length - 2, 0);

  return (
    <section aria-label="Latest Podcasts" className="border-b border-border/30 py-1.5">
      <div className="px-4 sm:px-6 flex items-center justify-between gap-2 pb-0.5">
        <div className="flex items-center gap-1.5">
          <Headphones className="h-3 w-3 text-emerald-400/80" />
          <span className="text-[9px] font-bold uppercase tracking-widest text-muted-foreground/60">
            Latest Podcasts
          </span>
        </div>
        <button
          type="button"
          onClick={() => setCollapsed((v) => !v)}
          aria-expanded={!collapsed}
          className="inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wider text-muted-foreground/55 hover:bg-muted/40 hover:text-foreground transition-colors"
        >
          <span>{collapsed ? 'Show' : 'Hide'}</span>
          <ChevronDown className={cn('h-3 w-3 transition-transform duration-200', !collapsed && 'rotate-180')} />
        </button>
      </div>

      {/* Keep players mounted with CSS hidden when collapsed so active audio keeps playing uninterrupted */}
      <div className={cn(collapsed && 'hidden')}>
        {PODCASTS.map((config, index) => {
          const hiddenBehindToggle = hiddenPodcastIds.has(config.id);
          const showMoreToggle = hiddenCount > 0 && config.id === firstHiddenPodcastId;
          const fetchEnabled = !collapsed && snapshotResolved && !hasFreshStaticSnapshot && (index < PRIORITY_PODCAST_COUNT || deferredReady || expanded);

          return (
            <div key={config.id}>
              {showMoreToggle && (
                <div className="px-4 sm:px-6 py-1.5">
                  <button
                    type="button"
                    onClick={() => setExpanded((value) => !value)}
                    className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-border/40 bg-muted/20 py-2 text-xs font-semibold text-muted-foreground/70 transition-colors hover:bg-muted/40 hover:text-muted-foreground"
                    aria-expanded={expanded}
                  >
                    {expanded ? 'Show Fewer Shows' : `Show ${hiddenCount} More Shows`}
                    <ChevronDown className={cn('h-3.5 w-3.5 transition-transform', expanded && 'rotate-180')} />
                  </button>
                </div>
              )}
              <div className={cn(hiddenBehindToggle && !expanded && 'hidden')}>
                <PodcastShowPlayer
                  config={config}
                  onVisibilityChange={setPodcastVisibility}
                  preloadMetadata={!collapsed && (expanded || !hiddenBehindToggle)}
                  fetchEnabled={fetchEnabled}
                  staticMode={hasFreshStaticSnapshot}
                  staticEpisode={staticSnapshot.data?.episodes[config.id] ?? null}
                />
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
});
