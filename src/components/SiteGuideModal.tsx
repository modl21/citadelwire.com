import { Link } from 'react-router-dom';
import {
  ArrowUpRight,
  Bookmark,
  BookOpen,
  CandlestickChart,
  Globe,
  Headphones,
  Keyboard,
  Layers,
  List,
  MessageSquare,
  Radio,
  Rss,
  Search,
  SlidersHorizontal,
  Terminal,
  TrendingUp,
} from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import type { FeedDensity } from '@/components/PostCard';

interface SiteGuideModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  indexedCountLabel: string;
  currentDensity: FeedDensity;
  onOpenCommandBar: () => void;
  onOpenBtcChart: () => void;
  onOpenFilters: () => void;
  onFocusSearch: () => void;
  onToggleDensity: () => void;
}

function KeyCap({ children }: { children: React.ReactNode }) {
  return (
    <kbd className="inline-flex min-w-[1.5rem] items-center justify-center rounded border border-border/70 bg-muted/60 px-1.5 py-0.5 font-mono text-[10px] font-bold text-foreground shadow-[0_1px_0_0_hsl(var(--border))]">
      {children}
    </kbd>
  );
}

export function SiteGuideModal({
  open,
  onOpenChange,
  indexedCountLabel,
  currentDensity,
  onOpenCommandBar,
  onOpenBtcChart,
  onOpenFilters,
  onFocusSearch,
  onToggleDensity,
}: SiteGuideModalProps) {
  const runAndClose = (action: () => void) => {
    onOpenChange(false);
    // Wait for Radix Dialog's 200ms close transition to finish unmounting so
    // body pointer-events and focus traps never collide when handing off to another modal.
    window.setTimeout(action, 220);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-[calc(100vw-1.5rem)] max-w-2xl rounded-2xl p-0 overflow-hidden border-border/70 bg-background gap-0 shadow-2xl">
        <div className="flex flex-col max-h-[85dvh]">
          {/* Sticky Header */}
          <DialogHeader className="px-5 pt-5 pb-3.5 border-b border-border/40 text-left space-y-1.5 shrink-0">
            <div className="flex items-center justify-between gap-2 pr-7">
              <div className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/40 bg-amber-400/15 px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-widest text-amber-400">
                <BookOpen className="h-3 w-3" />
                <span>Desk Guide</span>
              </div>
              <span className="hidden sm:inline-flex items-center gap-1.5 text-[10px] text-muted-foreground/70">
                <span>Press</span>
                <KeyCap>?</KeyCap>
                <span>anytime</span>
              </span>
            </div>
            <DialogTitle className="text-lg sm:text-xl font-black tracking-tight text-foreground">
              How to Use CITADEL WIRE
            </DialogTitle>
            <DialogDescription className="text-xs sm:text-[13px] text-muted-foreground leading-relaxed">
              Built like a live news &amp; markets desk — interactive charts, terminal commands, edition filters, and open feeds.
            </DialogDescription>
          </DialogHeader>

          {/* Scrollable Body */}
          <div className="overflow-y-auto px-5 py-4 space-y-5 flex-1">
            {/* Section 1: Wire, Editions & Search */}
            <section className="space-y-2.5">
              <div className="flex items-center gap-1.5">
                <Radio className="h-3.5 w-3.5 text-amber-400" />
                <h3 className="text-[10.5px] font-extrabold uppercase tracking-widest text-foreground/80">
                  Wire, Editions &amp; Search
                </h3>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div className="rounded-xl border border-border/50 bg-muted/20 p-3 flex flex-col justify-between gap-2">
                  <div className="space-y-1">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-foreground">
                      <List className="h-3.5 w-3.5 text-amber-400 shrink-0" />
                      <span>Tape vs. Full View</span>
                    </div>
                    <p className="text-[11.5px] text-muted-foreground leading-relaxed">
                      Scan headlines fast in <span className="font-semibold text-foreground/90">Tape</span> mode (click any row to expand inline), or switch to <span className="font-semibold text-foreground/90">Full</span> editorial cards.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => runAndClose(onToggleDensity)}
                    className="self-start inline-flex items-center gap-1 rounded-full border border-amber-400/40 bg-amber-400/15 px-2.5 py-1 text-[10px] font-bold text-amber-400 hover:bg-amber-400/25 transition-colors"
                  >
                    <span>Switch to {currentDensity === 'tape' ? 'Full' : 'Tape'}</span>
                    <ArrowUpRight className="h-2.5 w-2.5" />
                  </button>
                </div>

                <div className="rounded-xl border border-border/50 bg-muted/20 p-3 flex flex-col justify-between gap-2">
                  <div className="space-y-1">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-foreground">
                      <SlidersHorizontal className="h-3.5 w-3.5 text-cyan-400 shrink-0" />
                      <span>7 Specialized Editions</span>
                    </div>
                    <p className="text-[11.5px] text-muted-foreground leading-relaxed">
                      Filter Main (hourly), Morning, Daily, Weekly, Forward, Editor, or Code Wire. Double-click or <span className="font-mono text-[10.5px] text-foreground/85">Alt</span>-click an edition to solo it.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => runAndClose(onOpenFilters)}
                    className="self-start inline-flex items-center gap-1 rounded-full border border-border/60 bg-background/60 px-2.5 py-1 text-[10px] font-bold text-foreground/85 hover:border-amber-400/50 hover:text-amber-400 transition-colors"
                  >
                    <span>Open Filters</span>
                    <ArrowUpRight className="h-2.5 w-2.5" />
                  </button>
                </div>

                <div className="rounded-xl border border-border/50 bg-muted/20 p-3 flex flex-col justify-between gap-2">
                  <div className="space-y-1">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-foreground">
                      <Search className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
                      <span>Full-Archive Search &amp; Commands</span>
                    </div>
                    <p className="text-[11.5px] text-muted-foreground leading-relaxed">
                      Search across all {indexedCountLabel} archived wires with term highlighting — or type a ticker or timeframe (like <span className="font-mono text-[10.5px] text-foreground/85">BTC</span> or <span className="font-mono text-[10.5px] text-foreground/85">5Y</span>) to run commands inline.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => runAndClose(onFocusSearch)}
                    className="self-start inline-flex items-center gap-1 rounded-full border border-border/60 bg-background/60 px-2.5 py-1 text-[10px] font-bold text-foreground/85 hover:border-amber-400/50 hover:text-amber-400 transition-colors"
                  >
                    <span>Jump to Search</span>
                    <ArrowUpRight className="h-2.5 w-2.5" />
                  </button>
                </div>

                <div className="rounded-xl border border-border/50 bg-muted/20 p-3 space-y-1">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-foreground">
                    <Bookmark className="h-3.5 w-3.5 text-amber-400 shrink-0" />
                    <span>Local Bookmarks &amp; Shareable Links</span>
                  </div>
                  <p className="text-[11.5px] text-muted-foreground leading-relaxed">
                    Bookmark any wire to save it privately on this device. Active search queries and edition filters sync to the URL so you can share exact views.
                  </p>
                </div>
              </div>
            </section>

            {/* Section 2: Live Markets, Charts & Desk Bar */}
            <section className="space-y-2.5">
              <div className="flex items-center gap-1.5">
                <CandlestickChart className="h-3.5 w-3.5 text-amber-400" />
                <h3 className="text-[10.5px] font-extrabold uppercase tracking-widest text-foreground/80">
                  Markets, Charts &amp; Desk Widgets
                </h3>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div className="rounded-xl border border-border/50 bg-muted/20 p-3 flex flex-col justify-between gap-2">
                  <div className="space-y-1">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-foreground">
                      <TrendingUp className="h-3.5 w-3.5 text-amber-400 shrink-0" />
                      <span>Interactive Charts &amp; Compare Mode</span>
                    </div>
                    <p className="text-[11.5px] text-muted-foreground leading-relaxed">
                      Click any price in the top ticker bar or side rails to inspect 24H–5Y history with a scrubbable crosshair, or click <span className="font-semibold text-foreground/90">Compare</span> to overlay up to 4 markets.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => runAndClose(onOpenBtcChart)}
                    className="self-start inline-flex items-center gap-1 rounded-full border border-amber-400/40 bg-amber-400/15 px-2.5 py-1 text-[10px] font-bold text-amber-400 hover:bg-amber-400/25 transition-colors"
                  >
                    <span>Try BTC Chart</span>
                    <ArrowUpRight className="h-2.5 w-2.5" />
                  </button>
                </div>

                <div className="rounded-xl border border-border/50 bg-muted/20 p-3 space-y-1">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-foreground">
                    <Layers className="h-3.5 w-3.5 text-sky-400 shrink-0" />
                    <span>500+ Swappable Sidebar Charts</span>
                  </div>
                  <p className="text-[11.5px] text-muted-foreground leading-relaxed">
                    On desktop, click any sidebar chart title (<span className="font-semibold text-foreground/90">Bitcoin</span>, <span className="font-semibold text-foreground/90">Gold</span>, <span className="font-semibold text-foreground/90">Oil</span>…) to swap that slot to any of 500+ live Hyperliquid crypto, equity, FX, or commodity markets.
                  </p>
                </div>

                <div className="rounded-xl border border-border/50 bg-muted/20 p-3 space-y-1">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-foreground">
                    <Globe className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
                    <span>Global Sessions &amp; Catalysts Strip</span>
                  </div>
                  <p className="text-[11.5px] text-muted-foreground leading-relaxed">
                    Click the exchange pills (<span className="font-mono text-[10.5px] text-foreground/85">NYC · LON · TKY</span>) for holiday-aware market hours and equity caps. Click the catalyst bar for all Morning &amp; Forward Wire deadlines.
                  </p>
                </div>

                <div className="rounded-xl border border-border/50 bg-muted/20 p-3 space-y-1">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-foreground">
                    <Headphones className="h-3.5 w-3.5 text-purple-400 shrink-0" />
                    <span>Prediction Markets &amp; Podcasts</span>
                  </div>
                  <p className="text-[11.5px] text-muted-foreground leading-relaxed">
                    Expand <span className="font-semibold text-foreground/90">Prediction Markets</span> for live geopolitical Polymarket odds, or <span className="font-semibold text-foreground/90">Latest Podcasts</span> — episodes keep playing in a floating mini-bar as you browse.
                  </p>
                </div>
              </div>
            </section>

            {/* Section 3: Terminal Command Bar & Keyboard Shortcuts */}
            <section className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <Keyboard className="h-3.5 w-3.5 text-amber-400" />
                  <h3 className="text-[10.5px] font-extrabold uppercase tracking-widest text-foreground/80">
                    Terminal Command Bar &amp; Shortcuts
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => runAndClose(onOpenCommandBar)}
                  className="inline-flex items-center gap-1 rounded-full border border-amber-400/40 bg-amber-400/15 px-2.5 py-0.5 font-mono text-[10px] font-bold text-amber-400 hover:bg-amber-400/25 transition-colors"
                >
                  <Terminal className="h-2.5 w-2.5" />
                  <span>Open ⌘K</span>
                </button>
              </div>
              <div className="rounded-xl border border-border/50 bg-muted/20 p-3 grid grid-cols-1 sm:grid-cols-2 gap-x-5 gap-y-2 text-[11.5px]">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-muted-foreground">Command Bar (tickers, spans, editions)</span>
                  <span className="flex items-center gap-1 shrink-0">
                    <KeyCap>⌘K</KeyCap>
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-muted-foreground">Focus wire &amp; archive search</span>
                  <KeyCap>/</KeyCap>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-muted-foreground">Step through wires &amp; open</span>
                  <span className="flex items-center gap-1 shrink-0">
                    <KeyCap>J</KeyCap>
                    <KeyCap>K</KeyCap>
                    <KeyCap>↵</KeyCap>
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-muted-foreground">Open this guide / close dialogs</span>
                  <span className="flex items-center gap-1 shrink-0">
                    <KeyCap>?</KeyCap>
                    <KeyCap>Esc</KeyCap>
                  </span>
                </div>
              </div>
            </section>

            {/* Section 4: Open Feeds & Channels */}
            <section className="space-y-2.5">
              <div className="flex items-center gap-1.5">
                <Rss className="h-3.5 w-3.5 text-amber-400" />
                <h3 className="text-[10.5px] font-extrabold uppercase tracking-widest text-foreground/80">
                  Open Feeds, Channels &amp; AI Endpoints
                </h3>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Link
                  to="/simplex"
                  onClick={() => onOpenChange(false)}
                  className="inline-flex items-center gap-1.5 rounded-full border border-sky-400/40 bg-sky-400/15 px-3 py-1.5 text-[11px] font-semibold text-sky-300 hover:bg-sky-400/25 transition-colors"
                >
                  <MessageSquare className="h-3 w-3" />
                  <span>SimpleX Channel</span>
                </Link>
                <a
                  href="/feed.xml"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-full border border-border/60 bg-muted/30 px-3 py-1.5 text-[11px] font-semibold text-foreground/85 hover:border-amber-400/50 hover:text-amber-400 transition-colors"
                >
                  <Rss className="h-3 w-3" />
                  <span>RSS Feed</span>
                </a>
                <a
                  href="/latest.md"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-full border border-border/60 bg-muted/30 px-3 py-1.5 font-mono text-[11px] font-semibold text-foreground/85 hover:border-amber-400/50 hover:text-amber-400 transition-colors"
                >
                  <span>/latest.md</span>
                </a>
                <a
                  href="/llms.txt"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-full border border-border/60 bg-muted/30 px-3 py-1.5 font-mono text-[11px] font-semibold text-foreground/85 hover:border-amber-400/50 hover:text-amber-400 transition-colors"
                >
                  <span>/llms.txt</span>
                </a>
                <Link
                  to="/about"
                  onClick={() => onOpenChange(false)}
                  className="inline-flex items-center gap-1 rounded-full border border-border/60 bg-muted/30 px-3 py-1.5 text-[11px] font-semibold text-foreground/85 hover:border-amber-400/50 hover:text-amber-400 transition-colors"
                >
                  <span>Full Schedule &amp; About</span>
                  <ArrowUpRight className="h-3 w-3" />
                </Link>
              </div>
            </section>
          </div>

          {/* Sticky Footer */}
          <div className="px-5 py-3 border-t border-border/40 bg-muted/15 flex items-center justify-between gap-3 shrink-0">
            <p className="text-[10.5px] text-muted-foreground/80 leading-snug">
              No accounts or tracking — chart slots, bookmarks &amp; view preferences save locally on your device.
            </p>
            <button
              type="button"
              onClick={() => onOpenChange(false)}
              className="shrink-0 rounded-full border border-border/60 bg-background px-3.5 py-1 text-xs font-bold text-foreground hover:border-amber-400/50 hover:text-amber-400 transition-colors"
            >
              Done
            </button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
