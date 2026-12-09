import { existsSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const FONTS_DIR = resolve(__dirname, 'fonts');

const FONT_FILES = [
  resolve(FONTS_DIR, 'Inter-Regular.ttf'),
  resolve(FONTS_DIR, 'Inter-SemiBold.ttf'),
  resolve(FONTS_DIR, 'Inter-Bold.ttf'),
  resolve(FONTS_DIR, 'Inter-ExtraBold.ttf'),
].filter((filePath) => existsSync(filePath));

export const OG_WIDTH = 1200;
export const OG_HEIGHT = 630;

const POST_TYPE_PALETTE = {
  standard: { accent: '#f59e0b', badgeBg: 'rgba(245,158,11,0.16)', badgeBorder: 'rgba(245,158,11,0.42)', badgeText: '#fcd34d', label: 'MAIN WIRE' },
  'live-wire': { accent: '#f87171', badgeBg: 'rgba(248,113,113,0.16)', badgeBorder: 'rgba(248,113,113,0.45)', badgeText: '#fca5a5', label: 'LIVE WIRE' },
  'code-wire': { accent: '#facc15', badgeBg: 'rgba(250,204,21,0.15)', badgeBorder: 'rgba(250,204,21,0.42)', badgeText: '#fde047', label: 'CODE WIRE' },
  'morning-wire': { accent: '#fbbf24', badgeBg: 'rgba(251,191,36,0.17)', badgeBorder: 'rgba(251,191,36,0.45)', badgeText: '#fde68a', label: 'MORNING WIRE' },
  'daily-wire': { accent: '#34d399', badgeBg: 'rgba(52,211,153,0.16)', badgeBorder: 'rgba(52,211,153,0.42)', badgeText: '#6ee7b7', label: 'DAILY WIRE' },
  'weekly-wire': { accent: '#38bdf8', badgeBg: 'rgba(56,189,248,0.16)', badgeBorder: 'rgba(56,189,248,0.42)', badgeText: '#7dd3fc', label: 'WEEKLY WIRE' },
  'forward-wire': { accent: '#fb923c', badgeBg: 'rgba(251,146,60,0.16)', badgeBorder: 'rgba(251,146,60,0.42)', badgeText: '#fdba74', label: 'FORWARD WIRE' },
  'editor-wire': { accent: '#22d3ee', badgeBg: 'rgba(34,211,238,0.16)', badgeBorder: 'rgba(34,211,238,0.45)', badgeText: '#67e8f9', label: 'EDITOR WIRE' },
};

const MARKET_SHORT = {
  BITCOIN: 'BTC',
  'S&P 500': 'SPX',
  'US 10Y': '10Y',
  GOLD: 'GOLD',
  OIL: 'OIL',
};

const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];

function escapeXml(str) {
  return String(str)
    // Remove XML 1.0 illegal control chars and lone UTF-16 surrogates so resvg never fails to parse SVG
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, '')
    .replace(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function stripInline(text) {
  return String(text)
    .replace(/\*\*(.+?)\*\*/g, '$1')
    .replace(/(?<!\*)\*(?!\*)(.+?)(?<!\*)\*(?!\*)/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/https?:\/\/\S+/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Estimate visual character width in em-units for Inter so SVG text wrapping
 * stays crisp and never overflows the 1200px card bounds.
 */
function charWidthEm(ch) {
  if (ch === ' ') return 0.28;
  if ('ilI1|.,:;!\'`'.includes(ch)) return 0.27;
  if ('fjtfr()[]{}'.includes(ch)) return 0.36;
  if ('mwMW@%#'.includes(ch)) return 0.86;
  if (ch >= 'A' && ch <= 'Z') return 0.68;
  if (ch >= '0' && ch <= '9') return 0.58;
  return 0.54;
}

function estimateWidthPx(text, fontSizePx, boldFactor = 1) {
  let em = 0;
  for (const ch of text) em += charWidthEm(ch);
  return em * fontSizePx * boldFactor;
}

function wrapLines(text, maxWidthPx, fontSizePx, maxLines, boldFactor = 1.04) {
  const words = String(text).replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
  if (words.length === 0) return [];

  const lines = [];
  let current = '';

  for (let idx = 0; idx < words.length; idx++) {
    const word = words[idx];
    const candidate = current ? `${current} ${word}` : word;
    if (estimateWidthPx(candidate, fontSizePx, boldFactor) <= maxWidthPx) {
      current = candidate;
      continue;
    }

    if (current) {
      lines.push(current);
      if (lines.length === maxLines) {
        // Append ellipsis to last line cleanly (code-point safe for emojis)
        let last = lines[maxLines - 1];
        while (Array.from(last).length > 4 && estimateWidthPx(`${last}…`, fontSizePx, boldFactor) > maxWidthPx) {
          const trimmedWord = last.replace(/\s+\S*$/, '');
          last = trimmedWord !== last && trimmedWord.length > 0
            ? trimmedWord
            : Array.from(last).slice(0, -1).join('');
        }
        lines[maxLines - 1] = `${last.replace(/[.,;:\-–—]+$/, '')}…`;
        return lines;
      }
      current = word;
    } else {
      // Single very long word (code-point safe)
      let chars = Array.from(word);
      while (chars.length > 4 && estimateWidthPx(`${chars.join('')}…`, fontSizePx, boldFactor) > maxWidthPx) {
        chars = chars.slice(0, -1);
      }
      lines.push(`${chars.join('')}…`);
      if (lines.length === maxLines) return lines;
      current = '';
    }
  }

  if (current && lines.length < maxLines) {
    lines.push(current);
  }
  return lines;
}

function formatMetaTimestamp(unixSeconds) {
  const d = new Date(unixSeconds * 1000);
  const mon = MONTHS[d.getUTCMonth()];
  const day = d.getUTCDate();
  const yr = d.getUTCFullYear();
  const hh = String(d.getUTCHours()).padStart(2, '0');
  const mm = String(d.getUTCMinutes()).padStart(2, '0');
  return `${mon} ${day}, ${yr} · ${hh}:${mm} UTC`;
}

function extractMetaForCard(content) {
  const lines = (content || '').split('\n');
  let cursor = 0;
  while (cursor < lines.length && !lines[cursor].trim()) cursor++;

  let blockHeight = null;
  const marketTicks = [];

  if (cursor < lines.length) {
    const first = lines[cursor].trim();
    if (/^(?:(?:morning|daily|weekly|forward|editor|code|live)\s*wire\b|\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2}\s*utc\b)/i.test(first)) {
      const bm = first.match(/\bBLOCK\s+([\d,]+)\b/i);
      if (bm) {
        const num = Number.parseInt(bm[1].replace(/,/g, ''), 10);
        blockHeight = Number.isFinite(num) ? num.toLocaleString('en-US') : bm[1];
      }
      cursor++;
      while (cursor < lines.length && !lines[cursor].trim()) cursor++;
    }
  }

  if (cursor < lines.length && /^bitcoin\s*\$/i.test(lines[cursor].trim())) {
    const parts = lines[cursor].trim().split('|').map((p) => p.trim()).filter(Boolean);
    for (const part of parts) {
      const m = part.match(/^([A-Z0-9&.\s]+?)\s+([$\d.,%+-]+)$/);
      if (m) {
        const raw = m[1].trim().toUpperCase();
        marketTicks.push({ label: MARKET_SHORT[raw] ?? raw, value: m[2].trim() });
      }
    }
    cursor++;
    while (cursor < lines.length && !lines[cursor].trim()) cursor++;
  }

  const bodyLines = lines.slice(cursor);
  return { blockHeight, marketTicks: marketTicks.slice(0, 5), bodyLines };
}

const SECTION_HEADINGS = new Set([
  'TODAY', 'ON DECK', 'THE DAY', 'THE WEEK', 'WEEK IN MARKETS',
  'OUTLOOK', 'CALENDAR', 'WATCHLIST', 'NEWS', 'SOFTWARE', 'FORWARD',
]);

function isSectionHeading(line) {
  const normalized = line.trim().replace(/:$/, '').trim();
  return SECTION_HEADINGS.has(normalized);
}

function renderMarketStripSvg(marketTicks, y) {
  if (!marketTicks || marketTicks.length === 0) return '';

  const stripX = 64;
  const stripW = OG_WIDTH - 128;
  const stripH = 44;
  const itemGap = 28;

  let curX = stripX + 20;
  const items = [];
  for (const tick of marketTicks) {
    const labelW = estimateWidthPx(tick.label, 14, 1.12);
    const valW = estimateWidthPx(tick.value, 16, 1.12);
    if (curX + labelW + valW + 16 > stripX + stripW - 16) break;
    items.push(
      `<text x="${curX}" y="${y + 28}" font-family="Inter" font-size="14" font-weight="700" fill="#94a3bd" letter-spacing="0.8">${escapeXml(tick.label)}</text>` +
      `<text x="${curX + labelW + 8}" y="${y + 28}" font-family="Inter" font-size="16" font-weight="700" fill="#f3f6fc">${escapeXml(tick.value)}</text>`,
    );
    curX += labelW + 8 + valW + itemGap;
  }

  return `
    <rect x="${stripX}" y="${y}" width="${stripW}" height="${stripH}" rx="12" fill="#121826" stroke="#1f293d" stroke-width="1"/>
    ${items.join('\n    ')}
  `;
}

function renderCardShell({ palette, metaText, bodySvg, marketTicks }) {
  const badgeText = palette.label;
  const badgeW = Math.round(estimateWidthPx(badgeText, 14, 1.18) + 34);
  const marketY = 486;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${OG_WIDTH}" height="${OG_HEIGHT}" viewBox="0 0 ${OG_WIDTH} ${OG_HEIGHT}">
  <defs>
    <radialGradient id="glow" cx="8%" cy="0%" r="58%">
      <stop offset="0%" stop-color="${palette.accent}" stop-opacity="0.18"/>
      <stop offset="100%" stop-color="#0b0e14" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="topBar" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="${palette.accent}"/>
      <stop offset="100%" stop-color="${palette.accent}" stop-opacity="0.35"/>
    </linearGradient>
  </defs>

  <!-- Background -->
  <rect width="${OG_WIDTH}" height="${OG_HEIGHT}" fill="#0b0e14"/>
  <rect width="${OG_WIDTH}" height="${OG_HEIGHT}" fill="url(#glow)"/>
  <rect x="0" y="0" width="${OG_WIDTH}" height="6" fill="url(#topBar)"/>

  <!-- Top bar: Edition badge + timestamp/block | Brand wordmark -->
  <rect x="64" y="46" width="${badgeW}" height="32" rx="16" fill="${palette.accent}" fill-opacity="0.16" stroke="${palette.accent}" stroke-opacity="0.45" stroke-width="1.2"/>
  <text x="${64 + 17}" y="67" font-family="Inter" font-size="14" font-weight="800" fill="${palette.badgeText}" letter-spacing="1.1">${escapeXml(badgeText)}</text>

  <text x="${64 + badgeW + 18}" y="67" font-family="Inter" font-size="16" font-weight="600" fill="#a3b0c6">${escapeXml(metaText)}</text>

  <circle cx="944" cy="61" r="5" fill="${palette.accent}"/>
  <text x="958" y="68" font-family="Inter" font-size="20" font-weight="800" fill="#ffffff" letter-spacing="1.4">CITADEL WIRE</text>

  <line x1="64" y1="100" x2="${OG_WIDTH - 64}" y2="100" stroke="#222d42" stroke-width="1"/>

  <!-- Main content -->
  ${bodySvg}

  <!-- Market snapshot bar (if present) -->
  ${renderMarketStripSvg(marketTicks, marketY)}

  <!-- Footer -->
  <line x1="64" y1="552" x2="${OG_WIDTH - 64}" y2="552" stroke="#222d42" stroke-width="1"/>
  <text x="64" y="592" font-family="Inter" font-size="15" font-weight="600" fill="#8f9db5" letter-spacing="1.6">HIGH SIGNAL NEWS  ·  NO ADS  ·  NO PAYWALLS</text>
  <text x="${OG_WIDTH - 64}" y="593" text-anchor="end" font-family="Inter" font-size="20" font-weight="800" fill="${palette.accent}">citadelwire.com</text>
</svg>`;
}

/** Build a crisp 1200×630 SVG social preview card for any CITADEL WIRE post. */
export function buildPostOgSvg({ event, postType, summary }) {
  const palette = POST_TYPE_PALETTE[postType] ?? POST_TYPE_PALETTE.standard;
  const { blockHeight, marketTicks, bodyLines } = extractMetaForCard(event.content);
  const timeMeta = formatMetaTimestamp(event.created_at);
  const metaText = blockHeight ? `${timeMeta}  ·  BLOCK ${blockHeight}` : timeMeta;
  const contentMaxW = OG_WIDTH - 128;
  const hasMarketStrip = marketTicks.length > 0;
  const maxBodyBottomY = hasMarketStrip ? 458 : 520;

  // Extract structured candidates from bodyLines
  const sourcesIdx = postType === 'editor-wire'
    ? bodyLines.findIndex((line) => /^\s*(?:#{1,6}\s*)?sources:?\s*$/i.test(line))
    : -1;
  const usableLines = sourcesIdx === -1 ? bodyLines : bodyLines.slice(0, sourcesIdx);

  const numberedHeadlines = usableLines
    .map((l) => l.trim())
    .filter((l) => /^\d+[.)]\s/.test(l))
    .map((l) => stripInline(l.replace(/^\d+[.)]\s*/, '')))
    .filter(Boolean);

  const labeledBullets = usableLines
    .map((l) => l.trim())
    .filter((l) => /^[-•–]\s/.test(l))
    .map((l) => stripInline(l.replace(/^[-•–]\s*/, '')))
    .filter(Boolean);

  const paragraphs = usableLines
    .map((l) => l.trim())
    .filter((l) => l && !isSectionHeading(l) && !/^\d+[.)]\s/.test(l) && !/^[-•–]\s/.test(l) && !/^--\s/.test(l))
    .map(stripInline)
    .filter(Boolean);

  const bodyParts = [];

  if ((postType === 'standard' || postType === 'daily-wire') && numberedHeadlines.length >= 2) {
    // Multi-story bulletin card: big lead story + 2–3 high-contrast secondary stories
    let y = 158;
    const leadLines = wrapLines(numberedHeadlines[0], contentMaxW - 24, 38, 2, 1.08);
    bodyParts.push(`<rect x="64" y="${y - 30}" width="5" height="${leadLines.length * 48 - 8}" rx="2.5" fill="${palette.accent}"/>`);
    for (const line of leadLines) {
      bodyParts.push(`<text x="86" y="${y}" font-family="Inter" font-size="38" font-weight="800" fill="#ffffff">${escapeXml(line)}</text>`);
      y += 48;
    }

    y += 24;
    const secondary = numberedHeadlines.slice(1, 4);
    for (const story of secondary) {
      if (y + 34 > maxBodyBottomY) break;
      const lines = wrapLines(story, contentMaxW - 28, 24, 2, 1.05);
      if (y + lines.length * 33 > maxBodyBottomY + 6) break;
      bodyParts.push(`<circle cx="72" cy="${y - 8}" r="4.5" fill="${palette.accent}"/>`);
      for (const line of lines) {
        bodyParts.push(`<text x="90" y="${y}" font-family="Inter" font-size="24" font-weight="600" fill="#e2e8f4">${escapeXml(line)}</text>`);
        y += 33;
      }
      y += 16;
    }

    if (numberedHeadlines.length > 4 && y + 18 <= maxBodyBottomY) {
      const moreCount = numberedHeadlines.length - 4;
      bodyParts.push(`<text x="90" y="${y + 2}" font-family="Inter" font-size="17" font-weight="600" fill="#94a3bd">+ ${moreCount} more ${moreCount === 1 ? 'story' : 'stories'} in this wire</text>`);
    }
  } else {
    // Editorial / Briefing / Code Wire card: bold headline + high-contrast excerpt or key bullets
    let headline = '';
    let excerpt = '';

    if (postType === 'editor-wire' || postType === 'code-wire') {
      headline = paragraphs[0] || numberedHeadlines[0] || labeledBullets[0] || 'CITADEL WIRE';
      excerpt = paragraphs[1] || labeledBullets[0] || summary || '';
    } else if (postType === 'morning-wire' || postType === 'weekly-wire' || postType === 'forward-wire') {
      const leadPara = paragraphs[0] || '';
      const firstSentence = leadPara.match(/^(.+?[.!?])(?:\s|$)/)?.[1] || leadPara;
      headline = firstSentence || labeledBullets[0] || numberedHeadlines[0] || `${palette.label}`;
      excerpt = paragraphs[1] || (leadPara.length > firstSentence.length ? leadPara.slice(firstSentence.length).trim() : '') || summary || '';
    } else {
      headline = paragraphs[0] || numberedHeadlines[0] || labeledBullets[0] || 'CITADEL WIRE';
      excerpt = paragraphs[1] || summary || '';
    }

    let y = 166;
    const headlineSize = headline.length > 95 ? 38 : 44;
    const headlineLH = headlineSize === 44 ? 56 : 49;
    const headlineLines = wrapLines(headline, contentMaxW, headlineSize, 3, 1.09);

    for (const line of headlineLines) {
      bodyParts.push(`<text x="64" y="${y}" font-family="Inter" font-size="${headlineSize}" font-weight="800" fill="#ffffff">${escapeXml(line)}</text>`);
      y += headlineLH;
    }

    y += 20;

    if ((postType === 'morning-wire' || postType === 'weekly-wire' || postType === 'forward-wire' || postType === 'code-wire') && labeledBullets.length > 0 && y + 70 <= maxBodyBottomY) {
      const bulletsToShow = labeledBullets.slice(0, 2);
      for (const bullet of bulletsToShow) {
        if (y + 32 > maxBodyBottomY) break;
        const lines = wrapLines(bullet, contentMaxW - 28, 22, 2, 1.03);
        if (y + lines.length * 31 > maxBodyBottomY + 6) break;
        bodyParts.push(`<circle cx="71" cy="${y - 7}" r="4.5" fill="${palette.accent}"/>`);
        for (const line of lines) {
          bodyParts.push(`<text x="88" y="${y}" font-family="Inter" font-size="22" font-weight="500" fill="#d4deee">${escapeXml(line)}</text>`);
          y += 31;
        }
        y += 14;
      }
    } else if (excerpt && y + 34 <= maxBodyBottomY) {
      const remainingLines = Math.max(1, Math.min(3, Math.floor((maxBodyBottomY - y + 14) / 36)));
      const excerptLines = wrapLines(excerpt, contentMaxW, 24, remainingLines, 1.01);
      for (const line of excerptLines) {
        bodyParts.push(`<text x="64" y="${y}" font-family="Inter" font-size="24" font-weight="400" fill="#d4deee">${escapeXml(line)}</text>`);
        y += 36;
      }
    }
  }

  return renderCardShell({
    palette,
    metaText,
    bodySvg: bodyParts.join('\n  '),
    marketTicks,
  });
}

/** Build an iconic 1200×630 Live Terminal Desk OG card for the homepage / fallback links. */
export function buildDefaultOgSvg() {
  const accent = '#f59e0b';

  // Subtle architectural grid lines
  const gridLines = [];
  for (let gx = 48; gx < OG_WIDTH; gx += 48) {
    gridLines.push(`<line x1="${gx}" y1="0" x2="${gx}" y2="${OG_HEIGHT}" stroke="#ffffff" stroke-opacity="0.024" stroke-width="1"/>`);
  }
  for (let gy = 48; gy < OG_HEIGHT; gy += 48) {
    gridLines.push(`<line x1="0" y1="${gy}" x2="${OG_WIDTH}" y2="${gy}" stroke="#ffffff" stroke-opacity="0.024" stroke-width="1"/>`);
  }

  const featurePills = [
    { label: 'NO ADS', x: 64, w: 90 },
    { label: 'NO PAYWALLS', x: 166, w: 138 },
    { label: 'LIVE CHARTS', x: 316, w: 132 },
    { label: 'FREE RSS', x: 460, w: 108 },
  ];

  const pillsSvg = featurePills
    .map(
      (p) => `
    <rect x="${p.x}" y="424" width="${p.w}" height="34" rx="17" fill="#131a29" stroke="#28354e" stroke-width="1.2"/>
    <text x="${p.x + p.w / 2}" y="446" text-anchor="middle" font-family="Inter" font-size="12.5" font-weight="800" fill="#dce5f5" letter-spacing="1">${p.label}</text>`,
    )
    .join('');

  const deskEditions = [
    { badge: 'MAIN', desc: 'Hourly Global Wire', cadence: '24/7', color: '#f59e0b', text: '#fcd34d' },
    { badge: 'MORNING', desc: 'Pre-Market & Geopolitics', cadence: '12:30 UTC', color: '#fbbf24', text: '#fde68a' },
    { badge: 'DAILY', desc: 'End-of-Day Synthesis', cadence: '21:30 UTC', color: '#34d399', text: '#6ee7b7' },
    { badge: 'WEEKLY', desc: 'Week in Markets', cadence: 'Fri 21:45', color: '#38bdf8', text: '#7dd3fc' },
    { badge: 'FORWARD', desc: 'Macro Calendar & Watch', cadence: 'Mon 11:15', color: '#fb923c', text: '#fdba74' },
    { badge: 'EDITOR', desc: 'Breaking Analysis', cadence: 'Live', color: '#22d3ee', text: '#67e8f9' },
    { badge: 'CODE', desc: 'Open-Source Releases', cadence: '400+ repos', color: '#facc15', text: '#fde047' },
  ];

  const deskRowsSvg = deskEditions
    .map((ed, idx) => {
      const rowY = 122 + idx * 50;
      const divider =
        idx < deskEditions.length - 1
          ? `<line x1="722" y1="${rowY + 37}" x2="1114" y2="${rowY + 37}" stroke="#1b2538" stroke-width="1"/>`
          : '';
      return `
    <rect x="722" y="${rowY}" width="88" height="26" rx="6" fill="${ed.color}" fill-opacity="0.16" stroke="${ed.color}" stroke-opacity="0.45" stroke-width="1"/>
    <text x="766" y="${rowY + 17}" text-anchor="middle" font-family="Inter" font-size="11" font-weight="800" fill="${ed.text}" letter-spacing="0.8">${ed.badge}</text>
    <text x="824" y="${rowY + 18}" font-family="Inter" font-size="14.5" font-weight="600" fill="#e8eef9">${escapeXml(ed.desc)}</text>
    <text x="1114" y="${rowY + 18}" text-anchor="end" font-family="Inter" font-size="13" font-weight="600" fill="#92a3be">${escapeXml(ed.cadence)}</text>
    ${divider}`;
    })
    .join('');

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${OG_WIDTH}" height="${OG_HEIGHT}" viewBox="0 0 ${OG_WIDTH} ${OG_HEIGHT}">
  <defs>
    <linearGradient id="bgGrad" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#080b12"/>
      <stop offset="100%" stop-color="#0e1422"/>
    </linearGradient>
    <radialGradient id="amberGlow" cx="16%" cy="18%" r="54%">
      <stop offset="0%" stop-color="#f59e0b" stop-opacity="0.22"/>
      <stop offset="55%" stop-color="#f59e0b" stop-opacity="0.06"/>
      <stop offset="100%" stop-color="#080b12" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="deskGlow" cx="84%" cy="46%" r="42%">
      <stop offset="0%" stop-color="#38bdf8" stop-opacity="0.11"/>
      <stop offset="100%" stop-color="#080b12" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="topBar" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="#f59e0b"/>
      <stop offset="55%" stop-color="#fbbf24"/>
      <stop offset="100%" stop-color="#f59e0b" stop-opacity="0.18"/>
    </linearGradient>
    <linearGradient id="crestGrad" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="#fde68a"/>
      <stop offset="100%" stop-color="#d97706"/>
    </linearGradient>
    <linearGradient id="deskCardBg" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="#111829"/>
      <stop offset="100%" stop-color="#0b101b"/>
    </linearGradient>
  </defs>

  <!-- Canvas Background & Architectural Grid -->
  <rect width="${OG_WIDTH}" height="${OG_HEIGHT}" fill="url(#bgGrad)"/>
  ${gridLines.join('\n  ')}
  <rect width="${OG_WIDTH}" height="${OG_HEIGHT}" fill="url(#amberGlow)"/>
  <rect width="${OG_WIDTH}" height="${OG_HEIGHT}" fill="url(#deskGlow)"/>
  <rect x="0" y="0" width="${OG_WIDTH}" height="6" fill="url(#topBar)"/>

  <!-- Left Column: Live Status Pill -->
  <rect x="64" y="64" width="322" height="32" rx="16" fill="#10b981" fill-opacity="0.12" stroke="#10b981" stroke-opacity="0.4" stroke-width="1.2"/>
  <circle cx="84" cy="80" r="5" fill="#34d399"/>
  <text x="99" y="85" font-family="Inter" font-size="13" font-weight="800" fill="#6ee7b7" letter-spacing="1.2">LIVE 24/7  ·  INDEPENDENT WIRE</text>

  <!-- Brand Shield Crest + Masthead -->
  <rect x="64" y="138" width="66" height="66" rx="16" fill="#111622" stroke="url(#crestGrad)" stroke-width="2.2"/>
  <!-- Stylized Citadel Shield Emblem -->
  <path d="M81 153 H87 V158 H93 V153 H101 V158 H107 V153 H113 V166 L111 177 C109 184 103 189 97 192 C91 189 85 184 83 177 L81 166 Z" fill="url(#crestGrad)"/>
  <rect x="93" y="172" width="8" height="12" rx="4" fill="#0d121d"/>

  <text x="148" y="191" font-family="Inter" font-size="60" font-weight="800" fill="#ffffff" letter-spacing="-1.6">CITADEL WIRE</text>

  <!-- Headline Value Prop -->
  <text x="64" y="264" font-family="Inter" font-size="29" font-weight="700" fill="#eef3fc">High-signal global news, macro</text>
  <text x="64" y="304" font-family="Inter" font-size="29" font-weight="700" fill="#eef3fc">markets, and tech — live 24/7.</text>

  <!-- Proof Line -->
  <text x="64" y="362" font-family="Inter" font-size="18.5" font-weight="500" fill="#9fb0ca">Geopolitics · Macro markets · Bitcoin · Open-source tech</text>
  <text x="64" y="392" font-family="Inter" font-size="17" font-weight="500" fill="#7f91ad">120+ global sources · 400+ open-source projects · Curated by ODELL</text>

  <!-- Feature Pills -->
  ${pillsSvg}

  <!-- Right Column: Stylized Global Wire Desk Terminal Panel -->
  <rect x="700" y="54" width="436" height="466" rx="18" fill="url(#deskCardBg)" stroke="#26344f" stroke-width="1.4"/>
  <rect x="701" y="55" width="434" height="48" rx="17" fill="#151f33" fill-opacity="0.7"/>
  <line x1="700" y1="103" x2="1136" y2="103" stroke="#22304a" stroke-width="1"/>

  <!-- Panel Header -->
  <circle cx="722" cy="79" r="4.5" fill="${accent}"/>
  <text x="735" y="84" font-family="Inter" font-size="12.5" font-weight="800" fill="#fcd34d" letter-spacing="1.2">WIRE DESK</text>

  <!-- Mini Exchange Session Indicators -->
  <circle cx="944" cy="79" r="3.5" fill="#34d399"/>
  <text x="953" y="83" font-family="Inter" font-size="11" font-weight="700" fill="#dce5f5">NYC</text>
  <circle cx="998" cy="79" r="3.5" fill="#34d399"/>
  <text x="1007" y="83" font-family="Inter" font-size="11" font-weight="700" fill="#dce5f5">LON</text>
  <circle cx="1052" cy="79" r="3.5" fill="#fbbf24"/>
  <text x="1061" y="83" font-family="Inter" font-size="11" font-weight="700" fill="#cbd5e1">TKY</text>
  <text x="1096" y="83" font-family="Inter" font-size="11" font-weight="700" fill="#7d8ea8">+10</text>

  <!-- Edition Cadence Rows -->
  ${deskRowsSvg}

  <!-- Panel Footer -->
  <line x1="700" y1="474" x2="1136" y2="474" stroke="#1e2a40" stroke-width="1"/>
  <circle cx="724" cy="497" r="4" fill="#34d399"/>
  <text x="736" y="502" font-family="Inter" font-size="11.5" font-weight="700" fill="#92a3be" letter-spacing="1">13 GLOBAL EXCHANGES  ·  LIVE MARKET TAPE</text>

  <!-- Bottom Brand Footer -->
  <line x1="64" y1="552" x2="${OG_WIDTH - 64}" y2="552" stroke="#222d42" stroke-width="1"/>
  <text x="64" y="593" font-family="Inter" font-size="15" font-weight="700" fill="#8b9bb4" letter-spacing="1.5">INDEPENDENT GLOBAL NEWS  ·  NO ADS  ·  NO PAYWALLS</text>
  <text x="${OG_WIDTH - 64}" y="594" text-anchor="end" font-family="Inter" font-size="22" font-weight="800" fill="${accent}">citadelwire.com</text>
</svg>`;
}

/** Build a crisp 1200×630 OG card for the /donate page. */
export function buildDonateOgSvg() {
  const palette = POST_TYPE_PALETTE['morning-wire'];
  const bodySvg = `
    <text x="64" y="240" font-family="Inter" font-size="60" font-weight="800" fill="#ffffff" letter-spacing="-1.2">Support CITADEL WIRE</text>
    <text x="64" y="305" font-family="Inter" font-size="28" font-weight="600" fill="#cbd5e1">Independent, high signal news — funded by readers like you.</text>
    <text x="64" y="374" font-family="Inter" font-size="21" font-weight="400" fill="#8e9ab0">Donate with Bitcoin Lightning, Bitcoin On-Chain, Monero, or Crypto.</text>
    <text x="64" y="412" font-family="Inter" font-size="21" font-weight="400" fill="#8e9ab0">No ads · No sponsors · No clickbait · Best AI models available</text>
  `;
  return renderCardShell({
    palette: { ...palette, label: 'READER FUNDED' },
    metaText: 'BITCOIN  ·  MONERO  ·  CRYPTO',
    bodySvg,
    marketTicks: [],
  });
}

/** Build a crisp 1200×630 OG card for the /simplex channel invite page. */
export function buildSimplexOgSvg() {
  const sky = '#38bdf8';
  const amber = '#f59e0b';

  const gridLines = [];
  for (let gx = 48; gx < OG_WIDTH; gx += 48) {
    gridLines.push(`<line x1="${gx}" y1="0" x2="${gx}" y2="${OG_HEIGHT}" stroke="#ffffff" stroke-opacity="0.024" stroke-width="1"/>`);
  }
  for (let gy = 48; gy < OG_HEIGHT; gy += 48) {
    gridLines.push(`<line x1="0" y1="${gy}" x2="${OG_WIDTH}" y2="${gy}" stroke="#ffffff" stroke-opacity="0.024" stroke-width="1"/>`);
  }

  const pills = [
    { label: 'NO ACCOUNTS', x: 64, w: 142 },
    { label: 'PRIVATE', x: 218, w: 102 },
    { label: 'LIVE 24/7', x: 332, w: 112 },
    { label: 'NO ADS', x: 456, w: 94 },
  ];

  const pillsSvg = pills
    .map(
      (p) => `
    <rect x="${p.x}" y="424" width="${p.w}" height="34" rx="17" fill="#111a2c" stroke="#263c5c" stroke-width="1.2"/>
    <text x="${p.x + p.w / 2}" y="446" text-anchor="middle" font-family="Inter" font-size="12.5" font-weight="800" fill="#bae6fd" letter-spacing="1">${p.label}</text>`,
    )
    .join('');

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${OG_WIDTH}" height="${OG_HEIGHT}" viewBox="0 0 ${OG_WIDTH} ${OG_HEIGHT}">
  <defs>
    <linearGradient id="bgGradS" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#080b12"/>
      <stop offset="100%" stop-color="#0d1626"/>
    </linearGradient>
    <radialGradient id="skyGlowS" cx="22%" cy="20%" r="55%">
      <stop offset="0%" stop-color="${sky}" stop-opacity="0.22"/>
      <stop offset="55%" stop-color="${sky}" stop-opacity="0.06"/>
      <stop offset="100%" stop-color="#080b12" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="amberGlowS" cx="84%" cy="76%" r="40%">
      <stop offset="0%" stop-color="${amber}" stop-opacity="0.12"/>
      <stop offset="100%" stop-color="#080b12" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="topBarS" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="${sky}"/>
      <stop offset="60%" stop-color="#7dd3fc"/>
      <stop offset="100%" stop-color="${amber}" stop-opacity="0.7"/>
    </linearGradient>
    <linearGradient id="crestGradS" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="#fde68a"/>
      <stop offset="100%" stop-color="#d97706"/>
    </linearGradient>
    <linearGradient id="cardBgS" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="#111d32"/>
      <stop offset="100%" stop-color="#0b1220"/>
    </linearGradient>
  </defs>

  <rect width="${OG_WIDTH}" height="${OG_HEIGHT}" fill="url(#bgGradS)"/>
  ${gridLines.join('\n  ')}
  <rect width="${OG_WIDTH}" height="${OG_HEIGHT}" fill="url(#skyGlowS)"/>
  <rect width="${OG_WIDTH}" height="${OG_HEIGHT}" fill="url(#amberGlowS)"/>
  <rect x="0" y="0" width="${OG_WIDTH}" height="6" fill="url(#topBarS)"/>

  <!-- Top Badge -->
  <rect x="64" y="64" width="296" height="32" rx="16" fill="${sky}" fill-opacity="0.14" stroke="${sky}" stroke-opacity="0.45" stroke-width="1.2"/>
  <circle cx="84" cy="80" r="5" fill="#7dd3fc"/>
  <text x="99" y="85" font-family="Inter" font-size="13" font-weight="800" fill="#bae6fd" letter-spacing="1.2">SIMPLEX CHAT  ·  CHANNEL</text>

  <!-- Brand Crest + Title -->
  <rect x="64" y="138" width="66" height="66" rx="16" fill="#111622" stroke="url(#crestGradS)" stroke-width="2.2"/>
  <path d="M81 153 H87 V158 H93 V153 H101 V158 H107 V153 H113 V166 L111 177 C109 184 103 189 97 192 C91 189 85 184 83 177 L81 166 Z" fill="url(#crestGradS)"/>
  <rect x="93" y="172" width="8" height="12" rx="4" fill="#0d121d"/>

  <text x="148" y="182" font-family="Inter" font-size="56" font-weight="800" fill="#ffffff" letter-spacing="-1.4">CITADEL WIRE</text>
  <text x="148" y="218" font-family="Inter" font-size="26" font-weight="700" fill="#7dd3fc">Official SimpleX Channel</text>

  <!-- Value Prop -->
  <text x="64" y="286" font-family="Inter" font-size="27" font-weight="700" fill="#eef3fc">Independent global news, markets,</text>
  <text x="64" y="324" font-family="Inter" font-size="27" font-weight="700" fill="#eef3fc">and tech — delivered privately.</text>

  <text x="64" y="378" font-family="Inter" font-size="18" font-weight="500" fill="#9fb2cd">Follow live hourly dispatches, briefings, and breaking alerts</text>
  <text x="64" y="404" font-family="Inter" font-size="18" font-weight="500" fill="#7f93b0">directly inside SimpleX Chat with zero tracking or logins.</text>

  ${pillsSvg}

  <!-- Right Invite Card -->
  <rect x="720" y="76" width="416" height="422" rx="20" fill="url(#cardBgS)" stroke="#294366" stroke-width="1.5"/>
  <rect x="721" y="77" width="414" height="50" rx="19" fill="#162742" fill-opacity="0.75"/>
  <line x1="720" y1="127" x2="1136" y2="127" stroke="#233a59" stroke-width="1"/>

  <circle cx="744" cy="102" r="4.5" fill="#34d399"/>
  <text x="758" y="107" font-family="Inter" font-size="12.5" font-weight="800" fill="#bae6fd" letter-spacing="1.2">CHANNEL INVITE</text>
  <text x="1112" y="107" text-anchor="end" font-family="Inter" font-size="12" font-weight="700" fill="#7f93b0">LIVE 24/7</text>

  <!-- Shield Emblem inside card -->
  <rect x="888" y="158" width="80" height="80" rx="20" fill="#0d1320" stroke="url(#crestGradS)" stroke-width="2.2"/>
  <path d="M909 176 H916 V182 H923 V176 H933 V182 H940 V176 H947 V192 L944 205 C942 213 935 219 928 223 C921 219 914 213 912 205 L909 192 Z" fill="url(#crestGradS)"/>
  <rect x="923" y="199" width="10" height="15" rx="5" fill="#0d1320"/>

  <text x="928" y="274" text-anchor="middle" font-family="Inter" font-size="26" font-weight="800" fill="#ffffff" letter-spacing="0.4">CITADEL WIRE</text>
  <text x="928" y="303" text-anchor="middle" font-family="Inter" font-size="15.5" font-weight="600" fill="#9fb2cd">Hourly Wires · Briefings · Alerts</text>

  <line x1="756" y1="334" x2="1100" y2="334" stroke="#1e314d" stroke-width="1"/>
  <text x="928" y="366" text-anchor="middle" font-family="Inter" font-size="14" font-weight="600" fill="#7dd3fc">End-to-end encrypted · No user IDs</text>

  <!-- CTA Pill inside card -->
  <rect x="780" y="396" width="296" height="54" rx="27" fill="${sky}" fill-opacity="0.18" stroke="${sky}" stroke-opacity="0.6" stroke-width="1.5"/>
  <text x="928" y="429" text-anchor="middle" font-family="Inter" font-size="17" font-weight="800" fill="#e0f2fe" letter-spacing="0.6">JOIN ON SIMPLEX  →</text>

  <!-- Footer -->
  <line x1="64" y1="552" x2="${OG_WIDTH - 64}" y2="552" stroke="#223149" stroke-width="1"/>
  <text x="64" y="593" font-family="Inter" font-size="15" font-weight="700" fill="#8b9bb4" letter-spacing="1.5">PRIVATE DELIVERY  ·  NO ADS  ·  NO PAYWALLS</text>
  <text x="${OG_WIDTH - 64}" y="594" text-anchor="end" font-family="Inter" font-size="22" font-weight="800" fill="${sky}">citadelwire.com/simplex</text>
</svg>`;
}

let cachedResvgCtor = undefined;

async function getResvgConstructor() {
  if (cachedResvgCtor !== undefined) return cachedResvgCtor;
  try {
    const mod = await import('@resvg/resvg-js');
    cachedResvgCtor = mod.Resvg ?? mod.default?.Resvg ?? null;
  } catch {
    cachedResvgCtor = null;
  }
  return cachedResvgCtor;
}

/**
 * Render an OG SVG string into a crisp 1200×630 PNG Buffer using @resvg/resvg-js.
 * Returns null if @resvg/resvg-js is unavailable in the current environment.
 */
export async function renderOgSvgToPng(svg) {
  const Resvg = await getResvgConstructor();
  if (!Resvg) return null;

  try {
    const resvg = new Resvg(svg, {
      fitTo: { mode: 'width', value: OG_WIDTH },
      font: {
        fontFiles: FONT_FILES,
        loadSystemFonts: FONT_FILES.length === 0,
        defaultFontFamily: 'Inter',
      },
    });

    const rendered = resvg.render();
    return rendered.asPng();
  } catch (err) {
    console.warn('OG PNG render failed, falling back to default image:', err?.message ?? err);
    return null;
  }
}
