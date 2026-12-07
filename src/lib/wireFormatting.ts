/**
 * Shared parsing helpers for CITADEL WIRE post layouts so NoteContent (DOM)
 * and postScreenshot (2x PNG canvas) stay 100% consistent across all wire
 * types (Morning, Daily, Weekly, Forward, Main, Code, Editor, and legacy archives).
 */

export const KNOWN_SECTION_HEADINGS = new Set([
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

/**
 * Detect whether a standalone line is a wire section heading
 * (e.g. TODAY, ON DECK, THE DAY, THE WEEK, WEEK IN MARKETS, OUTLOOK,
 * CALENDAR, WATCHLIST, NEWS, SOFTWARE, legacy FORWARD, or another short
 * standalone all-caps section header).
 *
 * Returns the normalized heading text (without trailing colon) or null.
 */
export function getSectionHeadingText(
  line: string,
  lineIndex: number,
  allLines: string[],
): string | null {
  const trimmed = line.trim();
  if (!trimmed) return null;

  // Strip optional trailing colon (e.g. "NEWS:" or "SOFTWARE:")
  const normalized = trimmed.replace(/:$/, '').trim();
  if (KNOWN_SECTION_HEADINGS.has(normalized)) {
    return normalized;
  }

  // Generic standalone all-caps section heading (1–6 words, letters/spaces/&/slashes only).
  // Never match the first line of the post, pipe-delimited headers, or sentences.
  if (lineIndex === 0) return null;
  if (normalized.length < 3 || normalized.length > 36) return null;
  if (!/^[A-Z][A-Z\s&/]+$/.test(normalized)) return null;
  if (normalized.split(/\s+/).length > 6) return null;

  const prevLine = allLines[lineIndex - 1]?.trim() ?? '';
  const nextContentLine = allLines.slice(lineIndex + 1).find((l) => l.trim().length > 0);
  if (!nextContentLine) return null;

  return prevLine === '' || lineIndex <= 2 ? normalized : null;
}

/**
 * Detect if a top-of-post line is a wire title/metadata header
 * (e.g. "MORNING WIRE | YYYY-MM-DD | BLOCK <height>" or "BITCOIN $... | GOLD $...").
 * Section headings are explicitly excluded so they always render as section headers.
 */
export function isWireTitleLine(
  line: string,
  lineIndex: number,
  allLines: string[],
): boolean {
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

export interface LabeledBullet {
  label: string;
  body: string;
}

/**
 * Parse a bullet line body (after stripping the leading "- " / "• " / "– ")
 * into `<Label>: <body text>`.
 *
 * Allows hyphens, em-dashes, versions, parentheses, and timestamps like "13:30"
 * inside the label by only splitting on a colon followed by whitespace (`:\s+`).
 */
export function parseLabeledBullet(text: string): LabeledBullet | null {
  const match = text.match(/^(\*{0,2})((?:[^:\n]|:(?!\s)){1,80}?)(\*{0,2}):\s+(.+)$/s);
  if (!match) return null;

  const label = match[2].trim();
  const body = match[4].trim();
  if (!label || !body) return null;

  // Avoid mis-parsing bullets that start with a URL or Nostr URI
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

export interface WireMarketTick {
  label: string;
  value: string;
}

export interface WireMetaHeader {
  blockHeight: string | null;
  utcLabel: string | null;
  marketTicks: WireMarketTick[];
  /** Post body with leading wire metadata / market snapshot header lines removed. */
  bodyContent: string;
  hasExtractedHeader: boolean;
}

const WIRE_META_LINE_RE =
  /^(?:(?:morning|daily|weekly|forward|editor|code|live)\s*wire\b|\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2}\s*utc\b)/i;

const MARKET_LABEL_SHORT: Record<string, string> = {
  BITCOIN: 'BTC',
  'S&P 500': 'SPX',
  'US 10Y': '10Y',
  GOLD: 'GOLD',
  OIL: 'OIL',
};

function parseMarketSnapshotLine(line: string): WireMarketTick[] {
  return line
    .split('|')
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => {
      const match = part.match(/^([A-Z0-9&.\s]+?)\s+([$\d.,%+-]+)$/);
      if (!match) return { label: '', value: part };
      const rawLabel = match[1].trim().toUpperCase();
      return {
        label: MARKET_LABEL_SHORT[rawLabel] ?? rawLabel,
        value: match[2].trim(),
      };
    });
}

/**
 * Extract leading wire metadata (`EDITOR WIRE | 2026-12-03 | BLOCK 978657`) and
 * market snapshot (`BITCOIN $51,520 | GOLD $3,756 | ...`) lines for rich dispatch
 * headers on PostPage without duplicating them inside the body.
 */
export function extractWireMetaHeader(content: string): WireMetaHeader {
  const lines = content.split('\n');
  let cursor = 0;

  while (cursor < lines.length && !lines[cursor].trim()) cursor++;

  let blockHeight: string | null = null;
  let utcLabel: string | null = null;
  let marketTicks: WireMarketTick[] = [];
  let extractedAny = false;

  if (cursor < lines.length) {
    const first = lines[cursor].trim();
    if (WIRE_META_LINE_RE.test(first)) {
      extractedAny = true;
      const blockMatch = first.match(/\bBLOCK\s+([\d,]+)\b/i);
      if (blockMatch) {
        const numeric = Number.parseInt(blockMatch[1].replace(/,/g, ''), 10);
        blockHeight = Number.isFinite(numeric) ? numeric.toLocaleString('en-US') : blockMatch[1];
      }
      const utcMatch = first.match(/\b(\d{4}-\d{2}-\d{2}(?:\s+\d{2}:\d{2}\s*UTC)?)\b/i);
      if (utcMatch) utcLabel = utcMatch[1];
      cursor++;
      while (cursor < lines.length && !lines[cursor].trim()) cursor++;
    }
  }

  if (cursor < lines.length) {
    const next = lines[cursor].trim();
    if (/^bitcoin\s*\$/i.test(next)) {
      extractedAny = true;
      marketTicks = parseMarketSnapshotLine(next);
      cursor++;
      while (cursor < lines.length && !lines[cursor].trim()) cursor++;
    }
  }

  const remaining = lines.slice(cursor).join('\n').trim();

  return {
    blockHeight,
    utcLabel,
    marketTicks,
    bodyContent: extractedAny && remaining ? remaining : content,
    hasExtractedHeader: extractedAny && Boolean(remaining),
  };
}

/** Estimate reading time in minutes (minimum 1 min). */
export function estimateReadMinutes(content: string): number {
  const words = content
    .replace(/https?:\/\/\S+/g, '')
    .trim()
    .split(/\s+/)
    .filter(Boolean).length;
  return Math.max(1, Math.round(words / 220));
}

/** Extract a concise human-readable preview title for Previous/Next wire navigation. */
export function getWirePreviewHeadline(content: string): string {
  const { bodyContent } = extractWireMetaHeader(content);
  const lines = bodyContent.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const trimmed = lines[i].trim();
    if (!trimmed) continue;
    if (getSectionHeadingText(trimmed, i, lines)) continue;
    const cleaned = trimmed
      .replace(/^\d+[.)]\s*/, '')
      .replace(/^[-•–]\s*/, '')
      .replace(/\*\*(.+?)\*\*/g, '$1')
      .trim();
    if (!cleaned) continue;
    if (cleaned.length <= 84) return cleaned;
    const sliced = cleaned.slice(0, 81).replace(/\s+\S*$/, '').trim();
    return `${sliced || cleaned.slice(0, 81).trim()}…`;
  }
  return 'CITADEL WIRE';
}

/**
 * Extract top-level scannable headlines for compact Terminal/Tape density view.
 * Returns all top-level story headlines in multi-story wires (Main, Morning, Daily,
 * Weekly, Forward), or the lead headline for single-story wires (Editor, Code).
 */
export function extractWireHeadlines(content: string, isSingleHeadline = false): string[] {
  const { bodyContent } = extractWireMetaHeader(content);
  const lines = bodyContent.split('\n');

  const cleanLine = (raw: string) =>
    raw
      .replace(/^\d+[.)]\s*/, '')
      .replace(/^[-•–]\s+/, '')
      .replace(/\*\*(.+?)\*\*/g, '$1')
      .replace(/\s+/g, ' ')
      .trim();

  if (isSingleHeadline) {
    for (let i = 0; i < lines.length; i++) {
      const trimmed = lines[i].trim();
      if (!trimmed) continue;
      if (getSectionHeadingText(trimmed, i, lines)) continue;
      if (/^https?:\/\/\S+$/i.test(trimmed)) continue;
      const cleaned = cleanLine(trimmed);
      if (cleaned) return [cleaned];
    }
    return [getWirePreviewHeadline(content)];
  }

  const headlines: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    const trimmed = lines[i].trim();
    if (!trimmed) continue;
    // Skip nested sub-bullets (`-- ...`) and standalone section headings
    if (/^--\s*/.test(trimmed)) continue;
    if (getSectionHeadingText(trimmed, i, lines)) continue;
    if (/^sources:?$/i.test(trimmed)) break;
    if (/^https?:\/\/\S+$/i.test(trimmed)) continue;

    // Top-level bullet or numbered item
    if (/^(?:[-•–]\s+|\d+[.)]\s+)/.test(trimmed)) {
      const stripped = cleanLine(trimmed);
      if (!stripped || /^https?:\/\/\S+$/i.test(stripped)) continue;
      const labeled = parseLabeledBullet(stripped);
      if (labeled) {
        const snippet =
          labeled.body.length > 96
            ? `${labeled.body.slice(0, 93).replace(/\s+\S*$/, '').trim()}…`
            : labeled.body;
        headlines.push(`${labeled.label}: ${snippet}`);
      } else {
        headlines.push(stripped);
      }
      if (headlines.length >= 5) break;
    }
  }

  if (headlines.length > 0) return headlines;
  return [getWirePreviewHeadline(content)];
}
