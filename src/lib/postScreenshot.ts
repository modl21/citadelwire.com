import type { NostrEvent } from '@nostrify/nostrify';
import type { PostType } from '@/hooks/useCitadelFeed';
import { getPostUtcSlug } from '@/lib/nostrPost';
import {
  extractWireMetaHeader,
  getSectionHeadingText,
  isDonationPost,
  isWireTitleLine,
  parseLabeledBullet,
  type WireMarketTick,
} from '@/lib/wireFormatting';

interface StyledRun {
  text: string;
  font: string;
  color: string;
}

interface DrawOp {
  type: 'line' | 'rule' | 'pill' | 'rect' | 'bullet' | 'subdash' | 'accent';
  x: number;
  y: number;
  runs?: StyledRun[];
  x2?: number;
  color?: string;
  text?: string;
  font?: string;
  bg?: string;
  border?: string;
  height?: number;
  radius?: number;
  lineWidth?: number;
}

interface Palette {
  outerBg: string;
  cardBg: string;
  stripBg: string;
  stripBorder: string;
  text: string;
  bodyText: string;
  subText: string;
  mutedText: string;
  subtleText: string;
  linkText: string;
  ruleColor: string;
  softRuleColor: string;
  accent: string;
  badgeBg: string;
  badgeBorder: string;
  badgeText: string;
}

const POST_TYPE_COLORS_DARK: Record<
  PostType,
  { accent: string; badgeBg: string; badgeBorder: string; badgeText: string }
> = {
  standard: {
    accent: '#f59e0b',
    badgeBg: 'rgba(245, 158, 11, 0.16)',
    badgeBorder: 'rgba(245, 158, 11, 0.42)',
    badgeText: '#fcd34d',
  },
  'live-wire': {
    accent: '#f87171',
    badgeBg: 'rgba(248, 113, 113, 0.16)',
    badgeBorder: 'rgba(248, 113, 113, 0.45)',
    badgeText: '#fca5a5',
  },
  'code-wire': {
    accent: '#facc15',
    badgeBg: 'rgba(250, 204, 21, 0.15)',
    badgeBorder: 'rgba(250, 204, 21, 0.42)',
    badgeText: '#fde047',
  },
  'morning-wire': {
    accent: '#fbbf24',
    badgeBg: 'rgba(251, 191, 36, 0.17)',
    badgeBorder: 'rgba(251, 191, 36, 0.45)',
    badgeText: '#fde68a',
  },
  'daily-wire': {
    accent: '#34d399',
    badgeBg: 'rgba(52, 211, 153, 0.16)',
    badgeBorder: 'rgba(52, 211, 153, 0.42)',
    badgeText: '#6ee7b7',
  },
  'weekly-wire': {
    accent: '#38bdf8',
    badgeBg: 'rgba(56, 189, 248, 0.16)',
    badgeBorder: 'rgba(56, 189, 248, 0.42)',
    badgeText: '#7dd3fc',
  },
  'forward-wire': {
    accent: '#fb923c',
    badgeBg: 'rgba(251, 146, 60, 0.16)',
    badgeBorder: 'rgba(251, 146, 60, 0.42)',
    badgeText: '#fdba74',
  },
  'editor-wire': {
    accent: '#22d3ee',
    badgeBg: 'rgba(34, 211, 238, 0.16)',
    badgeBorder: 'rgba(34, 211, 238, 0.45)',
    badgeText: '#67e8f9',
  },
};

const POST_TYPE_COLORS_LIGHT: Record<
  PostType,
  { accent: string; badgeBg: string; badgeBorder: string; badgeText: string }
> = {
  standard: {
    accent: '#b45309',
    badgeBg: 'rgba(180, 83, 9, 0.10)',
    badgeBorder: 'rgba(180, 83, 9, 0.28)',
    badgeText: '#92400e',
  },
  'live-wire': {
    accent: '#b91c1c',
    badgeBg: 'rgba(185, 28, 28, 0.10)',
    badgeBorder: 'rgba(185, 28, 28, 0.28)',
    badgeText: '#991b1b',
  },
  'code-wire': {
    accent: '#a16207',
    badgeBg: 'rgba(161, 98, 7, 0.10)',
    badgeBorder: 'rgba(161, 98, 7, 0.28)',
    badgeText: '#854d0e',
  },
  'morning-wire': {
    accent: '#b45309',
    badgeBg: 'rgba(180, 83, 9, 0.11)',
    badgeBorder: 'rgba(180, 83, 9, 0.28)',
    badgeText: '#92400e',
  },
  'daily-wire': {
    accent: '#047857',
    badgeBg: 'rgba(4, 120, 87, 0.10)',
    badgeBorder: 'rgba(4, 120, 87, 0.28)',
    badgeText: '#065f46',
  },
  'weekly-wire': {
    accent: '#0369a1',
    badgeBg: 'rgba(3, 105, 161, 0.10)',
    badgeBorder: 'rgba(3, 105, 161, 0.28)',
    badgeText: '#075985',
  },
  'forward-wire': {
    accent: '#c2410c',
    badgeBg: 'rgba(194, 65, 12, 0.10)',
    badgeBorder: 'rgba(194, 65, 12, 0.28)',
    badgeText: '#9a3412',
  },
  'editor-wire': {
    accent: '#0e7490',
    badgeBg: 'rgba(14, 116, 144, 0.10)',
    badgeBorder: 'rgba(14, 116, 144, 0.28)',
    badgeText: '#155e75',
  },
};

function getPalette(postType: PostType, isLight: boolean): Palette {
  const accentSet = isLight ? POST_TYPE_COLORS_LIGHT[postType] : POST_TYPE_COLORS_DARK[postType];
  if (isLight) {
    return {
      outerBg: '#ffffff',
      cardBg: '#ffffff',
      stripBg: '#f5f3ee',
      stripBorder: '#e3ded4',
      text: '#0f131a',
      bodyText: '#1c2330',
      subText: '#3e4756',
      mutedText: '#525c6e',
      subtleText: '#6b7280',
      linkText: '#1d4ed8',
      ruleColor: '#e2ded5',
      softRuleColor: '#eeebe4',
      ...accentSet,
    };
  }
  return {
    outerBg: '#0b0e14',
    cardBg: '#0b0e14',
    stripBg: '#121826',
    stripBorder: '#232e42',
    text: '#ffffff',
    bodyText: '#ebf0f8',
    subText: '#c5cfe0',
    mutedText: '#9aa7bc',
    subtleText: '#7c89a0',
    linkText: '#7cbcff',
    ruleColor: '#242e42',
    softRuleColor: '#192132',
    ...accentSet,
  };
}

const FONT_FAMILY =
  '"Inter Variable", Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
const MONO_FAMILY =
  '"SFMono-Regular", ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace';

const MONTHS_SHORT = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];

function fontSpec(weight: number, sizePx: number, italic = false, mono = false): string {
  return `${italic ? 'italic ' : ''}${weight} ${sizePx}px ${mono ? MONO_FAMILY : FONT_FAMILY}`;
}

function formatUtcMeta(unixSeconds: number): string {
  const d = new Date(unixSeconds * 1000);
  const mon = MONTHS_SHORT[d.getUTCMonth()];
  const day = d.getUTCDate();
  const yr = d.getUTCFullYear();
  const hh = String(d.getUTCHours()).padStart(2, '0');
  const mm = String(d.getUTCMinutes()).padStart(2, '0');
  return `${mon} ${day}, ${yr} · ${hh}:${mm} UTC`;
}

function getDomain(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}

function getDisplayUrl(url: string): string {
  try {
    const parsed = new URL(url);
    const display =
      parsed.hostname.replace(/^www\./, '') + (parsed.pathname === '/' ? '' : parsed.pathname);
    return display.length > 48 ? `${display.slice(0, 45)}…` : display;
  } catch {
    return url;
  }
}

function normalizeNostrMentions(text: string): string {
  return text.replace(
    /nostr:(npub1|note1|nprofile1|nevent1)([023456789acdefghjklmnpqrstuvwxyz]+)/g,
    (_m, prefix, data) => `@${prefix}${data.slice(0, 10)}…`,
  );
}

/**
 * Parse inline markdown (**bold**, *italic*, `code`) and bare URLs into styled
 * Canvas runs so emphasis is preserved and unclickable URLs stay compact.
 */
function parseInlineRuns(
  rawText: string,
  opts: {
    sizePx: number;
    baseWeight: number;
    baseColor: string;
    boldColor: string;
    linkColor: string;
    italic?: boolean;
  },
): StyledRun[] {
  const text = normalizeNostrMentions(rawText);
  const runs: StyledRun[] = [];
  const boldWeight = Math.min(800, Math.max(700, opts.baseWeight + 200));

  // Match **bold**, *italic*, `code`, or https:// URLs in one pass
  const tokenRe =
    /(\*\*([^*\n]+?)\*\*)|((?<!\*)\*([^*\n]+?)\*(?!\*))|(`([^`\n]+?)`)|(https?:\/\/[^\s<>()]+[^\s<>().,;:!?'"])/g;

  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = tokenRe.exec(text)) !== null) {
    if (match.index > lastIndex) {
      runs.push({
        text: text.slice(lastIndex, match.index),
        font: fontSpec(opts.baseWeight, opts.sizePx, Boolean(opts.italic)),
        color: opts.baseColor,
      });
    }

    if (match[2]) {
      // **bold**
      runs.push({
        text: match[2],
        font: fontSpec(boldWeight, opts.sizePx, Boolean(opts.italic)),
        color: opts.boldColor,
      });
    } else if (match[4]) {
      // *italic*
      runs.push({
        text: match[4],
        font: fontSpec(opts.baseWeight, opts.sizePx, true),
        color: opts.baseColor,
      });
    } else if (match[6]) {
      // `code`
      runs.push({
        text: match[6],
        font: fontSpec(600, Math.max(12, opts.sizePx - 1.5), false, true),
        color: opts.boldColor,
      });
    } else if (match[7]) {
      // Shorten bare URLs to compact readable domain labels (links aren't clickable in a PNG)
      runs.push({
        text: getDomain(match[7]),
        font: fontSpec(500, opts.sizePx, Boolean(opts.italic)),
        color: opts.linkColor,
      });
    }

    lastIndex = match.index + match[0].length;
  }

  if (lastIndex < text.length) {
    runs.push({
      text: text.slice(lastIndex),
      font: fontSpec(opts.baseWeight, opts.sizePx, Boolean(opts.italic)),
      color: opts.baseColor,
    });
  }

  return runs.length > 0
    ? runs
    : [{ text, font: fontSpec(opts.baseWeight, opts.sizePx, Boolean(opts.italic)), color: opts.baseColor }];
}

function isNumberedListItem(line: string): boolean {
  return /^\s*\d+[.)]\s/.test(line);
}

function isBulletListItem(line: string): boolean {
  return /^\s*[-•–]\s/.test(line);
}

function isSubItem(line: string): boolean {
  return /^\s*--\s/.test(line);
}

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

/** Word-wrap styled runs onto lines that fit within maxWidth. */
function wrapRuns(
  ctx: CanvasRenderingContext2D,
  runs: StyledRun[],
  maxWidth: number,
): StyledRun[][] {
  const tokens: StyledRun[] = [];
  for (const run of runs) {
    const parts = run.text.split(/(\s+)/);
    for (const part of parts) {
      if (!part) continue;
      tokens.push({ text: part, font: run.font, color: run.color });
    }
  }

  const lines: StyledRun[][] = [];
  let currentLine: StyledRun[] = [];
  let currentWidth = 0;

  const pushLine = () => {
    if (currentLine.length === 0) return;
    const last = currentLine[currentLine.length - 1];
    if (last && /^\s+$/.test(last.text)) currentLine.pop();
    if (currentLine.length > 0) lines.push(currentLine);
    currentLine = [];
    currentWidth = 0;
  };

  for (const token of tokens) {
    const isSpace = /^\s+$/.test(token.text);
    if (isSpace && currentLine.length === 0) continue;

    ctx.font = token.font;
    const tokenWidth = ctx.measureText(token.text).width;

    if (!isSpace && currentWidth + tokenWidth > maxWidth && currentLine.length > 0) {
      pushLine();
    }

    if (!isSpace && tokenWidth > maxWidth) {
      let chunk = '';
      for (const ch of token.text) {
        const nextChunk = chunk + ch;
        if (ctx.measureText(nextChunk).width > maxWidth && chunk.length > 0) {
          currentLine.push({ text: chunk, font: token.font, color: token.color });
          pushLine();
          chunk = ch;
        } else {
          chunk = nextChunk;
        }
      }
      if (chunk) {
        currentLine.push({ text: chunk, font: token.font, color: token.color });
        currentWidth = ctx.measureText(chunk).width;
      }
      continue;
    }

    currentLine.push(token);
    currentWidth += tokenWidth;
  }

  pushLine();
  return lines;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

/**
 * Render a mobile-friendly, high-DPI PNG share card of a wire post with
 * structured metadata header, market snapshot strip, inline markdown emphasis,
 * and generous story hierarchy.
 */
export async function renderPostScreenshotPng(
  event: NostrEvent,
  postType: PostType,
): Promise<Blob> {
  if (typeof document !== 'undefined' && document.fonts && document.fonts.status !== 'loaded') {
    await document.fonts.ready.catch(() => {});
  }

  const isLight =
    typeof document !== 'undefined' && document.documentElement.classList.contains('light');
  const isDonation = postType === 'standard' && isDonationPost(event);
  const palette = getPalette(postType, isLight);
  const isEditorWire = postType === 'editor-wire';
  const metaHeader = extractWireMetaHeader(event.content);

  // 680px card width with 44px horizontal padding -> 592px measure (~58–66 chars/line at 18px)
  const WIDTH = 680;
  const INNER_PAD_X = 44;
  const CONTENT_X = INNER_PAD_X;
  const CONTENT_W = WIDTH - INNER_PAD_X * 2;

  const measureCanvas = document.createElement('canvas');
  const mctx = measureCanvas.getContext('2d');
  if (!mctx) throw new Error('Canvas 2D context unavailable');

  const ops: DrawOp[] = [];
  let y = 40;

  // ── Top header row: Edition Pill + Brand Watermark ──
  const typeLabel = isDonation
    ? 'SUPPORT'
    : postType === 'standard'
      ? 'MAIN WIRE'
      : postType.replace('-', ' ').toUpperCase();

  const badgeFont = fontSpec(800, 12);
  mctx.font = badgeFont;
  const badgeTextW = mctx.measureText(typeLabel).width;
  const badgePadX = 12;
  const badgeH = 26;
  const badgeW = badgeTextW + badgePadX * 2;

  ops.push({
    type: 'pill',
    x: CONTENT_X,
    y: y - 18,
    x2: badgeW,
    height: badgeH,
    bg: palette.badgeBg,
    border: palette.badgeBorder,
    color: palette.badgeText,
    text: typeLabel,
    font: badgeFont,
  });

  const topWatermark = 'citadelwire.com';
  const watermarkFont = fontSpec(800, 14);
  mctx.font = watermarkFont;
  const topWatermarkW = mctx.measureText(topWatermark).width;
  ops.push({
    type: 'line',
    x: CONTENT_X + CONTENT_W - topWatermarkW,
    y,
    runs: [{ text: topWatermark, font: watermarkFont, color: palette.accent }],
  });

  // ── Metadata row: UTC timestamp + optional Bitcoin Block Height ──
  y += 28;
  const timeText = formatUtcMeta(event.created_at);
  const metaRuns: StyledRun[] = [
    { text: timeText, font: fontSpec(600, 12.5), color: palette.mutedText },
  ];
  if (metaHeader.blockHeight) {
    metaRuns.push(
      { text: '   ·   ', font: fontSpec(600, 12.5), color: palette.subtleText },
      { text: `BLOCK ${metaHeader.blockHeight}`, font: fontSpec(700, 12, false, true), color: palette.mutedText },
    );
  }
  ops.push({
    type: 'line',
    x: CONTENT_X,
    y,
    runs: metaRuns,
  });

  // ── Market Snapshot Strip (when present in wire header) ──
  if (metaHeader.marketTicks.length > 0) {
    y += 14;
    const stripPadX = 14;
    const stripPadY = 10;
    const rowHeight = 22;
    const itemGap = 18;
    const labelFont = fontSpec(700, 11);
    const valFont = fontSpec(700, 13);

    // Measure & wrap ticks into 1 or 2 clean rows inside the rounded strip
    const rows: { tick: WireMarketTick; labelW: number; valW: number; totalW: number }[][] = [[]];
    let curRowW = 0;
    const maxRowW = CONTENT_W - stripPadX * 2;

    for (const tick of metaHeader.marketTicks) {
      mctx.font = labelFont;
      const labelW = tick.label ? mctx.measureText(tick.label).width : 0;
      mctx.font = valFont;
      const valW = mctx.measureText(tick.value).width;
      const gapInside = tick.label ? 6 : 0;
      const totalW = labelW + gapInside + valW;

      const currentRow = rows[rows.length - 1];
      const needed = currentRow.length > 0 ? itemGap + totalW : totalW;
      if (currentRow.length > 0 && curRowW + needed > maxRowW) {
        rows.push([{ tick, labelW, valW, totalW }]);
        curRowW = totalW;
      } else {
        currentRow.push({ tick, labelW, valW, totalW });
        curRowW += needed;
      }
    }

    const stripH = stripPadY * 2 + rows.length * rowHeight;
    ops.push({
      type: 'rect',
      x: CONTENT_X,
      y,
      x2: CONTENT_W,
      height: stripH,
      radius: 10,
      bg: palette.stripBg,
      border: palette.stripBorder,
    });

    rows.forEach((row, rowIdx) => {
      let curX = CONTENT_X + stripPadX;
      const baselineY = y + stripPadY + rowIdx * rowHeight + 15;
      for (const item of row) {
        const runs: StyledRun[] = [];
        if (item.tick.label) {
          runs.push({ text: `${item.tick.label} `, font: labelFont, color: palette.subtleText });
        }
        runs.push({ text: item.tick.value, font: valFont, color: palette.text });
        ops.push({ type: 'line', x: curX, y: baselineY, runs });
        curX += item.totalW + itemGap;
      }
    });

    y += stripH + 26;
  } else {
    y += 18;
    ops.push({
      type: 'rule',
      x: CONTENT_X,
      y,
      x2: CONTENT_X + CONTENT_W,
      color: palette.ruleColor,
    });
    y += 30;
  }

  // Helper to append wrapped styled runs
  const addWrapped = (
    runs: StyledRun[],
    xOffset: number,
    lineHeight: number,
    gapAfter: number,
    prefixOp?: (firstLineY: number) => void,
  ) => {
    const wrapped = wrapRuns(mctx, runs, CONTENT_W - xOffset);
    wrapped.forEach((lineRuns, idx) => {
      if (idx === 0 && prefixOp) prefixOp(y);
      ops.push({ type: 'line', x: CONTENT_X + xOffset, y, runs: lineRuns });
      y += lineHeight;
    });
    if (wrapped.length > 0) y += gapAfter;
  };

  // Helper to lay out body lines with crisp hierarchy & generous breathing room
  const layoutStandardLines = (lines: string[], forceFirstLineAsHeadline = false) => {
    let i = 0;
    let handledFirstTextLine = false;

    while (i < lines.length) {
      const trimmed = lines[i].trim();
      if (!trimmed) {
        i++;
        continue;
      }

      // Skip standalone trailing URLs if they are just a bare link (e.g. citadelwire.com/donate is already in footer)
      if (/^https?:\/\/(?:www\.)?citadelwire\.com\/?$/i.test(trimmed)) {
        i++;
        continue;
      }

      if (forceFirstLineAsHeadline && !handledFirstTextLine) {
        handledFirstTextLine = true;
        const headlineRuns = parseInlineRuns(trimmed, {
          sizePx: 24,
          baseWeight: 800,
          baseColor: palette.text,
          boldColor: palette.text,
          linkColor: palette.linkText,
        });
        addWrapped(headlineRuns, 0, 33, 16);
        i++;
        continue;
      }

      // Standalone all-caps section heading (TODAY, ON DECK, THE DAY, THE WEEK, etc.)
      const sectionHeading = getSectionHeadingText(trimmed, i, lines);
      if (sectionHeading) {
        y += 10;
        const headingFont = fontSpec(800, 12.5);
        const headingColor = postType === 'standard' ? palette.mutedText : palette.accent;
        mctx.font = headingFont;
        const headingWidth = mctx.measureText(sectionHeading).width;
        ops.push({
          type: 'line',
          x: CONTENT_X,
          y,
          runs: [{ text: sectionHeading, font: headingFont, color: headingColor }],
        });
        const ruleStartX = CONTENT_X + headingWidth + 14;
        if (ruleStartX < CONTENT_X + CONTENT_W - 20) {
          ops.push({
            type: 'rule',
            x: ruleStartX,
            y: y - 4,
            x2: CONTENT_X + CONTENT_W,
            color: palette.ruleColor,
          });
        }
        y += 26;
        i++;
        continue;
      }

      // Any remaining fallback title line when extractWireMetaHeader didn't consume it
      if (!forceFirstLineAsHeadline && !metaHeader.hasExtractedHeader && isWireTitleLine(trimmed, i, lines)) {
        const titleColor = postType === 'standard' ? palette.text : palette.accent;
        const runs = parseInlineRuns(trimmed, {
          sizePx: 17,
          baseWeight: 800,
          baseColor: titleColor,
          boldColor: titleColor,
          linkColor: palette.linkText,
        });
        addWrapped(runs, 0, 25, 12);
        i++;
        continue;
      }

      // Numbered or bullet list block
      if (isNumberedListItem(trimmed) || isBulletListItem(trimmed)) {
        let storyIndexInBlock = 0;

        while (
          i < lines.length &&
          (isNumberedListItem(lines[i].trim()) ||
            isBulletListItem(lines[i].trim()) ||
            isSubItem(lines[i].trim()))
        ) {
          const cur = lines[i].trim();
          const nextTrimmed = i + 1 < lines.length ? lines[i + 1].trim() : '';
          const nextIsSub = isSubItem(nextTrimmed);

          if (isSubItem(cur)) {
            const subRaw = cur.replace(/^\s*--\s*/, '');
            const subRuns = parseInlineRuns(subRaw, {
              sizePx: 16.5,
              baseWeight: 400,
              baseColor: palette.subText,
              boldColor: palette.text,
              linkColor: palette.linkText,
            });
            const nextIsTopStory = isNumberedListItem(nextTrimmed) || isBulletListItem(nextTrimmed);
            addWrapped(subRuns, 36, 25, nextIsTopStory ? 12 : 7, (firstY) => {
              ops.push({
                type: 'subdash',
                x: CONTENT_X + 20,
                y: firstY,
                color: palette.subtleText,
              });
            });
          } else if (isNumberedListItem(cur)) {
            // Add subtle breathing divider between multi-story items
            if (storyIndexInBlock > 0) {
              y += 4;
              ops.push({
                type: 'rule',
                x: CONTENT_X,
                y: y - 10,
                x2: CONTENT_X + CONTENT_W,
                color: palette.softRuleColor,
              });
              y += 8;
            }
            storyIndexInBlock++;

            const numMatch = cur.match(/^(\d+)[.)]\s+(.*)$/);
            const numLabel = numMatch ? `${numMatch[1]}.` : '•';
            const rawItem = numMatch ? numMatch[2] : cur.replace(/^\d+[.)]\s*/, '');

            const labeled = parseLabeledBullet(rawItem);
            let itemRuns: StyledRun[];
            if (labeled) {
              itemRuns = [
                ...parseInlineRuns(`${labeled.label}: `, {
                  sizePx: 18.5,
                  baseWeight: 700,
                  baseColor: palette.text,
                  boldColor: palette.text,
                  linkColor: palette.linkText,
                }),
                ...parseInlineRuns(labeled.body, {
                  sizePx: 18.5,
                  baseWeight: 400,
                  baseColor: palette.bodyText,
                  boldColor: palette.text,
                  linkColor: palette.linkText,
                }),
              ];
            } else {
              itemRuns = parseInlineRuns(rawItem, {
                sizePx: 19,
                baseWeight: 700,
                baseColor: palette.text,
                boldColor: palette.text,
                linkColor: palette.linkText,
              });
            }

            const nextIsProse = i + 1 < lines.length && isPlainProseLine(nextTrimmed, i + 1, lines);

            addWrapped(itemRuns, 30, 28, nextIsSub || nextIsProse ? 5 : 12, (firstY) => {
              ops.push({
                type: 'line',
                x: CONTENT_X,
                y: firstY,
                runs: [{ text: numLabel, font: fontSpec(800, 16, false, true), color: palette.accent }],
              });
            });

            // Option B: consume immediately following plain prose lines tightly coupled & indented under the headline
            if (nextIsProse) {
              const proseLines: string[] = [];
              while (i + 1 < lines.length && isPlainProseLine(lines[i + 1].trim(), i + 1, lines)) {
                i++;
                proseLines.push(lines[i].trim());
              }
              const proseRuns = parseInlineRuns(proseLines.join(' '), {
                sizePx: 16.5,
                baseWeight: 400,
                baseColor: palette.subText,
                boldColor: palette.text,
                linkColor: palette.linkText,
              });
              addWrapped(proseRuns, 30, 25, 12);

              // Bridge blank line(s) between consecutive Option B numbered stories so dividers stay consistent
              let lookahead = i + 1;
              while (lookahead < lines.length && !lines[lookahead].trim()) {
                lookahead++;
              }
              if (lookahead < lines.length && isNumberedListItem(lines[lookahead].trim())) {
                i = lookahead - 1;
              }
            }
          } else {
            // Bullet item (- / • / –)
            if (storyIndexInBlock > 0 && nextIsSub) {
              y += 4;
              ops.push({
                type: 'rule',
                x: CONTENT_X,
                y: y - 10,
                x2: CONTENT_X + CONTENT_W,
                color: palette.softRuleColor,
              });
              y += 8;
            }
            storyIndexInBlock++;

            const rawItem = cur.replace(/^[-•–]\s*/, '');
            const labeled = parseLabeledBullet(rawItem);
            let itemRuns: StyledRun[];
            if (labeled) {
              itemRuns = [
                ...parseInlineRuns(`${labeled.label}: `, {
                  sizePx: 18,
                  baseWeight: 700,
                  baseColor: palette.text,
                  boldColor: palette.text,
                  linkColor: palette.linkText,
                }),
                ...parseInlineRuns(labeled.body, {
                  sizePx: 18,
                  baseWeight: 400,
                  baseColor: palette.bodyText,
                  boldColor: palette.text,
                  linkColor: palette.linkText,
                }),
              ];
            } else {
              itemRuns = parseInlineRuns(rawItem, {
                sizePx: 18.5,
                baseWeight: 600,
                baseColor: palette.text,
                boldColor: palette.text,
                linkColor: palette.linkText,
              });
            }

            addWrapped(itemRuns, 22, 27.5, nextIsSub ? 6 : 11, (firstY) => {
              ops.push({
                type: 'bullet',
                x: CONTENT_X + 6,
                y: firstY - 6,
                color: palette.accent,
              });
            });
          }
          i++;
        }
        y += 8;
        continue;
      }

      // Standalone sub-items
      if (isSubItem(trimmed)) {
        while (i < lines.length && isSubItem(lines[i].trim())) {
          const subRaw = lines[i].trim().replace(/^\s*--\s*/, '');
          const subRuns = parseInlineRuns(subRaw, {
            sizePx: 16.5,
            baseWeight: 400,
            baseColor: palette.subText,
            boldColor: palette.text,
            linkColor: palette.linkText,
          });
          addWrapped(subRuns, 30, 25, 8, (firstY) => {
            ops.push({
              type: 'subdash',
              x: CONTENT_X + 14,
              y: firstY,
              color: palette.subtleText,
            });
          });
          i++;
        }
        y += 8;
        continue;
      }

      // Blockquote
      if (trimmed.startsWith('>')) {
        const quoteLines: string[] = [];
        while (i < lines.length && lines[i].trim().startsWith('>')) {
          quoteLines.push(lines[i].trim().replace(/^>\s*/, ''));
          i++;
        }
        const quoteStartY = y - 16;
        const quoteRuns = parseInlineRuns(quoteLines.join(' '), {
          sizePx: 17,
          baseWeight: 400,
          baseColor: palette.subText,
          boldColor: palette.text,
          linkColor: palette.linkText,
          italic: true,
        });
        addWrapped(quoteRuns, 20, 26, 14);
        ops.push({
          type: 'accent',
          x: CONTENT_X,
          y: quoteStartY,
          height: Math.max(20, y - quoteStartY - 18),
          color: palette.accent,
        });
        continue;
      }

      // Regular paragraph
      const paraLines: string[] = [];
      while (
        i < lines.length &&
        lines[i].trim() &&
        !isNumberedListItem(lines[i].trim()) &&
        !isBulletListItem(lines[i].trim()) &&
        !isSubItem(lines[i].trim()) &&
        !lines[i].trim().startsWith('>') &&
        !getSectionHeadingText(lines[i].trim(), i, lines) &&
        (forceFirstLineAsHeadline ||
          metaHeader.hasExtractedHeader ||
          !isWireTitleLine(lines[i].trim(), i, lines))
      ) {
        paraLines.push(lines[i].trim());
        i++;
      }

      if (paraLines.length > 0) {
        const paraRuns = parseInlineRuns(paraLines.join(' '), {
          sizePx: 18,
          baseWeight: 400,
          baseColor: palette.bodyText,
          boldColor: palette.text,
          linkColor: palette.linkText,
        });
        addWrapped(paraRuns, 0, 28, 14);
      }
    }
  };

  // ── Body layout (using metadata-stripped bodyContent) ──
  const allBodyLines = metaHeader.bodyContent.split('\n');
  if (isEditorWire) {
    const sourcesIdx = allBodyLines.findIndex((line) => /^\s*(?:#{1,6}\s*)?sources:?\s*$/i.test(line));
    const bodyLines = sourcesIdx === -1 ? allBodyLines : allBodyLines.slice(0, sourcesIdx);
    const sourceLines = sourcesIdx === -1 ? [] : allBodyLines.slice(sourcesIdx + 1);

    layoutStandardLines(bodyLines, true);

    // Sources block
    const parsedSources: { num: number; label: string; domain?: string }[] = [];
    let nextNum = 1;
    for (const rawLine of sourceLines) {
      const line = rawLine.trim();
      if (!line) continue;
      const numbered = line.match(/^\[(\d+)\]\s*(https?:\/\/\S+?)(?:\s+[—–-]\s*(.+))?$/);
      if (numbered) {
        const num = parseInt(numbered[1], 10);
        const url = numbered[2];
        const title = numbered[3]?.trim();
        parsedSources.push({
          num,
          label: title || getDisplayUrl(url),
          domain: title ? getDomain(url) : undefined,
        });
        nextNum = num + 1;
        continue;
      }
      const bare = line.match(/^(https?:\/\/\S+?)(?:\s+[—–-]\s*(.+))?$/);
      if (bare) {
        const url = bare[1];
        const title = bare[2]?.trim();
        parsedSources.push({
          num: nextNum++,
          label: title || getDisplayUrl(url),
          domain: title ? getDomain(url) : undefined,
        });
      }
    }

    if (parsedSources.length > 0) {
      y += 8;
      ops.push({ type: 'rule', x: CONTENT_X, y, x2: CONTENT_X + CONTENT_W, color: palette.ruleColor });
      y += 26;
      ops.push({
        type: 'line',
        x: CONTENT_X,
        y,
        runs: [{ text: 'SOURCES', font: fontSpec(800, 11.5), color: palette.mutedText }],
      });
      y += 22;

      for (const src of parsedSources) {
        const runs: StyledRun[] = [
          { text: `${src.num}. `, font: fontSpec(700, 14, false, true), color: palette.subtleText },
          { text: src.label, font: fontSpec(500, 14), color: palette.linkText },
        ];
        if (src.domain) {
          runs.push({ text: ` · ${src.domain}`, font: fontSpec(400, 13.5), color: palette.subtleText });
        }
        addWrapped(runs, 0, 21, 6);
      }
    }
  } else {
    layoutStandardLines(allBodyLines, postType === 'code-wire');
  }

  // ── Bottom Watermark Footer ──
  y += 14;
  ops.push({
    type: 'rule',
    x: CONTENT_X,
    y,
    x2: CONTENT_X + CONTENT_W,
    color: palette.ruleColor,
  });
  y += 32;

  ops.push({
    type: 'line',
    x: CONTENT_X,
    y,
    runs: [
      { text: 'CITADEL WIRE', font: fontSpec(900, 14), color: palette.text },
      { text: '  ·  high signal news', font: fontSpec(500, 13), color: palette.mutedText },
    ],
  });

  const bottomUrl = 'citadelwire.com';
  const bottomUrlFont = fontSpec(800, 14);
  mctx.font = bottomUrlFont;
  const bottomUrlW = mctx.measureText(bottomUrl).width;
  ops.push({
    type: 'line',
    x: CONTENT_X + CONTENT_W - bottomUrlW,
    y,
    runs: [{ text: bottomUrl, font: bottomUrlFont, color: palette.accent }],
  });

  const TOTAL_HEIGHT = y + 34;

  // Render at 2x DPR for crisp Retina sharing (cap scale if an unusually long post exceeds canvas limits)
  const scale = TOTAL_HEIGHT > 7000 ? 1 : 2;
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(WIDTH * scale);
  canvas.height = Math.ceil(TOTAL_HEIGHT * scale);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable');

  ctx.scale(scale, scale);

  // Clean, solid high-contrast canvas background
  ctx.fillStyle = palette.cardBg;
  ctx.fillRect(0, 0, WIDTH, TOTAL_HEIGHT);

  // Crisp top edition accent stripe
  ctx.fillStyle = palette.accent;
  ctx.fillRect(0, 0, WIDTH, 5);

  // Execute draw ops
  for (const op of ops) {
    if (op.type === 'rule') {
      ctx.strokeStyle = op.color ?? palette.ruleColor;
      ctx.lineWidth = op.lineWidth ?? 1;
      ctx.beginPath();
      ctx.moveTo(op.x, op.y);
      ctx.lineTo(op.x2 ?? op.x, op.y);
      ctx.stroke();
    } else if (op.type === 'rect') {
      drawRoundedRect(ctx, op.x, op.y, op.x2 ?? 100, op.height ?? 36, op.radius ?? 10);
      if (op.bg) {
        ctx.fillStyle = op.bg;
        ctx.fill();
      }
      if (op.border) {
        ctx.strokeStyle = op.border;
        ctx.lineWidth = 1;
        ctx.stroke();
      }
    } else if (op.type === 'pill') {
      drawRoundedRect(ctx, op.x, op.y, op.x2 ?? 84, op.height ?? 26, 999);
      ctx.fillStyle = op.bg ?? palette.badgeBg;
      ctx.fill();
      if (op.border) {
        ctx.strokeStyle = op.border;
        ctx.lineWidth = 1;
        ctx.stroke();
      }
      ctx.font = op.font ?? fontSpec(800, 12);
      ctx.fillStyle = op.color ?? palette.badgeText;
      ctx.fillText(op.text ?? '', op.x + 12, op.y + 17.5);
    } else if (op.type === 'bullet') {
      ctx.beginPath();
      ctx.arc(op.x, op.y, 3.5, 0, Math.PI * 2);
      ctx.fillStyle = op.color ?? palette.accent;
      ctx.fill();
    } else if (op.type === 'subdash') {
      ctx.font = fontSpec(600, 16);
      ctx.fillStyle = op.color ?? palette.subtleText;
      ctx.fillText('–', op.x, op.y);
    } else if (op.type === 'accent') {
      ctx.fillStyle = op.color ?? palette.accent;
      ctx.fillRect(op.x, op.y, 3, op.height ?? 20);
    } else if (op.type === 'line' && op.runs) {
      let curX = op.x;
      for (const run of op.runs) {
        ctx.font = run.font;
        ctx.fillStyle = run.color;
        ctx.fillText(run.text, curX, op.y);
        curX += ctx.measureText(run.text).width;
      }
    }
  }

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('Failed to encode screenshot PNG'));
    }, 'image/png');
  });
}

export type ShareScreenshotResult = 'shared' | 'downloaded' | 'cancelled';

function isTouchMobileDevice(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;
  return (
    window.matchMedia('(pointer: coarse)').matches ||
    /iPhone|iPad|iPod|Android/i.test(navigator.userAgent)
  );
}

/**
 * Generate a watermarked PNG screenshot of a wire post.
 * - On mobile / tablet touch devices (iOS, iPadOS, Android), opens the native
 *   Share Sheet with only `{ files: [file] }` so iOS displays "Save Image"
 *   (directly to Photos / Camera Roll) plus one-tap sharing to social apps.
 * - On desktop (or browsers without file-sharing support), downloads the PNG directly.
 */
export async function downloadPostScreenshot(
  event: NostrEvent,
  postType: PostType,
): Promise<ShareScreenshotResult> {
  const blob = await renderPostScreenshotPng(event, postType);
  const slug = getPostUtcSlug(event);
  const filename = `citadelwire-${slug}.png`;

  if (
    isTouchMobileDevice() &&
    typeof navigator !== 'undefined' &&
    typeof navigator.share === 'function' &&
    typeof File !== 'undefined'
  ) {
    const file = new File([blob], filename, { type: 'image/png' });
    const shareData: ShareData = { files: [file] };
    const canShareFiles =
      typeof navigator.canShare === 'function' ? navigator.canShare(shareData) : false;

    if (canShareFiles) {
      try {
        // Passing only `files` (no `text`/`url`) ensures iOS shows "Save Image" to Camera Roll.
        await navigator.share(shareData);
        return 'shared';
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          return 'cancelled';
        }
        // Any other error (e.g. NotAllowedError): fall through to direct file download.
      }
    }
  }

  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.rel = 'noopener';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 10_000);

  return 'downloaded';
}
