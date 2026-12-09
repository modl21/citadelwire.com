import { Link } from 'react-router-dom';
import { useSeoMeta } from '@unhead/react';
import {
  ArrowLeft,
  ArrowUpRight,
  Bot,
  Cpu,
  FileCode2,
  Globe,
  Radio,
  Rss,
  ShieldCheck,
  Zap,
} from 'lucide-react';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Card, CardContent } from '@/components/ui/card';
import { TickerBar } from '@/components/TickerBar';
import { useAuthor } from '@/hooks/useAuthor';
import { CITADEL_PUBKEY } from '@/hooks/useCitadelFeed';
import { EDITIONS } from '@/lib/editions';
import { cn } from '@/lib/utils';

const AGENT_ENDPOINTS = [
  {
    label: 'LLMs.txt Directory',
    path: '/llms.txt',
    description: 'Canonical AI-agent overview, schedule, and machine-readable endpoint map.',
  },
  {
    label: 'Latest 48h Markdown',
    path: '/latest.md',
    description: 'Latest 48 hours of dispatches and briefings in clean Markdown (single GET).',
  },
  {
    label: 'Full Agent Digest',
    path: '/llms-full.txt',
    description: 'Extended Markdown digest of recent briefings, editor picks, and headlines.',
  },
  {
    label: 'All Wires (JSON Feed 1.1)',
    path: '/feed.json',
    description: 'Structured JSON feed of the latest 100 wires across all editions.',
  },
  {
    label: 'Briefings Only (JSON Feed)',
    path: '/feed/briefings.json',
    description: 'Morning, Daily, Weekly, Forward, and Editor wires without hourly updates.',
  },
  {
    label: 'All Wires (RSS 2.0)',
    path: '/feed.xml',
    description: 'Full RSS firehose compatible with any feed reader.',
  },
  {
    label: 'Signed Nostr Snapshot',
    path: '/latest-feed.json',
    description: 'Latest 100 cryptographically signed Nostr kind:1 events.',
  },
  {
    label: 'Full Archive Index',
    path: '/archive/search-index.json',
    description: 'Complete searchable index across every historical dispatch.',
  },
] as const;

function AboutHeader() {
  const author = useAuthor(CITADEL_PUBKEY);
  const metadata = author.data?.metadata;

  return (
    <header className="sticky top-0 z-50 safe-top border-b border-border/40 bg-background/95 md:bg-background/85 md:backdrop-blur-md">
      <div className="mx-auto flex max-w-3xl flex-col gap-2 px-4 py-3 sm:px-6">
        <div className="flex min-w-0 items-center justify-between gap-3">
          <Link to="/" className="flex min-w-0 shrink-0 items-center gap-2 text-sm font-black tracking-[-0.02em] hover:opacity-80">
            <Avatar className="h-8 w-8 shrink-0 ring-2 ring-border/40">
              {metadata?.picture ? (
                <AvatarImage src={metadata.picture} alt={metadata.display_name ?? metadata.name ?? 'CITADEL WIRE'} />
              ) : null}
              <AvatarFallback className="text-[10px] font-bold bg-primary text-primary-foreground">CW</AvatarFallback>
            </Avatar>
            <span className="hidden xs:inline sm:inline">CITADEL WIRE</span>
          </Link>
          <div className="flex items-center gap-2">
            <Link
              to="/donate"
              className="inline-flex items-center gap-1 rounded-full border border-amber-500/40 bg-amber-500/15 px-3 py-1.5 text-xs font-semibold text-amber-500 hover:bg-amber-500/25 transition-colors"
            >
              <Zap className="h-3.5 w-3.5" />
              Donate
            </Link>
            <Link
              to="/"
              className="inline-flex items-center gap-1.5 rounded-full border border-border/60 bg-muted/30 px-3.5 py-1.5 text-xs font-semibold text-muted-foreground hover:bg-muted/60 hover:text-foreground transition-colors"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back to Wire
            </Link>
          </div>
        </div>
        <div data-nosnippet="" className="min-w-0 overflow-x-auto pb-0.5 scrollbar-none">
          <TickerBar live={false} />
        </div>
      </div>
    </header>
  );
}

export default function AboutPage() {
  const description =
    'About CITADEL WIRE — an independent, ad-free global news wire covering geopolitics, macro markets, Bitcoin, and open-source software over Nostr, RSS, JSON Feed, and Markdown.';

  useSeoMeta({
    title: 'About CITADEL WIRE — Editorial Model, Schedule & Open Feeds',
    description,
    ogSiteName: 'CITADEL WIRE',
    ogTitle: 'About CITADEL WIRE — Editorial Model, Schedule & Open Feeds',
    ogDescription: description,
    ogImage: 'https://citadelwire.com/og-default.png?v=2',
    ogImageWidth: 1200,
    ogImageHeight: 630,
    ogType: 'website',
    ogUrl: 'https://citadelwire.com/about',
    twitterCard: 'summary_large_image',
    twitterTitle: 'About CITADEL WIRE — Editorial Model, Schedule & Open Feeds',
    twitterDescription: description,
    twitterImage: 'https://citadelwire.com/og-default.png?v=2',
  });

  return (
    <div className="min-h-screen bg-background safe-x">
      <AboutHeader />

      <main className="mx-auto w-full max-w-3xl px-4 py-8 sm:px-6 sm:py-12 space-y-10">
        {/* Hero */}
        <section className="space-y-3">
          <div className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/30 bg-amber-500/10 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-amber-500 dark:text-amber-300">
            <Radio className="h-3 w-3" />
            Live 24/7 · Reader-Funded
          </div>
          <h1 className="text-3xl sm:text-4xl font-black tracking-tight text-foreground">
            About CITADEL WIRE
          </h1>
          <p className="text-sm sm:text-base text-muted-foreground leading-relaxed max-w-2xl">
            CITADEL WIRE is an independent, ad-free global news wire curated by{' '}
            <a
              href="https://odell.xyz"
              target="_blank"
              rel="noopener noreferrer"
              className="font-semibold text-foreground underline underline-offset-2 hover:text-amber-400 transition-colors"
            >
              ODELL
            </a>
            . We synthesize 120+ global sources and 400+ open-source repositories into concise, high-signal
            dispatches covering geopolitics, macro markets, Bitcoin, security, and software — published openly
            on Nostr, RSS, JSON Feed, and Markdown with zero ads, zero sponsors, and zero paywalls.
          </p>
        </section>

        {/* Core Principles */}
        <section className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <Card className="border-border/50 bg-card/60">
            <CardContent className="p-4 space-y-1.5">
              <ShieldCheck className="h-4 w-4 text-emerald-400" />
              <h2 className="text-xs font-extrabold uppercase tracking-wider text-foreground">
                Independent &amp; Ad-Free
              </h2>
              <p className="text-xs text-muted-foreground leading-relaxed">
                Funded directly by readers via Bitcoin and Monero. No advertisers, no clickbait, no paywalls.
              </p>
            </CardContent>
          </Card>
          <Card className="border-border/50 bg-card/60">
            <CardContent className="p-4 space-y-1.5">
              <Cpu className="h-4 w-4 text-amber-400" />
              <h2 className="text-xs font-extrabold uppercase tracking-wider text-foreground">
                Dedicated Infrastructure
              </h2>
              <p className="text-xs text-muted-foreground leading-relaxed">
                Runs on dedicated hardware connected via Starlink, dynamically pairing frontier models for each editorial role.
              </p>
            </CardContent>
          </Card>
          <Card className="border-border/50 bg-card/60">
            <CardContent className="p-4 space-y-1.5">
              <Globe className="h-4 w-4 text-sky-400" />
              <h2 className="text-xs font-extrabold uppercase tracking-wider text-foreground">
                Open Protocols First
              </h2>
              <p className="text-xs text-muted-foreground leading-relaxed">
                Every dispatch is cryptographically signed on Nostr and mirrored via RSS, JSON Feed, and clean Markdown.
              </p>
            </CardContent>
          </Card>
        </section>

        {/* Editions & Schedule */}
        <section className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-extrabold uppercase tracking-widest text-foreground/90">
              Editions &amp; Publication Schedule
            </h2>
            <span className="font-mono text-[11px] text-muted-foreground/70">Main Wire · Hourly</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {EDITIONS.map((edition) => (
              <Link
                key={edition.slug}
                to={edition.path}
                className="group rounded-xl border border-border/50 bg-card/50 p-3.5 hover:border-amber-500/40 hover:bg-muted/30 transition-colors"
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={cn(
                      'inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider',
                      edition.badgeClassName,
                    )}
                  >
                    {edition.label}
                  </span>
                  <span className="inline-flex items-center gap-1 font-mono text-[10px] text-muted-foreground/70">
                    <span>{edition.schedule}</span>
                    <ArrowUpRight className="h-3 w-3 opacity-60 group-hover:text-amber-400 group-hover:opacity-100 transition-colors" />
                  </span>
                </div>
                <p className="mt-2 text-xs text-muted-foreground leading-relaxed">
                  {edition.description}
                </p>
              </Link>
            ))}
          </div>
        </section>

        {/* AI Agents & Open Feeds */}
        <section className="space-y-3">
          <div className="flex items-center gap-2">
            <Bot className="h-4 w-4 text-amber-400" />
            <h2 className="text-sm font-extrabold uppercase tracking-widest text-foreground/90">
              Open Feeds &amp; AI Agent Access
            </h2>
          </div>
          <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
            CITADEL WIRE is built to be effortlessly consumable by RSS readers, Nostr clients, and automated AI
            agents. Every individual post at <code className="rounded bg-muted px-1 py-0.5 font-mono text-[11px]">/posts/&lt;slug&gt;</code> also
            serves raw Markdown with YAML frontmatter at <code className="rounded bg-muted px-1 py-0.5 font-mono text-[11px]">/posts/&lt;slug&gt;/index.md</code>.
          </p>

          <div className="divide-y divide-border/40 rounded-xl border border-border/50 bg-card/50 overflow-hidden">
            {AGENT_ENDPOINTS.map((ep) => (
              <a
                key={ep.path}
                href={ep.path}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center justify-between gap-3 px-4 py-2.5 hover:bg-muted/35 transition-colors"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-xs font-bold text-foreground">{ep.label}</span>
                    <code className="font-mono text-[10.5px] text-amber-500 dark:text-amber-400">
                      {ep.path}
                    </code>
                  </div>
                  <p className="text-[11px] text-muted-foreground/75 mt-0.5">{ep.description}</p>
                </div>
                <ArrowUpRight className="h-3.5 w-3.5 text-muted-foreground/50 shrink-0" />
              </a>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-1 text-xs text-muted-foreground">
            <a
              href="https://primal.net/wire"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-full border border-border/60 bg-muted/25 px-3 py-1 font-semibold hover:border-amber-400/50 hover:text-foreground transition-colors"
            >
              <Rss className="h-3.5 w-3.5 text-amber-400" />
              Nostr · wire@primal.net
            </a>
            <a
              href="/news-sitemap.xml"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-full border border-border/60 bg-muted/25 px-3 py-1 font-semibold hover:border-amber-400/50 hover:text-foreground transition-colors"
            >
              <FileCode2 className="h-3.5 w-3.5 text-sky-400" />
              Google News Sitemap
            </a>
          </div>
        </section>
      </main>

      <footer className="px-4 sm:px-6 py-8 border-t border-border/20">
        <div className="mx-auto max-w-3xl flex flex-wrap items-center justify-center gap-x-4 gap-y-2 text-[11px] text-muted-foreground/55">
          <Link to="/" className="hover:text-foreground transition-colors">Live Wire</Link>
          <Link to="/briefings" className="hover:text-foreground transition-colors">Briefings</Link>
          <Link to="/donate" className="hover:text-foreground transition-colors">Donate</Link>
          <a href="/llms.txt" className="hover:text-foreground transition-colors">llms.txt</a>
          <a href="/feed.xml" className="hover:text-foreground transition-colors">RSS</a>
        </div>
      </footer>
    </div>
  );
}
