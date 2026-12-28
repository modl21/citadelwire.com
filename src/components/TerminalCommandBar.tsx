import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bookmark,
  BookOpen,
  Clock,
  CornerDownLeft,
  FileText,
  Filter,
  List,
  Moon,
  RotateCcw,
  Search,
  Sun,
  Terminal,
  TrendingUp,
} from 'lucide-react';
import { VisuallyHidden } from '@radix-ui/react-visually-hidden';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import {
  CHART_SPANS,
  MARKET_CATALOG_LIST,
  useAllHyperliquidMarkets,
  type CuratedMarketKey,
} from '@/lib/chartUtils';
import type { ActiveChartKey } from '@/components/MarketChartModal';
import type { PostType } from '@/hooks/useCitadelFeed';
import type { FeedDensity } from '@/components/PostCard';
import type { ArchiveSearchEntry } from '@/lib/archiveClient';
import { cn } from '@/lib/utils';

export type TerminalCommandKind = 'market' | 'timeframe' | 'filter' | 'view' | 'wire';

export interface TerminalCommandItem {
  id: string;
  kind: TerminalCommandKind;
  label: string;
  sublabel?: string;
  badge: string;
  accentColor?: string;
  keywords: string[];
  exactAliases: string[];
  run: () => void;
}

export interface TerminalCommandHandlers {
  onOpenMarket: (key: ActiveChartKey) => void;
  onSelectSpanIdx: (idx: number) => void;
  onSoloPostType: (type: PostType) => void;
  onResetFilters: () => void;
  onToggleSavedOnly: () => void;
  onSetDensity: (density: FeedDensity) => void;
  onToggleTheme: () => void;
  onResetChartSlots: () => void;
  onApplyFeedSearch: (query: string) => void;
  onOpenArchiveWire?: (slug: string) => void;
  onOpenGuide?: () => void;
  currentDensity: FeedDensity;
  savedOnly: boolean;
  isLightMode: boolean;
}

const MARKET_EXTRA_ALIASES: Partial<Record<CuratedMarketKey, string[]>> = {
  BTC: ['bitcoin', 'xbt'],
  XAUT: ['gold', 'xau', 'bullion', 'au'],
  BRENTOIL: ['oil', 'brent', 'crude'],
  SP500: ['spx', 'sp500', 's&p', 'spy', 'stocks'],
  US10Y: ['10y', 'treasury', 'yield', 'rates', 'bonds'],
  NDX: ['nasdaq', 'qqq', 'ndx', 'tech'],
  US2Y: ['2y', '2yr'],
  US30Y: ['30y', '30yr'],
  SILVER: ['silver', 'ag', 'xag'],
  WTI: ['wti', 'cl'],
  COPPER: ['copper', 'cu'],
  NATGAS: ['natgas', 'gas', 'ng'],
  URANIUM: ['uranium', 'ura'],
  PLATINUM: ['platinum', 'pt', 'xpt'],
  PALLADIUM: ['palladium', 'pd', 'xpd'],
  ALUMINIUM: ['aluminium', 'aluminum', 'al'],
  NVDA: ['nvidia', 'nvda'],
  TSLA: ['tesla', 'tsla'],
  AAPL: ['apple', 'aapl'],
  MSFT: ['microsoft', 'msft'],
  GOOGL: ['google', 'alphabet', 'googl', 'goog'],
  AMZN: ['amazon', 'amzn'],
  META: ['meta', 'facebook'],
  AMD: ['amd'],
  INTC: ['intel', 'intc'],
  MU: ['micron', 'mu'],
  ORCL: ['oracle', 'orcl'],
  MSTR: ['strategy', 'microstrategy', 'mstr'],
  COIN: ['coinbase', 'coin'],
  HOOD: ['robinhood', 'hood'],
  PLTR: ['palantir', 'pltr'],
  TSM: ['tsmc', 'tsm'],
  CRWV: ['coreweave', 'crwv'],
  CRCL: ['circle', 'crcl'],
  NBIS: ['nebius', 'nbis'],
  ANT: ['anthropic', 'ant', 'claude'],
  SPCX: ['spacex', 'spcx'],
  SOXL: ['soxl', 'semis'],
  EUR: ['eur', 'euro', 'eurusd'],
  JPY: ['jpy', 'yen', 'usdjpy'],
  HYPE: ['hype', 'hyperliquid'],
  ZEC: ['zec', 'zcash'],
  XMR: ['xmr', 'monero'],
  BTCD: ['btcd', 'btc.d', 'dominance'],
  ETH: ['eth', 'ethereum'],
  SOL: ['sol', 'solana'],
  XRP: ['xrp', 'ripple'],
  NEAR: ['near'],
  DOGE: ['doge', 'dogecoin'],
  BNB: ['bnb'],
  AAVE: ['aave'],
  LTC: ['ltc', 'litecoin'],
  BCH: ['bch', 'bitcoin cash'],
};

const WIRE_FILTER_COMMANDS: Array<{
  type: PostType;
  label: string;
  sublabel: string;
  aliases: string[];
}> = [
  { type: 'editor-wire', label: 'Solo Editor Wire', sublabel: 'Hand-picked deep dives & analysis', aliases: ['editor', 'editor wire'] },
  { type: 'morning-wire', label: 'Solo Morning Wire', sublabel: 'Morning briefings (Tue–Sun 12:30 UTC)', aliases: ['morning', 'morning wire'] },
  { type: 'daily-wire', label: 'Solo Daily Wire', sublabel: 'Daily summaries (21:30 UTC)', aliases: ['daily', 'daily wire'] },
  { type: 'weekly-wire', label: 'Solo Weekly Wire', sublabel: 'Weekly syntheses & market recaps', aliases: ['weekly', 'weekly wire'] },
  { type: 'forward-wire', label: 'Solo Forward Wire', sublabel: 'Calendars, catalysts & watchlists', aliases: ['forward', 'forward wire'] },
  { type: 'code-wire', label: 'Solo Code Wire', sublabel: 'Open-source software releases', aliases: ['code', 'code wire'] },
  { type: 'standard', label: 'Solo Main Wire', sublabel: 'Hourly global news dispatches', aliases: ['main', 'main wire'] },
];

export function buildTerminalCommands(handlers: TerminalCommandHandlers): TerminalCommandItem[] {
  const items: TerminalCommandItem[] = [];

  // 1. Live Hyperliquid Market Charts
  for (const item of MARKET_CATALOG_LIST) {
    if (item.isHashrate || !item.market) continue;
    const key = item.key as ActiveChartKey;
    const extras = MARKET_EXTRA_ALIASES[item.key as CuratedMarketKey] ?? [];
    items.push({
      id: `market:${key}`,
      kind: 'market',
      label: `Open ${item.title} chart`,
      sublabel: `${item.shortLabel} · ${item.category} · 24H–5Y`,
      badge: item.shortLabel,
      accentColor: item.accentColor,
      keywords: [item.title.toLowerCase(), item.shortLabel.toLowerCase(), item.key.toLowerCase(), item.category.toLowerCase(), ...extras],
      exactAliases: [item.shortLabel.toLowerCase(), item.key.toLowerCase(), item.title.toLowerCase(), ...extras],
      run: () => handlers.onOpenMarket(key),
    });
  }

  // 2. Timeframes
  CHART_SPANS.forEach((span, idx) => {
    const lower = span.label.toLowerCase();
    items.push({
      id: `span:${span.label}`,
      kind: 'timeframe',
      label: `Switch all charts to ${span.label}`,
      sublabel: span.days >= 1825 ? '5-year daily archive' : `${span.days}-day window`,
      badge: span.label,
      keywords: [lower, 'timeframe', 'span', 'chart', `${span.days}d`],
      exactAliases: [lower],
      run: () => handlers.onSelectSpanIdx(idx),
    });
  });

  // 3. View & Density commands
  items.push({
    id: 'view:tape',
    kind: 'view',
    label: handlers.currentDensity === 'tape' ? 'Switch to Full Editorial Cards' : 'Switch to Terminal Tape (Headlines)',
    sublabel: handlers.currentDensity === 'tape' ? 'Show full bulleted wire cards' : 'Compact headline-only news tape',
    badge: handlers.currentDensity === 'tape' ? 'FULL' : 'TAPE',
    keywords: ['tape', 'terminal', 'compact', 'headlines', 'density', 'full', 'cards'],
    exactAliases: ['tape', 'terminal', 'compact', 'full', 'cards'],
    run: () => handlers.onSetDensity(handlers.currentDensity === 'tape' ? 'full' : 'tape'),
  });

  items.push({
    id: 'view:saved',
    kind: 'filter',
    label: handlers.savedOnly ? 'Exit Saved Wires' : 'Show Saved Wires',
    sublabel: 'Bookmarked dispatches on this device',
    badge: 'SAVED',
    keywords: ['saved', 'bookmarks', 'bookmarked'],
    exactAliases: ['saved', 'bookmarks'],
    run: () => handlers.onToggleSavedOnly(),
  });

  items.push({
    id: 'filter:all',
    kind: 'filter',
    label: 'Show All Wires (Reset Filters)',
    sublabel: 'Restore all wire editions',
    badge: 'ALL',
    keywords: ['all', 'reset', 'clear filters', 'all wires'],
    exactAliases: ['all', 'reset'],
    run: () => handlers.onResetFilters(),
  });

  for (const wf of WIRE_FILTER_COMMANDS) {
    items.push({
      id: `filter:${wf.type}`,
      kind: 'filter',
      label: wf.label,
      sublabel: wf.sublabel,
      badge: wf.aliases[0].toUpperCase(),
      keywords: [...wf.aliases, 'filter', 'wire'],
      exactAliases: wf.aliases,
      run: () => handlers.onSoloPostType(wf.type),
    });
  }

  items.push({
    id: 'view:theme',
    kind: 'view',
    label: handlers.isLightMode ? 'Switch to Dark Mode' : 'Switch to Light Mode',
    sublabel: 'Toggle terminal color scheme',
    badge: handlers.isLightMode ? 'DARK' : 'LIGHT',
    keywords: ['theme', 'dark', 'light', 'mode'],
    exactAliases: ['theme', 'dark', 'light'],
    run: () => handlers.onToggleTheme(),
  });

  items.push({
    id: 'view:reset-charts',
    kind: 'view',
    label: 'Reset Sidebar Chart Slots to Default',
    sublabel: 'Restore BTC · SPX · 10Y · Gold · Oil · Hashrate',
    badge: 'RESET',
    keywords: ['reset charts', 'default charts', 'slots'],
    exactAliases: ['reset charts'],
    run: () => handlers.onResetChartSlots(),
  });

  if (handlers.onOpenGuide) {
    const openGuide = handlers.onOpenGuide;
    items.push({
      id: 'view:guide',
      kind: 'view',
      label: 'Open Desk Guide & Keyboard Shortcuts',
      sublabel: 'Charts, ⌘K commands, editions, bookmarks & open feeds',
      badge: 'GUIDE',
      keywords: ['guide', 'help', 'tutorial', 'shortcuts', 'features', 'how to'],
      exactAliases: ['guide', 'help', 'shortcuts', 'tutorial', '?'],
      run: () => openGuide(),
    });
  }

  return items;
}

/**
 * Score & filter terminal commands for both the ⌘K dialog and the inline visible search bar.
 * When `inlineStrict` is true, only returns high-confidence exact/prefix command hits so
 * normal news searches (like "israel" or "tariff") never trigger spurious command chips.
 */
export function matchTerminalCommands(
  allCommands: TerminalCommandItem[],
  rawQuery: string,
  inlineStrict = false,
): TerminalCommandItem[] {
  const q = rawQuery.trim().toLowerCase();
  if (!q) return inlineStrict ? [] : allCommands;

  const scored: Array<{ item: TerminalCommandItem; score: number }> = [];

  for (const item of allCommands) {
    if (item.exactAliases.includes(q)) {
      scored.push({ item, score: 100 });
      continue;
    }
    if (item.exactAliases.some((a) => a.startsWith(q)) && q.length >= 2) {
      scored.push({ item, score: 75 });
      continue;
    }
    if (!inlineStrict) {
      if (item.label.toLowerCase().includes(q) || item.keywords.some((k) => k.includes(q))) {
        scored.push({ item, score: 40 });
      }
    }
  }

  return scored
    .sort((a, b) => b.score - a.score)
    .map((entry) => entry.item);
}

interface TerminalCommandBarProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  commands: TerminalCommandItem[];
  archiveIndex: ArchiveSearchEntry[] | null;
  onWarmArchive: () => void;
  onOpenMarket: (key: ActiveChartKey) => void;
  onApplyFeedSearch: (query: string) => void;
  onOpenArchiveWire: (slug: string) => void;
  indexedCountLabel: string;
}

export function TerminalCommandBar({
  open,
  onOpenChange,
  commands,
  archiveIndex,
  onWarmArchive,
  onOpenMarket,
  onApplyFeedSearch,
  onOpenArchiveWire,
  indexedCountLabel,
}: TerminalCommandBarProps) {
  const [query, setQuery] = useState('');
  const [selectedIdx, setSelectedIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const { data: liveHyperliquidMarkets } = useAllHyperliquidMarkets(open);

  useEffect(() => {
    if (open) {
      onWarmArchive();
      setQuery('');
      setSelectedIdx(0);
      requestAnimationFrame(() => inputRef.current?.focus());
    }
  }, [open, onWarmArchive]);

  const trimmed = query.trim();

  const matchedCommands = useMemo(() => {
    const list = matchTerminalCommands(commands, trimmed, false);
    if (!trimmed) {
      // Curated default top-of-palette desk actions
      const defaultIds = [
        'market:BTC',
        'market:XAUT',
        'market:SP500',
        'market:BRENTOIL',
        'market:US10Y',
        'market:XMR',
        'market:ZEC',
        'market:HYPE',
        'market:NVDA',
        'span:5Y',
        'view:tape',
        'filter:editor-wire',
      ];
      return defaultIds
        .map((id) => list.find((item) => item.id === id))
        .filter((item): item is TerminalCommandItem => Boolean(item));
    }

    const base = list.slice(0, 8);
    if (trimmed.length >= 2 && liveHyperliquidMarkets && liveHyperliquidMarkets.length > 0) {
      const q = trimmed.toLowerCase();
      const extraMarkets: TerminalCommandItem[] = liveHyperliquidMarkets
        .filter((m) => m.symbol.toLowerCase().includes(q) || m.coin.toLowerCase().includes(q))
        .slice(0, 4)
        .map((m) => ({
          id: `live-market:${m.key}`,
          kind: 'market' as const,
          label: `Open ${m.symbol} chart`,
          sublabel: `${m.coin} · Hyperliquid live`,
          badge: m.symbol,
          accentColor: '#38bdf8',
          keywords: [m.symbol.toLowerCase(), m.coin.toLowerCase()],
          exactAliases: [m.symbol.toLowerCase()],
          run: () => onOpenMarket(m.key as ActiveChartKey),
        }));
      return [...base, ...extraMarkets].slice(0, 10);
    }

    return base;
  }, [commands, trimmed, liveHyperliquidMarkets, onOpenMarket]);

  const matchedWires = useMemo(() => {
    if (trimmed.length < 2 || !archiveIndex) return [];
    const tokens = trimmed.toLowerCase().split(/\s+/).filter(Boolean);
    const hits: ArchiveSearchEntry[] = [];
    for (const entry of archiveIndex) {
      const haystack = `${entry.title} ${entry.snippet} ${entry.text}`.toLowerCase();
      if (tokens.every((t) => haystack.includes(t))) {
        hits.push(entry);
        if (hits.length >= 6) break;
      }
    }
    return hits;
  }, [trimmed, archiveIndex]);

  const flatActions = useMemo<Array<{ id: string; run: () => void }>>(() => {
    const out: Array<{ id: string; run: () => void }> = [];
    for (const cmd of matchedCommands) {
      out.push({
        id: cmd.id,
        run: () => {
          onOpenChange(false);
          cmd.run();
        },
      });
    }
    if (trimmed.length >= 1) {
      out.push({
        id: 'search:feed',
        run: () => {
          onOpenChange(false);
          onApplyFeedSearch(trimmed);
        },
      });
    }
    for (const wire of matchedWires) {
      out.push({
        id: `wire:${wire.id}`,
        run: () => {
          onOpenChange(false);
          onOpenArchiveWire(wire.slug);
        },
      });
    }
    return out;
  }, [matchedCommands, matchedWires, trimmed, onOpenChange, onApplyFeedSearch, onOpenArchiveWire]);

  useEffect(() => {
    setSelectedIdx(0);
  }, [trimmed]);

  const safeIdx = flatActions.length > 0 ? Math.min(selectedIdx, flatActions.length - 1) : -1;

  const getKindIcon = (item: TerminalCommandItem) => {
    if (item.kind === 'market') return <TrendingUp className="h-3.5 w-3.5 shrink-0" style={{ color: item.accentColor }} />;
    if (item.kind === 'timeframe') return <Clock className="h-3.5 w-3.5 shrink-0 text-amber-400" />;
    if (item.id === 'view:tape') return <List className="h-3.5 w-3.5 shrink-0 text-amber-400" />;
    if (item.id === 'view:saved') return <Bookmark className="h-3.5 w-3.5 shrink-0 text-amber-400" />;
    if (item.id === 'view:theme') {
      return item.badge === 'DARK'
        ? <Moon className="h-3.5 w-3.5 shrink-0 text-sky-400" />
        : <Sun className="h-3.5 w-3.5 shrink-0 text-amber-400" />;
    }
    if (item.id === 'view:reset-charts') return <RotateCcw className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />;
    if (item.id === 'view:guide') return <BookOpen className="h-3.5 w-3.5 shrink-0 text-amber-400" />;
    return <Filter className="h-3.5 w-3.5 shrink-0 text-cyan-400" />;
  };

  let cursor = 0;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        onOpenAutoFocus={(e) => e.preventDefault()}
        className="w-[calc(100vw-1.5rem)] max-w-lg rounded-2xl p-0 overflow-hidden bg-background border-border/70 gap-0 shadow-2xl"
      >
        <VisuallyHidden>
          <DialogTitle>Citadel Wire Command Bar</DialogTitle>
          <DialogDescription>
            Jump to charts, switch timeframes, toggle terminal tape, filter wires, or search the full archive.
          </DialogDescription>
        </VisuallyHidden>

        {/* Command Input Header */}
        <div className="flex items-center gap-2.5 border-b border-border/50 px-4 py-3 pr-10">
          <Terminal className="h-4 w-4 text-amber-400 shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') {
                e.preventDefault();
                if (flatActions.length > 0) setSelectedIdx((i) => (i + 1) % flatActions.length);
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                if (flatActions.length > 0) setSelectedIdx((i) => (i - 1 + flatActions.length) % flatActions.length);
              } else if (e.key === 'Enter') {
                e.preventDefault();
                if (safeIdx >= 0 && flatActions[safeIdx]) {
                  flatActions[safeIdx].run();
                }
              }
            }}
            placeholder={`Type a ticker (BTC, NVDA, 10Y), timeframe (5Y), tape, or search ${indexedCountLabel} wires…`}
            className="w-full bg-transparent text-sm text-foreground outline-none placeholder:text-muted-foreground/50"
          />
        </div>

        {/* Results */}
        <div className="max-h-[60dvh] overflow-y-auto px-2 py-2 space-y-2 scrollbar-none">
          {matchedCommands.length > 0 && (
            <div>
              <div className="px-2 pb-1 text-[9.5px] font-bold uppercase tracking-widest text-muted-foreground/50">
                {trimmed ? 'Terminal Commands' : 'Quick Desk Commands'}
              </div>
              <div className="space-y-0.5">
                {matchedCommands.map((cmd) => {
                  const idx = cursor++;
                  const active = idx === safeIdx;
                  return (
                    <button
                      key={cmd.id}
                      type="button"
                      onMouseEnter={() => setSelectedIdx(idx)}
                      onClick={() => {
                        onOpenChange(false);
                        cmd.run();
                      }}
                      className={cn(
                        'flex w-full items-center justify-between gap-2.5 rounded-xl px-2.5 py-2 text-left transition-colors',
                        active ? 'bg-amber-500/15 text-foreground' : 'text-foreground/85 hover:bg-muted/40',
                      )}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        {getKindIcon(cmd)}
                        <div className="min-w-0">
                          <div className="text-xs font-semibold truncate">{cmd.label}</div>
                          {cmd.sublabel && (
                            <div className="text-[10.5px] text-muted-foreground/65 truncate">{cmd.sublabel}</div>
                          )}
                        </div>
                      </div>
                      <span className="shrink-0 rounded-md border border-border/50 bg-muted/30 px-1.5 py-0.5 font-mono text-[9.5px] font-bold text-muted-foreground">
                        {cmd.badge}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {trimmed.length >= 1 && (() => {
            const idx = cursor++;
            const active = idx === safeIdx;
            return (
              <div>
                <div className="px-2 pb-1 text-[9.5px] font-bold uppercase tracking-widest text-muted-foreground/50">
                  Feed Search
                </div>
                <button
                  type="button"
                  onMouseEnter={() => setSelectedIdx(idx)}
                  onClick={() => {
                    onOpenChange(false);
                    onApplyFeedSearch(trimmed);
                  }}
                  className={cn(
                    'flex w-full items-center justify-between gap-2.5 rounded-xl px-2.5 py-2 text-left transition-colors',
                    active ? 'bg-amber-500/15 text-foreground' : 'text-foreground/85 hover:bg-muted/40',
                  )}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Search className="h-3.5 w-3.5 text-amber-400 shrink-0" />
                    <span className="text-xs font-semibold truncate">
                      Filter feed for &ldquo;{trimmed}&rdquo;
                    </span>
                  </div>
                  <CornerDownLeft className="h-3 w-3 text-muted-foreground/60 shrink-0" />
                </button>
              </div>
            );
          })()}

          {matchedWires.length > 0 && (
            <div>
              <div className="px-2 pb-1 text-[9.5px] font-bold uppercase tracking-widest text-muted-foreground/50">
                Archive Wires ({indexedCountLabel} indexed)
              </div>
              <div className="space-y-0.5">
                {matchedWires.map((wire) => {
                  const idx = cursor++;
                  const active = idx === safeIdx;
                  return (
                    <button
                      key={wire.id}
                      type="button"
                      onMouseEnter={() => setSelectedIdx(idx)}
                      onClick={() => {
                        onOpenChange(false);
                        onOpenArchiveWire(wire.slug);
                      }}
                      className={cn(
                        'flex w-full items-start gap-2.5 rounded-xl px-2.5 py-2 text-left transition-colors',
                        active ? 'bg-amber-500/15 text-foreground' : 'text-foreground/85 hover:bg-muted/40',
                      )}
                    >
                      <FileText className="mt-0.5 h-3.5 w-3.5 text-muted-foreground/60 shrink-0" />
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-semibold line-clamp-1">{wire.title}</div>
                        {wire.snippet && (
                          <div className="text-[10.5px] text-muted-foreground/65 line-clamp-1">
                            {wire.snippet}
                          </div>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Quiet Keyboard Footer Legend */}
        <div className="flex items-center justify-between border-t border-border/40 bg-muted/15 px-4 py-2 text-[10px] text-muted-foreground/55">
          <span>↑↓ navigate · ↵ run · esc close</span>
          <span className="font-mono text-[9.5px]">⌘K / Ctrl+K</span>
        </div>
      </DialogContent>
    </Dialog>
  );
}
