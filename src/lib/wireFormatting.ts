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
