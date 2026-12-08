import { memo, useMemo, useState, useSyncExternalStore } from 'react';
import { type NostrEvent } from '@nostrify/nostrify';
import { useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { formatDistanceToNow, format } from 'date-fns';
import { ArrowUpRight, Bookmark, Check, ChevronDown, ImageDown, Link2, Loader2, Zap } from 'lucide-react';
import { openDonateModal } from '@/components/DonateButton';
import { NoteContent } from '@/components/NoteContent';
import { useToast } from '@/hooks/useToast';
import { cn } from '@/lib/utils';
import { CITADEL_FEED_RELAYS, getPostType, type PostType } from '@/hooks/useCitadelFeed';
import { encodePostPath, getPostIdPrefix, getPostUtcSlug } from '@/lib/nostrPost';
import { downloadPostScreenshot } from '@/lib/postScreenshot';
import {
  estimateReadMinutes,
  extractDonationTapeSummary,
  extractWireHeadlines,
  extractWireMetaHeader,
  isDonationPost,
} from '@/lib/wireFormatting';

const SITE_URL = 'https://citadelwire.com';

export type FeedDensity = 'full' | 'tape';

interface PostCardProps {
  event: NostrEvent;
  isFirst?: boolean;
  /** Optional precomputed PostType from the feed index to avoid re-scanning tags/content. */
  postType?: PostType;
  /** Optional active search query for inline term highlighting. */
  highlightQuery?: string;
  /** Bookmark state and toggle handler. */
  isSaved?: boolean;
  onToggleSaved?: (eventId: string) => void;
  /** Whether this card is currently focused via j/k keyboard navigation. */
  isSelected?: boolean;
  /** Display density: full editorial cards or compact headline-only tape. */
  density?: FeedDensity;
}

// One clock for the whole feed. Only the small relative-time labels update;
// unrelated header/search state does not re-render every post's rich content.
const clockListeners = new Set<() => void>();
let clockTimer: ReturnType<typeof setInterval> | undefined;
const getMinute = () => Math.floor(Date.now() / 60_000);
function subscribeToClock(listener: () => void) {
  clockListeners.add(listener);
  if (!clockTimer) {
    clockTimer = setInterval(() => clockListeners.forEach((notify) => notify()), 60_000);
  }
  return () => {
    clockListeners.delete(listener);
    if (clockListeners.size === 0) {
      clearInterval(clockTimer);
      clockTimer = undefined;
    }
  };
}

const RelativeTimestamp = memo(function RelativeTimestamp({
  timestamp,
  title,
}: {
  timestamp: number;
  title: string;
}) {
  useSyncExternalStore(subscribeToClock, getMinute, getMinute);
  return (
    <time
      dateTime={new Date(timestamp * 1000).toISOString()}
      title={title}
      className="shrink-0 text-[11px] font-medium text-muted-foreground/70"
    >
      {formatDistanceToNow(new Date(timestamp * 1000), { addSuffix: true })}
    </time>
  );
});

function isInteractiveElement(target: EventTarget | null): boolean {
  return target instanceof Element && Boolean(target.closest('a, button, input, textarea, select, [role="button"]'));
}

const POST_TYPE_STYLES: Record<PostType, string | null> = {
  'standard': null,
  'live-wire': 'text-red-300',
  'code-wire': 'text-yellow-300',
  'morning-wire': 'text-amber-300',
  'daily-wire': 'text-emerald-300',
  'weekly-wire': 'text-sky-300',
  'forward-wire': 'text-orange-300',
  'editor-wire': 'text-cyan-300',
};

const POST_TYPE_BADGE_STYLES: Record<PostType, string> = {
  'standard': 'border-border/60 bg-muted/40 text-muted-foreground',
  'live-wire': 'border-red-500/30 bg-red-500/15 text-red-300',
  'code-wire': 'border-yellow-500/30 bg-yellow-500/10 text-yellow-300',
  'morning-wire': 'border-amber-500/30 bg-amber-500/15 text-amber-300',
  'daily-wire': 'border-emerald-500/30 bg-emerald-500/15 text-emerald-300',
  'weekly-wire': 'border-sky-500/30 bg-sky-500/15 text-sky-300',
  'forward-wire': 'border-orange-500/30 bg-orange-500/15 text-orange-300',
  'editor-wire': 'border-cyan-500/30 bg-cyan-500/15 text-cyan-300',
};

/** Subtle left accent stripe + faint tint so special editions stand out at a glance. */
const POST_TYPE_CARD_ACCENT: Record<PostType, string | null> = {
  'standard': null,
  'live-wire': 'border-l-2 border-l-red-400/70 bg-red-500/[0.03]',
  'code-wire': 'border-l-2 border-l-yellow-400/60 bg-yellow-500/[0.02]',
  'morning-wire': 'border-l-2 border-l-amber-400/75 bg-amber-500/[0.04]',
  'daily-wire': 'border-l-2 border-l-emerald-400/70 bg-emerald-500/[0.03]',
  'weekly-wire': 'border-l-2 border-l-sky-400/70 bg-sky-500/[0.03]',
  'forward-wire': 'border-l-2 border-l-orange-400/70 bg-orange-500/[0.03]',
  'editor-wire': 'border-l-2 border-l-cyan-400/80 bg-cyan-500/[0.04]',
};

function getPostTypeLabel(postType: PostType): string {
  return postType === 'standard' ? 'MAIN WIRE' : postType.replace('-', ' ').toUpperCase();
}

function getPostTypeShortLabel(postType: PostType): string {
  return postType === 'standard' ? 'MAIN' : postType.replace('-wire', '').toUpperCase();
}

export const PostCard = memo(function PostCard({
  event,
  isFirst,
  postType: providedPostType,
  highlightQuery,
  isSaved = false,
  onToggleSaved,
  isSelected = false,
  density = 'full',
}: PostCardProps) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [shareState, setShareState] = useState<'idle' | 'generating' | 'done'>('idle');
  const [linkCopied, setLinkCopied] = useState(false);
  const [tapeExpanded, setTapeExpanded] = useState(false);

  const absolute = format(new Date(event.created_at * 1000), 'MMM d, yyyy · h:mm a');
  const shortTime = format(new Date(event.created_at * 1000), 'HH:mm');
  const postPath = encodePostPath(event);
  const canonicalUrl = `${SITE_URL}${postPath}`;
  const postType = providedPostType ?? getPostType(event);
  const isDonation = useMemo(
    () => postType === 'standard' && isDonationPost(event),
    [postType, event],
  );
  const postTypeClassName = POST_TYPE_STYLES[postType];
  const badgeClassName = isDonation
    ? 'border-amber-500/40 bg-amber-500/15 text-amber-600 dark:text-amber-300'
    : POST_TYPE_BADGE_STYLES[postType];
  const cardAccentClassName = isDonation
    ? 'border-l-2 border-l-amber-400/80 bg-amber-500/[0.045]'
    : POST_TYPE_CARD_ACCENT[postType];

  const metaHeader = useMemo(() => extractWireMetaHeader(event.content), [event.content]);
  const readMinutes = useMemo(() => estimateReadMinutes(event.content), [event.content]);
  const donationSummary = useMemo(
    () => (density === 'tape' && isDonation ? extractDonationTapeSummary(event.content) : null),
    [density, isDonation, event.content],
  );
  const tapeHeadlines = useMemo(
    () =>
      density === 'tape' && !isDonation
        ? extractWireHeadlines(event.content, postType === 'editor-wire' || postType === 'code-wire')
        : [],
    [density, isDonation, event.content, postType],
  );

  const handleDonateClick = (donateEvent: React.MouseEvent<HTMLButtonElement>) => {
    donateEvent.preventDefault();
    donateEvent.stopPropagation();
    if (!openDonateModal()) {
      navigate('/donate');
    }
  };

  const handleCopyLink = async (copyEvent: React.MouseEvent<HTMLButtonElement>) => {
    copyEvent.preventDefault();
    copyEvent.stopPropagation();
    try {
      await navigator.clipboard.writeText(canonicalUrl);
      setLinkCopied(true);
      toast({ title: 'Link copied', description: canonicalUrl });
      setTimeout(() => setLinkCopied(false), 1800);
    } catch {
      toast({ title: 'Could not copy link', description: canonicalUrl, variant: 'destructive' });
    }
  };

  const handleShare = async (shareEvent: React.MouseEvent<HTMLButtonElement>) => {
    shareEvent.preventDefault();
    shareEvent.stopPropagation();
    if (shareState === 'generating') return;

    setShareState('generating');
    try {
      const result = await downloadPostScreenshot(event, postType);
      if (result === 'cancelled') {
        setShareState('idle');
        return;
      }
      setShareState('done');
      setTimeout(() => setShareState('idle'), 2000);
    } catch {
      setShareState('idle');
    }
  };

  const handleBookmark = (bookmarkEvent: React.MouseEvent<HTMLButtonElement>) => {
    bookmarkEvent.preventDefault();
    bookmarkEvent.stopPropagation();
    onToggleSaved?.(event.id);
  };

  const openPost = () => {
    const relayListKey = CITADEL_FEED_RELAYS.join('|');
    queryClient.setQueryData(['nostr', 'event', `utc:${event.created_at}`, event.pubkey, relayListKey], event);
    queryClient.setQueryData(['nostr', 'event', getPostUtcSlug(event), event.pubkey, relayListKey], event);
    queryClient.setQueryData(['nostr', 'event', getPostIdPrefix(event), event.pubkey, relayListKey], event);
    queryClient.setQueryData(['nostr', 'event', event.id, event.pubkey, relayListKey], event);
    navigate(postPath, { state: { event, fromFeed: true } });
  };

  if (density === 'tape') {
    return (
      <article
        data-wire-id={event.id}
        tabIndex={0}
        onClick={(clickEvent) => {
          if (isInteractiveElement(clickEvent.target)) return;
          setTapeExpanded((prev) => !prev);
        }}
        onKeyDown={(keyboardEvent) => {
          if (keyboardEvent.key === ' ') {
            keyboardEvent.preventDefault();
            setTapeExpanded((prev) => !prev);
          } else if (keyboardEvent.key === 'Enter') {
            keyboardEvent.preventDefault();
            if (tapeExpanded) openPost();
            else setTapeExpanded(true);
          }
        }}
        className={cn(
          'group relative block cursor-pointer px-4 sm:px-6 py-2.5 transition-colors duration-150 hover:bg-muted/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300/40',
          !isFirst && 'wire-post-deferred border-t border-border/40',
          cardAccentClassName,
          tapeExpanded && 'bg-muted/20',
          isSelected && 'ring-1 ring-inset ring-amber-400/50 bg-amber-500/[0.04]',
        )}
        aria-expanded={tapeExpanded}
      >
        {/* Compact Terminal Tape Header */}
        <div className="flex items-center justify-between gap-2 mb-1">
          <div className="flex items-center gap-1.5 min-w-0">
            <span
              title={absolute}
              className="font-mono text-[10px] font-semibold tabular-nums text-muted-foreground/60 shrink-0"
            >
              {shortTime}
            </span>
            <span
              className={cn(
                'inline-flex shrink-0 items-center gap-0.5 rounded border px-1.5 py-[1px] text-[9px] font-extrabold uppercase tracking-wider leading-tight',
                badgeClassName,
              )}
            >
              {isDonation && <Zap className="h-2.5 w-2.5 shrink-0" />}
              <span>{isDonation ? 'SUPPORT' : getPostTypeShortLabel(postType)}</span>
            </span>
            <RelativeTimestamp timestamp={event.created_at} title={absolute} />
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {onToggleSaved && (
              <button
                type="button"
                onClick={handleBookmark}
                aria-pressed={isSaved}
                aria-label={isSaved ? 'Remove bookmark' : 'Save wire for later'}
                title={isSaved ? 'Saved — click to remove' : 'Save wire for later'}
                className={cn(
                  'inline-flex h-6 w-6 items-center justify-center rounded-full transition-colors',
                  isSaved
                    ? 'text-amber-400 bg-amber-500/15'
                    : 'text-muted-foreground/50 hover:text-foreground hover:bg-muted/40',
                )}
              >
                <Bookmark className={cn('h-3 w-3', isSaved && 'fill-current')} />
              </button>
            )}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                openPost();
              }}
              aria-label="Open full wire post"
              title="Open full post"
              className="inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 text-[10px] font-semibold text-muted-foreground/60 hover:text-amber-400 hover:bg-muted/40 transition-colors"
            >
              <span className="hidden sm:inline">Open</span>
              <ArrowUpRight className="h-3 w-3" />
            </button>
            <ChevronDown
              className={cn(
                'h-3.5 w-3.5 text-muted-foreground/50 transition-transform duration-150',
                tapeExpanded && 'rotate-180 text-amber-400',
              )}
            />
          </div>
        </div>

        {/* Collapsed: bespoke house-support callout for donation posts, or dense headline stack */}
        {!tapeExpanded ? (
          donationSummary ? (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 sm:gap-3 pt-0.5">
              <div className="min-w-0 flex-1 space-y-1.5">
                <p className="text-[12.5px] sm:text-[13px] font-semibold text-foreground/95 leading-snug break-words">
                  {donationSummary.headline}
                </p>
                {donationSummary.models.length > 0 ? (
                  <div className="flex flex-wrap items-center gap-1 text-[10px] leading-tight">
                    <span className="mr-0.5 font-bold uppercase tracking-wider text-amber-600/80 dark:text-amber-400/75">
                      Stack
                    </span>
                    {donationSummary.models.map((model) => (
                      <span
                        key={model}
                        className="rounded border border-border/50 bg-muted/45 px-1.5 py-px font-mono text-[9.5px] font-medium text-muted-foreground/90"
                      >
                        {model}
                      </span>
                    ))}
                  </div>
                ) : donationSummary.subline ? (
                  <p className="text-[11px] text-muted-foreground/75 leading-snug line-clamp-1">
                    {donationSummary.subline}
                  </p>
                ) : null}
              </div>

              <button
                type="button"
                onClick={handleDonateClick}
                className="inline-flex items-center justify-center gap-1 self-start sm:self-center shrink-0 rounded-full border border-amber-500/40 bg-amber-500/15 px-3 py-1 text-[11px] font-bold text-amber-600 dark:text-amber-300 hover:bg-amber-500/25 hover:border-amber-400/60 transition-colors touch-manipulation"
              >
                <Zap className="h-3 w-3 shrink-0" />
                <span>Donate</span>
              </button>
            </div>
          ) : (
            <ul className="space-y-1">
              {tapeHeadlines.map((headline, idx) => (
                <li
                  key={idx}
                  className="flex items-baseline gap-1.5 text-[12.5px] sm:text-[13px] font-semibold text-foreground/95 leading-snug"
                >
                  {tapeHeadlines.length > 1 && (
                    <span className="text-amber-500/60 text-[10px] shrink-0 select-none">▪</span>
                  )}
                  <span className="min-w-0 break-words">{headline}</span>
                </li>
              ))}
            </ul>
          )
        ) : (
          /* Expanded inline view: full market snapshot + bullets + quick actions */
          <div className="mt-2 pt-2 border-t border-border/30">
            {metaHeader.marketTicks.length > 0 && (
              <div
                aria-label="Market snapshot at publication"
                className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-border/40 bg-muted/20 px-2.5 py-1 text-[11px] tabular-nums"
              >
                {metaHeader.marketTicks.map((tick, idx) => (
                  <span key={`${tick.label}-${idx}`} className="inline-flex items-baseline gap-1">
                    {tick.label && (
                      <span className="text-[9.5px] font-bold uppercase tracking-wider text-muted-foreground/60">
                        {tick.label}
                      </span>
                    )}
                    <span className="font-semibold text-foreground/90">{tick.value}</span>
                  </span>
                ))}
              </div>
            )}

            <NoteContent
              event={event}
              contentOverride={metaHeader.hasExtractedHeader ? metaHeader.bodyContent : undefined}
              className="feed-card-content text-[14px] sm:text-[14.5px] text-foreground/95 leading-[1.64] tracking-[-0.01em]"
              titleClassName={postTypeClassName ? `font-black tracking-tight ${postTypeClassName}` : undefined}
              editorWire={postType === 'editor-wire'}
              highlightQuery={highlightQuery}
              showMoreInfo
            />

            <div className="mt-3 flex items-center justify-between gap-2 text-[11px] text-muted-foreground/50">
              <span className="tabular-nums">
                {absolute}{readMinutes > 1 ? ` · ${readMinutes} min read` : ''}
              </span>
              <div className="flex items-center gap-1.5">
                {isDonation && (
                  <button
                    type="button"
                    onClick={handleDonateClick}
                    className="inline-flex items-center gap-1 rounded-full border border-amber-500/40 bg-amber-500/15 px-2.5 py-0.5 text-[10.5px] font-bold text-amber-600 dark:text-amber-300 hover:bg-amber-500/25 transition-colors"
                  >
                    <Zap className="h-3 w-3 shrink-0" />
                    <span>Donate</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={(e) => void handleCopyLink(e)}
                  className="inline-flex items-center gap-1 rounded-full border border-border/50 bg-muted/20 px-2 py-0.5 text-[10.5px] font-semibold text-muted-foreground/80 hover:text-foreground transition-colors"
                >
                  {linkCopied ? <Check className="h-3 w-3 text-emerald-400" /> : <Link2 className="h-3 w-3" />}
                  <span>{linkCopied ? 'Copied' : 'Link'}</span>
                </button>
                <button
                  type="button"
                  onClick={(e) => void handleShare(e)}
                  disabled={shareState === 'generating'}
                  className="inline-flex items-center gap-1 rounded-full border border-border/50 bg-muted/20 px-2 py-0.5 text-[10.5px] font-semibold text-muted-foreground/80 hover:text-foreground transition-colors"
                >
                  {shareState === 'generating' ? (
                    <Loader2 className="h-3 w-3 animate-spin" />
                  ) : shareState === 'done' ? (
                    <Check className="h-3 w-3 text-emerald-400" />
                  ) : (
                    <ImageDown className="h-3 w-3" />
                  )}
                  <span>{shareState === 'done' ? 'Saved' : 'Card'}</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </article>
    );
  }

  return (
    <article
      data-wire-id={event.id}
      role="link"
      tabIndex={0}
      onClick={(clickEvent) => {
        if (isInteractiveElement(clickEvent.target)) return;
        openPost();
      }}
      onKeyDown={(keyboardEvent) => {
        if (keyboardEvent.key !== 'Enter' && keyboardEvent.key !== ' ') return;
        keyboardEvent.preventDefault();
        openPost();
      }}
      className={cn(
        'group relative block cursor-pointer py-5 sm:py-6 px-4 sm:px-6 transition-colors duration-200 hover:bg-muted/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300/40',
        !isFirst && 'wire-post-deferred border-t border-border/50',
        cardAccentClassName,
        isSelected && 'ring-1 ring-inset ring-amber-400/50 bg-amber-500/[0.04]',
      )}
      aria-label="Open post discussion"
    >
      {/* Unified Dispatch Header: edition pill + timestamp + block | quick actions */}
      <div className="mb-3 flex items-center justify-between gap-2">
        <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
          <span
            className={cn(
              'inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider leading-none',
              badgeClassName,
            )}
          >
            {isDonation && <Zap className="h-2.5 w-2.5 shrink-0" />}
            <span>{isDonation ? 'SUPPORT' : getPostTypeLabel(postType)}</span>
          </span>
          <RelativeTimestamp timestamp={event.created_at} title={absolute} />
          {metaHeader.blockHeight && (
            <>
              <span className="hidden xs:inline sm:inline text-[11px] text-muted-foreground/30">·</span>
              <span className="hidden xs:inline sm:inline font-mono text-[10.5px] font-semibold text-muted-foreground/60 tabular-nums">
                Block {metaHeader.blockHeight}
              </span>
            </>
          )}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {onToggleSaved && (
            <button
              type="button"
              onClick={handleBookmark}
              aria-pressed={isSaved}
              aria-label={isSaved ? 'Remove bookmark' : 'Save wire for later'}
              title={isSaved ? 'Saved — click to remove' : 'Save wire for later'}
              className={cn(
                'inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300/40',
                isSaved
                  ? 'border-amber-500/50 bg-amber-500/15 text-amber-400'
                  : 'border-border/50 bg-muted/20 text-muted-foreground/70 hover:border-amber-400/40 hover:bg-muted/50 hover:text-foreground',
              )}
            >
              <Bookmark className={cn('h-3.5 w-3.5', isSaved && 'fill-current')} />
            </button>
          )}
          <button
            type="button"
            onClick={(e) => void handleCopyLink(e)}
            aria-label="Copy link to post"
            title="Copy link to post"
            className={cn(
              'inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300/40',
              linkCopied
                ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-300'
                : 'border-border/50 bg-muted/20 text-muted-foreground/70 hover:border-amber-400/40 hover:bg-muted/50 hover:text-foreground',
            )}
          >
            {linkCopied ? <Check className="h-3.5 w-3.5" /> : <Link2 className="h-3.5 w-3.5" />}
          </button>
          <button
            type="button"
            onClick={(e) => void handleShare(e)}
            disabled={shareState === 'generating'}
            className={cn(
              'inline-flex h-7 shrink-0 items-center gap-1 rounded-full border px-2 text-[11px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300/40 disabled:opacity-60',
              shareState === 'done'
                ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-300'
                : 'border-border/50 bg-muted/20 text-muted-foreground/70 hover:border-amber-400/40 hover:bg-muted/50 hover:text-foreground',
            )}
            aria-label="Save shareable PNG card"
            title="Download 2× shareable PNG card"
          >
            {shareState === 'generating' ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : shareState === 'done' ? (
              <Check className="h-3.5 w-3.5" />
            ) : (
              <ImageDown className="h-3.5 w-3.5" />
            )}
            <span className="hidden sm:inline">{shareState === 'done' ? 'Saved' : 'Card'}</span>
          </button>
        </div>
      </div>

      {/* Compact historical market snapshot strip (replaces noisy uppercase H3 ticker line) */}
      {metaHeader.marketTicks.length > 0 && (
        <div
          aria-label="Market snapshot at publication"
          className="mb-3.5 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-border/40 bg-muted/20 px-2.5 py-1 text-[11px] tabular-nums"
        >
          {metaHeader.marketTicks.map((tick, idx) => (
            <span key={`${tick.label}-${idx}`} className="inline-flex items-baseline gap-1">
              {tick.label && (
                <span className="text-[9.5px] font-bold uppercase tracking-wider text-muted-foreground/60">
                  {tick.label}
                </span>
              )}
              <span className="font-semibold text-foreground/90">{tick.value}</span>
            </span>
          ))}
        </div>
      )}

      {/* Body Content */}
      <NoteContent
        event={event}
        contentOverride={metaHeader.hasExtractedHeader ? metaHeader.bodyContent : undefined}
        className="feed-card-content text-[14.5px] sm:text-[15px] text-foreground/95 leading-[1.68] tracking-[-0.01em]"
        titleClassName={postTypeClassName ? `font-black tracking-tight ${postTypeClassName}` : undefined}
        editorWire={postType === 'editor-wire'}
        highlightQuery={highlightQuery}
        showMoreInfo
      />

      {/* Quiet editorial footer cue */}
      <div className="mt-3.5 flex items-center justify-between gap-2 text-[11px] text-muted-foreground/50">
        <span className="tabular-nums">
          {absolute}{readMinutes > 1 ? ` · ${readMinutes} min read` : ''}
        </span>
        <span className="inline-flex items-center gap-0.5 font-semibold text-muted-foreground/60 transition-colors group-hover:text-amber-400">
          <span>Open</span>
          <ArrowUpRight className="h-3 w-3 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
        </span>
      </div>
    </article>
  );
});
