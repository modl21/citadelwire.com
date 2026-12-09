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

/** Build a minimalist, institutional 1200×630 OG card for the homepage / fallback links. */
export function buildDefaultOgSvg() {
  const accent = '#f59e0b';

  const editions = [
    { name: 'MAIN WIRE', cadence: 'Hourly · 24/7' },
    { name: 'MORNING', cadence: 'Tue–Sun · 12:30 UTC' },
    { name: 'DAILY', cadence: 'Daily · 21:30 UTC' },
    { name: 'WEEKLY', cadence: 'Fri · 21:45 UTC' },
    { name: 'FORWARD', cadence: 'Mon · 11:15 UTC' },
    { name: 'EDITOR', cadence: 'Breaking analysis' },
    { name: 'CODE', cadence: 'Software releases' },
  ];

  const ledgerRowsSvg = editions
    .map((ed, idx) => {
      const rowY = 216 + idx * 44;
      const divider =
        idx < editions.length - 1
          ? `<line x1="756" y1="${rowY + 17}" x2="1136" y2="${rowY + 17}" stroke="#161c28" stroke-width="1"/>`
          : '';
      return `
    <text x="756" y="${rowY}" font-family="Inter" font-size="13.5" font-weight="700" fill="#e6ecf5" letter-spacing="1.1">${ed.name}</text>
    <text x="1136" y="${rowY}" text-anchor="end" font-family="Inter" font-size="14" font-weight="500" fill="#8896ab">${escapeXml(ed.cadence)}</text>
    ${divider}`;
    })
    .join('');

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${OG_WIDTH}" height="${OG_HEIGHT}" viewBox="0 0 ${OG_WIDTH} ${OG_HEIGHT}">
  <!-- Matte obsidian surface + restrained top gold rule -->
  <rect width="${OG_WIDTH}" height="${OG_HEIGHT}" fill="#090c12"/>
  <rect x="0" y="0" width="${OG_WIDTH}" height="4" fill="${accent}"/>

  <!-- Top eyebrow bar -->
  <circle cx="70" cy="70" r="4" fill="${accent}"/>
  <text x="84" y="75" font-family="Inter" font-size="13" font-weight="700" fill="#9aa7bc" letter-spacing="1.8">LIVE 24/7 COVERAGE</text>
  <text x="${OG_WIDTH - 64}" y="75" text-anchor="end" font-family="Inter" font-size="13" font-weight="600" fill="#6f7d94" letter-spacing="1.6">CURATED BY ODELL</text>
  <line x1="64" y1="102" x2="${OG_WIDTH - 64}" y2="102" stroke="#1c2333" stroke-width="1"/>

  <!-- Left column: pure typographic masthead -->
  <text x="64" y="232" font-family="Inter" font-size="68" font-weight="800" fill="#ffffff" letter-spacing="-2">CITADEL WIRE</text>
  <rect x="64" y="256" width="52" height="3" fill="${accent}"/>

  <text x="64" y="318" font-family="Inter" font-size="30" font-weight="600" fill="#e2e8f2">Independent, high signal global news</text>
  <text x="64" y="360" font-family="Inter" font-size="30" font-weight="600" fill="#e2e8f2">covering geopolitics, markets, and tech.</text>

  <text x="64" y="426" font-family="Inter" font-size="17.5" font-weight="500" fill="#8896ab">120+ global sources  ·  Hourly dispatches  ·  No ads  ·  No paywalls</text>

  <!-- Vertical editorial rule -->
  <line x1="712" y1="140" x2="712" y2="500" stroke="#1c2333" stroke-width="1"/>

  <!-- Right column: clean tabular edition schedule -->
  <text x="756" y="160" font-family="Inter" font-size="12" font-weight="800" fill="${accent}" letter-spacing="2">EDITIONS</text>
  <line x1="756" y1="178" x2="1136" y2="178" stroke="#1c2333" stroke-width="1"/>
  ${ledgerRowsSvg}

  <!-- Bottom footer bar -->
  <line x1="64" y1="538" x2="${OG_WIDTH - 64}" y2="538" stroke="#1c2333" stroke-width="1"/>
  <text x="64" y="584" font-family="Inter" font-size="13.5" font-weight="700" fill="#7a889e" letter-spacing="1.6">INDEPENDENT GLOBAL NEWS  ·  MARKETS  ·  TECH  ·  RSS</text>
  <text x="${OG_WIDTH - 64}" y="585" text-anchor="end" font-family="Inter" font-size="20" font-weight="800" fill="${accent}">citadelwire.com</text>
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

/** Build a minimalist, institutional 1200×630 OG card for the /simplex channel invite page. */
export function buildSimplexOgSvg() {
  const sky = '#38bdf8';
  const accent = '#f59e0b';

  const details = [
    { label: 'PLATFORM', value: 'SimpleX Chat' },
    { label: 'ACCOUNTS', value: 'None required' },
    { label: 'IDENTIFIERS', value: 'Zero user IDs' },
    { label: 'CADENCE', value: 'Hourly + Briefings' },
    { label: 'ACCESS', value: 'Free · No ads' },
  ];

  const rowsSvg = details
    .map((row, idx) => {
      const rowY = 228 + idx * 52;
      const divider =
        idx < details.length - 1
          ? `<line x1="756" y1="${rowY + 21}" x2="1136" y2="${rowY + 21}" stroke="#161d2b" stroke-width="1"/>`
          : '';
      return `
    <text x="756" y="${rowY}" font-family="Inter" font-size="12.5" font-weight="700" fill="#7a889e" letter-spacing="1.4">${row.label}</text>
    <text x="1136" y="${rowY}" text-anchor="end" font-family="Inter" font-size="15" font-weight="600" fill="#e6ecf5">${escapeXml(row.value)}</text>
    ${divider}`;
    })
    .join('');

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${OG_WIDTH}" height="${OG_HEIGHT}" viewBox="0 0 ${OG_WIDTH} ${OG_HEIGHT}">
  <rect width="${OG_WIDTH}" height="${OG_HEIGHT}" fill="#090c12"/>
  <rect x="0" y="0" width="${OG_WIDTH}" height="4" fill="${sky}"/>

  <!-- Top eyebrow bar -->
  <circle cx="70" cy="70" r="4" fill="${sky}"/>
  <text x="84" y="75" font-family="Inter" font-size="13" font-weight="700" fill="#9aa7bc" letter-spacing="1.8">OFFICIAL SIMPLEX CHANNEL</text>
  <text x="${OG_WIDTH - 64}" y="75" text-anchor="end" font-family="Inter" font-size="13" font-weight="600" fill="#6f7d94" letter-spacing="1.6">LIVE 24/7 COVERAGE</text>
  <line x1="64" y1="102" x2="${OG_WIDTH - 64}" y2="102" stroke="#1c2333" stroke-width="1"/>

  <!-- Left column -->
  <text x="64" y="230" font-family="Inter" font-size="66" font-weight="800" fill="#ffffff" letter-spacing="-2">CITADEL WIRE</text>
  <text x="64" y="274" font-family="Inter" font-size="28" font-weight="700" fill="${sky}">on SimpleX Chat</text>
  <rect x="64" y="298" width="52" height="3" fill="${accent}"/>

  <text x="64" y="356" font-family="Inter" font-size="27" font-weight="600" fill="#e2e8f2">Independent global news, markets,</text>
  <text x="64" y="394" font-family="Inter" font-size="27" font-weight="600" fill="#e2e8f2">and tech — delivered privately.</text>

  <text x="64" y="454" font-family="Inter" font-size="17" font-weight="500" fill="#8896ab">Follow hourly dispatches and briefings without accounts or tracking.</text>

  <!-- Vertical editorial rule -->
  <line x1="712" y1="140" x2="712" y2="500" stroke="#1c2333" stroke-width="1"/>

  <!-- Right column: clean tabular channel info -->
  <text x="756" y="160" font-family="Inter" font-size="12" font-weight="800" fill="${sky}" letter-spacing="2">CHANNEL DETAILS</text>
  <line x1="756" y1="178" x2="1136" y2="178" stroke="#1c2333" stroke-width="1"/>
  ${rowsSvg}

  <!-- Bottom footer bar -->
  <line x1="64" y1="538" x2="${OG_WIDTH - 64}" y2="538" stroke="#1c2333" stroke-width="1"/>
  <text x="64" y="584" font-family="Inter" font-size="13.5" font-weight="700" fill="#7a889e" letter-spacing="1.6">PRIVATE DELIVERY  ·  NO ADS  ·  NO PAYWALLS</text>
  <text x="${OG_WIDTH - 64}" y="585" text-anchor="end" font-family="Inter" font-size="20" font-weight="800" fill="${sky}">citadelwire.com/simplex</text>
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
