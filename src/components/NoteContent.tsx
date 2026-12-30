import { memo, useMemo } from 'react';
import { type NostrEvent } from '@nostrify/nostrify';
import { cn } from '@/lib/utils';
import { getSectionHeadingText, isWireTitleLine, parseLabeledBullet } from '@/lib/wireFormatting';

interface NoteContentProps {
  event: NostrEvent;
  /** Optional preprocessed content (e.g. with extracted wire header lines stripped on PostPage). */
  contentOverride?: string;
  className?: string;
  showMoreInfo?: boolean;
  titleClassName?: string;
  /** Render with editor-wire formatting: bold headline line + clean sources list. */
  editorWire?: boolean;
  /** Optional lowercase search query whose occurrences should be highlighted in text nodes. */
  highlightQuery?: string;
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function createGoogleSearchUrl(query: string): string {
  return `https://www.google.com/search?q=${encodeURIComponent(query)}`;
}

function stripLeadingHeadlineMarker(text: string): string {
  return text
    .replace(/^[\u{1F000}-\u{1FFFF}\u{2600}-\u{27BF}\u{FE00}-\u{FEFF}\s]+/u, '')
    .trim();
}

function renderMoreInfoButton(headline: string): string {
  const query = stripLeadingHeadlineMarker(headline) || headline;
  const url = createGoogleSearchUrl(query);
  const label = `More info about ${query}`;

  return `<a class="more-info-link" href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer" aria-label="${escapeHtml(label)}" title="${escapeHtml(label)}"><svg class="more-info-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M2 13h4l2-6 4 12 3-9 2 3h5" /></svg></a>`;
}

/** Render inline formatting: bold, italic, code, links, nostr URIs, hashtags. */
function renderInline(text: string): string {
  let html = escapeHtml(text);

  // Inline code
  html = html.replace(/`([^`]+)`/g, '<code>$1</code>');

  // Bold
  html = html.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');

  // Italic (single *)
  html = html.replace(/(?<!\*)\*(?!\*)(.+?)(?<!\*)\*(?!\*)/g, '<em>$1</em>');

  // URLs → clickable links
  html = html.replace(/(https?:\/\/[^\s<&]+)/g, (url) => {
    // Clean trailing punctuation that's not part of the URL
    let clean = url;
    const trailingMatch = clean.match(/[),.:;!?]+$/);
    let trailing = '';
    if (trailingMatch) {
      trailing = trailingMatch[0];
      clean = clean.slice(0, -trailing.length);
    }
    return `<a href="${clean}" target="_blank" rel="noopener noreferrer">${clean}</a>${trailing}`;
  });

  // Nostr URIs
  html = html.replace(/nostr:(npub1|note1|nprofile1|nevent1)([023456789acdefghjklmnpqrstuvwxyz]+)/g, (_m, prefix, data) => {
    const nostrId = `${prefix}${data}`;
    const display = nostrId.slice(0, 16) + '&hellip;';
    return `<a href="/${nostrId}">@${display}</a>`;
  });

  // Hashtags
  html = html.replace(/(^|[\s>])(#[A-Za-z]\w*)/g, (_, before, tag) => {
    const name = tag.slice(1);
    return `${before}<a href="/t/${encodeURIComponent(name)}">${tag}</a>`;
  });

  return html;
}

/** Detect if a line is a numbered list item. */
function isNumberedListItem(line: string): boolean {
  return /^\s*\d+[\.\)]\s/.test(line);
}

/** Detect if a line is a bullet list item. */
function isBulletListItem(line: string): boolean {
  return /^\s*[-•–]\s/.test(line);
}

/** Detect if a line is a sub-item (starts with --). */
function isSubItem(line: string): boolean {
  return /^\s*--\s/.test(line);
}

/** Detect if a line is plain prose (not blank, not a list/sub-item, quote, heading, or wire title). */
function isPlainProseLine(trimmed: string, idx: number, lines: string[]): boolean {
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

/** Render a numbered/headline list item, highlighting a leading category/title if present. */
function renderListItem(text: string, showMoreInfo: boolean): string {
  // Match patterns like "TITLE: rest", "TITLE - rest", "TITLE — rest", "**TITLE**: rest"
  const categoryMatch = text.match(/^(\*{0,2})([^:–—\-\n]{2,50}?)(\*{0,2})\s*[:–—\-]\s+(.+)$/s);
  if (categoryMatch) {
    const [, , title, , rest] = categoryMatch;
    return `<strong>${escapeHtml(title.trim())}</strong> — <span class="story-headline">${renderInline(rest.trim())}${showMoreInfo ? renderMoreInfoButton(rest.trim()) : ''}</span>`;
  }
  return `<span class="story-headline">${renderInline(text)}${showMoreInfo ? renderMoreInfoButton(text) : ''}</span>`;
}

/** Render a bullet item, styling "- <Label>: <body text>" cleanly for scannability. */
function renderBulletListItem(text: string, showMoreInfo: boolean): string {
  const labeled = parseLabeledBullet(text);
  if (labeled) {
    return `<li class="labeled-bullet"><span class="bullet-label">${escapeHtml(labeled.label)}:</span> <span class="bullet-body">${renderInline(labeled.body)}</span></li>`;
  }
  return `<li>${renderListItem(text, showMoreInfo)}</li>`;
}

/** Nest sub-items (class="sub-item") under the preceding parent <li>. */
function nestSubItems(items: string[]): string {
  const result: string[] = [];
  let i = 0;

  while (i < items.length) {
    const item = items[i];
    if (item.includes('class="sub-item"')) {
      // Collect consecutive sub-items
      const subs: string[] = [];
      while (i < items.length && items[i].includes('class="sub-item"')) {
        // Remove the sub-item class and re-wrap as a plain <li>
        subs.push(items[i].replace(' class="sub-item"', ''));
        i++;
      }
      // Attach to the last parent item
      if (result.length > 0) {
        const lastParent = result[result.length - 1];
        result[result.length - 1] = lastParent.replace('</li>', `<ul class="nested">${subs.join('')}</ul></li>`);
      } else {
        result.push(`<li><ul class="nested">${subs.join('')}</ul></li>`);
      }
    } else {
      result.push(item);
      i++;
    }
  }

  return result.join('');
}

/** Parse the content into structured HTML. */
function renderContent(content: string, showMoreInfo: boolean, titleClassName?: string): string {
  const lines = content.split('\n');
  const blocks: string[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    // Empty line → spacer
    if (!trimmed) {
      i++;
      continue;
    }

    // Standalone all-caps section heading (TODAY, ON DECK, THE DAY, THE WEEK, WEEK IN MARKETS, OUTLOOK, CALENDAR, WATCHLIST, NEWS, SOFTWARE, FORWARD, etc.)
    const sectionHeading = getSectionHeadingText(trimmed, i, lines);
    if (sectionHeading) {
      blocks.push(`<h4 class="wire-section-heading">${escapeHtml(sectionHeading)}</h4>`);
      i++;
      continue;
    }

    // Wire header / title line
    if (isWireTitleLine(trimmed, i, lines)) {
      const titleClasses = titleClassName ? ` class="${escapeHtml(titleClassName)}"` : '';
      blocks.push(`<h3${titleClasses}>${renderInline(trimmed)}</h3>`);
      i++;
      continue;
    }

    // Numbered list:
    // - Option B (new): `1. <Headline>` followed by plain prose paragraph(s) → paired numbered story block
    // - Legacy (archived): `1. <Headline>` followed by `-- ` sub-items → bulleted headline + nested list
    if (isNumberedListItem(trimmed)) {
      interface NumberedEntry {
        num: number;
        headline: string;
        subItems: string[];
        proseLines: string[];
      }

      const entries: NumberedEntry[] = [];
      let hasProseBody = false;

      while (i < lines.length && isNumberedListItem(lines[i].trim())) {
        const currentLine = lines[i].trim();
        const numMatch = currentLine.match(/^(\d+)[.)]\s*(.*)$/);
        const num = numMatch ? Number.parseInt(numMatch[1], 10) : entries.length + 1;
        const headline = numMatch ? numMatch[2] : currentLine.replace(/^\d+[.)]\s*/, '');
        const subItems: string[] = [];
        const proseLines: string[] = [];
        i++;

        while (i < lines.length) {
          const nextTrimmed = lines[i].trim();
          if (!nextTrimmed) break;
          if (isSubItem(nextTrimmed)) {
            subItems.push(nextTrimmed.replace(/^\s*--\s*/, ''));
            i++;
          } else if (isPlainProseLine(nextTrimmed, i, lines)) {
            proseLines.push(nextTrimmed);
            hasProseBody = true;
            i++;
          } else {
            break;
          }
        }

        entries.push({ num, headline, subItems, proseLines });

        // Look ahead past blank lines so blank-line-separated Option B stories stay in one <ol>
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
          const headlineHtml = `<div class="wire-story-headline">${renderListItem(entry.headline, showMoreInfo)}</div>`;
          const proseHtml =
            entry.proseLines.length > 0
              ? `<p class="wire-story-body">${entry.proseLines.map(renderInline).join('<br />')}</p>`
              : '';
          const subHtml =
            entry.subItems.length > 0
              ? `<ul class="nested">${entry.subItems.map((s) => `<li>${renderInline(s)}</li>`).join('')}</ul>`
              : '';
          return `<li class="wire-story">${headlineHtml}${proseHtml}${subHtml}</li>`;
        });
        blocks.push(`<ol class="wire-stories"${startAttr}>${listItems.join('')}</ol>`);
      } else {
        const items: string[] = [];
        for (const entry of entries) {
          items.push(`<li>${renderListItem(entry.headline, showMoreInfo)}</li>`);
          for (const sub of entry.subItems) {
            items.push(`<li class="sub-item">${renderInline(sub)}</li>`);
          }
        }
        blocks.push(`<ul>${nestSubItems(items)}</ul>`);
      }
      continue;
    }

    // Sub-items on their own (-- lines outside a numbered list)
    if (isSubItem(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && isSubItem(lines[i].trim())) {
        const subText = lines[i].trim().replace(/^\s*--\s*/, '');
        items.push(`<li>${renderInline(subText)}</li>`);
        i++;
      }
      blocks.push(`<ul class="nested">${items.join('')}</ul>`);
      continue;
    }

    // Bullet list (supports "- <Label>: <body text>" as well as legacy bullets)
    if (isBulletListItem(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && (isBulletListItem(lines[i].trim()) || isSubItem(lines[i].trim()))) {
        const currentLine = lines[i].trim();
        if (isSubItem(currentLine)) {
          const subText = currentLine.replace(/^\s*--\s*/, '');
          items.push(`<li class="sub-item">${renderInline(subText)}</li>`);
        } else {
          const itemText = currentLine.replace(/^\s*[-•–]\s*/, '');
          items.push(renderBulletListItem(itemText, showMoreInfo));
        }
        i++;
      }
      blocks.push(`<ul>${nestSubItems(items)}</ul>`);
      continue;
    }

    // Blockquote
    if (trimmed.startsWith('>')) {
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith('>')) {
        quoteLines.push(lines[i].trim().replace(/^>\s*/, ''));
        i++;
      }
      blocks.push(`<blockquote><p>${renderInline(quoteLines.join(' '))}</p></blockquote>`);
      continue;
    }

    // Regular paragraph — collect consecutive non-empty, non-special lines
    const paraLines: string[] = [];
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
      blocks.push(`<p>${paraLines.map(renderInline).join('<br />')}</p>`);
    }
  }

  return blocks.join('');
}

// ── Editor wire formatting ──────────────────────────────────

interface WireSource {
  num: number;
  url: string;
  title?: string;
}

function getDomain(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}

/** Short "domain/path" display for sources that have no title. */
function getDisplayUrl(url: string): string {
  try {
    const parsed = new URL(url);
    const display = parsed.hostname.replace(/^www\./, '') + (parsed.pathname === '/' ? '' : parsed.pathname);
    return display.length > 64 ? `${display.slice(0, 61)}…` : display;
  } catch {
    return url;
  }
}

/** Parse the lines of an editor wire's trailing sources section. */
function parseWireSources(sourceLines: string[]): WireSource[] {
  const sources: WireSource[] = [];
  let nextNum = 1;

  for (const rawLine of sourceLines) {
    const line = rawLine.trim();
    if (!line) continue;

    // "[n] url — title" or "[n] url"
    const numbered = line.match(/^\[(\d+)\]\s*(https?:\/\/\S+?)(?:\s+[—–-]\s*(.+))?$/);
    if (numbered) {
      const num = parseInt(numbered[1], 10);
      sources.push({ num, url: numbered[2], title: numbered[3]?.trim() });
      nextNum = num + 1;
      continue;
    }

    // Bare "url — title" or "url"
    const bare = line.match(/^(https?:\/\/\S+?)(?:\s+[—–-]\s*(.+))?$/);
    if (bare) {
      sources.push({ num: nextNum++, url: bare[1], title: bare[2]?.trim() });
      continue;
    }

    // Anything else is continuation text for the previous source.
    const last = sources[sources.length - 1];
    if (last) last.title = last.title ? `${last.title} ${line}` : line;
  }

  return sources;
}

function renderWireSources(sources: WireSource[]): string {
  const items = sources.map(({ num, url, title }) => {
    const label = title || getDisplayUrl(url);
    const domainHtml = title ? `<span class="wire-source-domain">${escapeHtml(getDomain(url))}</span>` : '';
    return `<li><span class="wire-source-num">${num}</span><a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(label)}</a>${domainHtml}</li>`;
  });

  return `<div class="wire-sources"><div class="wire-sources-label">Sources</div><ol class="wire-sources-list">${items.join('')}</ol></div>`;
}

/** Find the index of the headline line: the first text line after the metadata headers. */
function findEditorWireHeadlineIndex(bodyLines: string[]): number {
  let i = 0;
  const skipBlank = () => { while (i < bodyLines.length && !bodyLines[i].trim()) i++; };

  skipBlank();
  // "EDITOR WIRE | …" metadata line
  if (i < bodyLines.length && /^editor\s*wire\b/i.test(bodyLines[i].trim())) {
    i++;
    skipBlank();
  }
  // "BITCOIN $… | GOLD $…" markets line
  if (i < bodyLines.length && /^bitcoin\s*\$/i.test(bodyLines[i].trim())) {
    i++;
    skipBlank();
  }

  return i < bodyLines.length ? i : -1;
}

/** Render an editor wire: bold headline after the headers, clean sources list at the end. */
function renderEditorWireContent(content: string, showMoreInfo: boolean, titleClassName?: string): string {
  const lines = content.split('\n');

  // Split off the trailing "Sources" / "## Sources" section.
  const sourcesHeaderIndex = lines.findIndex((line) => /^\s*(?:#{1,6}\s*)?sources:?\s*$/i.test(line));
  const bodyLines = sourcesHeaderIndex === -1 ? lines : lines.slice(0, sourcesHeaderIndex);
  const sourceLines = sourcesHeaderIndex === -1 ? [] : lines.slice(sourcesHeaderIndex + 1);

  const headlineIndex = findEditorWireHeadlineIndex(bodyLines);

  const blocks: string[] = [];

  if (headlineIndex === -1) {
    blocks.push(renderContent(bodyLines.join('\n'), showMoreInfo, titleClassName));
  } else {
    // Header lines (EDITOR WIRE metadata + markets) keep their heading style.
    const titleClasses = titleClassName ? ` class="${escapeHtml(titleClassName)}"` : '';
    for (const headerLine of bodyLines.slice(0, headlineIndex)) {
      if (!headerLine.trim()) continue;
      blocks.push(`<h3${titleClasses}>${renderInline(headerLine.trim())}</h3>`);
    }
    // The headline is always the first line of text — render it bold.
    blocks.push(`<p class="editor-wire-headline">${renderInline(bodyLines[headlineIndex].trim())}</p>`);
    blocks.push(renderContent(bodyLines.slice(headlineIndex + 1).join('\n'), showMoreInfo, titleClassName));
  }

  const sources = parseWireSources(sourceLines);
  if (sources.length > 0) {
    blocks.push(renderWireSources(sources));
  }

  return blocks.join('');
}

// Bounded LRU cache for parsed HTML so toggling filters, progressive scrolling,
// and returning from a post page avoid re-running regex/markdown parsing.
const RENDERED_HTML_CACHE = new Map<string, string>();
const RENDERED_HTML_CACHE_MAX = 600;

function getCachedRenderedHtml(
  cacheKey: string,
  content: string,
  showMoreInfo: boolean,
  titleClassName: string | undefined,
  editorWire: boolean,
): string {
  const existing = RENDERED_HTML_CACHE.get(cacheKey);
  if (existing !== undefined) {
    // Refresh recency
    RENDERED_HTML_CACHE.delete(cacheKey);
    RENDERED_HTML_CACHE.set(cacheKey, existing);
    return existing;
  }

  const html = editorWire
    ? renderEditorWireContent(content, showMoreInfo, titleClassName)
    : renderContent(content, showMoreInfo, titleClassName);

  RENDERED_HTML_CACHE.set(cacheKey, html);
  if (RENDERED_HTML_CACHE.size > RENDERED_HTML_CACHE_MAX) {
    const oldestKey = RENDERED_HTML_CACHE.keys().next().value;
    if (oldestKey !== undefined) RENDERED_HTML_CACHE.delete(oldestKey);
  }
  return html;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Highlight search query terms only in HTML text segments, never inside tags or entities. */
function applySearchHighlight(html: string, query: string): string {
  const terms = Array.from(
    new Set(
      query
        .trim()
        .split(/\s+/)
        .filter((term) => term.length >= 2),
    ),
  );
  if (terms.length === 0) return html;
  // Longest terms first so overlapping prefixes highlight cleanly
  terms.sort((a, b) => b.length - a.length);
  const pattern = terms.map((term) => escapeRegExp(escapeHtml(term))).join('|');
  const regex = new RegExp(`(${pattern})`, 'gi');
  return html
    .split(/(<[^>]+>)/g)
    .map((part) => (part.startsWith('<') ? part : part.replace(regex, '<mark class="search-hit">$1</mark>')))
    .join('');
}

/** Parses content of text note events with smart formatting. */
export const NoteContent = memo(function NoteContent({
  event,
  contentOverride,
  className,
  showMoreInfo = false,
  titleClassName,
  editorWire = false,
  highlightQuery,
}: NoteContentProps) {
  const effectiveContent = contentOverride ?? event.content;

  const html = useMemo(() => {
    const hasOverride = contentOverride !== undefined ? 1 : 0;
    const cacheKey = `${event.id}|${hasOverride}|${showMoreInfo ? 1 : 0}|${editorWire ? 1 : 0}|${titleClassName ?? ''}`;
    const baseHtml = getCachedRenderedHtml(cacheKey, effectiveContent, showMoreInfo, titleClassName, editorWire);
    return highlightQuery ? applySearchHighlight(baseHtml, highlightQuery) : baseHtml;
  }, [event.id, contentOverride, effectiveContent, showMoreInfo, titleClassName, editorWire, highlightQuery]);

  return (
    <div
      className={cn('note-content prose prose-sm dark:prose-invert max-w-none break-words', className)}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
});
