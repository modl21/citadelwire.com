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
  OG_HEIGHT,
  OG_WIDTH,
  renderOgSvgToPng,
} from './og-card.mjs';

// Polyfill WebSocket for Node
globalThis.WebSocket = WebSocket;

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = resolve(__dirname, '..');
const PUBLIC_DIR = resolve(ROOT_DIR, 'public');
const DIST_DIR = resolve(ROOT_DIR, 'dist');

const CITADEL_PUBKEY = '01d077c7b21bfee89a6883edabcd408ef324e9ab431f46bf57d5860430bcb97c';
const SITE_URL = 'https://citadelwire.com';
const FALLBACK_OG_IMAGE = 'https://blossom.primal.net/7e50fc1128859dfdc43d504e2cafec4a1e1e5067b5c6245232a11ee75fdc84d7.jpg';
const OG_IMAGE = `${SITE_URL}/og-default.png`;
const OG_CARD_LIMIT = 250;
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
    description: 'Morning Wire briefings (Tuesday–Friday at 12:30 UTC).',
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
      const items = [];
      while (i < lines.length && (isNumberedListItem(lines[i].trim()) || isSubItem(lines[i].trim()))) {
        const cur = lines[i].trim();
        if (isSubItem(cur)) {
          items.push({ isSub: true, html: renderInlineHtml(cur.replace(/^\s*--\s*/, '')) });
        } else {
          const itemText = cur.replace(/^\d+[.)]\s*/, '');
          const catMatch = itemText.match(/^(\*{0,2})([^:–—\-\n]{2,50}?)(\*{0,2})\s*[:–—\-]\s+(.+)$/s);
          const html = catMatch
            ? `<strong>${escapeHtml(catMatch[2].trim())}</strong> — <strong>${renderInlineHtml(catMatch[4].trim())}</strong>`
            : `<strong>${renderInlineHtml(itemText)}</strong>`;
          items.push({ isSub: false, html });
        }
        i++;
      }
      blocks.push(`<ul>${nestSubItemsHtml(items)}</ul>`);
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
  if (!summary) return 'CITADEL WIRE post with Nostr discussion, likes, reposts, and zaps.';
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
  for (const events of results) {
    for (const event of events) {
      if (event && event.kind === 1 && event.pubkey === CITADEL_PUBKEY && !seen.has(event.id)) {
        seen.add(event.id);
        all.push(event);
      }
    }
  }

  const sorted = all.sort((a, b) => b.created_at - a.created_at);
  return sorted.length > 0 ? sorted : parsePostsFromExistingFeed();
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
  const isPng = resolvedImage.endsWith('.png');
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
  return replaceOrInsertHeadTag(
    html,
    /<meta name="citadel:canonical-path" content="[^"]*"\s*\/?>/,
    `<meta name="citadel:canonical-path" content="${escapeAttribute(canonicalPath)}" />`,
  );
}

function buildPostHtml(entry, appHtml, hasPerPostOgImage = false) {
  const slug = getPostUtcSlug(entry.event);
  const ogImageUrl = hasPerPostOgImage
    ? `${SITE_URL}/posts/${slug}/og.png`
    : (existsSync(resolve(PUBLIC_DIR, 'og-default.png')) ? OG_IMAGE : FALLBACK_OG_IMAGE);

  return withCanonicalMeta(
    applyPostMeta(appHtml, {
      title: `${entry.itemTitle} · CITADEL WIRE`,
      description: entry.summary,
      url: entry.postUrl,
      image: ogImageUrl,
      imageAlt: `${entry.itemTitle} — CITADEL WIRE`,
      ogType: 'article',
      publishedTime: toIsoDate(entry.event.created_at),
      section: entry.category,
    }),
    getPostCanonicalPath(entry.event),
  );
}

function buildDonateHtml(appHtml) {
  const donateImage = existsSync(resolve(PUBLIC_DIR, 'og-donate.png'))
    ? `${SITE_URL}/og-donate.png`
    : (existsSync(resolve(PUBLIC_DIR, 'og-default.png')) ? OG_IMAGE : FALLBACK_OG_IMAGE);

  return withCanonicalMeta(
    applyPostMeta(appHtml, {
      title: 'Support CITADEL WIRE',
      description: 'Support independent, high signal news with Bitcoin, Monero, or crypto. No ads, no sponsors, no paywalls.',
      url: `${SITE_URL}/donate`,
      image: donateImage,
      imageAlt: 'Support CITADEL WIRE — Independent, high signal news',
      ogType: 'website',
    }),
    '/donate',
  );
}

function buildPostHtmlFromPreview(slug, previewHtml, appHtml) {
  const title = getMetaContent(previewHtml, /<title>(.*?)<\/title>/s) ?? 'CITADEL WIRE post · CITADEL WIRE';
  const description = getMetaContent(previewHtml, /<meta name="description" content="([^"]*)"\s*\/?>(?![\s\S]*<meta name="description")/) ?? 'CITADEL WIRE post with Nostr discussion, likes, reposts, and zaps.';
  const url = getMetaContent(previewHtml, /<meta property="og:url" content="([^"]*)"\s*\/?>(?![\s\S]*<meta property="og:url")/) ?? `${SITE_URL}/posts/${slug}`;
  const hasOgPng = existsSync(resolve(PUBLIC_DIR, 'posts', slug, 'og.png'));
  const image = hasOgPng
    ? `${SITE_URL}/posts/${slug}/og.png`
    : (getMetaContent(previewHtml, /<meta property="og:image" content="([^"]*)"\s*\/?>(?![\s\S]*<meta property="og:image")/) ?? OG_IMAGE);
  const imageAlt = getMetaContent(previewHtml, /<meta property="og:image:alt" content="([^"]*)"\s*\/?>/) ?? title;
  const publishedTime = getMetaContent(previewHtml, /<meta property="article:published_time" content="([^"]*)"\s*\/?>/);
  const section = getMetaContent(previewHtml, /<meta property="article:section" content="([^"]*)"\s*\/?>/);

  return withCanonicalMeta(
    applyPostMeta(appHtml, { title, description, url, image, imageAlt, ogType: 'article', publishedTime, section }),
    `/posts/${slug}`,
  );
}

async function writeBrandOgImages() {
  let rendered = 0;
  const defaultPng = await renderOgSvgToPng(buildDefaultOgSvg());
  if (defaultPng) {
    writeFileSync(resolve(PUBLIC_DIR, 'og-default.png'), defaultPng);
    rendered++;
  }
  const donatePng = await renderOgSvgToPng(buildDonateOgSvg());
  if (donatePng) {
    writeFileSync(resolve(PUBLIC_DIR, 'og-donate.png'), donatePng);
    rendered++;
  }
  if (rendered > 0) {
    console.log(`Rendered ${rendered} brand 1200x630 OG images (og-default.png, og-donate.png)`);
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
  }

  // Write dedicated /donate preview page as well
  const donateDir = resolve(PUBLIC_DIR, 'donate');
  mkdirSync(donateDir, { recursive: true });
  writeFileSync(resolve(donateDir, 'index.html'), buildDonateHtml(appHtml), 'utf-8');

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

function syncPublicFeedsToDist() {
  if (!existsSync(DIST_DIR)) return;

  for (const topLevelFile of ['feed.xml', 'feed.json', 'feed.xsl', 'og-default.png', 'og-donate.png', 'boot-guard.js']) {
    const src = resolve(PUBLIC_DIR, topLevelFile);
    if (existsSync(src)) {
      copyFileSync(src, resolve(DIST_DIR, topLevelFile));
    }
  }

  const publicFeedDir = resolve(PUBLIC_DIR, 'feed');
  if (existsSync(publicFeedDir)) {
    const distFeedDir = resolve(DIST_DIR, 'feed');
    mkdirSync(distFeedDir, { recursive: true });
    for (const file of readdirSync(publicFeedDir)) {
      copyFileSync(resolve(publicFeedDir, file), resolve(distFeedDir, file));
    }
  }
}

function syncPostPreviewPagesToDist(entries = [], extraSlugs = []) {
  if (!existsSync(DIST_DIR)) return;
  const indexPath = resolve(DIST_DIR, 'index.html');
  if (!existsSync(indexPath)) return;

  const appHtml = readFileSync(indexPath, 'utf-8');
  const postsDir = resolve(DIST_DIR, 'posts');
  rmSync(postsDir, { recursive: true, force: true });
  mkdirSync(postsDir, { recursive: true });
  const seenSlugs = new Set(extraSlugs);

  for (const entry of entries) {
    const slug = getPostUtcSlug(entry.event);
    seenSlugs.add(slug);
    const postDir = resolve(postsDir, slug);
    mkdirSync(postDir, { recursive: true });
    const publicOgPng = resolve(PUBLIC_DIR, 'posts', slug, 'og.png');
    const hasOgPng = existsSync(publicOgPng);
    if (hasOgPng) {
      copyFileSync(publicOgPng, resolve(postDir, 'og.png'));
    }
    writeFileSync(resolve(postDir, 'index.html'), buildPostHtml(entry, appHtml, hasOgPng), 'utf-8');
  }

  for (const slug of seenSlugs) {
    const publicPostPath = resolve(PUBLIC_DIR, 'posts', slug, 'index.html');
    if (!existsSync(publicPostPath)) continue;
    const postDir = resolve(postsDir, slug);
    mkdirSync(postDir, { recursive: true });
    const publicOgPng = resolve(PUBLIC_DIR, 'posts', slug, 'og.png');
    if (existsSync(publicOgPng)) {
      copyFileSync(publicOgPng, resolve(postDir, 'og.png'));
    }
    const previewHtml = readFileSync(publicPostPath, 'utf-8');
    writeFileSync(resolve(postDir, 'index.html'), buildPostHtmlFromPreview(slug, previewHtml, appHtml), 'utf-8');
  }

  // Sync /donate static OG HTML page into dist/donate/index.html
  const distDonateDir = resolve(DIST_DIR, 'donate');
  mkdirSync(distDonateDir, { recursive: true });
  writeFileSync(resolve(distDonateDir, 'index.html'), buildDonateHtml(appHtml), 'utf-8');
}

async function main() {
  const syncOnly = process.argv.includes('--sync-only');

  if (syncOnly) {
    const existingSlugs = getExistingPostSlugs();
    syncPublicFeedsToDist();
    syncPostPreviewPagesToDist([], existingSlugs);
    console.log(`Synced generated feeds, OG images, and ${existingSlugs.length} post previews into dist/`);
    return;
  }

  await writeBrandOgImages();

  console.log('Fetching posts from Nostr relays...');
  const posts = await fetchPosts();
  console.log(`Fetched ${posts.length} posts`);

  const preparedEntries = posts.map((event) => {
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

  const existingSlugs = getExistingPostSlugs();
  const generatedSlugs = await writePostPreviewPages(preparedEntries);
  syncPublicFeedsToDist();
  syncPostPreviewPagesToDist(preparedEntries, [...existingSlugs, ...generatedSlugs]);

  const distPostsDir = resolve(DIST_DIR, 'posts');
  if (existsSync(distPostsDir)) {
    console.log(`Post preview HTML & OG cards written to ${relative(ROOT_DIR, distPostsDir)}`);
  }
  console.log(`RSS/JSON feeds and ${preparedEntries.length} post previews written`);
}

function applyPostMeta(appHtml, { title, description, url }) {
  const escapedTitle = escapeAttribute(title);
  const escapedDescription = escapeAttribute(description);
  const escapedUrl = escapeAttribute(url);
  const escapedImage = escapeAttribute(OG_IMAGE);

  const htmlWithTitle = replaceOrInsertHeadTag(appHtml, /<title>.*?<\/title>/s, `<title>${escapedTitle}</title>`);
  const metaReplacements = [
    [/<meta name="description" content="[^"]*"\s*\/?>(?![\s\S]*<meta name="description")/, `<meta name="description" content="${escapedDescription}" />`],
    [/<meta property="og:title" content="[^"]*"\s*\/?>(?![\s\S]*<meta property="og:title")/, `<meta property="og:title" content="${escapedTitle}" />`],
    [/<meta property="og:description" content="[^"]*"\s*\/?>(?![\s\S]*<meta property="og:description")/, `<meta property="og:description" content="${escapedDescription}" />`],
    [/<meta property="og:image" content="[^"]*"\s*\/?>(?![\s\S]*<meta property="og:image")/, `<meta property="og:image" content="${escapedImage}" />`],
    [/<meta property="og:type" content="[^"]*"\s*\/?>(?![\s\S]*<meta property="og:type")/, '<meta property="og:type" content="article" />'],
    [/<meta property="og:url" content="[^"]*"\s*\/?>(?![\s\S]*<meta property="og:url")/, `<meta property="og:url" content="${escapedUrl}" />`],
    [/<meta name="twitter:card" content="[^"]*"\s*\/?>(?![\s\S]*<meta name="twitter:card")/, '<meta name="twitter:card" content="summary_large_image" />'],
    [/<meta name="twitter:title" content="[^"]*"\s*\/?>(?![\s\S]*<meta name="twitter:title")/, `<meta name="twitter:title" content="${escapedTitle}" />`],
    [/<meta name="twitter:description" content="[^"]*"\s*\/?>(?![\s\S]*<meta name="twitter:description")/, `<meta name="twitter:description" content="${escapedDescription}" />`],
    [/<meta name="twitter:image" content="[^"]*"\s*\/?>(?![\s\S]*<meta name="twitter:image")/, `<meta name="twitter:image" content="${escapedImage}" />`],
  ];

  return metaReplacements.reduce(
    (html, [pattern, replacement]) => replaceOrInsertHeadTag(html, pattern, replacement),
    htmlWithTitle,
  );
}

function getMetaContent(html, pattern) {
  return pattern.exec(html)?.[1];
}

function withCanonicalLink(html, canonicalPath) {
  const canonicalScript = `<script>window.__CITADEL_CANONICAL_PATH__=${JSON.stringify(canonicalPath)};<\/script>`;
  if (html.includes('__CITADEL_CANONICAL_PATH__')) return html;
  if (html.includes('<div id="root"></div>')) {
    return html.replace('<div id="root"></div>', `<div id="root"></div>\n    ${canonicalScript}`);
  }
  return html.replace('</head>', `    ${canonicalScript}\n  </head>`);
}

function buildPostHtml(entry, appHtml) {
  return withCanonicalLink(
    applyPostMeta(appHtml, {
      title: `${entry.itemTitle} · CITADEL WIRE`,
      description: entry.summary,
      url: entry.postUrl,
    }),
    getPostCanonicalPath(entry.event),
  );
}

function buildPostHtmlFromPreview(slug, previewHtml, appHtml) {
  const title = getMetaContent(previewHtml, /<title>(.*?)<\/title>/s) ?? 'CITADEL WIRE post · CITADEL WIRE';
  const description = getMetaContent(previewHtml, /<meta name="description" content="([^"]*)"\s*\/?>(?![\s\S]*<meta name="description")/) ?? 'CITADEL WIRE post with Nostr discussion, likes, reposts, and zaps.';
  const url = getMetaContent(previewHtml, /<meta property="og:url" content="([^"]*)"\s*\/?>(?![\s\S]*<meta property="og:url")/) ?? `${SITE_URL}/posts/${slug}`;

  return withCanonicalLink(applyPostMeta(appHtml, { title, description, url }), `/posts/${slug}`);
}

function writePostPreviewPages(entries) {
  const indexPath = resolve(ROOT_DIR, 'index.html');
  const appHtml = readFileSync(indexPath, 'utf-8');
  const postsDir = resolve(PUBLIC_DIR, 'posts');
  mkdirSync(postsDir, { recursive: true });
  const seenSlugs = new Set();

  for (const entry of entries) {
    const slug = getPostUtcSlug(entry.event);
    seenSlugs.add(slug);
    const postDir = resolve(postsDir, slug);
    mkdirSync(postDir, { recursive: true });
    writeFileSync(resolve(postDir, 'index.html'), buildPostHtml(entry, appHtml), 'utf-8');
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

function syncPublicFeedsToDist() {
  if (!existsSync(DIST_DIR)) return;

  for (const topLevelFile of ['feed.xml', 'feed.json', 'feed.xsl']) {
    const src = resolve(PUBLIC_DIR, topLevelFile);
    if (existsSync(src)) {
      copyFileSync(src, resolve(DIST_DIR, topLevelFile));
    }
  }

  const publicFeedDir = resolve(PUBLIC_DIR, 'feed');
  if (existsSync(publicFeedDir)) {
    const distFeedDir = resolve(DIST_DIR, 'feed');
    mkdirSync(distFeedDir, { recursive: true });
    for (const file of readdirSync(publicFeedDir)) {
      copyFileSync(resolve(publicFeedDir, file), resolve(distFeedDir, file));
    }
  }
}

function syncPostPreviewPagesToDist(entries = [], extraSlugs = []) {
  if (!existsSync(DIST_DIR)) return;
  const indexPath = resolve(DIST_DIR, 'index.html');
  if (!existsSync(indexPath)) return;

  const appHtml = readFileSync(indexPath, 'utf-8');
  const postsDir = resolve(DIST_DIR, 'posts');
  rmSync(postsDir, { recursive: true, force: true });
  mkdirSync(postsDir, { recursive: true });
  const seenSlugs = new Set(extraSlugs);

  for (const entry of entries) {
    const slug = getPostUtcSlug(entry.event);
    seenSlugs.add(slug);
    const postDir = resolve(postsDir, slug);
    mkdirSync(postDir, { recursive: true });
    writeFileSync(resolve(postDir, 'index.html'), buildPostHtml(entry, appHtml), 'utf-8');
  }

  for (const slug of seenSlugs) {
    const publicPostPath = resolve(PUBLIC_DIR, 'posts', slug, 'index.html');
    if (!existsSync(publicPostPath)) continue;
    const postDir = resolve(postsDir, slug);
    mkdirSync(postDir, { recursive: true });
    const previewHtml = readFileSync(publicPostPath, 'utf-8');
    writeFileSync(resolve(postDir, 'index.html'), buildPostHtmlFromPreview(slug, previewHtml, appHtml), 'utf-8');
  }
}

async function main() {
  const syncOnly = process.argv.includes('--sync-only');

  if (syncOnly) {
    const existingSlugs = getExistingPostSlugs();
    syncPublicFeedsToDist();
    syncPostPreviewPagesToDist([], existingSlugs);
    console.log(`Synced generated feeds and ${existingSlugs.length} post previews into dist/`);
    return;
  }

  console.log('Fetching posts from Nostr relays...');
  const posts = await fetchPosts();
  console.log(`Fetched ${posts.length} posts`);

  const preparedEntries = posts.map((event) => {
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

  const existingSlugs = getExistingPostSlugs();
  const generatedSlugs = writePostPreviewPages(preparedEntries.slice(0, 100));
  syncPublicFeedsToDist();
  syncPostPreviewPagesToDist(preparedEntries.slice(0, 100), [...existingSlugs, ...generatedSlugs]);

  const distPostsDir = resolve(DIST_DIR, 'posts');
  if (existsSync(distPostsDir)) {
    console.log(`Post preview HTML written to ${relative(ROOT_DIR, distPostsDir)}`);
  }
  console.log(`RSS/JSON feeds and ${Math.min(preparedEntries.length, 100)} post previews written`);
}

main().catch((err) => {
  console.error('Failed to generate feed:', err);
  process.exit(1);
});
