import { memo, useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { useSeoMeta } from '@unhead/react';
import { format } from 'date-fns';
import { nip19 } from 'nostr-tools';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Bookmark,
  Check,
  Clock,
  Copy,
  FileText,
  ImageDown,
  Link2,
  Loader2,
  Moon,
  Share2,
  Shield,
  Sun,
} from 'lucide-react';
import type { NostrEvent } from '@nostrify/nostrify';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { NoteContent } from '@/components/NoteContent';
import { PostActionBar } from '@/components/PostActionBar';
import { ReplyComposer } from '@/components/ReplyComposer';
import { MiniEventCard } from '@/components/MiniEventCard';
import { TickerBar } from '@/components/TickerBar';
import { DonateButton } from '@/components/DonateButton';
import { RssButton } from '@/components/RssButton';
import {
  clearStoredGuestAccount,
  getOrCreateGuestAccount,
  getStoredGuestPubkey,
  GUEST_NSEC_STORAGE_KEY,
  PRIMAL_DOWNLOAD_URL,
} from '@/components/auth/ActionLoginDialog';
import { useAuthor } from '@/hooks/useAuthor';
import { useCurrentUser } from '@/hooks/useCurrentUser';
import { useLoginActions } from '@/hooks/useLoginActions';
import { useNostrPublish } from '@/hooks/useNostrPublish';
import { usePostEngagement } from '@/hooks/usePostEngagement';
import { useSavedWires } from '@/hooks/useSavedWires';
import { useTheme } from '@/hooks/useTheme';
import { useToast } from '@/hooks/useToast';
import { CITADEL_FEED_RELAYS, CITADEL_PUBKEY, getPostType, type PostType } from '@/hooks/useCitadelFeed';
import { readCachedCitadelPosts } from '@/lib/citadelFeedStore';
import { fetchArchiveMonth, fetchLatestFeedSnapshot, getUtcMonthFromUnix } from '@/lib/archiveClient';
import { encodePostPath, getCanonicalPathFromDocument, getEventTitle, getPostIdPrefix, getPostUtcSlug, parsePostPointer, useNostrEvent } from '@/lib/nostrPost';
import { downloadPostScreenshot } from '@/lib/postScreenshot';
import { estimateReadMinutes, extractWireMetaHeader, getWirePreviewHeadline } from '@/lib/wireFormatting';
import { cn } from '@/lib/utils';
import NotFound from '@/pages/NotFound';

const SITE_URL = 'https://citadelwire.com';

const POST_TYPE_TEXT_STYLES: Record<PostType, string> = {
  'standard': 'text-amber-300',
  'live-wire': 'text-red-300',
  'code-wire': 'text-yellow-300',
  'morning-wire': 'text-amber-300',
  'daily-wire': 'text-emerald-300',
  'weekly-wire': 'text-sky-300',
  'forward-wire': 'text-orange-300',
  'editor-wire': 'text-cyan-300',
};

const POST_TYPE_BADGE_STYLES: Record<PostType, string> = {
  'standard': 'border-amber-500/30 bg-amber-500/10 text-amber-300',
  'live-wire': 'border-red-500/30 bg-red-500/15 text-red-300',
  'code-wire': 'border-yellow-500/30 bg-yellow-500/10 text-yellow-300',
  'morning-wire': 'border-amber-500/30 bg-amber-500/15 text-amber-300',
  'daily-wire': 'border-emerald-500/30 bg-emerald-500/15 text-emerald-300',
  'weekly-wire': 'border-sky-500/30 bg-sky-500/15 text-sky-300',
  'forward-wire': 'border-orange-500/30 bg-orange-500/15 text-orange-300',
  'editor-wire': 'border-cyan-500/30 bg-cyan-500/15 text-cyan-300',
};

const POST_TYPE_TOP_RULE: Record<PostType, string> = {
  'standard': 'via-amber-400/50',
  'live-wire': 'via-red-400/60',
  'code-wire': 'via-yellow-400/60',
  'morning-wire': 'via-amber-400/70',
  'daily-wire': 'via-emerald-400/60',
  'weekly-wire': 'via-sky-400/60',
  'forward-wire': 'via-orange-400/60',
  'editor-wire': 'via-cyan-400/70',
};

function getPostTypeLabel(postType: PostType): string {
  return postType === 'standard' ? 'MAIN WIRE' : postType.replace('-', ' ').toUpperCase();
}

const ReadingProgressBar = memo(function ReadingProgressBar() {
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    const update = () => {
      const scrollTop = window.scrollY;
      const docHeight = document.documentElement.scrollHeight - window.innerHeight;
      if (docHeight <= 120) {
        setProgress(0);
        return;
      }
      setProgress(Math.min(1, Math.max(0, scrollTop / docHeight)));
    };

    update();
    window.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', update, { passive: true });
    return () => {
      window.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
    };
  }, []);

  if (progress <= 0.01) return null;

  return (
    <div
      aria-hidden="true"
      className="fixed inset-x-0 top-0 z-[60] h-[2px] bg-transparent pointer-events-none"
    >
      <div
        className="h-full bg-amber-400/90 origin-left transition-transform duration-75"
        style={{ transform: `scaleX(${progress})` }}
      />
    </div>
  );
});

const PostThemeToggle = memo(function PostThemeToggle() {
  const { theme, setTheme } = useTheme();
  const isLightMode = theme === 'light';

  return (
    <button
      type="button"
      onClick={() => setTheme(isLightMode ? 'dark' : 'light')}
      className="p-1.5 sm:p-2 rounded-full hover:bg-muted/60 transition-colors text-muted-foreground/60 hover:text-amber-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300/40"
      title={isLightMode ? 'Switch to dark mode' : 'Switch to light mode'}
      aria-label={isLightMode ? 'Switch to dark mode' : 'Switch to light mode'}
      aria-pressed={isLightMode}
    >
      {isLightMode ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
    </button>
  );
});

function PostPageSkeleton() {
  return (
    <div className="mx-auto w-full max-w-2xl px-4 py-6 sm:px-6">
      <div className="mb-4 flex items-center justify-between">
        <Skeleton className="h-8 w-28 rounded-full" />
        <div className="flex gap-2">
          <Skeleton className="h-8 w-20 rounded-full" />
          <Skeleton className="h-8 w-20 rounded-full" />
        </div>
      </div>
      <div className="space-y-4 sm:rounded-2xl sm:border sm:border-border/60 sm:bg-card/60 sm:p-6">
        <div className="flex items-center gap-2">
          <Skeleton className="h-5 w-24 rounded-full" />
          <Skeleton className="h-4 w-40" />
        </div>
        <Skeleton className="h-8 w-full rounded-lg" />
        <div className="space-y-2.5 pt-2">
          <Skeleton className="h-4 w-11/12" />
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-5/6" />
          <Skeleton className="h-4 w-3/4" />
        </div>
      </div>
    </div>
  );
}

interface PostLocationState {
  event?: NostrEvent;
  fromFeed?: boolean;
}

function isMatchingInitialEvent(event: NostrEvent | undefined, pointer: ReturnType<typeof parsePostPointer>): event is NostrEvent {
  if (!event || !pointer) return false;
  if (pointer.id) return event.id === pointer.id;
  if (pointer.createdAt) return event.created_at === pointer.createdAt;
  return Boolean(pointer.idPrefix && event.id.startsWith(pointer.idPrefix));
}

function useAdjacentWires(event: NostrEvent | null | undefined) {
  const queryClient = useQueryClient();
  const [neighbors, setNeighbors] = useState<{ newer: NostrEvent | null; older: NostrEvent | null }>({
    newer: null,
    older: null,
  });

  useEffect(() => {
    if (!event?.id) {
      setNeighbors({ newer: null, older: null });
      return;
    }

    let cancelled = false;
    const findInList = (list: NostrEvent[]) => {
      const idx = list.findIndex((item) => item.id === event.id);
      if (idx === -1) return null;
      return {
        newer: idx > 0 ? list[idx - 1] : null,
        older: idx < list.length - 1 ? list[idx + 1] : null,
      };
    };

    const cachedFeed = queryClient.getQueryData<NostrEvent[]>(['citadel-feed', CITADEL_FEED_RELAYS]);
    if (cachedFeed && cachedFeed.length > 0) {
      const found = findInList(cachedFeed);
      if (found) {
        setNeighbors(found);
        return;
      }
    }

    void (async () => {
      const stored = await readCachedCitadelPosts();
      if (cancelled) return;
      const fromStored = stored.length > 0 ? findInList(stored) : null;
      if (fromStored) {
        setNeighbors(fromStored);
        return;
      }

      // Cold permalink visit (no IndexedDB yet): hydrate Newer/Older from /latest-feed.json or /archive/YYYY-MM.json
      const latest = await fetchLatestFeedSnapshot();
      if (cancelled) return;
      const fromLatest = latest.length > 0 ? findInList(latest) : null;
      if (fromLatest) {
        setNeighbors(fromLatest);
        return;
      }

      const month = getUtcMonthFromUnix(event.created_at);
      const monthEvents = await fetchArchiveMonth(month);
      if (cancelled) return;
      const fromMonth = monthEvents.length > 0 ? findInList(monthEvents) : null;
      if (fromMonth) setNeighbors(fromMonth);
    })();

    return () => {
      cancelled = true;
    };
  }, [event?.id, queryClient]);

  return neighbors;
}

export default function PostPage() {
  const { identifier } = useParams<{ identifier: string }>();
  const location = useLocation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { savedIds, toggleSaved } = useSavedWires();
  const routeIdentifier = identifier ?? getCanonicalPathFromDocument()?.match(/^\/posts\/([^/?#]+)/)?.[1];
  const pointer = useMemo(() => parsePostPointer(routeIdentifier), [routeIdentifier]);
  const locationState = location.state as PostLocationState | null;
  const cameFromFeed = Boolean(locationState?.fromFeed);
  const initialEvent = isMatchingInitialEvent(locationState?.event, pointer) ? locationState.event : undefined;
  const { data: event, isLoading, isError } = useNostrEvent(pointer, initialEvent);
  const [replyOpen, setReplyOpen] = useState(false);
  const [shareState, setShareState] = useState<'idle' | 'generating' | 'done'>('idle');
  const [linkCopied, setLinkCopied] = useState(false);
  const { user } = useCurrentUser();
  const isAnonAccount = Boolean(user && getStoredGuestPubkey() === user.pubkey);
  const engagement = usePostEngagement(event);
  const { newer, older } = useAdjacentWires(event);

  const refreshEngagement = useCallback(() => {
    if (!event?.id) return;
    void queryClient.invalidateQueries({ queryKey: ['nostr', 'post-engagement', event.id] });
  }, [event?.id, queryClient]);

  const canonicalUrl = useMemo(
    () => (event ? `${SITE_URL}${encodePostPath(event)}` : SITE_URL),
    [event],
  );

  const eventNevent = useMemo(
    () => (event ? nip19.neventEncode({ id: event.id, author: event.pubkey, relays: CITADEL_FEED_RELAYS }) : ''),
    [event],
  );

  const handleCopyLink = useCallback(async () => {
    if (!event) return;
    try {
      await navigator.clipboard.writeText(canonicalUrl);
      setLinkCopied(true);
      toast({ title: 'Link copied', description: canonicalUrl });
      setTimeout(() => setLinkCopied(false), 1800);
    } catch {
      toast({ title: 'Could not copy link', description: canonicalUrl, variant: 'destructive' });
    }
  }, [event, canonicalUrl, toast]);

  const handleCopyText = useCallback(async () => {
    if (!event) return;
    try {
      await navigator.clipboard.writeText(`${event.content}\n\n${canonicalUrl}`);
      toast({ title: 'Post text copied', description: 'Copied post content and link.' });
    } catch {
      toast({ title: 'Could not copy text', variant: 'destructive' });
    }
  }, [event, canonicalUrl, toast]);

  const handleCopyNevent = useCallback(async () => {
    if (!eventNevent) return;
    try {
      await navigator.clipboard.writeText(eventNevent);
      toast({ title: 'Nostr event ID copied' });
    } catch {
      toast({ title: 'Could not copy Nostr ID', variant: 'destructive' });
    }
  }, [eventNevent, toast]);

  const handleNativeShare = useCallback(async () => {
    if (!event || typeof navigator === 'undefined' || typeof navigator.share !== 'function') {
      await handleCopyLink();
      return;
    }
    try {
      await navigator.share({
        title: `${getWirePreviewHeadline(event.content)} · CITADEL WIRE`,
        url: canonicalUrl,
      });
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      await handleCopyLink();
    }
  }, [event, canonicalUrl, handleCopyLink]);

  const handleShareScreenshot = useCallback(async () => {
    if (!event || shareState === 'generating') return;
    setShareState('generating');
    try {
      const result = await downloadPostScreenshot(event, getPostType(event));
      if (result === 'cancelled') {
        setShareState('idle');
        return;
      }
      setShareState('done');
      toast({
        title: result === 'shared' ? 'Share card ready' : 'Share card downloaded',
        description: '2× watermarked PNG saved.',
      });
      setTimeout(() => setShareState('idle'), 2000);
    } catch {
      setShareState('idle');
      toast({ title: 'Could not generate image', variant: 'destructive' });
    }
  }, [event, shareState, toast]);

  const handleBackToWire = useCallback(() => {
    if (cameFromFeed) {
      navigate(-1);
    } else {
      navigate('/');
    }
  }, [cameFromFeed, navigate]);

  const openAdjacentWire = useCallback((target: NostrEvent) => {
    const relayListKey = CITADEL_FEED_RELAYS.join('|');
    queryClient.setQueryData(['nostr', 'event', `utc:${target.created_at}`, target.pubkey, relayListKey], target);
    queryClient.setQueryData(['nostr', 'event', getPostUtcSlug(target), target.pubkey, relayListKey], target);
    queryClient.setQueryData(['nostr', 'event', getPostIdPrefix(target), target.pubkey, relayListKey], target);
    queryClient.setQueryData(['nostr', 'event', target.id, target.pubkey, relayListKey], target);
    navigate(encodePostPath(target), { state: { event: target, fromFeed: cameFromFeed } });
  }, [queryClient, navigate, cameFromFeed]);

  const title = event ? getEventTitle(event) : 'CITADEL WIRE post';
  const postType = event ? getPostType(event) : 'standard';
  const metaHeader = useMemo(
    () => (event ? extractWireMetaHeader(event.content) : null),
    [event],
  );
  const readMinutes = useMemo(
    () => (event ? estimateReadMinutes(event.content) : 1),
    [event],
  );
  const publishedLocal = event ? format(new Date(event.created_at * 1000), 'MMM d, yyyy · h:mm a') : '';
  const publishedUtc = event ? new Date(event.created_at * 1000).toUTCString() : '';
  const supportsNativeShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  const seoHeadline = event ? getWirePreviewHeadline(event.content) : title;
  const seoTitle = event ? `${getPostTypeLabel(postType)}: ${seoHeadline} · CITADEL WIRE` : 'CITADEL WIRE post';
  const seoDescription = metaHeader
    ? metaHeader.bodyContent.replace(/\s+/g, ' ').trim().slice(0, 200)
    : 'Independent, ad-free global news wire covering geopolitics, macro markets, Bitcoin, and open-source tech — live 24/7 with hourly wires, briefings, and RSS.';
  const postOgImage = event ? `${SITE_URL}/posts/${getPostUtcSlug(event)}/og.png` : `${SITE_URL}/og-default.png`;

  useSeoMeta({
    title: seoTitle,
    description: seoDescription,
    ogSiteName: 'CITADEL WIRE',
    ogTitle: seoTitle,
    ogDescription: seoDescription,
    ogImage: postOgImage,
    ogImageWidth: 1200,
    ogImageHeight: 630,
    ogType: 'article',
    ogUrl: canonicalUrl,
    twitterCard: 'summary_large_image',
    twitterTitle: seoTitle,
    twitterDescription: seoDescription,
    twitterImage: postOgImage,
  });

  if (!pointer) return <NotFound />;

  if (isLoading) {
    return (
      <div className="min-h-screen bg-background safe-x">
        <PostDetailHeader />
        <PostPageSkeleton />
      </div>
    );
  }

  if (isError || !event || !metaHeader) {
    return (
      <div className="min-h-screen bg-background safe-x">
        <PostDetailHeader />
        <div className="mx-auto max-w-2xl px-4 py-16 text-center">
          <Card className="border-dashed bg-card/50">
            <CardContent className="p-8">
              <p className="text-lg font-semibold">Post not found</p>
              <p className="mt-2 text-sm text-muted-foreground">
                This event was not available on the configured relays. Try again in a moment or open it in another Nostr client.
              </p>
              <Link to="/" className="mt-5 inline-flex text-sm font-semibold text-amber-300 hover:underline">
                Back to CITADEL WIRE
              </Link>
            </CardContent>
          </Card>
        </div>
      </div>
    );
  }

  const replies = engagement.data?.replies ?? [];
  const quoteReposts = engagement.data?.quoteReposts ?? [];
  const zaps = engagement.data?.zaps ?? [];
  const likes = engagement.data?.likes ?? [];
  const reposts = engagement.data?.reposts ?? [];
  const repostCount = quoteReposts.length + reposts.length;
  const isSaved = savedIds.has(event.id);

  const shareMenu = (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label="More share options"
          title="Share options"
          className="inline-flex items-center gap-1.5 rounded-full border border-border/60 bg-muted/30 px-2.5 py-1.5 text-xs font-semibold text-foreground transition-colors hover:border-amber-400/50 hover:bg-muted/60"
        >
          <Share2 className="h-3.5 w-3.5" />
          <span className="hidden xs:inline sm:inline">Share</span>
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-52 rounded-xl">
        {supportsNativeShare && (
          <DropdownMenuItem onClick={() => void handleNativeShare()} className="gap-2 text-xs">
            <Share2 className="h-3.5 w-3.5 text-amber-400" />
            <span>Share via…</span>
          </DropdownMenuItem>
        )}
        <DropdownMenuItem onClick={() => void handleCopyLink()} className="gap-2 text-xs">
          <Link2 className="h-3.5 w-3.5 text-sky-400" />
          <span>Copy link</span>
        </DropdownMenuItem>
        <DropdownMenuItem
          onClick={() => void handleShareScreenshot()}
          disabled={shareState === 'generating'}
          className="gap-2 text-xs"
        >
          <ImageDown className="h-3.5 w-3.5 text-emerald-400" />
          <span>{shareState === 'generating' ? 'Generating image…' : 'Save share card (PNG)'}</span>
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => void handleCopyText()} className="gap-2 text-xs">
          <FileText className="h-3.5 w-3.5 text-muted-foreground" />
          <span>Copy post text</span>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={() => void handleCopyNevent()} className="gap-2 text-xs">
          <Copy className="h-3.5 w-3.5 text-muted-foreground" />
          <span>Copy Nostr event ID</span>
        </DropdownMenuItem>
        <DropdownMenuItem asChild className="gap-2 text-xs">
          <a href={`nostr:${eventNevent}`}>
            <ArrowUpRight className="h-3.5 w-3.5 text-muted-foreground" />
            <span>Open in Nostr app</span>
          </a>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );

  return (
    <div className="min-h-screen bg-background safe-x">
      <ReadingProgressBar />
      <PostDetailHeader />

      <main className="relative mx-auto w-full max-w-2xl pb-14 sm:px-6 sm:pt-5">
        {/* Top toolbar: Back + quick Save / Copy Link / Image / Share menu */}
        <div className="relative z-10 flex items-center justify-between gap-2 px-4 py-3 sm:px-0 sm:pt-0 sm:pb-3.5">
          <button
            type="button"
            onClick={handleBackToWire}
            className="inline-flex items-center gap-1.5 rounded-full border border-border/60 bg-muted/30 px-3 py-1.5 text-xs font-semibold text-foreground transition-colors hover:bg-muted/60"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Back</span>
            <span className="hidden sm:inline">to wire</span>
          </button>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => toggleSaved(event.id)}
              aria-pressed={isSaved}
              aria-label={isSaved ? 'Remove bookmark' : 'Save wire'}
              title={isSaved ? 'Saved' : 'Save wire'}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1.5 text-xs font-semibold transition-colors',
                isSaved
                  ? 'border-amber-500/50 bg-amber-500/15 text-amber-400'
                  : 'border-border/60 bg-muted/30 text-foreground hover:bg-muted/60',
              )}
            >
              <Bookmark className={cn('h-3.5 w-3.5', isSaved && 'fill-current')} />
              <span className="hidden sm:inline">{isSaved ? 'Saved' : 'Save'}</span>
            </button>

            <button
              type="button"
              onClick={() => void handleCopyLink()}
              aria-label="Copy link to post"
              title="Copy link to post"
              className={cn(
                'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1.5 text-xs font-semibold transition-colors',
                linkCopied
                  ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-300'
                  : 'border-border/60 bg-muted/30 text-foreground hover:border-amber-400/50 hover:bg-muted/60',
              )}
            >
              {linkCopied ? <Check className="h-3.5 w-3.5" /> : <Link2 className="h-3.5 w-3.5" />}
              <span>{linkCopied ? 'Copied' : 'Copy link'}</span>
            </button>

            <button
              type="button"
              onClick={() => void handleShareScreenshot()}
              disabled={shareState === 'generating'}
              aria-label="Save shareable PNG image"
              title="Download 2× shareable PNG card"
              className={cn(
                'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1.5 text-xs font-semibold transition-colors disabled:opacity-60',
                shareState === 'done'
                  ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-300'
                  : 'border-border/60 bg-muted/30 text-foreground hover:border-amber-400/50 hover:bg-muted/60',
              )}
            >
              {shareState === 'generating' ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : shareState === 'done' ? (
                <Check className="h-3.5 w-3.5" />
              ) : (
                <ImageDown className="h-3.5 w-3.5" />
              )}
              <span className="hidden sm:inline">{shareState === 'done' ? 'Saved' : 'Image'}</span>
            </button>

            {shareMenu}
          </div>
        </div>

        {/* Article surface — full-width reading room on mobile, crisp bordered sheet on sm+ */}
        <article className="relative z-10 overflow-hidden border-y border-border/50 bg-card/40 sm:rounded-2xl sm:border sm:border-border/60 sm:bg-card/80">
          <div className={cn('h-[2px] w-full bg-gradient-to-r from-transparent to-transparent', POST_TYPE_TOP_RULE[postType])} />

          <div className="px-4 py-4 sm:px-7 sm:py-6">
            {/* Compact Editorial Dispatch Header */}
            <div className="mb-4 space-y-2.5">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5 text-[11px] text-muted-foreground">
                <span
                  className={cn(
                    'inline-flex items-center rounded-full border px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider',
                    POST_TYPE_BADGE_STYLES[postType],
                  )}
                >
                  {getPostTypeLabel(postType)}
                </span>

                <time
                  dateTime={new Date(event.created_at * 1000).toISOString()}
                  title={publishedUtc}
                  className="font-medium text-muted-foreground"
                >
                  {publishedLocal}
                </time>

                {metaHeader.blockHeight && (
                  <>
                    <span className="text-muted-foreground/40">·</span>
                    <span className="font-mono text-[10.5px] font-semibold text-muted-foreground tabular-nums">
                      Block {metaHeader.blockHeight}
                    </span>
                  </>
                )}

                <span className="text-muted-foreground/40">·</span>
                <span className="inline-flex items-center gap-1 text-muted-foreground/80">
                  <Clock className="h-3 w-3 opacity-70" />
                  {readMinutes} min read
                </span>
              </div>

              {metaHeader.marketTicks.length > 0 && (
                <div
                  aria-label="Market snapshot at publication"
                  className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border border-border/50 bg-muted/30 px-3 py-1.5 text-[11px] tabular-nums"
                >
                  {metaHeader.marketTicks.map((tick, idx) => (
                    <span key={`${tick.label}-${idx}`} className="inline-flex items-baseline gap-1">
                      {tick.label && (
                        <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground/70">
                          {tick.label}
                        </span>
                      )}
                      <span className="font-semibold text-foreground/90">{tick.value}</span>
                    </span>
                  ))}
                </div>
              )}
            </div>

            {/* Article body */}
            <NoteContent
              event={event}
              contentOverride={metaHeader.hasExtractedHeader ? metaHeader.bodyContent : undefined}
              className="post-detail-content text-[15px] sm:text-[15.5px] leading-[1.68] tracking-[-0.01em] text-foreground/95"
              titleClassName={cn('font-black tracking-tight', POST_TYPE_TEXT_STYLES[postType])}
              editorWire={postType === 'editor-wire'}
              showMoreInfo
            />

            {/* Bottom Engagement + Quick Share Footer */}
            <div className="mt-6 border-t border-border/50 pt-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <PostActionBar
                  event={event}
                  expanded
                  onComment={() => setReplyOpen(true)}
                  onActionSuccess={refreshEngagement}
                  className="justify-start gap-0.5 [&_button]:h-8 [&_button]:px-2 [&_button]:text-xs"
                />
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => void handleCopyLink()}
                    className="inline-flex items-center gap-1 rounded-full border border-border/60 bg-muted/30 px-2.5 py-1 text-[11px] font-semibold text-foreground hover:border-amber-400/50 hover:bg-muted/60 transition-colors"
                  >
                    {linkCopied ? <Check className="h-3 w-3 text-emerald-400" /> : <Link2 className="h-3 w-3" />}
                    <span>{linkCopied ? 'Copied' : 'Copy link'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleShareScreenshot()}
                    disabled={shareState === 'generating'}
                    className="inline-flex items-center gap-1 rounded-full border border-border/60 bg-muted/30 px-2.5 py-1 text-[11px] font-semibold text-foreground hover:border-amber-400/50 hover:bg-muted/60 transition-colors disabled:opacity-60"
                  >
                    {shareState === 'generating' ? (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    ) : shareState === 'done' ? (
                      <Check className="h-3 w-3 text-emerald-400" />
                    ) : (
                      <ImageDown className="h-3 w-3" />
                    )}
                    <span>Card</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </article>

        {/* Previous / Next wire navigation */}
        {(newer || older) && (
          <nav
            aria-label="Adjacent wires"
            className="mt-4 grid grid-cols-1 gap-2 px-4 sm:grid-cols-2 sm:px-0"
          >
            {newer ? (
              <button
                type="button"
                onClick={() => openAdjacentWire(newer)}
                className="group flex flex-col items-start gap-1 rounded-xl border border-border/60 bg-card/80 px-3.5 py-2.5 text-left transition-colors hover:border-amber-400/40 hover:bg-muted/50"
              >
                <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-muted-foreground group-hover:text-amber-400 transition-colors">
                  <ArrowLeft className="h-3 w-3" />
                  Newer · {getPostTypeLabel(getPostType(newer))}
                </span>
                <span className="line-clamp-1 text-xs font-semibold text-foreground/90 group-hover:text-foreground">
                  {getWirePreviewHeadline(newer.content)}
                </span>
              </button>
            ) : (
              <div className="hidden sm:block" />
            )}

            {older && (
              <button
                type="button"
                onClick={() => openAdjacentWire(older)}
                className="group flex flex-col items-end gap-1 rounded-xl border border-border/60 bg-card/80 px-3.5 py-2.5 text-right transition-colors hover:border-amber-400/40 hover:bg-muted/50"
              >
                <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-muted-foreground group-hover:text-amber-400 transition-colors">
                  {getPostTypeLabel(getPostType(older))} · Older
                  <ArrowRight className="h-3 w-3" />
                </span>
                <span className="line-clamp-1 text-xs font-semibold text-foreground/90 group-hover:text-foreground">
                  {getWirePreviewHeadline(older.content)}
                </span>
              </button>
            )}
          </nav>
        )}

        {replyOpen && (
          <div className="relative z-10 mt-4 px-4 sm:px-0">
            <ReplyComposer
              root={event}
              onCancel={() => setReplyOpen(false)}
              onSuccess={() => {
                setReplyOpen(false);
                refreshEngagement();
              }}
            />
          </div>
        )}

        {/* Compact, theme-aware account bar */}
        <div className="relative z-10 mt-4 px-4 sm:px-0">
          {!user && <CompactAnonAccountBar eventNevent={eventNevent} />}
          {isAnonAccount && <AnonAccountStatusPanel />}
        </div>

        {/* Discussion & Engagement tabs with inline counts */}
        <section className="relative z-10 mt-5 px-4 sm:px-0">
          <Tabs defaultValue="replies" className="w-full">
            <TabsList className="grid h-auto w-full grid-cols-4 rounded-xl border border-border/50 bg-muted/30 p-1">
              <TabsTrigger value="replies" className="rounded-lg py-1.5 text-xs gap-1">
                <span>Replies</span>
                <span className="text-[10px] tabular-nums opacity-65">{replies.length}</span>
              </TabsTrigger>
              <TabsTrigger value="likes" className="rounded-lg py-1.5 text-xs gap-1">
                <span>Likes</span>
                <span className="text-[10px] tabular-nums opacity-65">{likes.length}</span>
              </TabsTrigger>
              <TabsTrigger value="reposts" className="rounded-lg py-1.5 text-xs gap-1">
                <span>Reposts</span>
                <span className="text-[10px] tabular-nums opacity-65">{repostCount}</span>
              </TabsTrigger>
              <TabsTrigger value="zaps" className="rounded-lg py-1.5 text-xs gap-1">
                <span>Zaps</span>
                <span className="text-[10px] tabular-nums opacity-65">{zaps.length}</span>
              </TabsTrigger>
            </TabsList>

            <TabsContent value="replies" className="mt-3 space-y-2.5">
              {replies.length > 0 ? (
                replies.map((reply) => <MiniEventCard key={reply.id} event={reply} />)
              ) : (
                <div className="rounded-xl border border-dashed border-border/50 py-6 px-4 text-center text-xs text-muted-foreground">
                  No replies yet. Start the discussion above.
                </div>
              )}
            </TabsContent>

            <TabsContent value="likes" className="mt-3 space-y-2.5">
              {likes.length > 0 ? (
                likes.map((like) => <MiniEventCard key={like.id} event={like} label="Like" />)
              ) : (
                <div className="rounded-xl border border-dashed border-border/50 py-6 px-4 text-center text-xs text-muted-foreground">
                  No likes yet.
                </div>
              )}
            </TabsContent>

            <TabsContent value="reposts" className="mt-3 space-y-2.5">
              {repostCount > 0 ? (
                <>
                  {quoteReposts.map((quote) => <MiniEventCard key={quote.id} event={quote} label="Quote" />)}
                  {reposts.slice(0, 30).map((repost) => <MiniEventCard key={repost.id} event={repost} label="Repost" />)}
                </>
              ) : (
                <div className="rounded-xl border border-dashed border-border/50 py-6 px-4 text-center text-xs text-muted-foreground">
                  No reposts yet.
                </div>
              )}
            </TabsContent>

            <TabsContent value="zaps" className="mt-3 space-y-2.5">
              {zaps.length > 0 ? (
                zaps.map((zap) => <MiniEventCard key={zap.id} event={zap} label="Zap" />)
              ) : (
                <div className="rounded-xl border border-dashed border-border/50 py-6 px-4 text-center text-xs text-muted-foreground">
                  No Lightning zaps yet.
                </div>
              )}
            </TabsContent>
          </Tabs>
        </section>
      </main>
    </div>
  );
}

function AnonAccountStatusPanel() {
  const login = useLoginActions();
  const [copiedNsec, setCopiedNsec] = useState(false);
  const [copyError, setCopyError] = useState<string | null>(null);

  const handleExportAccount = async () => {
    const nsec = localStorage.getItem(GUEST_NSEC_STORAGE_KEY);
    if (!nsec) {
      setCopyError('No anon key was found in this browser.');
      return;
    }

    try {
      await navigator.clipboard.writeText(nsec);
      setCopyError(null);
      setCopiedNsec(true);
      setTimeout(() => setCopiedNsec(false), 1800);
    } catch {
      setCopiedNsec(false);
      setCopyError('Could not copy the anon key.');
    }
  };

  const handleSignOut = async () => {
    clearStoredGuestAccount();
    await login.logout();
    window.location.reload();
  };

  return (
    <div className="flex flex-col gap-2.5 rounded-xl border border-emerald-500/25 bg-emerald-500/[0.06] px-3.5 py-2.5 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex items-center gap-2.5 min-w-0">
        <Shield className="h-4 w-4 shrink-0 text-emerald-400" />
        <div className="min-w-0">
          <p className="text-xs font-bold text-foreground">
            Anon account active
          </p>
          <p className="text-[11px] text-muted-foreground truncate">
            {copyError ?? 'Stored locally in this browser.'}
          </p>
        </div>
      </div>
      <div className="flex items-center gap-1.5 shrink-0">
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={handleExportAccount}
          className="h-7 rounded-full px-3 text-[11px] font-semibold"
        >
          {copiedNsec ? <Check className="mr-1 h-3 w-3 text-emerald-400" /> : <Copy className="mr-1 h-3 w-3" />}
          {copiedNsec ? 'Copied key' : 'Export key'}
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={handleSignOut}
          className="h-7 rounded-full px-2.5 text-[11px] text-muted-foreground hover:text-foreground"
        >
          Sign out
        </Button>
      </div>
    </div>
  );
}

function CompactAnonAccountBar({ eventNevent }: { eventNevent: string }) {
  const login = useLoginActions();
  const { mutateAsync: publishEvent } = useNostrPublish();
  const [error, setError] = useState<string | null>(null);
  const [isCreating, setIsCreating] = useState(false);

  const handleCreateAnonAccount = async () => {
    setIsCreating(true);
    setError(null);

    try {
      const account = getOrCreateGuestAccount();
      login.nsec(account.nsec);

      try {
        await publishEvent({
          kind: 0,
          content: JSON.stringify({
            name: account.name,
            display_name: account.name,
            about: 'ANON CITADEL WIRE account stored locally in this browser.',
          }),
          tags: [],
        });
      } catch (profileError) {
        console.warn('ANON profile publish failed', profileError);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create an anon account.');
      setIsCreating(false);
    }
  };

  return (
    <div className="rounded-xl border border-border/50 bg-muted/20 px-3.5 py-2.5">
      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-2.5 min-w-0">
          <Shield className="h-4 w-4 shrink-0 text-amber-400" />
          <div className="min-w-0">
            <p className="text-xs font-semibold text-foreground">
              Reply, like, or zap on Nostr
            </p>
            <p className="text-[11px] text-muted-foreground">
              Use a 1-click browser anon account or{' '}
              <a
                href={PRIMAL_DOWNLOAD_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="underline underline-offset-2 hover:text-foreground"
              >
                get a Nostr app
              </a>
              .
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <Button
            type="button"
            size="sm"
            onClick={handleCreateAnonAccount}
            disabled={isCreating}
            className="h-7 rounded-full px-3 text-[11px] font-bold"
          >
            {isCreating ? 'Creating…' : 'Create Anon'}
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            asChild
            className="h-7 rounded-full px-3 text-[11px] font-semibold"
          >
            <a href={`nostr:${eventNevent}`}>
              Nostr
              <ArrowUpRight className="ml-1 h-3 w-3" />
            </a>
          </Button>
        </div>
      </div>

      {error && (
        <Alert className="mt-2.5 border-destructive/40 bg-destructive/10 py-2 text-xs">
          <AlertTriangle className="h-3.5 w-3.5" />
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
    </div>
  );
}

function PostDetailHeader() {
  const author = useAuthor(CITADEL_PUBKEY);
  const metadata = author.data?.metadata;

  return (
    <header className="sticky top-0 z-50 safe-top border-b border-border/40 bg-background/95 md:bg-background/85 md:backdrop-blur-md">
      <div className="mx-auto flex max-w-2xl flex-col gap-2 px-3 py-2.5 sm:px-6 sm:py-3">
        <div className="flex min-w-0 items-center justify-between gap-2">
          <Link to="/" className="flex min-w-0 shrink-0 items-center gap-2 text-xs sm:text-sm font-black tracking-[-0.02em] hover:opacity-80">
            <Avatar className="h-7 w-7 sm:h-8 sm:w-8 shrink-0 ring-2 ring-border/40">
              {metadata?.picture ? (
                <AvatarImage src={metadata.picture} alt={metadata.display_name ?? metadata.name ?? 'CITADEL WIRE'} />
              ) : null}
              <AvatarFallback className="text-[10px] font-bold bg-primary text-primary-foreground">CW</AvatarFallback>
            </Avatar>
            <span>CITADEL WIRE</span>
          </Link>
          <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
            <RssButton />
            <PostThemeToggle />
            <DonateButton />
          </div>
        </div>
        <div className="min-w-0 overflow-x-auto pb-0.5 scrollbar-none">
          <TickerBar live={false} />
        </div>
      </div>
    </header>
  );
}
