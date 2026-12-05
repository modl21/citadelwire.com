import { memo, useCallback, useState } from 'react';
import { Check, Copy, ExternalLink, Rss } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { useIsMobile } from '@/hooks/useIsMobile';
import { useToast } from '@/hooks/useToast';

const SITE_URL = 'https://citadelwire.com';

interface RssFeedOption {
  id: string;
  label: string;
  description: string;
  path: string;
  accentClassName: string;
  badge?: string;
}

const PRIMARY_FEEDS: RssFeedOption[] = [
  {
    id: 'briefings',
    label: 'BRIEFINGS',
    description: 'Morning, Daily, Weekly, Forward & Editor — no hourly flood',
    path: '/feed/briefings.xml',
    accentClassName: 'text-amber-300',
    badge: 'Recommended',
  },
  {
    id: 'all',
    label: 'ALL WIRES',
    description: 'Full firehose including hourly Main Wire updates',
    path: '/feed.xml',
    accentClassName: 'text-foreground',
  },
];

const EDITION_FEEDS: RssFeedOption[] = [
  {
    id: 'morning',
    label: 'MORNING WIRE',
    description: 'Tue–Sun at 12:30 UTC (skips Mon · Sat/Sun: 24/7 crypto, geopolitics & Sun futures)',
    path: '/feed/morning.xml',
    accentClassName: 'text-amber-300',
  },
  {
    id: 'daily',
    label: 'DAILY WIRE',
    description: 'Daily at 21:30 UTC',
    path: '/feed/daily.xml',
    accentClassName: 'text-orange-300',
  },
  {
    id: 'weekly',
    label: 'WEEKLY WIRE',
    description: 'Fridays at 21:45 UTC',
    path: '/feed/weekly.xml',
    accentClassName: 'text-purple-300',
  },
  {
    id: 'forward',
    label: 'FORWARD WIRE',
    description: 'Mondays at 11:15 UTC',
    path: '/feed/forward.xml',
    accentClassName: 'text-rose-300',
  },
  {
    id: 'editor',
    label: 'EDITOR WIRE',
    description: 'Hand-picked analysis by the editor',
    path: '/feed/editor.xml',
    accentClassName: 'text-cyan-300',
  },
  {
    id: 'code',
    label: 'CODE WIRE',
    description: 'Open-source software releases',
    path: '/feed/code.xml',
    accentClassName: 'text-emerald-300',
  },
];

const JSON_FEEDS = [
  { id: 'json-all', label: 'All Wires (JSON)', path: '/feed.json' },
  { id: 'json-briefings', label: 'Briefings (JSON)', path: '/feed/briefings.json' },
] as const;

const RssFeedList = memo(function RssFeedList() {
  const { toast } = useToast();
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const copyFeedUrl = useCallback(async (id: string, label: string, path: string) => {
    const fullUrl = `${SITE_URL}${path}`;
    try {
      await navigator.clipboard.writeText(fullUrl);
      setCopiedId(id);
      toast({
        title: 'RSS URL copied',
        description: `${label}: ${fullUrl}`,
      });
      setTimeout(() => {
        setCopiedId((current) => (current === id ? null : current));
      }, 1800);
    } catch {
      toast({
        title: 'Copy failed',
        description: fullUrl,
        variant: 'destructive',
      });
    }
  }, [toast]);

  const renderFeedRow = (feed: RssFeedOption, featured = false, compact = false) => {
    const isCopied = copiedId === feed.id;
    return (
      <div
        key={feed.id}
        className={`flex items-center justify-between gap-2 rounded-xl border px-3 transition-colors ${
          compact ? 'py-1.5' : 'py-2'
        } ${
          featured
            ? 'border-amber-500/35 bg-amber-500/[0.06]'
            : 'border-border/50 bg-muted/20 hover:bg-muted/35'
        }`}
      >
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <span className={`text-xs font-bold tracking-tight ${feed.accentClassName}`}>
              {feed.label}
            </span>
            {feed.badge && (
              <span className="rounded-full bg-amber-500/20 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-amber-300">
                {feed.badge}
              </span>
            )}
          </div>
          <p className="text-[11px] text-muted-foreground leading-snug mt-0.5">
            {feed.description}
          </p>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => void copyFeedUrl(feed.id, feed.label, feed.path)}
            aria-label={`Copy ${feed.label} RSS URL`}
            title={`Copy ${SITE_URL}${feed.path}`}
            className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide transition-colors ${
              isCopied
                ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-300'
                : 'border-border/60 bg-background/70 text-foreground/85 hover:border-amber-400/40 hover:text-foreground'
            }`}
          >
            {isCopied ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
            <span>{isCopied ? 'Copied' : 'Copy'}</span>
          </button>
          <a
            href={feed.path}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`Open ${feed.label} RSS feed`}
            title={`Preview ${feed.path}`}
            className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-border/50 bg-background/60 text-muted-foreground hover:border-amber-400/40 hover:text-foreground transition-colors"
          >
            <ExternalLink className="h-3 w-3" />
          </a>
        </div>
      </div>
    );
  };

  return (
    <div className="min-w-0 w-full space-y-3">
      <div className="space-y-1.5">
        {PRIMARY_FEEDS.map((feed) => renderFeedRow(feed, feed.id === 'briefings'))}
      </div>

      <div className="space-y-1.5">
        <div className="px-0.5 text-[10px] font-bold uppercase tracking-widest text-muted-foreground/60">
          Individual Editions
        </div>
        {EDITION_FEEDS.map((feed) => renderFeedRow(feed, false, true))}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/40 pt-2.5">
        <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground/60">
          JSON Feed 1.1
        </span>
        <div className="flex items-center gap-1.5">
          {JSON_FEEDS.map((jf) => {
            const isCopied = copiedId === jf.id;
            return (
              <button
                key={jf.id}
                type="button"
                onClick={() => void copyFeedUrl(jf.id, jf.label, jf.path)}
                className="inline-flex items-center gap-1 rounded-full border border-border/50 bg-muted/25 px-2.5 py-1 text-[10px] font-semibold text-muted-foreground hover:border-amber-400/40 hover:text-foreground transition-colors"
              >
                {isCopied ? <Check className="h-2.5 w-2.5 text-emerald-400" /> : <Copy className="h-2.5 w-2.5" />}
                <span>{jf.label}</span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
});

export function RssButton() {
  const [open, setOpen] = useState(false);
  const isMobile = useIsMobile();

  const trigger = (
    <button
      type="button"
      onClick={() => setOpen(true)}
      className="inline-flex p-1.5 sm:p-2 rounded-full hover:bg-muted/60 transition-colors text-amber-500/70 hover:text-amber-500"
      title="Subscribe via RSS"
      aria-label="RSS Feeds"
    >
      <Rss className="h-4 w-4" />
    </button>
  );

  if (isMobile) {
    return (
      <>
        {trigger}
        <Sheet open={open} onOpenChange={setOpen}>
          <SheetContent
            side="bottom"
            className="rounded-t-2xl max-h-[88dvh] overflow-y-auto overflow-x-hidden px-4 pb-8 pt-5 will-change-transform"
            onOpenAutoFocus={(event) => event.preventDefault()}
          >
            <SheetHeader className="min-w-0 pb-3 text-left">
              <SheetTitle className="flex items-center gap-2 text-base font-bold">
                <Rss className="h-4 w-4 text-amber-400" />
                RSS &amp; JSON Feeds
              </SheetTitle>
              <SheetDescription className="text-xs">
                Copy any feed URL into your RSS reader. Refreshes every 15 minutes.
              </SheetDescription>
            </SheetHeader>
            <RssFeedList />
          </SheetContent>
        </Sheet>
      </>
    );
  }

  return (
    <>
      {trigger}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent
          className="sm:max-w-[480px] max-h-[88dvh] overflow-y-auto overflow-x-hidden rounded-2xl gap-3 p-5 will-change-transform"
          onOpenAutoFocus={(event) => event.preventDefault()}
        >
          <DialogHeader className="min-w-0 pr-6 pb-1 text-left">
            <DialogTitle className="flex items-center gap-2 text-base font-bold">
              <Rss className="h-4 w-4 text-amber-400" />
              RSS &amp; JSON Feeds
            </DialogTitle>
            <DialogDescription className="text-xs">
              Copy any feed URL into NetNewsWire, Feedly, Reeder, or Miniflux. Refreshes every 15 minutes.
            </DialogDescription>
          </DialogHeader>
          <RssFeedList />
        </DialogContent>
      </Dialog>
    </>
  );
}
