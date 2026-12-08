import type { PostType } from '@/hooks/useCitadelFeed';

export type EditionSlug =
  | 'briefings'
  | 'morning'
  | 'daily'
  | 'weekly'
  | 'forward'
  | 'editor'
  | 'code';

export interface EditionDefinition {
  slug: EditionSlug;
  path: `/${EditionSlug}`;
  label: string;
  shortLabel: string;
  pageTitle: string;
  description: string;
  schedule: string;
  rssPath: string;
  jsonPath?: string;
  postTypes: PostType[];
  accentClassName: string;
  badgeClassName: string;
}

export const EDITIONS: EditionDefinition[] = [
  {
    slug: 'briefings',
    path: '/briefings',
    label: 'BRIEFINGS',
    shortLabel: 'Briefings',
    pageTitle: 'Briefings — Morning, Daily, Weekly, Forward & Editor Wires · CITADEL WIRE',
    description:
      'High-signal CITADEL WIRE briefings — Morning, Daily, Weekly, Forward, and Editor Wires covering global geopolitics, macro markets, and Bitcoin without hourly updates.',
    schedule: 'Morning · Daily · Weekly · Forward · Editor',
    rssPath: '/feed/briefings.xml',
    jsonPath: '/feed/briefings.json',
    postTypes: ['morning-wire', 'daily-wire', 'weekly-wire', 'forward-wire', 'editor-wire'],
    accentClassName: 'text-amber-400',
    badgeClassName: 'border-amber-500/35 bg-amber-500/15 text-amber-300',
  },
  {
    slug: 'morning',
    path: '/morning',
    label: 'MORNING WIRE',
    shortLabel: 'Morning',
    pageTitle: 'Morning Wire — Pre-Market Macro & Geopolitics Briefing · CITADEL WIRE',
    description:
      'CITADEL WIRE Morning Wire briefings published Tue–Sun at 12:30 UTC: overnight geopolitics, pre-market macro catalysts, central bank watch, and weekend crypto tape.',
    schedule: 'Tue–Sun · 12:30 UTC',
    rssPath: '/feed/morning.xml',
    postTypes: ['morning-wire'],
    accentClassName: 'text-amber-300',
    badgeClassName: 'border-amber-500/35 bg-amber-500/15 text-amber-300',
  },
  {
    slug: 'daily',
    path: '/daily',
    label: 'DAILY WIRE',
    shortLabel: 'Daily',
    pageTitle: 'Daily Wire — End-of-Day Global News & Markets Recap · CITADEL WIRE',
    description:
      'CITADEL WIRE Daily Wire published daily at 21:30 UTC: concise synthesis of the day’s most important global news, macro market moves, Bitcoin, and tech.',
    schedule: 'Daily · 21:30 UTC',
    rssPath: '/feed/daily.xml',
    postTypes: ['daily-wire'],
    accentClassName: 'text-emerald-300',
    badgeClassName: 'border-emerald-500/35 bg-emerald-500/15 text-emerald-300',
  },
  {
    slug: 'weekly',
    path: '/weekly',
    label: 'WEEKLY WIRE',
    shortLabel: 'Weekly',
    pageTitle: 'Weekly Wire — Weekly Geopolitics & Macro Market Synthesis · CITADEL WIRE',
    description:
      'CITADEL WIRE Weekly Wire published Fridays at 21:45 UTC: full weekly synthesis of global geopolitics, macro markets, energy, Bitcoin, and major technology shifts.',
    schedule: 'Fridays · 21:45 UTC',
    rssPath: '/feed/weekly.xml',
    postTypes: ['weekly-wire'],
    accentClassName: 'text-sky-300',
    badgeClassName: 'border-sky-500/35 bg-sky-500/15 text-sky-300',
  },
  {
    slug: 'forward',
    path: '/forward',
    label: 'FORWARD WIRE',
    shortLabel: 'Forward',
    pageTitle: 'Forward Wire — Week-Ahead Macro Calendar & Catalysts · CITADEL WIRE',
    description:
      'CITADEL WIRE Forward Wire published Mondays at 11:15 UTC: week-ahead global economic calendar, central bank decisions, geopolitical deadlines, and market watchlists.',
    schedule: 'Mondays · 11:15 UTC',
    rssPath: '/feed/forward.xml',
    postTypes: ['forward-wire'],
    accentClassName: 'text-orange-300',
    badgeClassName: 'border-orange-500/35 bg-orange-500/15 text-orange-300',
  },
  {
    slug: 'editor',
    path: '/editor',
    label: 'EDITOR WIRE',
    shortLabel: 'Editor',
    pageTitle: 'Editor Wire — Hand-Picked Breaking Stories & Analysis · CITADEL WIRE',
    description:
      'CITADEL WIRE Editor Wire: hand-picked breaking developments, security disclosures, Bitcoin cryptography, and deep geopolitical stories curated by the editor.',
    schedule: 'Continuous · Hand-picked',
    rssPath: '/feed/editor.xml',
    postTypes: ['editor-wire'],
    accentClassName: 'text-cyan-300',
    badgeClassName: 'border-cyan-500/35 bg-cyan-500/15 text-cyan-300',
  },
  {
    slug: 'code',
    path: '/code',
    label: 'CODE WIRE',
    shortLabel: 'Code',
    pageTitle: 'Code Wire — Open-Source Software Releases · CITADEL WIRE',
    description:
      'CITADEL WIRE Code Wire: real-time tracking of notable open-source software releases across 400+ critical projects in Bitcoin, privacy, AI, Linux, and security.',
    schedule: 'Real-time · 400+ projects',
    rssPath: '/feed/code.xml',
    postTypes: ['code-wire'],
    accentClassName: 'text-yellow-300',
    badgeClassName: 'border-yellow-500/35 bg-yellow-500/15 text-yellow-300',
  },
];

export const EDITION_BY_SLUG: Record<EditionSlug, EditionDefinition> = Object.fromEntries(
  EDITIONS.map((edition) => [edition.slug, edition]),
) as Record<EditionSlug, EditionDefinition>;
