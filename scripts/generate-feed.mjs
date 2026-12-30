import WebSocket from 'ws';
import {
  writeFileSync,
  mkdirSync,
  existsSync,
  readFileSync,
  readdirSync,
  rmSync,
  copyFileSync,
} from 'fs';
import { resolve, dirname, relative } from 'path';
import { fileURLToPath } from 'url';
import {
  buildDefaultOgSvg,
  buildDonateOgSvg,
  buildPostOgSvg,
  buildSimplexOgSvg,
  OG_HEIGHT,
  OG_WIDTH,
  renderOgSvgToPng,
} from './og-card.mjs';
import { prefetchWidgets } from './prefetch-widgets.mjs';
import { prefetchMarkets } from './prefetch-markets.mjs';

// Polyfill WebSocket for Node
globalThis.WebSocket = WebSocket;

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = resolve(__dirname, '..');
const PUBLIC_DIR = resolve(ROOT_DIR, 'public');
const ARCHIVE_DIR = resolve(PUBLIC_DIR, 'archive');
const DIST_DIR = resolve(ROOT_DIR, 'dist');

const CITADEL_PUBKEY = '01d077c7b21bfee89a6883edabcd408ef324e9ab431f46bf57d5860430bcb97c';
const SITE_URL = 'https://citadelwire.com';
const FALLBACK_OG_IMAGE = 'https://blossom.primal.net/7e50fc1128859dfdc43d504e2cafec4a1e1e5067b5c6245232a11ee75fdc84d7.jpg';
const SIMPLEX_CHANNEL_URL = 'https://smp4.simplex.im/c#pnthhrx5BfdJEdTJ6QOEhEJ6g-hdwuOiMEFu6dpj3cQ';
const OG_IMAGE = `${SITE_URL}/og-default.png?v=9`;
const OG_CARD_LIMIT = 250;
const MAX_CACHED_POST_DIRS = 600;
const LATEST_SNAPSHOT_LIMIT = 100;
const EXPECTED_EVENT_ID_RAW = (process.env.EXPECTED_EVENT_ID || '').trim().toLowerCase();
const EXPECTED_EVENT_ID = /^[0-9a-f]{64}$/.test(EXPECTED_EVENT_ID_RAW) ? EXPECTED_EVENT_ID_RAW : '';
const EXPECTED_EVENT_MAX_RETRIES = 4;
const EXPECTED_EVENT_RETRY_DELAY_MS = 3500;
const RELAYS = [
  'wss://premium.primal.net',
  'wss://relay.ditto.pub',
  'wss://nos.lol',
];

// Fetch enough history so weekly, forward, and morning sub-feeds always contain multiple editions.
const RELAY_FETCH_LIMIT = 500;

const KNOWN_SECTION_HEADINGS = new Set([
  'TODAY',
  'ON DECK',
  'THE DAY',
  'THE WEEK',
  'WEEK IN MARKETS',
  'OUTLOOK',
  'CALENDAR',
  'WATCHLIST',
  'NEWS',
  'SOFTWARE',
  'FORWARD',
]);

const POST_TYPE_LABELS = {
  standard: 'MAIN WIRE',
  'editor-wire': 'EDITOR WIRE',
  'morning-wire': 'MORNING WIRE',
  'daily-wire': 'DAILY WIRE',
  'weekly-wire': 'WEEKLY WIRE',
  'forward-wire': 'FORWARD WIRE',
  'code-wire': 'CODE WIRE',
  'live-wire': 'LIVE WIRE',
};

const FEED_DEFINITIONS = [
  {
    path: 'feed.xml',
    jsonPath: 'feed.json',
    title: 'CITADEL WIRE',
    description: 'Independent, high signal news — all wires.',
    types: null, // all types
    maxItems: 100,
  },
  {
    path: 'feed/briefings.xml',
    jsonPath: 'feed/briefings.json',
    title: 'CITADEL WIRE — Briefings',
    description: 'Morning, Daily, Weekly, Forward, and Editor Wires without hourly updates.',
    types: new Set(['morning-wire', 'daily-wire', 'weekly-wire', 'forward-wire', 'editor-wire']),
    maxItems: 100,
  },
  {
    path: 'feed/morning.xml',
    title: 'CITADEL WIRE — Morning Wire',
    description: 'Morning Wire briefings (Tuesday–Sunday at 12:30 UTC; skips Mondays for Forward Wire). Weekend editions cover 24/7 Bitcoin/crypto tape, active geopolitical developments, weekend diplomatic deadlines, and Sunday evening futures open.',
    types: new Set(['morning-wire']),
    maxItems: 50,
  },
  {
    path: 'feed/daily.xml',
    title: 'CITADEL WIRE — Daily Wire',
    description: 'Daily Wire summaries (Daily at 21:30 UTC).',
    types: new Set(['daily-wire']),
    maxItems: 50,
  },
  {
    path: 'feed/weekly.xml',
    title: 'CITADEL WIRE — Weekly Wire',
    description: 'Weekly Wire syntheses and market recaps (Fridays at 21:45 UTC).',
    types: new Set(['weekly-wire']),
    maxItems: 50,
  },
  {
    path: 'feed/forward.xml',
    title: 'CITADEL WIRE — Forward Wire',
    description: 'Forward Wire outlooks, calendars, and watchlists (Mondays at 11:15 UTC).',
    types: new Set(['forward-wire']),
    maxItems: 50,
  },
  {
    path: 'feed/editor.xml',
    title: 'CITADEL WIRE — Editor Wire',
    description: 'Hand-picked deep dives and analysis from the editor.',
    types: new Set(['editor-wire']),
    maxItems: 50,
  },
  {
    path: 'feed/code.xml',
    title: 'CITADEL WIRE — Code Wire',
    description: 'Notable open-source software releases across 400+ projects.',
    types: new Set(['code-wire']),
    maxItems: 50,
  },
];

const SITE_DESCRIPTION =
  'Independent, high signal global news wire covering geopolitics, markets, and tech — live 24/7 coverage.';

const EDITION_PAGES = [
  {
    slug: 'briefings',
    label: 'BRIEFINGS',
    title: 'Briefings — Morning, Daily, Weekly, Forward & Editor Wires · CITADEL WIRE',
    description:
      'High-signal CITADEL WIRE briefings — Morning, Daily, Weekly, Forward, and Editor Wires covering global geopolitics, macro markets, and Bitcoin without hourly updates.',
    schedule: 'Morning · Daily · Weekly · Forward · Editor',
    changefreq: 'daily',
    priority: '0.9',
    rssPath: '/feed/briefings.xml',
    types: new Set(['morning-wire', 'daily-wire', 'weekly-wire', 'forward-wire', 'editor-wire']),
  },
  {
    slug: 'morning',
    label: 'MORNING WIRE',
    title: 'Morning Wire — Pre-Market Macro & Geopolitics Briefing · CITADEL WIRE',
    description:
      'CITADEL WIRE Morning Wire briefings published Tue–Sun at 12:30 UTC: overnight geopolitics, pre-market macro catalysts, central bank watch, and weekend crypto tape.',
    schedule: 'Tue–Sun · 12:30 UTC',
    changefreq: 'daily',
    priority: '0.8',
    rssPath: '/feed/morning.xml',
    types: new Set(['morning-wire']),
  },
  {
    slug: 'daily',
    label: 'DAILY WIRE',
    title: 'Daily Wire — End-of-Day Global News & Markets Recap · CITADEL WIRE',
    description:
      'CITADEL WIRE Daily Wire published daily at 21:30 UTC: concise synthesis of the day’s most important global news, macro market moves, Bitcoin, and tech.',
    schedule: 'Daily · 21:30 UTC',
    changefreq: 'daily',
    priority: '0.8',
    rssPath: '/feed/daily.xml',
    types: new Set(['daily-wire']),
  },
  {
    slug: 'weekly',
    label: 'WEEKLY WIRE',
    title: 'Weekly Wire — Weekly Geopolitics & Macro Market Synthesis · CITADEL WIRE',
    description:
      'CITADEL WIRE Weekly Wire published Fridays at 21:45 UTC: full weekly synthesis of global geopolitics, macro markets, energy, Bitcoin, and major technology shifts.',
    schedule: 'Fridays · 21:45 UTC',
    changefreq: 'weekly',
    priority: '0.8',
    rssPath: '/feed/weekly.xml',
    types: new Set(['weekly-wire']),
  },
  {
    slug: 'forward',
    label: 'FORWARD WIRE',
    title: 'Forward Wire — Week-Ahead Macro Calendar & Catalysts · CITADEL WIRE',
    description:
      'CITADEL WIRE Forward Wire published Mondays at 11:15 UTC: week-ahead global economic calendar, central bank decisions, geopolitical deadlines, and market watchlists.',
    schedule: 'Mondays · 11:15 UTC',
    changefreq: 'weekly',
    priority: '0.8',
    rssPath: '/feed/forward.xml',
    types: new Set(['forward-wire']),
  },
  {
    slug: 'editor',
    label: 'EDITOR WIRE',
    title: 'Editor Wire — Hand-Picked Breaking Stories & Analysis · CITADEL WIRE',
    description:
      'CITADEL WIRE Editor Wire: hand-picked breaking developments, security disclosures, Bitcoin cryptography, and deep geopolitical stories curated by the editor.',
    schedule: 'Continuous · Hand-picked',
    changefreq: 'daily',
    priority: '0.8',
    rssPath: '/feed/editor.xml',
    types: new Set(['editor-wire']),
  },
  {
    slug: 'code',
    label: 'CODE WIRE',
    title: 'Code Wire — Open-Source Software Releases · CITADEL WIRE',
    description:
      'CITADEL WIRE Code Wire: real-time tracking of notable open-source software releases across 400+ critical projects in Bitcoin, privacy, AI, Linux, and security.',
    schedule: 'Real-time · 400+ projects',
    changefreq: 'daily',
    priority: '0.7',
    rssPath: '/feed/code.xml',
    types: new Set(['code-wire']),
  },
];

function escapeXml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function escapeAttribute(str) {
  return escapeHtml(str).replace(/'/g, '&#39;');
}

function escapeCdata(str) {
  return String(str).replace(/]]>/g, ']]]]><![CDATA[>');
}

function truncate(str, maxLen) {
  const clean = String(str).replace(/\s+/g, ' ').trim();
  if (clean.length <= maxLen) return clean;
  const sliced = clean.slice(0, maxLen - 1).replace(/\s+\S*$/, '').trim();
  return `${sliced || clean.slice(0, maxLen - 1)}…`;
}

function stripInlineMarkdown(text) {
  return String(text)
    .replace(/\*\*(.+?)\*\*/g, '$1')
    .replace(/(?<!\*)\*(?!\*)(.+?)(?<!\*)\*(?!\*)/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .trim();
}

function getPostType(event) {
  const tags = (event.tags || []).map((tag) => tag[1]?.toLowerCase()).filter(Boolean);
  const firstLine = (event.content || '').split('\n')[0]?.toLowerCase() ?? '';
  const contentStart = (event.content || '').trimStart().toLowerCase();

  if (
    tags.includes('editor-wire') ||
    tags.includes('editorwire') ||
    firstLine.includes('editor wire') ||
    firstLine.includes('editorwire') ||
    contentStart.startsWith('editor wire') ||
    contentStart.startsWith('editorwire')
  ) {
    return 'editor-wire';
  }

  if (
    tags.includes('morning-wire') ||
    tags.includes('morningwire') ||
    firstLine.includes('morning wire') ||
    firstLine.includes('morningwire') ||
    contentStart.startsWith('morning wire') ||
    contentStart.startsWith('morningwire')
  ) {
    return 'morning-wire';
  }

  if (
    tags.includes('daily-wire') ||
    tags.includes('dailywire') ||
    firstLine.includes('daily wire') ||
    firstLine.includes('dailywire') ||
    contentStart.startsWith('daily wire') ||
    contentStart.startsWith('dailywire')
  ) {
    return 'daily-wire';
  }

  if (
    tags.includes('weekly-wire') ||
    tags.includes('weeklywire') ||
    firstLine.includes('weekly wire') ||
    firstLine.includes('weeklywire') ||
    contentStart.startsWith('weekly wire') ||
    contentStart.startsWith('weeklywire')
  ) {
    return 'weekly-wire';
  }

  if (
    tags.includes('forward-wire') ||
    tags.includes('forwardwire') ||
    firstLine.includes('forward wire') ||
    firstLine.includes('forwardwire') ||
    contentStart.startsWith('forward wire') ||
    contentStart.startsWith('forwardwire')
  ) {
    return 'forward-wire';
  }

  if (
    tags.includes('code-wire') ||
    tags.includes('codewire') ||
    firstLine.includes('code wire') ||
    firstLine.includes('codewire') ||
    contentStart.startsWith('code wire') ||
    contentStart.startsWith('codewire')
  ) {
    return 'code-wire';
  }

  if (
    tags.includes('live-wire') ||
    tags.includes('livewire') ||
    firstLine.includes('live wire') ||
    firstLine.includes('livewire') ||
    contentStart.startsWith('live wire') ||
    contentStart.startsWith('livewire')
  ) {
    return 'live-wire';
  }

  return 'standard';
}

function getSectionHeadingText(line, lineIndex, allLines) {
  const trimmed = line.trim();
  if (!trimmed) return null;

  const normalized = trimmed.replace(/:$/, '').trim();
  if (KNOWN_SECTION_HEADINGS.has(normalized)) {
    return normalized;
  }

  if (lineIndex === 0) return null;
  if (normalized.length < 3 || normalized.length > 36) return null;
  if (!/^[A-Z][A-Z\s&/]+$/.test(normalized)) return null;
  if (normalized.split(/\s+/).length > 6) return null;

  const prevLine = allLines[lineIndex - 1]?.trim() ?? '';
  const nextContentLine = allLines.slice(lineIndex + 1).find((l) => l.trim().length > 0);
  if (!nextContentLine) return null;

  return prevLine === '' || lineIndex <= 2 ? normalized : null;
}

function isWireTitleLine(line, lineIndex, allLines) {
  const trimmed = line.trim();
  if (!trimmed) return false;
  if (lineIndex > 2) return false;
  if (getSectionHeadingText(trimmed, lineIndex, allLines) !== null) return false;

  const isMarketHeader = /^bitcoin\s*\$/i.test(trimmed);
  const maxLen = isMarketHeader ? 180 : 120;
  if (trimmed.length > maxLen) return false;
  if (trimmed.endsWith('.') && !trimmed.match(/\d+\./)) return false;

  const nextContentLine = allLines.slice(lineIndex + 1).find((l) => l.trim().length > 0);
  if (!nextContentLine) return false;

  const hasEmoji = /^[\u{1F000}-\u{1FFFF}\u{2600}-\u{27BF}\u{FE00}-\u{FEFF}]/u.test(trimmed);
  const isShort = trimmed.length < 80;
  const letters = trimmed.replace(/[^a-zA-Z]/g, '');
  const isMostlyUppercase =
    letters.length > 3 &&
    trimmed.replace(/[^A-Z]/g, '').length / letters.length > 0.6;

  return (
    isMarketHeader ||
    (hasEmoji && isShort) ||
    isMostlyUppercase ||
    (lineIndex === 0 && isShort && !trimmed.match(/^\d+[.)]/))
  );
}

function isNumberedListItem(line) {
  return /^\s*\d+[.)]\s/.test(line);
}

function isBulletListItem(line) {
  return /^\s*[-•–]\s/.test(line);
}

function isSubItem(line) {
  return /^\s*--\s/.test(line);
}

function isPlainProseLine(trimmed, idx, lines) {
  return (
    Boolean(trimmed) &&
    !isNumberedListItem(trimmed) &&
    !isBulletListItem(trimmed) &&
    !isSubItem(trimmed) &&
    !trimmed.startsWith('>') &&
    !getSectionHeadingText(trimmed, idx, lines) &&
    !isWireTitleLine(trimmed, idx, lines)
  );
}

function parseLabeledBullet(text) {
  const match = text.match(/^(\*{0,2})((?:[^:\n]|:(?!\s)){1,80}?)(\*{0,2}):\s+(.+)$/s);
  if (!match) return null;

  const label = match[2].trim();
  const body = match[4].trim();
  if (!label || !body) return null;

  const lowerLabel = label.toLowerCase();
  if (
    lowerLabel.startsWith('http://') ||
    lowerLabel.startsWith('https://') ||
    lowerLabel.startsWith('nostr:')
  ) {
    return null;
  }

  return { label, body };
}

function renderInlineHtml(text) {
  let html = escapeHtml(text);

  html = html.replace(/`([^`]+)`/g, '<code>$1</code>');
  html = html.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
  html = html.replace(/(?<!\*)\*(?!\*)(.+?)(?<!\*)\*(?!\*)/g, '<em>$1</em>');

  html = html.replace(/(https?:\/\/[^\s<&]+)/g, (url) => {
    let clean = url;
    const trailingMatch = clean.match(/[),.:;!?]+$/);
    let trailing = '';
    if (trailingMatch) {
      trailing = trailingMatch[0];
      clean = clean.slice(0, -trailing.length);
    }
    return `<a href="${clean}">${clean}</a>${trailing}`;
  });

  html = html.replace(/nostr:(npub1|note1|nprofile1|nevent1)([023456789acdefghjklmnpqrstuvwxyz]+)/g, (_m, prefix, data) => {
    const nostrId = `${prefix}${data}`;
    const display = `${nostrId.slice(0, 16)}…`;
    return `<a href="${SITE_URL}/${nostrId}">@${display}</a>`;
  });

  html = html.replace(/(^|[\s>])(#[A-Za-z]\w*)/g, (_, before, tag) => {
    const name = tag.slice(1);
    return `${before}<a href="${SITE_URL}/t/${encodeURIComponent(name)}">${tag}</a>`;
  });

  return html;
}

function nestSubItemsHtml(items) {
  const result = [];
  let i = 0;

  while (i < items.length) {
    if (items[i].isSub) {
      const subs = [];
      while (i < items.length && items[i].isSub) {
        subs.push(`<li>${items[i].html}</li>`);
        i++;
      }
      if (result.length > 0) {
        result[result.length - 1] = result[result.length - 1].replace(
          /<\/li>$/,
          `<ul>${subs.join('')}</ul></li>`,
        );
      } else {
        result.push(`<li><ul>${subs.join('')}</ul></li>`);
      }
    } else {
      result.push(`<li>${items[i].html}</li>`);
      i++;
    }
  }

  return result.join('');
}

function getDomain(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}

function getDisplayUrl(url) {
  try {
    const parsed = new URL(url);
    const display = parsed.hostname.replace(/^www\./, '') + (parsed.pathname === '/' ? '' : parsed.pathname);
    return display.length > 64 ? `${display.slice(0, 61)}…` : display;
  } catch {
    return url;
  }
}

function parseWireSources(sourceLines) {
  const sources = [];
  let nextNum = 1;

  for (const rawLine of sourceLines) {
    const line = rawLine.trim();
    if (!line) continue;

    const numbered = line.match(/^\[(\d+)\]\s*(https?:\/\/\S+?)(?:\s+[—–-]\s*(.+))?$/);
    if (numbered) {
      const num = parseInt(numbered[1], 10);
      sources.push({ num, url: numbered[2], title: numbered[3]?.trim() });
      nextNum = num + 1;
      continue;
    }

    const bare = line.match(/^(https?:\/\/\S+?)(?:\s+[—–-]\s*(.+))?$/);
    if (bare) {
      sources.push({ num: nextNum++, url: bare[1], title: bare[2]?.trim() });
      continue;
    }

    const last = sources[sources.length - 1];
    if (last) last.title = last.title ? `${last.title} ${line}` : line;
  }

  return sources;
}

function renderStandardBlocksHtml(lines) {
  const blocks = [];
  let i = 0;

  while (i < lines.length) {
    const trimmed = lines[i].trim();
    if (!trimmed) {
      i++;
      continue;
    }

    const sectionHeading = getSectionHeadingText(trimmed, i, lines);
    if (sectionHeading) {
      blocks.push(`<h4>${escapeHtml(sectionHeading)}</h4>`);
      i++;
      continue;
    }

    if (isWireTitleLine(trimmed, i, lines)) {
      blocks.push(`<p><strong>${renderInlineHtml(trimmed)}</strong></p>`);
      i++;
      continue;
    }

    if (isNumberedListItem(trimmed)) {
      const entries = [];
      let hasProseBody = false;

      while (i < lines.length && isNumberedListItem(lines[i].trim())) {
        const cur = lines[i].trim();
        const numMatch = cur.match(/^(\d+)[.)]\s*(.*)$/);
        const num = numMatch ? Number.parseInt(numMatch[1], 10) : entries.length + 1;
        const itemText = numMatch ? numMatch[2] : cur.replace(/^\d+[.)]\s*/, '');
        const catMatch = itemText.match(/^(\*{0,2})([^:–—\-\n]{2,50}?)(\*{0,2})\s*[:–—\-]\s+(.+)$/s);
        const headlineHtml = catMatch
          ? `<strong>${escapeHtml(catMatch[2].trim())}</strong> — <strong>${renderInlineHtml(catMatch[4].trim())}</strong>`
          : `<strong>${renderInlineHtml(itemText)}</strong>`;
        const subItems = [];
        const proseLines = [];
        i++;

        while (i < lines.length) {
          const nextTrimmed = lines[i].trim();
          if (!nextTrimmed) break;
          if (isSubItem(nextTrimmed)) {
            subItems.push(renderInlineHtml(nextTrimmed.replace(/^\s*--\s*/, '')));
            i++;
          } else if (isPlainProseLine(nextTrimmed, i, lines)) {
            proseLines.push(nextTrimmed);
            hasProseBody = true;
            i++;
          } else {
            break;
          }
        }

        entries.push({ num, headlineHtml, subItems, proseLines });

        let lookahead = i;
        while (lookahead < lines.length && !lines[lookahead].trim()) {
          lookahead++;
        }
        if (lookahead < lines.length && isNumberedListItem(lines[lookahead].trim())) {
          const hasBlankGap = lookahead > i;
          const nextFollowedByProse =
            lookahead + 1 < lines.length && isPlainProseLine(lines[lookahead + 1].trim(), lookahead + 1, lines);
          if (!hasBlankGap || hasProseBody || nextFollowedByProse) {
            i = lookahead;
          } else {
            break;
          }
        } else {
          break;
        }
      }

      if (hasProseBody) {
        const startNum = entries[0]?.num ?? 1;
        const startAttr = startNum !== 1 ? ` start="${startNum}"` : '';
        const listItems = entries.map((entry) => {
          const proseHtml =
            entry.proseLines.length > 0
              ? `<p>${entry.proseLines.map(renderInlineHtml).join('<br />')}</p>`
              : '';
          const subHtml =
            entry.subItems.length > 0
              ? `<ul>${entry.subItems.map((s) => `<li>${s}</li>`).join('')}</ul>`
              : '';
          return `<li>${entry.headlineHtml}${proseHtml}${subHtml}</li>`;
        });
        blocks.push(`<ol${startAttr}>${listItems.join('')}</ol>`);
      } else {
        const items = [];
        for (const entry of entries) {
          items.push({ isSub: false, html: entry.headlineHtml });
          for (const sub of entry.subItems) {
            items.push({ isSub: true, html: sub });
          }
        }
        blocks.push(`<ul>${nestSubItemsHtml(items)}</ul>`);
      }
      continue;
    }

    if (isSubItem(trimmed)) {
      const subs = [];
      while (i < lines.length && isSubItem(lines[i].trim())) {
        subs.push(`<li>${renderInlineHtml(lines[i].trim().replace(/^\s*--\s*/, ''))}</li>`);
        i++;
      }
      blocks.push(`<ul>${subs.join('')}</ul>`);
      continue;
    }

    if (isBulletListItem(trimmed)) {
      const items = [];
      while (i < lines.length && (isBulletListItem(lines[i].trim()) || isSubItem(lines[i].trim()))) {
        const cur = lines[i].trim();
        if (isSubItem(cur)) {
          items.push({ isSub: true, html: renderInlineHtml(cur.replace(/^\s*--\s*/, '')) });
        } else {
          const itemText = cur.replace(/^\s*[-•–]\s*/, '');
          const labeled = parseLabeledBullet(itemText);
          const html = labeled
            ? `<strong>${escapeHtml(labeled.label)}:</strong> ${renderInlineHtml(labeled.body)}`
            : renderInlineHtml(itemText);
          items.push({ isSub: false, html });
        }
        i++;
      }
      blocks.push(`<ul>${nestSubItemsHtml(items)}</ul>`);
      continue;
    }

    if (trimmed.startsWith('>')) {
      const quoteLines = [];
      while (i < lines.length && lines[i].trim().startsWith('>')) {
        quoteLines.push(lines[i].trim().replace(/^>\s*/, ''));
        i++;
      }
      blocks.push(`<blockquote><p>${renderInlineHtml(quoteLines.join(' '))}</p></blockquote>`);
      continue;
    }

    const paraLines = [];
    while (
      i < lines.length &&
      lines[i].trim() &&
      !isNumberedListItem(lines[i].trim()) &&
      !isBulletListItem(lines[i].trim()) &&
      !isSubItem(lines[i].trim()) &&
      !lines[i].trim().startsWith('>') &&
      !getSectionHeadingText(lines[i].trim(), i, lines) &&
      !isWireTitleLine(lines[i].trim(), i, lines)
    ) {
      paraLines.push(lines[i].trim());
      i++;
    }

    if (paraLines.length > 0) {
      blocks.push(`<p>${paraLines.map(renderInlineHtml).join('<br />')}</p>`);
    }
  }

  return blocks.join('\n');
}

function renderFeedContentHtml(event, postType) {
  const lines = (event.content || '').split('\n');
  const postUrl = getPostUrl(event);
  let bodyHtml;

  if (postType === 'editor-wire') {
    const sourcesIdx = lines.findIndex((line) => /^\s*(?:#{1,6}\s*)?sources:?\s*$/i.test(line));
    const bodyLines = sourcesIdx === -1 ? lines : lines.slice(0, sourcesIdx);
    const sourceLines = sourcesIdx === -1 ? [] : lines.slice(sourcesIdx + 1);

    let idx = 0;
    const skipBlank = () => {
      while (idx < bodyLines.length && !bodyLines[idx].trim()) idx++;
    };
    const parts = [];

    skipBlank();
    if (idx < bodyLines.length && /^editor\s*wire\b/i.test(bodyLines[idx].trim())) {
      parts.push(`<p><strong>${renderInlineHtml(bodyLines[idx].trim())}</strong></p>`);
      idx++;
      skipBlank();
    }
    if (idx < bodyLines.length && /^bitcoin\s*\$/i.test(bodyLines[idx].trim())) {
      parts.push(`<p><em>${renderInlineHtml(bodyLines[idx].trim())}</em></p>`);
      idx++;
      skipBlank();
    }
    if (idx < bodyLines.length) {
      parts.push(`<h3>${renderInlineHtml(bodyLines[idx].trim())}</h3>`);
      idx++;
      parts.push(renderStandardBlocksHtml(bodyLines.slice(idx)));
    }

    const sources = parseWireSources(sourceLines);
    if (sources.length > 0) {
      const sourceItems = sources
        .map(({ url, title }) => {
          const label = title || getDisplayUrl(url);
          const domainNote = title ? ` (${escapeHtml(getDomain(url))})` : '';
          return `<li><a href="${escapeHtml(url)}">${escapeHtml(label)}</a>${domainNote}</li>`;
        })
        .join('');
      parts.push(`<hr /><h4>Sources</h4><ol>${sourceItems}</ol>`);
    }

    bodyHtml = parts.filter(Boolean).join('\n');
  } else {
    bodyHtml = renderStandardBlocksHtml(lines);
  }

  const footerHtml = `<hr /><p><a href="${escapeHtml(postUrl)}">Discuss on CITADEL WIRE</a> · <a href="${SITE_URL}/donate">Support independent news</a></p>`;
  return `${bodyHtml}\n${footerHtml}`;
}

function getBodyLinesWithoutHeaders(content) {
  const lines = (content || '').split('\n');
  let i = 0;
  while (i < lines.length && i <= 2) {
    const trimmed = lines[i].trim();
    if (!trimmed) {
      i++;
      continue;
    }
    if (getSectionHeadingText(trimmed, i, lines)) break;
    if (
      /^(?:morning|daily|weekly|forward|editor|code|live)\s*wire\b/i.test(trimmed) ||
      /^\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2}\s*utc\b/i.test(trimmed) ||
      /^bitcoin\s*\$/i.test(trimmed)
    ) {
      i++;
      continue;
    }
    break;
  }
  return lines.slice(i);
}

function getFirstSentence(text) {
  const clean = stripInlineMarkdown(text).replace(/\s+/g, ' ').trim();
  const match = clean.match(/^(.+?[.!?])(?:\s|$)/);
  return match ? match[1] : clean;
}

function getFeedItemTitle(event, postType) {
  const lines = (event.content || '').split('\n');
  const firstLine = lines.map((l) => l.trim()).find(Boolean) ?? '';
  const dateMatch = firstLine.match(/\b(\d{4}-\d{2}-\d{2})\b/);
  const utcTimeMatch = firstLine.match(/\b(\d{2}:\d{2})\s*UTC\b/i);
  const dateStr = dateMatch?.[1] ?? '';
  const utcTime = utcTimeMatch?.[1] ?? '';
  const bodyLines = getBodyLinesWithoutHeaders(event.content);

  if (postType === 'editor-wire') {
    const headline = bodyLines.map((l) => l.trim()).find(Boolean);
    return headline ? `EDITOR WIRE: ${truncate(stripInlineMarkdown(headline), 106)}` : `EDITOR WIRE${dateStr ? ` · ${dateStr}` : ''}`;
  }

  if (postType === 'code-wire') {
    const releaseLine = bodyLines.map((l) => l.trim()).find(Boolean);
    return releaseLine ? `CODE WIRE: ${truncate(stripInlineMarkdown(releaseLine), 108)}` : 'CODE WIRE';
  }

  if (postType === 'live-wire') {
    const leadLine = bodyLines
      .map((l) => l.trim())
      .find((l) => l && !getSectionHeadingText(l, 1, bodyLines))
      ?.replace(/^[-•–]\s*/, '')
      .replace(/^\d+[.)]\s*/, '');
    return leadLine ? `LIVE WIRE: ${truncate(stripInlineMarkdown(leadLine), 108)}` : 'LIVE WIRE';
  }

  if (postType === 'standard') {
    const numbered = bodyLines
      .map((l) => l.trim())
      .filter((l) => isNumberedListItem(l))
      .map((l) => stripInlineMarkdown(l.replace(/^\d+[.)]\s*/, '')));
    if (numbered.length > 0) {
      const prefix = utcTime ? `MAIN WIRE (${utcTime} UTC)` : 'MAIN WIRE';
      const extra = numbered.length > 1 ? ` (+${numbered.length - 1})` : '';
      return `${prefix}: ${truncate(numbered[0], 92)}${extra}`;
    }
    const fallback = bodyLines.map((l) => l.trim()).find(Boolean) ?? firstLine;
    return truncate(stripInlineMarkdown(fallback) || 'CITADEL WIRE', 110);
  }

  // Morning, Daily, Weekly, Forward editions
  const label = POST_TYPE_LABELS[postType] ?? 'CITADEL WIRE';
  const prefix = dateStr ? `${label} · ${dateStr}` : label;

  // For Daily Wire, surface the lead NEWS headline if present; otherwise lead synthesis sentence
  if (postType === 'daily-wire') {
    const firstNews = bodyLines
      .map((l) => l.trim())
      .find((l) => isNumberedListItem(l));
    if (firstNews) {
      return `${prefix} — ${truncate(stripInlineMarkdown(firstNews.replace(/^\d+[.)]\s*/, '')), 86)}`;
    }
  }

  // Otherwise use the lead prose paragraph / first bullet
  const leadParagraph = bodyLines.find((raw, idx) => {
    const t = raw.trim();
    if (!t) return false;
    if (getSectionHeadingText(t, idx + 1, bodyLines)) return false;
    return true;
  });

  if (leadParagraph) {
    const cleaned = leadParagraph.trim().replace(/^[-•–]\s*/, '').replace(/^\d+[.)]\s*/, '');
    return `${prefix} — ${truncate(getFirstSentence(cleaned), 86)}`;
  }

  return prefix;
}

function getFeedItemSummary(event, postType) {
  const bodyLines = getBodyLinesWithoutHeaders(event.content);
  const sourcesIdx = postType === 'editor-wire'
    ? bodyLines.findIndex((line) => /^\s*(?:#{1,6}\s*)?sources:?\s*$/i.test(line))
    : -1;
  const usableLines = sourcesIdx === -1 ? bodyLines : bodyLines.slice(0, sourcesIdx);

  const pieces = [];
  for (let i = 0; i < usableLines.length; i++) {
    const trimmed = usableLines[i].trim();
    if (!trimmed) continue;
    if (getSectionHeadingText(trimmed, i + 1, usableLines)) continue;

    // Skip Editor Wire headline line if it's already in the title and we have body paragraphs after it
    if (postType === 'editor-wire' && pieces.length === 0 && usableLines.slice(i + 1).some((l) => l.trim().length > 40)) {
      continue;
    }

    const cleaned = stripInlineMarkdown(
      trimmed
        .replace(/^\d+[.)]\s*/, '')
        .replace(/^--\s*/, '')
        .replace(/^[-•–]\s*/, ''),
    );
    if (!cleaned || /^https?:\/\/\S+$/i.test(cleaned)) continue;

    pieces.push(cleaned);
    if (pieces.join(' ').length >= 260) break;
  }

  const summary = pieces.join(' · ');
  if (!summary) return 'Independent, high signal global news — live 24/7.';
  return truncate(summary, 280);
}

function toRFC822(ts) {
  return new Date(ts * 1000).toUTCString();
}

function toIsoDate(ts) {
  return new Date(ts * 1000).toISOString();
}

function padUtcPart(value) {
  return value.toString().padStart(2, '0');
}

function getPostUtcSlug(event) {
  const date = new Date(event.created_at * 1000);
  return `${date.getUTCFullYear()}-${padUtcPart(date.getUTCMonth() + 1)}-${padUtcPart(date.getUTCDate())}-${padUtcPart(date.getUTCHours())}${padUtcPart(date.getUTCMinutes())}${padUtcPart(date.getUTCSeconds())}`;
}

function getPostUrl(event) {
  return `${SITE_URL}/posts/${getPostUtcSlug(event)}`;
}

function getPostCanonicalPath(event) {
  return `/posts/${getPostUtcSlug(event)}`;
}

function queryRelay(url, filter) {
  return new Promise((resolvePromise) => {
    const events = [];
    const subId = 'feed-' + Math.random().toString(36).slice(2, 8);
    let settled = false;

    const timeout = setTimeout(() => {
      if (!settled) {
        settled = true;
        try { ws.close(); } catch {}
        resolvePromise(events);
      }
    }, 10000);

    const ws = new WebSocket(url);

    ws.on('open', () => {
      ws.send(JSON.stringify(['REQ', subId, filter]));
    });

    ws.on('message', (data) => {
      try {
        const msg = JSON.parse(data.toString());
        if (msg[0] === 'EVENT' && msg[1] === subId) {
          events.push(msg[2]);
        } else if (msg[0] === 'EOSE' && msg[1] === subId) {
          if (!settled) {
            settled = true;
            clearTimeout(timeout);
            try { ws.close(); } catch {}
            resolvePromise(events);
          }
        }
      } catch {}
    });

    ws.on('error', (err) => {
      if (!settled) {
        settled = true;
        clearTimeout(timeout);
        console.warn(`Relay ${url} error:`, err.message);
        resolvePromise(events);
      }
    });

    ws.on('close', () => {
      if (!settled) {
        settled = true;
        clearTimeout(timeout);
        resolvePromise(events);
      }
    });
  });
}

function parsePostsFromExistingFeed() {
  const jsonPath = resolve(PUBLIC_DIR, 'feed.json');
  if (existsSync(jsonPath)) {
    try {
      const parsed = JSON.parse(readFileSync(jsonPath, 'utf-8'));
      if (Array.isArray(parsed.items) && parsed.items.length > 0) {
        const restored = parsed.items
          .map((item) => ({
            id: item.id,
            pubkey: CITADEL_PUBKEY,
            created_at: Math.floor(new Date(item.date_published).getTime() / 1000),
            kind: 1,
            tags: item.tags?.length ? item.tags.map((t) => ['t', t]) : [],
            content: item.content_text || item.summary || '',
          }))
          .filter((e) => e.id && e.created_at > 0 && e.content);
        if (restored.length > 0) return restored;
      }
    } catch {}
  }

  const feedPath = resolve(PUBLIC_DIR, 'feed.xml');
  if (!existsSync(feedPath)) return [];

  const feed = readFileSync(feedPath, 'utf-8');
  return [...feed.matchAll(/<item>[\s\S]*?<title>([\s\S]*?)<\/title>[\s\S]*?<link>https:\/\/citadelwire\.com\/posts\/([^<]+)<\/link>[\s\S]*?<guid[^>]*>([^<]+)<\/guid>[\s\S]*?<pubDate>([^<]+)<\/pubDate>[\s\S]*?<content:encoded><!\[CDATA\[([\s\S]*?)\]\]><\/content:encoded>[\s\S]*?<\/item>/g)]
    .map((match) => {
      const [, title, slug, id, pubDate, htmlContent] = match;
      const content = htmlContent
        .replace(/<hr\s*\/?>[\s\S]*$/i, '')
        .replace(/<br\s*\/?>/gi, '\n')
        .replace(/<\/(p|h[1-6]|li|div|blockquote)>/gi, '\n')
        .replace(/<a\s+href="[^"]*">([\s\S]*?)<\/a>/gi, '$1')
        .replace(/<[^>]*>/g, '')
        .replace(/&quot;/g, '"')
        .replace(/&apos;/g, "'")
        .replace(/&#39;/g, "'")
        .replace(/&amp;/g, '&')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/\n{3,}/g, '\n\n')
        .trim();
      const createdAt = Math.floor(new Date(pubDate).getTime() / 1000);

      return {
        id,
        pubkey: CITADEL_PUBKEY,
        created_at: Number.isFinite(createdAt) ? createdAt : 0,
        kind: 1,
        tags: [['client', 'citadelwire-feed-cache'], ['d', slug], ['title', title]],
        content,
      };
    })
    .filter((event) => event.id && event.created_at > 0 && event.content);
}

function sleep(ms) {
  return new Promise((resolvePromise) => setTimeout(resolvePromise, ms));
}

async function fetchPosts() {
  const filter = {
    kinds: [1],
    authors: [CITADEL_PUBKEY],
    limit: RELAY_FETCH_LIMIT,
  };

  const results = await Promise.all(
    RELAYS.map((url) => queryRelay(url, filter).catch(() => [])),
  );

  const seen = new Set();
  const all = [];
  const collectEvents = (eventLists) => {
    for (const events of eventLists) {
      for (const event of events) {
        if (event && event.kind === 1 && event.pubkey === CITADEL_PUBKEY && !seen.has(event.id)) {
          seen.add(event.id);
          all.push(event);
        }
      }
    }
  };
  collectEvents(results);

  // If the publishing bot supplied an expected event_id, wait briefly until
  // at least one relay indexes it so the deploy never misses the brand-new post.
  if (EXPECTED_EVENT_ID && !seen.has(EXPECTED_EVENT_ID)) {
    console.log(`Waiting for expected event ${EXPECTED_EVENT_ID.slice(0, 12)}… to appear on relays`);
    for (let attempt = 1; attempt <= EXPECTED_EVENT_MAX_RETRIES; attempt++) {
      await sleep(EXPECTED_EVENT_RETRY_DELAY_MS);
      const targeted = await Promise.all(
        RELAYS.map((url) =>
          queryRelay(url, { kinds: [1], ids: [EXPECTED_EVENT_ID], limit: 1 }).catch(() => []),
        ),
      );
      collectEvents(targeted);
      if (seen.has(EXPECTED_EVENT_ID)) {
        console.log(`Expected event ${EXPECTED_EVENT_ID.slice(0, 12)}… found on retry ${attempt}`);
        break;
      }
    }
    if (!seen.has(EXPECTED_EVENT_ID)) {
      console.warn(`Expected event ${EXPECTED_EVENT_ID.slice(0, 12)}… did not appear after ${EXPECTED_EVENT_MAX_RETRIES} retries; continuing with ${all.length} fetched posts`);
    }
  }

  const sorted = all.sort((a, b) => b.created_at - a.created_at);
  return sorted.length > 0 ? sorted : parsePostsFromExistingFeed();
}

function isValidSignedNostrEvent(event) {
  return Boolean(
    event &&
    typeof event.id === 'string' &&
    event.pubkey === CITADEL_PUBKEY &&
    typeof event.created_at === 'number' &&
    event.created_at > 0 &&
    event.kind === 1 &&
    Array.isArray(event.tags) &&
    typeof event.content === 'string' &&
    typeof event.sig === 'string' &&
    event.sig.length > 0,
  );
}

function getUtcMonthKey(unixSeconds) {
  const d = new Date(unixSeconds * 1000);
  return `${d.getUTCFullYear()}-${padUtcPart(d.getUTCMonth() + 1)}`;
}

function readExistingArchivePosts() {
  if (!existsSync(ARCHIVE_DIR)) return [];
  const eventsById = new Map();
  const files = readdirSync(ARCHIVE_DIR).filter((name) => /^\d{4}-\d{2}\.json$/.test(name));

  for (const file of files) {
    try {
      const parsed = JSON.parse(readFileSync(resolve(ARCHIVE_DIR, file), 'utf-8'));
      if (!Array.isArray(parsed)) continue;
      for (const event of parsed) {
        if (isValidSignedNostrEvent(event)) {
          eventsById.set(event.id, event);
        }
      }
    } catch (err) {
      console.warn(`Could not read archive shard ${file}:`, err?.message ?? err);
    }
  }

  return Array.from(eventsById.values()).sort((a, b) => b.created_at - a.created_at || a.id.localeCompare(b.id));
}

/**
 * Paginate backwards through relays until all historical CITADEL WIRE posts
 * are collected (used automatically on first archive creation or via --backfill).
 */
async function fetchFullRelayBackfill(seedEvents) {
  const byId = new Map();
  for (const ev of seedEvents) {
    if (isValidSignedNostrEvent(ev)) byId.set(ev.id, ev);
  }

  let oldestTs = seedEvents.length > 0
    ? Math.min(...seedEvents.map((e) => e.created_at))
    : Math.floor(Date.now() / 1000);

  const MAX_BACKFILL_PAGES = 40;
  console.log(`Starting full historical archive backfill from ${new Date(oldestTs * 1000).toISOString()}…`);

  for (let page = 1; page <= MAX_BACKFILL_PAGES; page++) {
    const results = await Promise.all(
      RELAYS.map((url) =>
        queryRelay(url, {
          kinds: [1],
          authors: [CITADEL_PUBKEY],
          until: oldestTs - 1,
          limit: RELAY_FETCH_LIMIT,
        }).catch(() => []),
      ),
    );

    let added = 0;
    let pageOldest = oldestTs;
    for (const batch of results) {
      for (const ev of batch) {
        if (!isValidSignedNostrEvent(ev)) continue;
        if (!byId.has(ev.id)) {
          byId.set(ev.id, ev);
          added++;
        }
        if (ev.created_at < pageOldest) pageOldest = ev.created_at;
      }
    }

    console.log(`Backfill page ${page}: +${added} posts (total ${byId.size})`);
    if (added === 0 || pageOldest >= oldestTs) break;
    oldestTs = pageOldest;
    await sleep(300);
  }

  return Array.from(byId.values()).sort((a, b) => b.created_at - a.created_at || a.id.localeCompare(b.id));
}

function updateMonthlyArchive(allPosts) {
  mkdirSync(ARCHIVE_DIR, { recursive: true });

  const signed = allPosts
    .filter(isValidSignedNostrEvent)
    .map(({ id, pubkey, created_at, kind, tags, content, sig }) => ({
      id,
      pubkey,
      created_at,
      kind,
      tags,
      content,
      sig,
    }))
    .sort((a, b) => b.created_at - a.created_at || a.id.localeCompare(b.id));

  const byMonth = new Map();
  for (const event of signed) {
    const month = getUtcMonthKey(event.created_at);
    const list = byMonth.get(month);
    if (list) list.push(event);
    else byMonth.set(month, [event]);
  }

  const sortedMonths = Array.from(byMonth.keys()).sort((a, b) => b.localeCompare(a));
  const monthMeta = [];
  let updatedShards = 0;

  for (const month of sortedMonths) {
    const monthEvents = byMonth.get(month);
    const shardPath = resolve(ARCHIVE_DIR, `${month}.json`);
    const nextJson = JSON.stringify(monthEvents);
    const existingJson = existsSync(shardPath) ? readFileSync(shardPath, 'utf-8') : null;
    if (existingJson !== nextJson) {
      writeFileSync(shardPath, nextJson, 'utf-8');
      updatedShards++;
    }

    monthMeta.push({
      month,
      count: monthEvents.length,
      newest: monthEvents[0].created_at,
      oldest: monthEvents[monthEvents.length - 1].created_at,
      file: `/archive/${month}.json`,
    });
  }

  const indexPayload = {
    version: 1,
    updatedAt: Date.now(),
    totalPosts: signed.length,
    months: monthMeta,
  };
  writeFileSync(resolve(ARCHIVE_DIR, 'index.json'), JSON.stringify(indexPayload, null, 2), 'utf-8');

  // Compact full-history search index so the browser can search 100% of archived wires in <10ms
  const searchEntries = signed.map((event) => {
    const postType = getPostType(event);
    const typeLabel = postType === 'standard' ? 'main wire' : postType.replace('-', ' ');
    const title = getFeedItemTitle(event, postType);
    const snippet = getFeedItemSummary(event, postType);
    const bodyOnly = getBodyLinesWithoutHeaders(event.content).join(' ');
    const normalizedText = `${bodyOnly.replace(/https?:\/\/\S+/g, ' ')} ${typeLabel}`
      .replace(/\s+/g, ' ')
      .trim()
      .toLowerCase()
      .slice(0, 500);

    return {
      id: event.id,
      slug: getPostUtcSlug(event),
      created_at: event.created_at,
      type: postType,
      month: getUtcMonthKey(event.created_at),
      title,
      snippet: truncate(snippet, 150),
      text: normalizedText,
    };
  });
  writeFileSync(resolve(ARCHIVE_DIR, 'search-index.json'), JSON.stringify(searchEntries), 'utf-8');

  console.log(
    `Updated archive: ${signed.length} total posts across ${sortedMonths.length} months (${updatedShards} shard${updatedShards === 1 ? '' : 's'} written)`,
  );
  return signed;
}

function buildSitemapXml(entries) {
  const latestLastMod = entries.length > 0
    ? toIsoDate(entries[0].event.created_at)
    : new Date().toISOString();

  const editionUrls = EDITION_PAGES.map((ed) => {
    const latestMatch = entries.find((entry) => ed.types.has(entry.postType));
    const lastMod = latestMatch ? toIsoDate(latestMatch.event.created_at) : latestLastMod;
    return `  <url>\n    <loc>${SITE_URL}/${ed.slug}</loc>\n    <lastmod>${lastMod}</lastmod>\n    <changefreq>${ed.changefreq}</changefreq>\n    <priority>${ed.priority}</priority>\n  </url>`;
  });

  const staticUrls = [
    `  <url>\n    <loc>${SITE_URL}/</loc>\n    <lastmod>${latestLastMod}</lastmod>\n    <changefreq>hourly</changefreq>\n    <priority>1.0</priority>\n  </url>`,
    ...editionUrls,
    `  <url>\n    <loc>${SITE_URL}/about</loc>\n    <changefreq>monthly</changefreq>\n    <priority>0.7</priority>\n  </url>`,
    `  <url>\n    <loc>${SITE_URL}/simplex</loc>\n    <changefreq>monthly</changefreq>\n    <priority>0.6</priority>\n  </url>`,
    `  <url>\n    <loc>${SITE_URL}/donate</loc>\n    <changefreq>monthly</changefreq>\n    <priority>0.6</priority>\n  </url>`,
  ];

  const highPriorityTypes = new Set(['morning-wire', 'daily-wire', 'weekly-wire', 'forward-wire', 'editor-wire']);
  const postUrls = entries.map(({ event, postType, postUrl }) => {
    const priority = highPriorityTypes.has(postType) ? '0.8' : '0.6';
    return `  <url>\n    <loc>${escapeXml(postUrl)}</loc>\n    <lastmod>${toIsoDate(event.created_at)}</lastmod>\n    <priority>${priority}</priority>\n  </url>`;
  });

  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${[...staticUrls, ...postUrls].join('\n')}
</urlset>
`;
}

function buildNewsSitemapXml(entries) {
  const cutoffSec = Math.floor(Date.now() / 1000) - 48 * 60 * 60;
  const recent48h = entries.filter(({ event }) => event.created_at >= cutoffSec);
  const selected = (recent48h.length > 0 ? recent48h : entries.slice(0, 10)).slice(0, 100);

  const items = selected.map(({ event, itemTitle, postUrl }) => {
    const pubDate = toIsoDate(event.created_at);
    return `  <url>
    <loc>${escapeXml(postUrl)}</loc>
    <news:news>
      <news:publication>
        <news:name>CITADEL WIRE</news:name>
        <news:language>en</news:language>
      </news:publication>
      <news:publication_date>${pubDate}</news:publication_date>
      <news:title>${escapeXml(truncate(itemTitle, 110))}</news:title>
    </news:news>
  </url>`;
  });

  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:news="http://www.google.com/schemas/sitemap-news/0.9">
${items.join('\n')}
</urlset>
`;
}

function buildPostMarkdown(entry) {
  const { event, category, itemTitle, postUrl } = entry;
  const publishedIso = toIsoDate(event.created_at);
  const safeTitle = String(itemTitle).replace(/"/g, '\\"');
  return `---
title: "${safeTitle}"
edition: "${category}"
published_at: "${publishedIso}"
canonical_url: "${postUrl}"
nostr_event_id: "${event.id}"
source: "CITADEL WIRE"
---

# ${itemTitle}

*${category} · ${publishedIso} · [View on CITADEL WIRE](${postUrl})*

${event.content.trim()}
`;
}

function buildLlmsTxt(entries) {
  const briefingsTypes = new Set(['morning-wire', 'daily-wire', 'weekly-wire', 'forward-wire', 'editor-wire']);
  const latestBriefings = entries
    .filter((entry) => briefingsTypes.has(entry.postType))
    .slice(0, 8)
    .map((entry) => {
      const slug = getPostUtcSlug(entry.event);
      return `- [${entry.category}: ${entry.itemTitle}](${SITE_URL}/posts/${slug}/index.md) (${toIsoDate(entry.event.created_at)})`;
    });

  return `# CITADEL WIRE

> ${SITE_DESCRIPTION}

CITADEL WIRE is curated by ODELL and published openly on Nostr, RSS, JSON Feed, and Markdown with no paywalls.

## Live & Machine-Readable Feeds

- [Latest Wires (Markdown)](${SITE_URL}/latest.md): Latest 48 hours of dispatches and briefings in clean Markdown for single-request ingestion.
- [Full Agent Digest](${SITE_URL}/llms-full.txt): Extended Markdown digest of recent briefings, editor picks, and headlines.
- [All Wires (JSON Feed 1.1)](${SITE_URL}/feed.json): Structured JSON feed of the latest 100 wires across all editions.
- [Briefings Only (JSON Feed 1.1)](${SITE_URL}/feed/briefings.json): Morning, Daily, Weekly, Forward, and Editor wires without hourly updates.
- [All Wires (RSS 2.0)](${SITE_URL}/feed.xml): Full RSS firehose.
- [Briefings Only (RSS 2.0)](${SITE_URL}/feed/briefings.xml): High-signal briefings RSS.
- [Signed Nostr Snapshot](${SITE_URL}/latest-feed.json): Latest 100 signed Nostr kind:1 events.
- [Archive Search Index](${SITE_URL}/archive/search-index.json): Searchable index across the full historical archive.
- [Live Markets Snapshot](${SITE_URL}/markets.json): BTC, Gold, Brent Oil, S&P 500, US 10Y yield, and Bitcoin block height.

## Editions & Publication Schedule

- [All Wires (Live Terminal)](${SITE_URL}/): Full live wire with hourly Main Wire updates from 140+ global sources.
${EDITION_PAGES.map((ed) => `- [${ed.label}](${SITE_URL}/${ed.slug}): ${ed.schedule} — ${ed.description}`).join('\n')}

## Latest Briefings & Editor Picks

${latestBriefings.length > 0 ? latestBriefings.join('\n') : '- See https://citadelwire.com/latest.md for the latest dispatches.'}

## Individual Post Markdown

Every wire post at \`${SITE_URL}/posts/<slug>\` also serves raw Markdown with YAML frontmatter at \`${SITE_URL}/posts/<slug>/index.md\`.

## Site Info

- [About CITADEL WIRE](${SITE_URL}/about): Editorial mission, schedule, Nostr identity, and infrastructure details.
- [Support / Donate](${SITE_URL}/donate): Reader-funded via Bitcoin Lightning, on-chain BTC, and Monero.
- [Nostr Identity](https://primal.net/wire): \`wire@primal.net\` (pubkey \`${CITADEL_PUBKEY}\`).
- [Sitemap](${SITE_URL}/sitemap.xml) & [Google News Sitemap](${SITE_URL}/news-sitemap.xml).
`;
}

function buildLatestMarkdown(entries) {
  const cutoffSec = Math.floor(Date.now() / 1000) - 48 * 60 * 60;
  const recent48h = entries.filter(({ event }) => event.created_at >= cutoffSec);
  const selected = (recent48h.length > 0 ? recent48h : entries.slice(0, 30)).slice(0, 60);
  const updatedAt = entries.length > 0 ? toIsoDate(entries[0].event.created_at) : new Date().toISOString();

  const sections = selected.map((entry) => {
    const slug = getPostUtcSlug(entry.event);
    return `## [${entry.category}] ${entry.itemTitle}

- Published: ${toIsoDate(entry.event.created_at)}
- URL: ${entry.postUrl}
- Markdown: ${SITE_URL}/posts/${slug}/index.md

${entry.event.content.trim()}
`;
  });

  return `# CITADEL WIRE — Latest Dispatches (Markdown)

> ${SITE_DESCRIPTION}

- Updated: ${updatedAt}
- Items: ${selected.length}
- Agent guide: ${SITE_URL}/llms.txt
- JSON Feed: ${SITE_URL}/feed.json

---

${sections.join('\n---\n\n')}
`;
}

function buildLlmsFullTxt(entries) {
  const briefingsTypes = new Set(['morning-wire', 'daily-wire', 'weekly-wire', 'forward-wire', 'editor-wire']);
  const briefings = entries.filter((entry) => briefingsTypes.has(entry.postType)).slice(0, 20);
  const mainHeadlines = entries.filter((entry) => entry.postType === 'standard').slice(0, 24);
  const updatedAt = entries.length > 0 ? toIsoDate(entries[0].event.created_at) : new Date().toISOString();

  const briefingBlocks = briefings.map((entry) => {
    const slug = getPostUtcSlug(entry.event);
    return `### [${entry.category}] ${entry.itemTitle}
Published: ${toIsoDate(entry.event.created_at)} | URL: ${entry.postUrl} | Markdown: ${SITE_URL}/posts/${slug}/index.md

${entry.event.content.trim()}
`;
  });

  const mainBlocks = mainHeadlines.map((entry) => {
    const slug = getPostUtcSlug(entry.event);
    return `- **${toIsoDate(entry.event.created_at)}** — [${entry.itemTitle}](${SITE_URL}/posts/${slug}/index.md): ${entry.summary}`;
  });

  return `# CITADEL WIRE — Full Agent Digest

> ${SITE_DESCRIPTION}

- Updated: ${updatedAt}
- Directory: ${SITE_URL}/llms.txt
- Latest 48h feed: ${SITE_URL}/latest.md
- JSON Feed: ${SITE_URL}/feed.json
- Briefings JSON: ${SITE_URL}/feed/briefings.json

## Recent Briefings & Editor Wires

${briefingBlocks.join('\n---\n\n')}

## Recent Hourly Main Wire Headlines

${mainBlocks.join('\n')}
`;
}

function writeLatestFeedSnapshot(posts) {
  const signedPosts = posts
    .filter((event) =>
      event &&
      typeof event.id === 'string' &&
      typeof event.pubkey === 'string' &&
      typeof event.created_at === 'number' &&
      typeof event.kind === 'number' &&
      Array.isArray(event.tags) &&
      typeof event.content === 'string' &&
      typeof event.sig === 'string' &&
      event.sig.length > 0,
    )
    .slice(0, LATEST_SNAPSHOT_LIMIT)
    .map(({ id, pubkey, created_at, kind, tags, content, sig }) => ({
      id,
      pubkey,
      created_at,
      kind,
      tags,
      content,
      sig,
    }));

  if (signedPosts.length === 0) return;
  writeFileSync(resolve(PUBLIC_DIR, 'latest-feed.json'), JSON.stringify(signedPosts), 'utf-8');
  console.log(`Wrote public/latest-feed.json (${signedPosts.length} signed events)`);
}

function buildRSS(entries, { title, description, selfUrl }) {
  const items = entries
    .map(({ event, postType, category, itemTitle, summary, htmlContent, postUrl }) => {
      return `    <item>
      <title>${escapeXml(itemTitle)}</title>
      <link>${escapeXml(postUrl)}</link>
      <comments>${escapeXml(postUrl)}</comments>
      <guid isPermaLink="false">${escapeXml(event.id)}</guid>
      <pubDate>${toRFC822(event.created_at)}</pubDate>
      <dc:creator>CITADEL WIRE</dc:creator>
      <category>${escapeXml(category)}</category>
      <description>${escapeXml(summary)}</description>
      <content:encoded><![CDATA[${escapeCdata(htmlContent)}]]></content:encoded>
    </item>`;
    })
    .join('\n');

  const lastBuildDate = entries.length > 0
    ? toRFC822(entries[0].event.created_at)
    : new Date().toUTCString();

  return `<?xml version="1.0" encoding="UTF-8"?>
<?xml-stylesheet type="text/xsl" href="/feed.xsl"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom" xmlns:content="http://purl.org/rss/1.0/modules/content/" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:sy="http://purl.org/rss/1.0/modules/syndication/">
  <channel>
    <title>${escapeXml(title)}</title>
    <link>${SITE_URL}</link>
    <description>${escapeXml(description)}</description>
    <language>en</language>
    <ttl>15</ttl>
    <sy:updatePeriod>hourly</sy:updatePeriod>
    <sy:updateFrequency>4</sy:updateFrequency>
    <lastBuildDate>${lastBuildDate}</lastBuildDate>
    <atom:link href="${escapeXml(selfUrl)}" rel="self" type="application/rss+xml"/>
    <image>
      <url>${OG_IMAGE}</url>
      <title>${escapeXml(title)}</title>
      <link>${SITE_URL}</link>
    </image>
${items}
  </channel>
</rss>
`;
}

function buildJsonFeed(entries, { title, description, feedUrl }) {
  return JSON.stringify(
    {
      version: 'https://jsonfeed.org/version/1.1',
      title,
      home_page_url: SITE_URL,
      feed_url: feedUrl,
      description,
      icon: OG_IMAGE,
      favicon: OG_IMAGE,
      language: 'en',
      authors: [{ name: 'CITADEL WIRE', url: SITE_URL }],
      items: entries.map(({ event, category, itemTitle, summary, htmlContent, postUrl }) => ({
        id: event.id,
        url: postUrl,
        title: itemTitle,
        summary,
        content_html: htmlContent,
        content_text: event.content,
        date_published: toIsoDate(event.created_at),
        authors: [{ name: 'CITADEL WIRE', url: SITE_URL }],
        tags: [category],
      })),
    },
    null,
    2,
  );
}

function unescapeHtml(str) {
  return String(str)
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}

function replaceOrInsertHeadTag(html, pattern, replacement) {
  return pattern.test(html)
    ? html.replace(pattern, replacement)
    : html.replace('</head>', `    ${replacement}\n  </head>`);
}

function applyPostMeta(appHtml, {
  title,
  description,
  url,
  image,
  imageAlt,
  ogType = 'article',
  publishedTime,
  section,
}) {
  const resolvedImage = image || (existsSync(resolve(PUBLIC_DIR, 'og-default.png')) ? OG_IMAGE : FALLBACK_OG_IMAGE);
  const isPng = resolvedImage.split('?')[0].endsWith('.png');
  const escapedTitle = escapeAttribute(title);
  const escapedDescription = escapeAttribute(description);
  const escapedUrl = escapeAttribute(url);
  const escapedImage = escapeAttribute(resolvedImage);
  const escapedAlt = escapeAttribute(imageAlt || title);

  const htmlWithTitle = replaceOrInsertHeadTag(appHtml, /<title>.*?<\/title>/s, `<title>${escapedTitle}</title>`);
  const metaReplacements = [
    [/<link rel="canonical" href="[^"]*"\s*\/?>/, `<link rel="canonical" href="${escapedUrl}" />`],
    [/<meta name="description" content="[^"]*"\s*\/?>(?![\s\S]*<meta name="description")/, `<meta name="description" content="${escapedDescription}" />`],
    [/<meta property="og:site_name" content="[^"]*"\s*\/?>/, '<meta property="og:site_name" content="CITADEL WIRE" />'],
    [/<meta property="og:title" content="[^"]*"\s*\/?>(?![\s\S]*<meta property="og:title")/, `<meta property="og:title" content="${escapedTitle}" />`],
    [/<meta property="og:description" content="[^"]*"\s*\/?>(?![\s\S]*<meta property="og:description")/, `<meta property="og:description" content="${escapedDescription}" />`],
    [/<meta property="og:image" content="[^"]*"\s*\/?>(?![\s\S]*<meta property="og:image")/, `<meta property="og:image" content="${escapedImage}" />`],
    [/<meta property="og:image:secure_url" content="[^"]*"\s*\/?>/, `<meta property="og:image:secure_url" content="${escapedImage}" />`],
    [/<meta property="og:image:type" content="[^"]*"\s*\/?>/, `<meta property="og:image:type" content="${isPng ? 'image/png' : 'image/jpeg'}" />`],
    [/<meta property="og:image:width" content="[^"]*"\s*\/?>/, `<meta property="og:image:width" content="${OG_WIDTH}" />`],
    [/<meta property="og:image:height" content="[^"]*"\s*\/?>/, `<meta property="og:image:height" content="${OG_HEIGHT}" />`],
    [/<meta property="og:image:alt" content="[^"]*"\s*\/?>/, `<meta property="og:image:alt" content="${escapedAlt}" />`],
    [/<meta property="og:type" content="[^"]*"\s*\/?>(?![\s\S]*<meta property="og:type")/, `<meta property="og:type" content="${escapeAttribute(ogType)}" />`],
    [/<meta property="og:url" content="[^"]*"\s*\/?>(?![\s\S]*<meta property="og:url")/, `<meta property="og:url" content="${escapedUrl}" />`],
    [/<meta name="twitter:card" content="[^"]*"\s*\/?>(?![\s\S]*<meta name="twitter:card")/, '<meta name="twitter:card" content="summary_large_image" />'],
    [/<meta name="twitter:title" content="[^"]*"\s*\/?>(?![\s\S]*<meta name="twitter:title")/, `<meta name="twitter:title" content="${escapedTitle}" />`],
    [/<meta name="twitter:description" content="[^"]*"\s*\/?>(?![\s\S]*<meta name="twitter:description")/, `<meta name="twitter:description" content="${escapedDescription}" />`],
    [/<meta name="twitter:image" content="[^"]*"\s*\/?>(?![\s\S]*<meta name="twitter:image")/, `<meta name="twitter:image" content="${escapedImage}" />`],
    [/<meta name="twitter:image:alt" content="[^"]*"\s*\/?>/, `<meta name="twitter:image:alt" content="${escapedAlt}" />`],
  ];

  if (publishedTime) {
    metaReplacements.push([
      /<meta property="article:published_time" content="[^"]*"\s*\/?>/,
      `<meta property="article:published_time" content="${escapeAttribute(publishedTime)}" />`,
    ]);
  }
  if (section) {
    metaReplacements.push([
      /<meta property="article:section" content="[^"]*"\s*\/?>/,
      `<meta property="article:section" content="${escapeAttribute(section)}" />`,
    ]);
  }

  return metaReplacements.reduce(
    (html, [pattern, replacement]) => replaceOrInsertHeadTag(html, pattern, replacement),
    htmlWithTitle,
  );
}

function getMetaContent(html, pattern) {
  const raw = pattern.exec(html)?.[1];
  return raw !== undefined ? unescapeHtml(raw) : undefined;
}

/**
 * Store the canonical path in a CSP-safe <meta> tag instead of an inline <script>
 * (which would violate script-src 'self').
 */
function withCanonicalMeta(html, canonicalPath) {
  let out = replaceOrInsertHeadTag(
    html,
    /<meta name="citadel:canonical-path" content="[^"]*"\s*\/?>/,
    `<meta name="citadel:canonical-path" content="${escapeAttribute(canonicalPath)}" />`,
  );
  if (canonicalPath.startsWith('/posts/')) {
    out = replaceOrInsertHeadTag(
      out,
      /<link rel="preload" href="\/latest-feed\.json"[^>]*>/,
      '<link rel="preload" href="/latest-feed.json" as="fetch" crossorigin />',
    );
  }
  return out;
}

function injectPageJsonLd(html, jsonLdObj) {
  const safeJson = JSON.stringify(jsonLdObj).replace(/<\/script/gi, '<\\/script');
  const scriptTag = `<script type="application/ld+json" data-page-ld="true">${safeJson}</script>`;
  return replaceOrInsertHeadTag(
    html,
    /<script type="application\/ld\+json" data-page-ld="true">[\s\S]*?<\/script>/,
    scriptTag,
  );
}

function injectRootStaticHtml(html, innerHtml) {
  if (!innerHtml) return html;
  return html.replace(
    /<div id="root">[\s\S]*?<\/div>/,
    `<div id="root">${innerHtml}</div>`,
  );
}

function extractRootStaticHtml(html) {
  const match = /<div id="root">([\s\S]*?)<\/div>/.exec(html);
  const inner = match?.[1]?.trim();
  return inner || null;
}

function buildPostStaticBody(entry, slug) {
  const publishedIso = toIsoDate(entry.event.created_at);
  return `<main style="max-width:42rem;margin:0 auto;padding:2rem 1.25rem;font-family:system-ui,-apple-system,sans-serif;line-height:1.65">
      <nav style="margin-bottom:1.25rem;font-size:0.875rem">
        <a href="/" style="color:#f59e0b;text-decoration:none;font-weight:700">CITADEL WIRE</a>
        <span style="opacity:0.45"> · </span>
        <a href="/briefings" style="color:inherit;opacity:0.8">Briefings</a>
        <span style="opacity:0.45"> · </span>
        <a href="/posts/${escapeAttribute(slug)}/index.md" style="color:inherit;opacity:0.8">Markdown</a>
      </nav>
      <article>
        <p style="font-size:0.75rem;font-weight:800;letter-spacing:0.08em;text-transform:uppercase;color:#f59e0b;margin:0 0 0.5rem">${escapeHtml(entry.category)}</p>
        <h1 style="font-size:1.5rem;font-weight:800;line-height:1.25;margin:0 0 0.5rem">${escapeHtml(entry.itemTitle)}</h1>
        <p style="font-size:0.8rem;opacity:0.65;margin:0 0 1.25rem"><time datetime="${escapeAttribute(publishedIso)}">${escapeHtml(publishedIso)}</time></p>
        <div>${entry.htmlContent}</div>
      </article>
    </main>`;
}

function buildHomeStaticBody(entries) {
  const latest = entries.slice(0, 25);
  const itemsHtml = latest
    .map((entry) => {
      const slug = getPostUtcSlug(entry.event);
      const publishedIso = toIsoDate(entry.event.created_at);
      return `<article style="padding:0.9rem 0;border-top:1px solid rgba(255,255,255,0.1)">
          <div style="font-size:0.75rem;opacity:0.7;margin-bottom:0.25rem"><strong>${escapeHtml(entry.category)}</strong> · <time datetime="${escapeAttribute(publishedIso)}">${escapeHtml(publishedIso)}</time></div>
          <h2 style="font-size:1rem;margin:0 0 0.3rem"><a href="/posts/${escapeAttribute(slug)}" style="color:inherit;text-decoration:none">${escapeHtml(entry.itemTitle)}</a></h2>
          <p style="font-size:0.875rem;opacity:0.8;margin:0">${escapeHtml(entry.summary)}</p>
        </article>`;
    })
    .join('\n');

  const navLinks = EDITION_PAGES.map(
    (ed) => `<a href="/${escapeAttribute(ed.slug)}" style="color:inherit;margin-right:0.75rem">${escapeHtml(ed.label)}</a>`,
  ).join('');

  return `<main style="max-width:42rem;margin:0 auto;padding:2rem 1.25rem;font-family:system-ui,-apple-system,sans-serif;line-height:1.6">
      <header style="margin-bottom:1.5rem">
        <h1 style="font-size:1.75rem;font-weight:900;margin:0 0 0.5rem">CITADEL WIRE</h1>
        <p style="margin:0 0 0.75rem;opacity:0.85">${escapeHtml(SITE_DESCRIPTION)}</p>
        <nav style="font-size:0.8rem;opacity:0.75">${navLinks}<a href="/about" style="color:inherit;margin-right:0.75rem">About</a><a href="/llms.txt" style="color:inherit;margin-right:0.75rem">llms.txt</a><a href="/feed.xml" style="color:inherit">RSS</a></nav>
      </header>
      <section>${itemsHtml}</section>
    </main>`;
}

function buildEditionStaticBody(edition, matching) {
  const itemsHtml = matching
    .slice(0, 25)
    .map((entry) => {
      const slug = getPostUtcSlug(entry.event);
      const publishedIso = toIsoDate(entry.event.created_at);
      return `<article style="padding:0.9rem 0;border-top:1px solid rgba(255,255,255,0.1)">
          <div style="font-size:0.75rem;opacity:0.7;margin-bottom:0.25rem"><strong>${escapeHtml(entry.category)}</strong> · <time datetime="${escapeAttribute(publishedIso)}">${escapeHtml(publishedIso)}</time></div>
          <h2 style="font-size:1rem;margin:0 0 0.3rem"><a href="/posts/${escapeAttribute(slug)}" style="color:inherit;text-decoration:none">${escapeHtml(entry.itemTitle)}</a></h2>
          <p style="font-size:0.875rem;opacity:0.8;margin:0">${escapeHtml(entry.summary)}</p>
        </article>`;
    })
    .join('\n');

  return `<main style="max-width:42rem;margin:0 auto;padding:2rem 1.25rem;font-family:system-ui,-apple-system,sans-serif;line-height:1.6">
      <nav style="margin-bottom:1rem;font-size:0.85rem"><a href="/" style="color:#f59e0b;font-weight:700;text-decoration:none">CITADEL WIRE</a> · <a href="/about" style="color:inherit;opacity:0.8">About</a> · <a href="${escapeAttribute(edition.rssPath)}" style="color:inherit;opacity:0.8">RSS</a></nav>
      <h1 style="font-size:1.65rem;font-weight:900;margin:0 0 0.4rem">${escapeHtml(edition.label)}</h1>
      <p style="font-size:0.8rem;opacity:0.65;margin:0 0 0.6rem">${escapeHtml(edition.schedule)}</p>
      <p style="margin:0 0 1.25rem;opacity:0.85">${escapeHtml(edition.description)}</p>
      <section>${itemsHtml}</section>
    </main>`;
}

function buildAboutStaticBody() {
  const editionItems = EDITION_PAGES.map(
    (ed) => `<li><a href="/${escapeAttribute(ed.slug)}" style="color:#f59e0b">${escapeHtml(ed.label)}</a> (${escapeHtml(ed.schedule)}) — ${escapeHtml(ed.description)}</li>`,
  ).join('\n');

  return `<main style="max-width:42rem;margin:0 auto;padding:2rem 1.25rem;font-family:system-ui,-apple-system,sans-serif;line-height:1.65">
      <nav style="margin-bottom:1rem;font-size:0.85rem"><a href="/" style="color:#f59e0b;font-weight:700;text-decoration:none">CITADEL WIRE</a> · <a href="/briefings" style="color:inherit;opacity:0.8">Briefings</a> · <a href="/donate" style="color:inherit;opacity:0.8">Donate</a></nav>
      <h1 style="font-size:1.75rem;font-weight:900;margin:0 0 0.75rem">About CITADEL WIRE</h1>
      <p>${escapeHtml(SITE_DESCRIPTION)} Curated by ODELL on dedicated hardware connected via Starlink, with no paywalls.</p>
      <h2>Editions &amp; Publication Schedule</h2>
      <ul>${editionItems}</ul>
      <h2>Open Feeds &amp; AI Agent Access</h2>
      <ul>
        <li><a href="/llms.txt">LLMs.txt Directory</a></li>
        <li><a href="/latest.md">Latest 48h Markdown</a></li>
        <li><a href="/llms-full.txt">Full Agent Digest (Markdown)</a></li>
        <li><a href="/feed.json">All Wires (JSON Feed 1.1)</a></li>
        <li><a href="/feed/briefings.json">Briefings Only (JSON Feed 1.1)</a></li>
        <li><a href="/feed.xml">All Wires (RSS 2.0)</a></li>
        <li><a href="/news-sitemap.xml">Google News Sitemap</a></li>
      </ul>
    </main>`;
}

function buildDonateStaticBody() {
  return `<main style="max-width:36rem;margin:0 auto;padding:2rem 1.25rem;font-family:system-ui,-apple-system,sans-serif;line-height:1.65">
      <nav style="margin-bottom:1rem;font-size:0.85rem"><a href="/" style="color:#f59e0b;font-weight:700;text-decoration:none">CITADEL WIRE</a> · <a href="/about" style="color:inherit;opacity:0.8">About</a></nav>
      <h1 style="font-size:1.75rem;font-weight:900;margin:0 0 0.75rem">Support CITADEL WIRE</h1>
      <p>Support independent, high signal global news with Bitcoin Lightning, on-chain Bitcoin, Monero, or crypto. No paywalls.</p>
    </main>`;
}

function buildSimplexStaticBody() {
  return `<main style="max-width:36rem;margin:0 auto;padding:2rem 1.25rem;font-family:system-ui,-apple-system,sans-serif;line-height:1.65">
      <nav style="margin-bottom:1rem;font-size:0.85rem"><a href="/" style="color:#f59e0b;font-weight:700;text-decoration:none">CITADEL WIRE</a> · <a href="/about" style="color:inherit;opacity:0.8">About</a></nav>
      <h1 style="font-size:1.75rem;font-weight:900;margin:0 0 0.75rem">Join CITADEL WIRE on SimpleX</h1>
      <p>Follow CITADEL WIRE live on SimpleX Chat — independent global news, markets, and tech delivered privately with zero accounts.</p>
      <p><a href="${escapeAttribute(SIMPLEX_CHANNEL_URL)}" rel="noopener noreferrer" style="color:#38bdf8;font-weight:700">Open SimpleX Channel →</a></p>
    </main>`;
}

function buildPostHtml(entry, appHtml, hasPerPostOgImage = false) {
  const slug = getPostUtcSlug(entry.event);
  const ogImageUrl = hasPerPostOgImage
    ? `${SITE_URL}/posts/${slug}/og.png`
    : (existsSync(resolve(PUBLIC_DIR, 'og-default.png')) ? OG_IMAGE : FALLBACK_OG_IMAGE);
  const publishedIso = toIsoDate(entry.event.created_at);
  const mdUrl = `${SITE_URL}/posts/${slug}/index.md`;

  let html = withCanonicalMeta(
    applyPostMeta(appHtml, {
      title: `${entry.itemTitle} · CITADEL WIRE`,
      description: entry.summary,
      url: entry.postUrl,
      image: ogImageUrl,
      imageAlt: `${entry.itemTitle} — CITADEL WIRE`,
      ogType: 'article',
      publishedTime: publishedIso,
      section: entry.category,
    }),
    getPostCanonicalPath(entry.event),
  );

  html = replaceOrInsertHeadTag(
    html,
    /<link rel="alternate" type="text\/markdown"[^>]*>/,
    `<link rel="alternate" type="text/markdown" title="${escapeAttribute(entry.itemTitle)} (Markdown)" href="${escapeAttribute(mdUrl)}" />`,
  );

  html = injectPageJsonLd(html, {
    '@context': 'https://schema.org',
    '@type': 'NewsArticle',
    headline: truncate(entry.itemTitle, 110),
    description: entry.summary,
    datePublished: publishedIso,
    dateModified: publishedIso,
    articleSection: entry.category,
    inLanguage: 'en',
    isAccessibleForFree: true,
    mainEntityOfPage: {
      '@type': 'WebPage',
      '@id': entry.postUrl,
    },
    image: [ogImageUrl],
    author: {
      '@type': 'Organization',
      name: 'CITADEL WIRE',
      url: SITE_URL,
    },
    publisher: {
      '@id': `${SITE_URL}/#organization`,
    },
  });

  return injectRootStaticHtml(html, buildPostStaticBody(entry, slug));
}

function buildEditionHtml(edition, entries, appHtml) {
  const matching = entries.filter((entry) => edition.types.has(entry.postType));
  const editionUrl = `${SITE_URL}/${edition.slug}`;

  let html = withCanonicalMeta(
    applyPostMeta(appHtml, {
      title: edition.title,
      description: edition.description,
      url: editionUrl,
      image: existsSync(resolve(PUBLIC_DIR, 'og-default.png')) ? OG_IMAGE : FALLBACK_OG_IMAGE,
      imageAlt: `${edition.label} — CITADEL WIRE`,
      ogType: 'website',
    }),
    `/${edition.slug}`,
  );

  html = injectPageJsonLd(html, {
    '@context': 'https://schema.org',
    '@type': 'CollectionPage',
    name: `${edition.label} — CITADEL WIRE`,
    description: edition.description,
    url: editionUrl,
    isPartOf: { '@id': `${SITE_URL}/#website` },
    publisher: { '@id': `${SITE_URL}/#organization` },
  });

  return injectRootStaticHtml(html, buildEditionStaticBody(edition, matching));
}

function buildAboutHtml(appHtml) {
  const aboutDescription =
    'About CITADEL WIRE — an independent, high signal global news wire covering geopolitics, markets, and tech over Nostr, RSS, JSON Feed, and Markdown.';

  let html = withCanonicalMeta(
    applyPostMeta(appHtml, {
      title: 'About CITADEL WIRE — Editorial Model, Schedule & Open Feeds',
      description: aboutDescription,
      url: `${SITE_URL}/about`,
      image: existsSync(resolve(PUBLIC_DIR, 'og-default.png')) ? OG_IMAGE : FALLBACK_OG_IMAGE,
      imageAlt: 'About CITADEL WIRE',
      ogType: 'website',
    }),
    '/about',
  );

  html = injectPageJsonLd(html, {
    '@context': 'https://schema.org',
    '@type': 'AboutPage',
    name: 'About CITADEL WIRE',
    description: aboutDescription,
    url: `${SITE_URL}/about`,
    isPartOf: { '@id': `${SITE_URL}/#website` },
    mainEntity: { '@id': `${SITE_URL}/#organization` },
  });

  return injectRootStaticHtml(html, buildAboutStaticBody());
}

function buildDonateHtml(appHtml) {
  const donateImage = existsSync(resolve(PUBLIC_DIR, 'og-donate.png'))
    ? `${SITE_URL}/og-donate.png`
    : (existsSync(resolve(PUBLIC_DIR, 'og-default.png')) ? OG_IMAGE : FALLBACK_OG_IMAGE);

  const html = withCanonicalMeta(
    applyPostMeta(appHtml, {
      title: 'Support CITADEL WIRE',
      description: 'Support independent, high signal news with Bitcoin, Monero, or crypto. No paywalls.',
      url: `${SITE_URL}/donate`,
      image: donateImage,
      imageAlt: 'Support CITADEL WIRE — Independent, high signal news',
      ogType: 'website',
    }),
    '/donate',
  );

  return injectRootStaticHtml(html, buildDonateStaticBody());
}

function buildSimplexHtml(appHtml) {
  const simplexImage = existsSync(resolve(PUBLIC_DIR, 'og-simplex.png'))
    ? `${SITE_URL}/og-simplex.png`
    : (existsSync(resolve(PUBLIC_DIR, 'og-default.png')) ? OG_IMAGE : FALLBACK_OG_IMAGE);

  const html = withCanonicalMeta(
    applyPostMeta(appHtml, {
      title: 'Join CITADEL WIRE on SimpleX',
      description: 'Follow CITADEL WIRE live on SimpleX Chat — independent global news, markets, and tech delivered privately with zero accounts.',
      url: `${SITE_URL}/simplex`,
      image: simplexImage,
      imageAlt: 'Join CITADEL WIRE on SimpleX Chat',
      ogType: 'website',
    }),
    '/simplex',
  );

  return injectRootStaticHtml(html, buildSimplexStaticBody());
}

function buildPostHtmlFromPreview(slug, previewHtml, appHtml) {
  const title = getMetaContent(previewHtml, /<title>(.*?)<\/title>/s) ?? 'CITADEL WIRE post · CITADEL WIRE';
  const description = getMetaContent(previewHtml, /<meta name="description" content="([^"]*)"\s*\/?>(?![\s\S]*<meta name="description")/) ?? SITE_DESCRIPTION;
  const url = getMetaContent(previewHtml, /<meta property="og:url" content="([^"]*)"\s*\/?>(?![\s\S]*<meta property="og:url")/) ?? `${SITE_URL}/posts/${slug}`;
  const hasOgPng = existsSync(resolve(PUBLIC_DIR, 'posts', slug, 'og.png'));
  const image = hasOgPng
    ? `${SITE_URL}/posts/${slug}/og.png`
    : (getMetaContent(previewHtml, /<meta property="og:image" content="([^"]*)"\s*\/?>(?![\s\S]*<meta property="og:image")/) ?? OG_IMAGE);
  const imageAlt = getMetaContent(previewHtml, /<meta property="og:image:alt" content="([^"]*)"\s*\/?>/) ?? title;
  const publishedTime = getMetaContent(previewHtml, /<meta property="article:published_time" content="([^"]*)"\s*\/?>/);
  const section = getMetaContent(previewHtml, /<meta property="article:section" content="([^"]*)"\s*\/?>/);

  let html = withCanonicalMeta(
    applyPostMeta(appHtml, { title, description, url, image, imageAlt, ogType: 'article', publishedTime, section }),
    `/posts/${slug}`,
  );

  if (existsSync(resolve(PUBLIC_DIR, 'posts', slug, 'index.md'))) {
    html = replaceOrInsertHeadTag(
      html,
      /<link rel="alternate" type="text\/markdown"[^>]*>/,
      `<link rel="alternate" type="text/markdown" title="${escapeAttribute(title)} (Markdown)" href="${SITE_URL}/posts/${slug}/index.md" />`,
    );
  }

  const ldMatch = /<script type="application\/ld\+json" data-page-ld="true">([\s\S]*?)<\/script>/.exec(previewHtml);
  if (ldMatch?.[0]) {
    html = replaceOrInsertHeadTag(
      html,
      /<script type="application\/ld\+json" data-page-ld="true">[\s\S]*?<\/script>/,
      ldMatch[0],
    );
  }

  const cachedStaticBody = extractRootStaticHtml(previewHtml);
  if (cachedStaticBody) {
    html = injectRootStaticHtml(html, cachedStaticBody);
  }

  return html;
}

async function writeBrandOgImages() {
  let rendered = 0;
  const defaultPath = resolve(PUBLIC_DIR, 'og-default.png');
  const defaultPng = await renderOgSvgToPng(buildDefaultOgSvg());
  if (defaultPng) {
    writeFileSync(defaultPath, defaultPng);
    rendered++;
  }
  const donatePath = resolve(PUBLIC_DIR, 'og-donate.png');
  const donatePng = await renderOgSvgToPng(buildDonateOgSvg());
  if (donatePng) {
    writeFileSync(donatePath, donatePng);
    rendered++;
  }
  const simplexPath = resolve(PUBLIC_DIR, 'og-simplex.png');
  const simplexPng = await renderOgSvgToPng(buildSimplexOgSvg());
  if (simplexPng) {
    writeFileSync(simplexPath, simplexPng);
    rendered++;
  }
  if (rendered > 0) {
    console.log(`Rendered ${rendered} brand 1200x630 OG images (og-default.png, og-donate.png, og-simplex.png)`);
  }
}

function pruneOldCachedPostDirs() {
  const postsDir = resolve(PUBLIC_DIR, 'posts');
  if (!existsSync(postsDir)) return;
  const slugs = readdirSync(postsDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort((a, b) => b.localeCompare(a));

  if (slugs.length <= MAX_CACHED_POST_DIRS) return;
  for (const staleSlug of slugs.slice(MAX_CACHED_POST_DIRS)) {
    rmSync(resolve(postsDir, staleSlug), { recursive: true, force: true });
  }
}

async function writePostPreviewPages(entries) {
  const indexPath = resolve(ROOT_DIR, 'index.html');
  const appHtml = readFileSync(indexPath, 'utf-8');
  const postsDir = resolve(PUBLIC_DIR, 'posts');
  mkdirSync(postsDir, { recursive: true });
  const seenSlugs = new Set();
  let ogRenderedCount = 0;

  for (let idx = 0; idx < entries.length; idx++) {
    const entry = entries[idx];
    const slug = getPostUtcSlug(entry.event);
    seenSlugs.add(slug);
    const postDir = resolve(postsDir, slug);
    mkdirSync(postDir, { recursive: true });

    const ogPngPath = resolve(postDir, 'og.png');
    let hasOgImage = existsSync(ogPngPath);
    if (!hasOgImage && idx < OG_CARD_LIMIT) {
      const pngBuffer = await renderOgSvgToPng(buildPostOgSvg(entry));
      if (pngBuffer) {
        writeFileSync(ogPngPath, pngBuffer);
        hasOgImage = true;
        ogRenderedCount++;
      }
    }

    writeFileSync(resolve(postDir, 'index.html'), buildPostHtml(entry, appHtml, hasOgImage), 'utf-8');
    writeFileSync(resolve(postDir, 'index.md'), buildPostMarkdown(entry), 'utf-8');
  }

  // Write dedicated edition landing pages (/briefings, /morning, /daily, /weekly, /forward, /editor, /code)
  for (const edition of EDITION_PAGES) {
    const editionDir = resolve(PUBLIC_DIR, edition.slug);
    mkdirSync(editionDir, { recursive: true });
    writeFileSync(resolve(editionDir, 'index.html'), buildEditionHtml(edition, entries, appHtml), 'utf-8');
  }

  // Write dedicated /about and /donate static preview pages
  const aboutDir = resolve(PUBLIC_DIR, 'about');
  mkdirSync(aboutDir, { recursive: true });
  writeFileSync(resolve(aboutDir, 'index.html'), buildAboutHtml(appHtml), 'utf-8');

  const donateDir = resolve(PUBLIC_DIR, 'donate');
  mkdirSync(donateDir, { recursive: true });
  writeFileSync(resolve(donateDir, 'index.html'), buildDonateHtml(appHtml), 'utf-8');

  const simplexDir = resolve(PUBLIC_DIR, 'simplex');
  mkdirSync(simplexDir, { recursive: true });
  writeFileSync(resolve(simplexDir, 'index.html'), buildSimplexHtml(appHtml), 'utf-8');

  if (ogRenderedCount > 0) {
    console.log(`Rendered ${ogRenderedCount} new 1200x630 per-post OG PNG cards`);
  }

  return seenSlugs;
}

function getExistingPostSlugs() {
  const postsDir = resolve(PUBLIC_DIR, 'posts');
  if (!existsSync(postsDir)) return [];

  return readdirSync(postsDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && existsSync(resolve(postsDir, entry.name, 'index.html')))
    .map((entry) => entry.name);
}

function copyDirRecursive(srcDir, dstDir) {
  mkdirSync(dstDir, { recursive: true });
  for (const entry of readdirSync(srcDir, { withFileTypes: true })) {
    const srcPath = resolve(srcDir, entry.name);
    const dstPath = resolve(dstDir, entry.name);
    if (entry.isDirectory()) {
      copyDirRecursive(srcPath, dstPath);
    } else if (entry.isFile()) {
      copyFileSync(srcPath, dstPath);
    }
  }
}

function syncPublicFeedsToDist() {
  if (!existsSync(DIST_DIR)) return;

  for (const topLevelFile of [
    'feed.xml',
    'feed.json',
    'feed.xsl',
    'latest-feed.json',
    'markets.json',
    'podcasts.json',
    'polymarkets.json',
    'sitemap.xml',
    'news-sitemap.xml',
    'robots.txt',
    'llms.txt',
    'llms-full.txt',
    'latest.md',
    'og-default.png',
    'og-donate.png',
    'og-simplex.png',
    'boot-guard.js',
  ]) {
    const src = resolve(PUBLIC_DIR, topLevelFile);
    if (existsSync(src)) {
      copyFileSync(src, resolve(DIST_DIR, topLevelFile));
    }
  }

  for (const dirName of ['feed', 'archive']) {
    const publicSubDir = resolve(PUBLIC_DIR, dirName);
    if (existsSync(publicSubDir)) {
      copyDirRecursive(publicSubDir, resolve(DIST_DIR, dirName));
    }
  }
}

function loadSnapshotPreparedEntries() {
  const snapshotPath = resolve(PUBLIC_DIR, 'latest-feed.json');
  if (!existsSync(snapshotPath)) return [];
  try {
    const raw = JSON.parse(readFileSync(snapshotPath, 'utf-8'));
    if (!Array.isArray(raw)) return [];
    return raw.filter(isValidSignedNostrEvent).map((event) => {
      const postType = getPostType(event);
      return {
        event,
        postType,
        category: POST_TYPE_LABELS[postType] ?? 'MAIN WIRE',
        itemTitle: getFeedItemTitle(event, postType),
        summary: getFeedItemSummary(event, postType),
        htmlContent: renderFeedContentHtml(event, postType),
        postUrl: getPostUrl(event),
      };
    });
  } catch {
    return [];
  }
}

function syncPostPreviewPagesToDist(entries = [], extraSlugs = []) {
  if (!existsSync(DIST_DIR)) return;
  const indexPath = resolve(DIST_DIR, 'index.html');
  if (!existsSync(indexPath)) return;

  const rawAppHtml = readFileSync(indexPath, 'utf-8');
  const resolvedEntries = entries.length > 0 ? entries : loadSnapshotPreparedEntries();
  const postsDir = resolve(DIST_DIR, 'posts');
  rmSync(postsDir, { recursive: true, force: true });
  mkdirSync(postsDir, { recursive: true });
  const seenSlugs = new Set(extraSlugs);
  const writtenSlugs = new Set();

  for (const entry of entries) {
    const slug = getPostUtcSlug(entry.event);
    seenSlugs.add(slug);
    writtenSlugs.add(slug);
    const postDir = resolve(postsDir, slug);
    mkdirSync(postDir, { recursive: true });
    const publicOgPng = resolve(PUBLIC_DIR, 'posts', slug, 'og.png');
    const hasOgPng = existsSync(publicOgPng);
    if (hasOgPng) {
      copyFileSync(publicOgPng, resolve(postDir, 'og.png'));
    }
    writeFileSync(resolve(postDir, 'index.html'), buildPostHtml(entry, rawAppHtml, hasOgPng), 'utf-8');
    writeFileSync(resolve(postDir, 'index.md'), buildPostMarkdown(entry), 'utf-8');
  }

  for (const slug of seenSlugs) {
    if (writtenSlugs.has(slug)) continue;
    const publicPostPath = resolve(PUBLIC_DIR, 'posts', slug, 'index.html');
    if (!existsSync(publicPostPath)) continue;
    const postDir = resolve(postsDir, slug);
    mkdirSync(postDir, { recursive: true });
    const publicOgPng = resolve(PUBLIC_DIR, 'posts', slug, 'og.png');
    if (existsSync(publicOgPng)) {
      copyFileSync(publicOgPng, resolve(postDir, 'og.png'));
    }
    const publicMdPath = resolve(PUBLIC_DIR, 'posts', slug, 'index.md');
    if (existsSync(publicMdPath)) {
      copyFileSync(publicMdPath, resolve(postDir, 'index.md'));
    }
    const previewHtml = readFileSync(publicPostPath, 'utf-8');
    writeFileSync(resolve(postDir, 'index.html'), buildPostHtmlFromPreview(slug, previewHtml, rawAppHtml), 'utf-8');
  }

  // Sync edition static HTML pages (/briefings, /morning, /daily, /weekly, /forward, /editor, /code)
  for (const edition of EDITION_PAGES) {
    const distEditionDir = resolve(DIST_DIR, edition.slug);
    mkdirSync(distEditionDir, { recursive: true });
    writeFileSync(
      resolve(distEditionDir, 'index.html'),
      buildEditionHtml(edition, resolvedEntries, rawAppHtml),
      'utf-8',
    );
  }

  // Sync /about and /donate static HTML pages
  const distAboutDir = resolve(DIST_DIR, 'about');
  mkdirSync(distAboutDir, { recursive: true });
  writeFileSync(resolve(distAboutDir, 'index.html'), buildAboutHtml(rawAppHtml), 'utf-8');

  const distDonateDir = resolve(DIST_DIR, 'donate');
  mkdirSync(distDonateDir, { recursive: true });
  writeFileSync(resolve(distDonateDir, 'index.html'), buildDonateHtml(rawAppHtml), 'utf-8');

  const distSimplexDir = resolve(DIST_DIR, 'simplex');
  mkdirSync(distSimplexDir, { recursive: true });
  writeFileSync(resolve(distSimplexDir, 'index.html'), buildSimplexHtml(rawAppHtml), 'utf-8');

  // Pre-render latest headlines inside dist/index.html #root for search crawlers & non-JS fetchers
  if (resolvedEntries.length > 0) {
    writeFileSync(indexPath, injectRootStaticHtml(rawAppHtml, buildHomeStaticBody(resolvedEntries)), 'utf-8');
  }
}

async function main() {
  const syncOnly = process.argv.includes('--sync-only');
  const forceBackfill =
    process.argv.includes('--backfill') ||
    process.env.BACKFILL_ARCHIVE === 'true';

  if (syncOnly) {
    const existingSlugs = getExistingPostSlugs();
    syncPublicFeedsToDist();
    syncPostPreviewPagesToDist([], existingSlugs);
    console.log(`Synced generated feeds, archive, widgets, OG images, and ${existingSlugs.length} post previews into dist/`);
    return;
  }

  const existingArchivePosts = readExistingArchivePosts();
  const needsInitialBackfill = existingArchivePosts.length === 0;

  await writeBrandOgImages();

  console.log('Fetching posts from Nostr relays & prefetching markets/widgets...');
  const [recentPosts] = await Promise.all([
    fetchPosts(),
    prefetchWidgets(PUBLIC_DIR),
    prefetchMarkets(PUBLIC_DIR, ARCHIVE_DIR),
  ]);
  console.log(`Fetched ${recentPosts.length} recent posts (existing archive: ${existingArchivePosts.length})`);

  let mergedPosts;
  if (forceBackfill || needsInitialBackfill) {
    const seed = [...recentPosts, ...existingArchivePosts];
    mergedPosts = await fetchFullRelayBackfill(seed);
  } else {
    const byId = new Map();
    for (const ev of existingArchivePosts) byId.set(ev.id, ev);
    for (const ev of recentPosts) {
      if (isValidSignedNostrEvent(ev)) byId.set(ev.id, ev);
    }
    mergedPosts = Array.from(byId.values()).sort((a, b) => b.created_at - a.created_at || a.id.localeCompare(b.id));
  }

  const archivedPosts = updateMonthlyArchive(mergedPosts);
  const posts = archivedPosts.length > 0 ? archivedPosts : recentPosts;
  const recentWindowPosts = posts.slice(0, RELAY_FETCH_LIMIT);

  const preparedEntries = recentWindowPosts.map((event) => {
    const postType = getPostType(event);
    return {
      event,
      postType,
      category: POST_TYPE_LABELS[postType] ?? 'MAIN WIRE',
      itemTitle: getFeedItemTitle(event, postType),
      summary: getFeedItemSummary(event, postType),
      htmlContent: renderFeedContentHtml(event, postType),
      postUrl: getPostUrl(event),
    };
  });

  mkdirSync(resolve(PUBLIC_DIR, 'feed'), { recursive: true });

  for (const def of FEED_DEFINITIONS) {
    const matching = (def.types
      ? preparedEntries.filter((entry) => def.types.has(entry.postType))
      : preparedEntries
    ).slice(0, def.maxItems);

    const xml = buildRSS(matching, {
      title: def.title,
      description: def.description,
      selfUrl: `${SITE_URL}/${def.path}`,
    });
    writeFileSync(resolve(PUBLIC_DIR, def.path), xml, 'utf-8');

    if (def.jsonPath) {
      const json = buildJsonFeed(matching, {
        title: def.title,
        description: def.description,
        feedUrl: `${SITE_URL}/${def.jsonPath}`,
      });
      writeFileSync(resolve(PUBLIC_DIR, def.jsonPath), json, 'utf-8');
    }

    console.log(`Wrote public/${def.path} (${matching.length} items)${def.jsonPath ? ` + public/${def.jsonPath}` : ''}`);
  }

  writeLatestFeedSnapshot(posts);
  writeFileSync(resolve(PUBLIC_DIR, 'sitemap.xml'), buildSitemapXml(preparedEntries), 'utf-8');
  console.log(`Wrote public/sitemap.xml (${preparedEntries.length + EDITION_PAGES.length + 3} URLs)`);

  writeFileSync(resolve(PUBLIC_DIR, 'news-sitemap.xml'), buildNewsSitemapXml(preparedEntries), 'utf-8');
  writeFileSync(resolve(PUBLIC_DIR, 'llms.txt'), buildLlmsTxt(preparedEntries), 'utf-8');
  writeFileSync(resolve(PUBLIC_DIR, 'latest.md'), buildLatestMarkdown(preparedEntries), 'utf-8');
  writeFileSync(resolve(PUBLIC_DIR, 'llms-full.txt'), buildLlmsFullTxt(preparedEntries), 'utf-8');
  console.log('Wrote public/news-sitemap.xml, public/llms.txt, public/latest.md, and public/llms-full.txt');

  const existingSlugs = getExistingPostSlugs();
  const generatedSlugs = await writePostPreviewPages(preparedEntries);
  pruneOldCachedPostDirs();
  syncPublicFeedsToDist();
  syncPostPreviewPagesToDist(preparedEntries, [...existingSlugs, ...generatedSlugs]);

  const distPostsDir = resolve(DIST_DIR, 'posts');
  if (existsSync(distPostsDir)) {
    console.log(`Post preview HTML & OG cards written to ${relative(ROOT_DIR, distPostsDir)}`);
  }
  console.log(`RSS/JSON feeds and ${preparedEntries.length} post previews written`);
}

main().catch((err) => {
  console.error('Failed to generate feed:', err);
  process.exit(1);
});
