// ── Global Market Sessions: Market Caps, Holiday Calendar & Rich Session States ──

export type SessionId =
  | 'SYD'
  | 'TKY'
  | 'SEL'
  | 'SHA'
  | 'HKG'
  | 'TPE'
  | 'IND'
  | 'DXB'
  | 'JNB'
  | 'FRA'
  | 'LON'
  | 'SAO'
  | 'NYC';

export type SessionPhase =
  | 'open'
  | 'closing-soon'
  | 'lunch'
  | 'pre-market'
  | 'opening-soon'
  | 'after-hours'
  | 'holiday'
  | 'closed';

export interface SessionDef {
  id: SessionId;
  shortLabel: string;
  city: string;
  exchange: string;
  timeZone: string;
  /** Approximate domestic listed equity market capitalization in USD trillions. */
  marketCapUsdT: number;
  /** Regular trading session start (minutes from local midnight). */
  openMinute: number;
  /** Regular trading session close (minutes from local midnight). */
  closeMinute: number;
  /** Optional intraday lunch recess start/end (minutes from local midnight). */
  lunchStartMinute?: number;
  lunchEndMinute?: number;
  /** Optional extended pre-market / pre-open session start (minutes from local midnight). */
  preMarketMinute?: number;
  /** Optional extended after-hours session end (minutes from local midnight). */
  afterHoursEndMinute?: number;
}

export interface SessionStatus {
  def: SessionDef;
  phase: SessionPhase;
  /** True during regular continuous trading ('open' or 'closing-soon'). */
  isOpen: boolean;
  /** True during regular trading, lunch recess, or extended hours. */
  isActive: boolean;
  localTime: string;
  /** Short badge text for popover/UI. */
  phaseLabel: string;
  /** Detailed countdown / holiday / recess description. */
  detail: string;
  /** Holiday name if today is a full holiday or early-close day. */
  holidayName?: string;
  /** True when today has a shortened holiday trading session. */
  isEarlyClose?: boolean;
  /** 0..1 progress through the regular trading day when active, else null. */
  sessionProgress: number | null;
}

export interface MarketCapSummary {
  totalCapUsdT: number;
  openCapUsdT: number;
  lunchCapUsdT: number;
  extendedCapUsdT: number;
  openPct: number;
  lunchPct: number;
  extendedPct: number;
  openCount: number;
  lunchCount: number;
  extendedCount: number;
  holidayCount: number;
}

// Ordered East -> West around the globe for geographic view.
export const MARKET_SESSIONS: SessionDef[] = [
  {
    id: 'SYD',
    shortLabel: 'SYD',
    city: 'Sydney',
    exchange: 'ASX',
    timeZone: 'Australia/Sydney',
    marketCapUsdT: 1.8,
    openMinute: 10 * 60,          // 10:00 AEST/AEDT
    closeMinute: 16 * 60,         // 16:00 AEST/AEDT
  },
  {
    id: 'TKY',
    shortLabel: 'TKY',
    city: 'Tokyo',
    exchange: 'TSE',
    timeZone: 'Asia/Tokyo',
    marketCapUsdT: 6.6,
    preMarketMinute: 8 * 60,      // 08:00 JST order acceptance
    openMinute: 9 * 60,           // 09:00 JST
    lunchStartMinute: 11 * 60 + 30, // 11:30 JST
    lunchEndMinute: 12 * 60 + 30,   // 12:30 JST
    closeMinute: 15 * 60 + 30,    // 15:30 JST
  },
  {
    id: 'SEL',
    shortLabel: 'SEL',
    city: 'Seoul',
    exchange: 'KRX',
    timeZone: 'Asia/Seoul',
    marketCapUsdT: 1.9,
    preMarketMinute: 8 * 60 + 30, // 08:30 KST pre-market
    openMinute: 9 * 60,           // 09:00 KST
    closeMinute: 15 * 60 + 30,    // 15:30 KST
    afterHoursEndMinute: 18 * 60, // 18:00 KST after-hours
  },
  {
    id: 'SHA',
    shortLabel: 'SHA',
    city: 'Shanghai',
    exchange: 'SSE',
    timeZone: 'Asia/Shanghai',
    marketCapUsdT: 7.6,
    openMinute: 9 * 60 + 30,      // 09:30 CST
    lunchStartMinute: 11 * 60 + 30, // 11:30 CST
    lunchEndMinute: 13 * 60,        // 13:00 CST
    closeMinute: 15 * 60,         // 15:00 CST
  },
  {
    id: 'HKG',
    shortLabel: 'HKG',
    city: 'Hong Kong',
    exchange: 'HKEX',
    timeZone: 'Asia/Hong_Kong',
    marketCapUsdT: 4.9,
    preMarketMinute: 9 * 60,      // 09:00 HKT pre-opening session
    openMinute: 9 * 60 + 30,      // 09:30 HKT
    lunchStartMinute: 12 * 60,    // 12:00 HKT
    lunchEndMinute: 13 * 60,      // 13:00 HKT
    closeMinute: 16 * 60,         // 16:00 HKT
  },
  {
    id: 'TPE',
    shortLabel: 'TPE',
    city: 'Taipei',
    exchange: 'TWSE',
    timeZone: 'Asia/Taipei',
    marketCapUsdT: 2.4,
    openMinute: 9 * 60,           // 09:00 CST
    closeMinute: 13 * 60 + 30,    // 13:30 CST
  },
  {
    id: 'IND',
    shortLabel: 'IND',
    city: 'Mumbai',
    exchange: 'NSE / BSE',
    timeZone: 'Asia/Kolkata',
    marketCapUsdT: 5.4,
    preMarketMinute: 9 * 60,      // 09:00 IST pre-open session
    openMinute: 9 * 60 + 15,      // 09:15 IST
    closeMinute: 15 * 60 + 30,    // 15:30 IST
  },
  {
    id: 'DXB',
    shortLabel: 'DXB',
    city: 'Dubai',
    exchange: 'DFM',
    timeZone: 'Asia/Dubai',
    marketCapUsdT: 0.25,
    openMinute: 10 * 60,          // 10:00 GST (Mon-Fri)
    closeMinute: 15 * 60,         // 15:00 GST
  },
  {
    id: 'JNB',
    shortLabel: 'JNB',
    city: 'Johannesburg',
    exchange: 'JSE',
    timeZone: 'Africa/Johannesburg',
    marketCapUsdT: 1.1,
    openMinute: 9 * 60,           // 09:00 SAST
    closeMinute: 17 * 60,         // 17:00 SAST
  },
  {
    id: 'FRA',
    shortLabel: 'FRA',
    city: 'Frankfurt',
    exchange: 'Xetra',
    timeZone: 'Europe/Berlin',
    marketCapUsdT: 2.5,
    preMarketMinute: 8 * 60,      // 08:00 CET/CEST Frankfurt floor / pre-market
    openMinute: 9 * 60,           // 09:00 CET/CEST Xetra open
    closeMinute: 17 * 60 + 30,    // 17:30 CET/CEST Xetra close
    afterHoursEndMinute: 20 * 60, // 20:00 CET/CEST extended trading
  },
  {
    id: 'LON',
    shortLabel: 'LON',
    city: 'London',
    exchange: 'LSE',
    timeZone: 'Europe/London',
    marketCapUsdT: 3.6,
    preMarketMinute: 7 * 60 + 50, // 07:50 GMT/BST opening auction
    openMinute: 8 * 60,           // 08:00 GMT/BST
    closeMinute: 16 * 60 + 30,    // 16:30 GMT/BST
  },
  {
    id: 'SAO',
    shortLabel: 'SAO',
    city: 'São Paulo',
    exchange: 'B3',
    timeZone: 'America/Sao_Paulo',
    marketCapUsdT: 0.9,
    openMinute: 10 * 60,          // 10:00 BRT
    closeMinute: 17 * 60,         // 17:00 BRT
  },
  {
    id: 'NYC',
    shortLabel: 'NYC',
    city: 'New York',
    exchange: 'NYSE / Nasdaq',
    timeZone: 'America/New_York',
    marketCapUsdT: 58.5,
    preMarketMinute: 4 * 60,      // 04:00 EST/EDT extended pre-market
    openMinute: 9 * 60 + 30,      // 09:30 EST/EDT
    closeMinute: 16 * 60,         // 16:00 EST/EDT
    afterHoursEndMinute: 20 * 60, // 20:00 EST/EDT extended after-hours
  },
];

// ── Formatting Helpers ───────────────────────────────────────────────────────

export function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function formatDurationMinutes(totalMinutes: number): string {
  const clamped = Math.max(1, Math.round(totalMinutes));
  const days = Math.floor(clamped / (24 * 60));
  const hours = Math.floor((clamped % (24 * 60)) / 60);
  const mins = clamped % 60;
  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${mins}m`;
  return `${mins}m`;
}

export function formatMarketCap(usdTrillions: number): string {
  if (usdTrillions >= 10) return `$${usdTrillions.toFixed(1)}T`;
  if (usdTrillions >= 1) return `$${usdTrillions.toFixed(1)}T`;
  return `$${Math.round(usdTrillions * 1000)}B`;
}

// ── Holiday Calendar Engine (Rule-Based + 2025–2027 Lunar/Regional Overrides) ─

interface HolidayEntry {
  name: string;
  /** If defined, the exchange is open for a shortened session ending at this local minute. */
  earlyCloseMinute?: number;
}

function toDateKey(year: number, month: number, day: number): string {
  return `${year}-${pad2(month)}-${pad2(day)}`;
}

function addDaysUtc(year: number, month: number, day: number, delta: number): [number, number, number] {
  const d = new Date(Date.UTC(year, month - 1, day + delta));
  return [d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate()];
}

function getDowUtc(year: number, month: number, day: number): number {
  return new Date(Date.UTC(year, month - 1, day)).getUTCDay(); // 0=Sun..6=Sat
}

/** Anonymous Gregorian algorithm for Western Easter Sunday (month is 1-based). */
function getEasterSunday(year: number): [number, number, number] {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return [year, month, day];
}

/** Nth occurrence (1-based) of targetDow (0=Sun..6=Sat) in given month (1-based). */
function getNthWeekday(year: number, month: number, targetDow: number, n: number): [number, number, number] {
  const firstDow = getDowUtc(year, month, 1);
  const offset = (targetDow - firstDow + 7) % 7;
  return [year, month, 1 + offset + (n - 1) * 7];
}

/** Last occurrence of targetDow (0=Sun..6=Sat) in given month (1-based). */
function getLastWeekday(year: number, month: number, targetDow: number): [number, number, number] {
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const lastDow = getDowUtc(year, month, lastDay);
  const offset = (lastDow - targetDow + 7) % 7;
  return [year, month, lastDay - offset];
}

/** US market observation: Sat -> Fri, Sun -> Mon. */
function observeUs(year: number, month: number, day: number): [number, number, number] {
  const dow = getDowUtc(year, month, day);
  if (dow === 6) return addDaysUtc(year, month, day, -1);
  if (dow === 0) return addDaysUtc(year, month, day, 1);
  return [year, month, day];
}

/** Commonwealth / Monday observation: Sat -> Mon, Sun -> Mon. */
function observeNextMonday(year: number, month: number, day: number): [number, number, number] {
  const dow = getDowUtc(year, month, day);
  if (dow === 6) return addDaysUtc(year, month, day, 2);
  if (dow === 0) return addDaysUtc(year, month, day, 1);
  return [year, month, day];
}

/** Japan substitute holiday: Sun -> Mon. */
function observeSundayToMonday(year: number, month: number, day: number): [number, number, number] {
  const dow = getDowUtc(year, month, day);
  if (dow === 0) return addDaysUtc(year, month, day, 1);
  return [year, month, day];
}

/** Explicit multi-year dates for lunar / Hindu / Islamic exchange holidays (2025–2027). */
const EXPLICIT_HOLIDAYS: Partial<Record<SessionId, Record<string, string>>> = {
  SHA: {
    // 2025
    '2025-01-28': 'Spring Festival Eve',
    '2025-01-29': 'Lunar New Year',
    '2025-01-30': 'Lunar New Year',
    '2025-01-31': 'Lunar New Year',
    '2025-02-03': 'Lunar New Year',
    '2025-02-04': 'Lunar New Year',
    '2025-04-04': 'Qingming Festival',
    '2025-05-02': 'Labour Day Holiday',
    '2025-05-05': 'Labour Day Holiday',
    '2025-06-02': 'Dragon Boat Festival',
    '2025-10-06': 'Mid-Autumn Festival',
    '2025-10-07': 'National Day Golden Week',
    '2025-10-08': 'National Day Golden Week',
    // 2026
    '2026-02-16': 'Spring Festival Eve',
    '2026-02-17': 'Lunar New Year',
    '2026-02-18': 'Lunar New Year',
    '2026-02-19': 'Lunar New Year',
    '2026-02-20': 'Lunar New Year',
    '2026-02-23': 'Lunar New Year',
    '2026-04-06': 'Qingming Festival',
    '2026-05-04': 'Labour Day Holiday',
    '2026-05-05': 'Labour Day Holiday',
    '2026-06-19': 'Dragon Boat Festival',
    '2026-09-25': 'Mid-Autumn Festival',
    // 2027
    '2027-02-05': 'Spring Festival Eve',
    '2027-02-08': 'Lunar New Year',
    '2027-02-09': 'Lunar New Year',
    '2027-02-10': 'Lunar New Year',
    '2027-02-11': 'Lunar New Year',
    '2027-04-05': 'Qingming Festival',
    '2027-06-09': 'Dragon Boat Festival',
    '2027-09-15': 'Mid-Autumn Festival',
  },
  HKG: {
    // 2025
    '2025-01-29': 'Lunar New Year',
    '2025-01-30': 'Lunar New Year',
    '2025-01-31': 'Lunar New Year',
    '2025-04-04': 'Ching Ming Festival',
    '2025-05-05': "Buddha's Birthday",
    '2025-10-07': 'Day after Mid-Autumn',
    '2025-10-29': 'Chung Yeung Festival',
    // 2026
    '2026-02-17': 'Lunar New Year',
    '2026-02-18': 'Lunar New Year',
    '2026-02-19': 'Lunar New Year',
    '2026-04-06': 'Ching Ming Festival',
    '2026-05-25': "Buddha's Birthday",
    '2026-06-19': 'Tuen Ng Festival',
    '2026-10-19': 'Chung Yeung Festival',
    // 2027
    '2027-02-08': 'Lunar New Year',
    '2027-02-09': 'Lunar New Year',
    '2027-04-05': 'Ching Ming Festival',
    '2027-05-13': "Buddha's Birthday",
    '2027-06-09': 'Tuen Ng Festival',
    '2027-09-16': 'Day after Mid-Autumn',
    '2027-10-08': 'Chung Yeung Festival',
  },
  TPE: {
    // 2025
    '2025-01-27': 'Lunar New Year',
    '2025-01-28': 'Lunar New Year Eve',
    '2025-01-29': 'Lunar New Year',
    '2025-01-30': 'Lunar New Year',
    '2025-01-31': 'Lunar New Year',
    '2025-04-03': "Children's Day",
    '2025-04-04': 'Tomb Sweeping Day',
    '2025-05-30': 'Dragon Boat Festival',
    '2025-10-06': 'Mid-Autumn Festival',
    // 2026
    '2026-02-16': 'Lunar New Year Eve',
    '2026-02-17': 'Lunar New Year',
    '2026-02-18': 'Lunar New Year',
    '2026-02-19': 'Lunar New Year',
    '2026-02-20': 'Lunar New Year',
    '2026-04-03': "Children's Day",
    '2026-04-06': 'Tomb Sweeping Day',
    '2026-06-19': 'Dragon Boat Festival',
    '2026-09-25': 'Mid-Autumn Festival',
    // 2027
    '2027-02-04': 'Lunar New Year',
    '2027-02-05': 'Lunar New Year Eve',
    '2027-02-08': 'Lunar New Year',
    '2027-02-09': 'Lunar New Year',
    '2027-02-10': 'Lunar New Year',
    '2027-04-05': 'Tomb Sweeping Day',
    '2027-06-09': 'Dragon Boat Festival',
    '2027-09-15': 'Mid-Autumn Festival',
  },
  SEL: {
    // 2025
    '2025-01-28': 'Seollal Holiday',
    '2025-01-29': 'Seollal (Lunar New Year)',
    '2025-01-30': 'Seollal Holiday',
    '2025-05-05': "Children's & Buddha's Day",
    '2025-05-06': 'Substitute Holiday',
    '2025-10-06': 'Chuseok',
    '2025-10-07': 'Chuseok Holiday',
    '2025-10-08': 'Chuseok Substitute',
    // 2026
    '2026-02-16': 'Seollal Holiday',
    '2026-02-17': 'Seollal (Lunar New Year)',
    '2026-02-18': 'Seollal Holiday',
    '2026-05-25': "Buddha's Birthday",
    '2026-09-24': 'Chuseok Holiday',
    '2026-09-25': 'Chuseok',
    // 2027
    '2027-02-08': 'Seollal Substitute',
    '2027-05-13': "Buddha's Birthday",
    '2027-09-14': 'Chuseok Holiday',
    '2027-09-15': 'Chuseok',
    '2027-09-16': 'Chuseok Holiday',
  },
  IND: {
    // 2025
    '2025-02-26': 'Mahashivratri',
    '2025-03-14': 'Holi',
    '2025-03-31': 'Id-ul-Fitr',
    '2025-04-10': 'Mahavir Jayanti',
    '2025-04-14': 'Dr. Ambedkar Jayanti',
    '2025-08-27': 'Ganesh Chaturthi',
    '2025-10-21': 'Diwali Laxmi Pujan',
    '2025-10-22': 'Diwali Balipratipada',
    '2025-11-05': 'Prakash Gurpurb',
    // 2026
    '2026-03-03': 'Holi',
    '2026-03-20': 'Id-ul-Fitr',
    '2026-03-26': 'Shri Ram Navami',
    '2026-03-31': 'Mahavir Jayanti',
    '2026-04-14': 'Dr. Ambedkar Jayanti',
    '2026-05-27': 'Bakri Id',
    '2026-06-26': 'Muharram',
    '2026-09-14': 'Ganesh Chaturthi',
    '2026-10-20': 'Dussehra',
    '2026-11-10': 'Diwali Balipratipada',
    '2026-11-24': 'Guru Nanak Jayanti',
    // 2027
    '2027-03-10': 'Id-ul-Fitr',
    '2027-03-22': 'Holi',
    '2027-04-14': 'Dr. Ambedkar Jayanti',
    '2027-04-15': 'Shri Ram Navami',
    '2027-04-19': 'Mahavir Jayanti',
    '2027-05-17': 'Bakri Id',
    '2027-10-29': 'Diwali',
    '2027-11-14': 'Guru Nanak Jayanti',
  },
  DXB: {
    // 2025
    '2025-03-31': 'Eid al-Fitr',
    '2025-04-01': 'Eid al-Fitr',
    '2025-04-02': 'Eid al-Fitr',
    '2025-06-05': 'Arafat Day',
    '2025-06-06': 'Eid al-Adha',
    '2025-06-26': 'Islamic New Year',
    '2025-09-04': "Prophet's Birthday",
    // 2026
    '2026-03-20': 'Eid al-Fitr',
    '2026-05-26': 'Arafat Day',
    '2026-05-27': 'Eid al-Adha',
    '2026-05-28': 'Eid al-Adha',
    '2026-05-29': 'Eid al-Adha',
    '2026-06-16': 'Islamic New Year',
    '2026-08-25': "Prophet's Birthday",
    // 2027
    '2027-03-09': 'Eid al-Fitr',
    '2027-03-10': 'Eid al-Fitr',
    '2027-03-11': 'Eid al-Fitr',
    '2027-05-16': 'Arafat Day',
    '2027-05-17': 'Eid al-Adha',
    '2027-05-18': 'Eid al-Adha',
    '2027-05-19': 'Eid al-Adha',
    '2027-06-06': 'Islamic New Year',
    '2027-08-15': "Prophet's Birthday",
  },
};

const holidayYearCache = new Map<string, Map<string, HolidayEntry>>();

function addHoliday(map: Map<string, HolidayEntry>, ymd: [number, number, number], name: string) {
  const [y, m, d] = ymd;
  map.set(toDateKey(y, m, d), { name });
}

function addEarlyClose(
  map: Map<string, HolidayEntry>,
  ymd: [number, number, number],
  name: string,
  earlyCloseMinute: number,
) {
  const [y, m, d] = ymd;
  const key = toDateKey(y, m, d);
  // Don't overwrite a full-day holiday with an early close
  if (!map.has(key)) {
    const dow = getDowUtc(y, m, d);
    if (dow >= 1 && dow <= 5) {
      map.set(key, { name, earlyCloseMinute });
    }
  }
}

function buildHolidayMapForYear(id: SessionId, year: number): Map<string, HolidayEntry> {
  const cacheKey = `${id}:${year}`;
  const cached = holidayYearCache.get(cacheKey);
  if (cached) return cached;

  const map = new Map<string, HolidayEntry>();
  const [ey, em, ed] = getEasterSunday(year);
  const goodFriday = addDaysUtc(ey, em, ed, -2);
  const easterMonday = addDaysUtc(ey, em, ed, 1);

  switch (id) {
    case 'NYC': {
      // NYSE / Nasdaq observed full-day holidays
      if (getDowUtc(year, 1, 1) !== 6) {
        addHoliday(map, observeUs(year, 1, 1), "New Year's Day");
      }
      addHoliday(map, getNthWeekday(year, 1, 1, 3), 'MLK Jr. Day');
      addHoliday(map, getNthWeekday(year, 2, 1, 3), "Presidents' Day");
      addHoliday(map, goodFriday, 'Good Friday');
      addHoliday(map, getLastWeekday(year, 5, 1), 'Memorial Day');
      addHoliday(map, observeUs(year, 6, 19), 'Juneteenth');
      addHoliday(map, observeUs(year, 7, 4), 'Independence Day');
      addHoliday(map, getNthWeekday(year, 9, 1, 1), 'Labor Day');
      const thanksgiving = getNthWeekday(year, 11, 4, 4);
      addHoliday(map, thanksgiving, 'Thanksgiving Day');
      addHoliday(map, observeUs(year, 12, 25), 'Christmas Day');
      // Early closes (13:00 ET)
      addEarlyClose(map, [year, 7, 3], 'Independence Day Eve', 13 * 60);
      addEarlyClose(map, addDaysUtc(thanksgiving[0], thanksgiving[1], thanksgiving[2], 1), 'Black Friday', 13 * 60);
      addEarlyClose(map, [year, 12, 24], 'Christmas Eve', 13 * 60);
      break;
    }

    case 'LON': {
      addHoliday(map, observeNextMonday(year, 1, 1), "New Year's Day");
      addHoliday(map, goodFriday, 'Good Friday');
      addHoliday(map, easterMonday, 'Easter Monday');
      addHoliday(map, getNthWeekday(year, 5, 1, 1), 'Early May Bank Holiday');
      addHoliday(map, getLastWeekday(year, 5, 1), 'Spring Bank Holiday');
      addHoliday(map, getLastWeekday(year, 8, 1), 'Summer Bank Holiday');
      const xmasDow = getDowUtc(year, 12, 25);
      if (xmasDow === 6) {
        addHoliday(map, [year, 12, 27], 'Christmas Day (obs)');
        addHoliday(map, [year, 12, 28], 'Boxing Day (obs)');
      } else if (xmasDow === 0) {
        addHoliday(map, [year, 12, 26], 'Boxing Day');
        addHoliday(map, [year, 12, 27], 'Christmas Day (obs)');
      } else if (xmasDow === 5) {
        addHoliday(map, [year, 12, 25], 'Christmas Day');
        addHoliday(map, [year, 12, 28], 'Boxing Day (obs)');
      } else {
        addHoliday(map, [year, 12, 25], 'Christmas Day');
        addHoliday(map, [year, 12, 26], 'Boxing Day');
      }
      addEarlyClose(map, [year, 12, 24], 'Christmas Eve', 12 * 60 + 30);
      addEarlyClose(map, [year, 12, 31], "New Year's Eve", 12 * 60 + 30);
      break;
    }

    case 'FRA': {
      addHoliday(map, [year, 1, 1], "New Year's Day");
      addHoliday(map, goodFriday, 'Good Friday');
      addHoliday(map, easterMonday, 'Easter Monday');
      addHoliday(map, [year, 5, 1], 'Labour Day');
      addHoliday(map, [year, 12, 24], 'Christmas Eve');
      addHoliday(map, [year, 12, 25], 'Christmas Day');
      addHoliday(map, [year, 12, 26], 'Boxing Day');
      addHoliday(map, [year, 12, 31], "New Year's Eve");
      break;
    }

    case 'SYD': {
      addHoliday(map, observeNextMonday(year, 1, 1), "New Year's Day");
      addHoliday(map, observeNextMonday(year, 1, 26), 'Australia Day');
      addHoliday(map, goodFriday, 'Good Friday');
      addHoliday(map, easterMonday, 'Easter Monday');
      addHoliday(map, [year, 4, 25], 'Anzac Day');
      addHoliday(map, getNthWeekday(year, 6, 1, 2), "King's Birthday");
      const xmasDow = getDowUtc(year, 12, 25);
      if (xmasDow === 6) {
        addHoliday(map, [year, 12, 27], 'Christmas Day (obs)');
        addHoliday(map, [year, 12, 28], 'Boxing Day (obs)');
      } else if (xmasDow === 0) {
        addHoliday(map, [year, 12, 26], 'Boxing Day');
        addHoliday(map, [year, 12, 27], 'Christmas Day (obs)');
      } else if (xmasDow === 5) {
        addHoliday(map, [year, 12, 25], 'Christmas Day');
        addHoliday(map, [year, 12, 28], 'Boxing Day (obs)');
      } else {
        addHoliday(map, [year, 12, 25], 'Christmas Day');
        addHoliday(map, [year, 12, 26], 'Boxing Day');
      }
      addEarlyClose(map, [year, 12, 24], 'Christmas Eve', 14 * 60 + 10);
      addEarlyClose(map, [year, 12, 31], "New Year's Eve", 14 * 60 + 10);
      break;
    }

    case 'TKY': {
      addHoliday(map, [year, 1, 1], "New Year's Day");
      addHoliday(map, [year, 1, 2], 'Market Holiday');
      addHoliday(map, [year, 1, 3], 'Market Holiday');
      addHoliday(map, getNthWeekday(year, 1, 1, 2), 'Coming of Age Day');
      addHoliday(map, observeSundayToMonday(year, 2, 11), 'National Foundation Day');
      addHoliday(map, observeSundayToMonday(year, 2, 23), "Emperor's Birthday");
      // Vernal Equinox (approx Mar 20/21)
      const vernalDay = Math.floor(20.8431 + 0.242194 * (year - 1980) - Math.floor((year - 1980) / 4));
      addHoliday(map, observeSundayToMonday(year, 3, vernalDay), 'Vernal Equinox Day');
      addHoliday(map, observeSundayToMonday(year, 4, 29), 'Showa Day');
      addHoliday(map, [year, 5, 3], 'Constitution Day');
      addHoliday(map, [year, 5, 4], 'Greenery Day');
      addHoliday(map, [year, 5, 5], "Children's Day");
      if ([3, 4, 5].some((d) => getDowUtc(year, 5, d) === 0)) {
        addHoliday(map, [year, 5, 6], 'Golden Week Substitute');
      }
      addHoliday(map, getNthWeekday(year, 7, 1, 3), 'Marine Day');
      addHoliday(map, observeSundayToMonday(year, 8, 11), 'Mountain Day');
      const agedDay = getNthWeekday(year, 9, 1, 3);
      addHoliday(map, agedDay, 'Respect for the Aged Day');
      const autumnDay = Math.floor(23.2488 + 0.242194 * (year - 1980) - Math.floor((year - 1980) / 4));
      addHoliday(map, observeSundayToMonday(year, 9, autumnDay), 'Autumnal Equinox Day');
      // Citizens' Holiday if 1 day sits between Respect for the Aged and Autumnal Equinox
      if (autumnDay - agedDay[2] === 2) {
        addHoliday(map, [year, 9, agedDay[2] + 1], "Citizens' Holiday");
      }
      addHoliday(map, getNthWeekday(year, 10, 1, 2), 'Sports Day');
      addHoliday(map, observeSundayToMonday(year, 11, 3), 'Culture Day');
      addHoliday(map, observeSundayToMonday(year, 11, 23), 'Labor Thanksgiving Day');
      addHoliday(map, [year, 12, 31], 'Market Holiday');
      break;
    }

    case 'JNB': {
      addHoliday(map, observeSundayToMonday(year, 1, 1), "New Year's Day");
      addHoliday(map, observeSundayToMonday(year, 3, 21), 'Human Rights Day');
      addHoliday(map, goodFriday, 'Good Friday');
      addHoliday(map, easterMonday, 'Family Day');
      addHoliday(map, observeSundayToMonday(year, 4, 27), 'Freedom Day');
      addHoliday(map, observeSundayToMonday(year, 5, 1), "Workers' Day");
      addHoliday(map, observeSundayToMonday(year, 6, 16), 'Youth Day');
      addHoliday(map, observeSundayToMonday(year, 8, 9), "National Women's Day");
      addHoliday(map, observeSundayToMonday(year, 9, 24), 'Heritage Day');
      addHoliday(map, observeSundayToMonday(year, 12, 16), 'Day of Reconciliation');
      addHoliday(map, [year, 12, 25], 'Christmas Day');
      addHoliday(map, observeSundayToMonday(year, 12, 26), 'Day of Goodwill');
      break;
    }

    case 'SAO': {
      addHoliday(map, [year, 1, 1], "New Year's Day");
      addHoliday(map, addDaysUtc(ey, em, ed, -48), 'Carnival Monday');
      addHoliday(map, addDaysUtc(ey, em, ed, -47), 'Carnival Tuesday');
      addHoliday(map, goodFriday, 'Good Friday');
      addHoliday(map, [year, 4, 21], 'Tiradentes Day');
      addHoliday(map, [year, 5, 1], 'Labour Day');
      addHoliday(map, addDaysUtc(ey, em, ed, 60), 'Corpus Christi');
      addHoliday(map, [year, 9, 7], 'Independence Day');
      addHoliday(map, [year, 10, 12], 'Our Lady of Aparecida');
      addHoliday(map, [year, 11, 2], "All Souls' Day");
      addHoliday(map, [year, 11, 15], 'Republic Day');
      addHoliday(map, [year, 11, 20], 'Black Consciousness Day');
      addHoliday(map, [year, 12, 24], 'Christmas Eve');
      addHoliday(map, [year, 12, 25], 'Christmas Day');
      addHoliday(map, [year, 12, 31], "New Year's Eve");
      break;
    }

    case 'SHA': {
      addHoliday(map, [year, 1, 1], "New Year's Day");
      addHoliday(map, [year, 5, 1], 'Labour Day');
      for (let d = 1; d <= 7; d++) {
        addHoliday(map, [year, 10, d], 'National Day Golden Week');
      }
      break;
    }

    case 'HKG': {
      addHoliday(map, observeSundayToMonday(year, 1, 1), "New Year's Day");
      addHoliday(map, goodFriday, 'Good Friday');
      addHoliday(map, easterMonday, 'Easter Monday');
      addHoliday(map, observeSundayToMonday(year, 5, 1), 'Labour Day');
      addHoliday(map, observeSundayToMonday(year, 7, 1), 'HKSAR Establishment Day');
      addHoliday(map, observeSundayToMonday(year, 10, 1), 'National Day');
      addHoliday(map, [year, 12, 25], 'Christmas Day');
      addHoliday(map, observeSundayToMonday(year, 12, 26), 'Boxing Day');
      addEarlyClose(map, [year, 12, 24], 'Christmas Eve', 12 * 60);
      addEarlyClose(map, [year, 12, 31], "New Year's Eve", 12 * 60);
      break;
    }

    case 'TPE': {
      addHoliday(map, [year, 1, 1], "New Year's Day");
      addHoliday(map, [year, 2, 28], 'Peace Memorial Day');
      addHoliday(map, [year, 5, 1], 'Labour Day');
      addHoliday(map, [year, 10, 10], 'National Day');
      break;
    }

    case 'SEL': {
      addHoliday(map, [year, 1, 1], "New Year's Day");
      addHoliday(map, observeSundayToMonday(year, 3, 1), 'Independence Movement Day');
      addHoliday(map, [year, 5, 1], 'Labour Day');
      addHoliday(map, observeSundayToMonday(year, 5, 5), "Children's Day");
      addHoliday(map, [year, 6, 6], 'Memorial Day');
      addHoliday(map, observeSundayToMonday(year, 8, 15), 'Liberation Day');
      addHoliday(map, observeSundayToMonday(year, 10, 3), 'National Foundation Day');
      addHoliday(map, observeSundayToMonday(year, 10, 9), 'Hangul Day');
      addHoliday(map, [year, 12, 25], 'Christmas Day');
      addHoliday(map, [year, 12, 31], 'Year-End Market Holiday');
      break;
    }

    case 'IND': {
      addHoliday(map, [year, 1, 26], 'Republic Day');
      addHoliday(map, goodFriday, 'Good Friday');
      addHoliday(map, [year, 5, 1], 'Maharashtra Day');
      addHoliday(map, [year, 8, 15], 'Independence Day');
      addHoliday(map, [year, 10, 2], 'Mahatma Gandhi Jayanti');
      addHoliday(map, [year, 12, 25], 'Christmas Day');
      break;
    }

    case 'DXB': {
      addHoliday(map, [year, 1, 1], "New Year's Day");
      addHoliday(map, [year, 12, 2], 'UAE National Day');
      addHoliday(map, [year, 12, 3], 'UAE National Day');
      break;
    }
  }

  // Merge explicit lunar/Islamic/Hindu dates for this exchange & year
  const explicit = EXPLICIT_HOLIDAYS[id];
  if (explicit) {
    const prefix = `${year}-`;
    for (const [dateKey, name] of Object.entries(explicit)) {
      if (dateKey.startsWith(prefix)) {
        map.set(dateKey, { name });
      }
    }
  }

  holidayYearCache.set(cacheKey, map);
  return map;
}

function getHolidayEntry(id: SessionId, year: number, month: number, day: number): HolidayEntry | undefined {
  return buildHolidayMapForYear(id, year).get(toDateKey(year, month, day));
}

function isFullHoliday(entry: HolidayEntry | undefined): entry is HolidayEntry {
  return Boolean(entry && entry.earlyCloseMinute === undefined);
}

// ── Session Status Calculation ───────────────────────────────────────────────

const CLOSING_SOON_WINDOW_MIN = 30;
const OPENING_SOON_WINDOW_MIN = 30;

function extractLocalParts(timeZone: string, now: Date) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(now);

  const year = Number.parseInt(parts.find((p) => p.type === 'year')?.value ?? '2026', 10);
  const month = Number.parseInt(parts.find((p) => p.type === 'month')?.value ?? '1', 10);
  const day = Number.parseInt(parts.find((p) => p.type === 'day')?.value ?? '1', 10);
  const rawHour = Number.parseInt(parts.find((p) => p.type === 'hour')?.value ?? '0', 10);
  const minute = Number.parseInt(parts.find((p) => p.type === 'minute')?.value ?? '0', 10);
  const hour = rawHour === 24 ? 0 : rawHour;
  const dow = getDowUtc(year, month, day);

  return { year, month, day, dow, hour, minute };
}

/** Find minutes until the next regular trading open, skipping weekends AND exchange holidays. */
function getMinutesUntilNextOpen(
  def: SessionDef,
  year: number,
  month: number,
  day: number,
  localMinutes: number,
  includeToday: boolean,
): number {
  const startOffset = includeToday ? 0 : 1;
  for (let offset = startOffset; offset <= 16; offset++) {
    const [cy, cm, cd] = addDaysUtc(year, month, day, offset);
    const dow = getDowUtc(cy, cm, cd);
    if (dow === 0 || dow === 6) continue;
    const entry = getHolidayEntry(def.id, cy, cm, cd);
    if (isFullHoliday(entry)) continue;
    return offset * 24 * 60 + (def.openMinute - localMinutes);
  }
  return 24 * 60;
}

export function getSessionStatus(def: SessionDef, now: Date): SessionStatus {
  try {
    const { year, month, day, dow, hour, minute } = extractLocalParts(def.timeZone, now);
    const localMinutes = hour * 60 + minute;
    const localTime = `${pad2(hour)}:${pad2(minute)}`;
    const isWeekday = dow >= 1 && dow <= 5;
    const todayHoliday = isWeekday ? getHolidayEntry(def.id, year, month, day) : undefined;

    // 1. Full-day market holiday (weekday)
    if (isWeekday && isFullHoliday(todayHoliday)) {
      const minsUntilOpen = getMinutesUntilNextOpen(def, year, month, day, localMinutes, false);
      return {
        def,
        phase: 'holiday',
        isOpen: false,
        isActive: false,
        localTime,
        phaseLabel: 'Holiday',
        holidayName: todayHoliday.name,
        detail: `${todayHoliday.name} · Opens in ${formatDurationMinutes(minsUntilOpen)}`,
        sessionProgress: null,
      };
    }

    // 2. Weekend
    if (!isWeekday) {
      const minsUntilOpen = getMinutesUntilNextOpen(def, year, month, day, localMinutes, false);
      return {
        def,
        phase: 'closed',
        isOpen: false,
        isActive: false,
        localTime,
        phaseLabel: 'Closed',
        detail: `Opens in ${formatDurationMinutes(minsUntilOpen)}`,
        sessionProgress: null,
      };
    }

    // 3. Regular trading weekday (check for early close)
    const isEarlyClose = Boolean(todayHoliday?.earlyCloseMinute !== undefined);
    const effectiveClose = todayHoliday?.earlyCloseMinute ?? def.closeMinute;
    const earlyPrefix = isEarlyClose ? `Early close (${todayHoliday!.name}) · ` : '';
    const totalSessionDuration = Math.max(1, effectiveClose - def.openMinute);

    // 3a. Midday lunch break (only if lunch occurs before effective close)
    if (
      def.lunchStartMinute !== undefined &&
      def.lunchEndMinute !== undefined &&
      def.lunchEndMinute < effectiveClose &&
      localMinutes >= def.lunchStartMinute &&
      localMinutes < def.lunchEndMinute
    ) {
      const progress = Math.min(1, Math.max(0, (localMinutes - def.openMinute) / totalSessionDuration));
      return {
        def,
        phase: 'lunch',
        isOpen: false,
        isActive: true,
        localTime,
        phaseLabel: 'Lunch',
        holidayName: isEarlyClose ? todayHoliday?.name : undefined,
        isEarlyClose,
        detail: `Midday break · Resumes in ${formatDurationMinutes(def.lunchEndMinute - localMinutes)}`,
        sessionProgress: progress,
      };
    }

    // 3b. Regular continuous trading ('open' or 'closing-soon')
    if (localMinutes >= def.openMinute && localMinutes < effectiveClose) {
      const minsLeft = effectiveClose - localMinutes;
      const progress = Math.min(1, Math.max(0, (localMinutes - def.openMinute) / totalSessionDuration));

      if (minsLeft <= CLOSING_SOON_WINDOW_MIN) {
        return {
          def,
          phase: 'closing-soon',
          isOpen: true,
          isActive: true,
          localTime,
          phaseLabel: 'Closing',
          holidayName: isEarlyClose ? todayHoliday?.name : undefined,
          isEarlyClose,
          detail: `${earlyPrefix}Closes in ${formatDurationMinutes(minsLeft)}`,
          sessionProgress: progress,
        };
      }

      const lunchHint =
        def.lunchStartMinute !== undefined &&
        def.lunchEndMinute !== undefined &&
        def.lunchEndMinute < effectiveClose &&
        localMinutes < def.lunchStartMinute
          ? ` · Lunch in ${formatDurationMinutes(def.lunchStartMinute - localMinutes)}`
          : '';

      return {
        def,
        phase: 'open',
        isOpen: true,
        isActive: true,
        localTime,
        phaseLabel: 'Open',
        holidayName: isEarlyClose ? todayHoliday?.name : undefined,
        isEarlyClose,
        detail: `${earlyPrefix}Closes in ${formatDurationMinutes(minsLeft)}${lunchHint}`,
        sessionProgress: progress,
      };
    }

    // 3c. Before regular open
    if (localMinutes < def.openMinute) {
      const minsToOpen = def.openMinute - localMinutes;

      if (def.preMarketMinute !== undefined && localMinutes >= def.preMarketMinute) {
        return {
          def,
          phase: 'pre-market',
          isOpen: false,
          isActive: true,
          localTime,
          phaseLabel: 'Pre-Mkt',
          holidayName: isEarlyClose ? todayHoliday?.name : undefined,
          isEarlyClose,
          detail: `Pre-market · Opens in ${formatDurationMinutes(minsToOpen)}`,
          sessionProgress: null,
        };
      }

      if (minsToOpen <= OPENING_SOON_WINDOW_MIN) {
        return {
          def,
          phase: 'opening-soon',
          isOpen: false,
          isActive: true,
          localTime,
          phaseLabel: 'Opening',
          holidayName: isEarlyClose ? todayHoliday?.name : undefined,
          isEarlyClose,
          detail: `Opens in ${formatDurationMinutes(minsToOpen)}`,
          sessionProgress: null,
        };
      }

      return {
        def,
        phase: 'closed',
        isOpen: false,
        isActive: false,
        localTime,
        phaseLabel: 'Closed',
        holidayName: isEarlyClose ? todayHoliday?.name : undefined,
        isEarlyClose,
        detail: `Opens in ${formatDurationMinutes(minsToOpen)}`,
        sessionProgress: null,
      };
    }

    // 3d. Extended after-hours (not on early close days)
    if (
      !isEarlyClose &&
      def.afterHoursEndMinute !== undefined &&
      localMinutes >= effectiveClose &&
      localMinutes < def.afterHoursEndMinute
    ) {
      return {
        def,
        phase: 'after-hours',
        isOpen: false,
        isActive: true,
        localTime,
        phaseLabel: 'After',
        detail: `After-hours · Ends in ${formatDurationMinutes(def.afterHoursEndMinute - localMinutes)}`,
        sessionProgress: null,
      };
    }

    // 3e. Overnight closed after close
    const minsUntilOpen = getMinutesUntilNextOpen(def, year, month, day, localMinutes, false);
    return {
      def,
      phase: 'closed',
      isOpen: false,
      isActive: false,
      localTime,
      phaseLabel: 'Closed',
      detail: `Opens in ${formatDurationMinutes(minsUntilOpen)}`,
      sessionProgress: null,
    };
  } catch {
    return {
      def,
      phase: 'closed',
      isOpen: false,
      isActive: false,
      localTime: '--:--',
      phaseLabel: 'Closed',
      detail: 'Closed',
      sessionProgress: null,
    };
  }
}

// ── Sorting & Aggregate Market Cap Metrics ───────────────────────────────────

const PHASE_SORT_PRIORITY: Record<SessionPhase, number> = {
  'closing-soon': 0,
  open: 1,
  lunch: 2,
  'opening-soon': 3,
  'pre-market': 4,
  'after-hours': 5,
  holiday: 6,
  closed: 7,
};

export function sortSessionsByActivity(sessions: SessionStatus[]): SessionStatus[] {
  return [...sessions].sort((a, b) => {
    const pDiff = PHASE_SORT_PRIORITY[a.phase] - PHASE_SORT_PRIORITY[b.phase];
    if (pDiff !== 0) return pDiff;
    return b.def.marketCapUsdT - a.def.marketCapUsdT;
  });
}

export function summarizeMarketCaps(sessions: SessionStatus[]): MarketCapSummary {
  let totalCapUsdT = 0;
  let openCapUsdT = 0;
  let lunchCapUsdT = 0;
  let extendedCapUsdT = 0;
  let openCount = 0;
  let lunchCount = 0;
  let extendedCount = 0;
  let holidayCount = 0;

  for (const s of sessions) {
    totalCapUsdT += s.def.marketCapUsdT;
    if (s.isOpen) {
      openCapUsdT += s.def.marketCapUsdT;
      openCount += 1;
    } else if (s.phase === 'lunch') {
      lunchCapUsdT += s.def.marketCapUsdT;
      lunchCount += 1;
    } else if (s.isActive) {
      extendedCapUsdT += s.def.marketCapUsdT;
      extendedCount += 1;
    } else if (s.phase === 'holiday') {
      holidayCount += 1;
    }
  }

  const openPct = totalCapUsdT > 0 ? Math.round((openCapUsdT / totalCapUsdT) * 100) : 0;
  const lunchPct = totalCapUsdT > 0 ? Math.round((lunchCapUsdT / totalCapUsdT) * 100) : 0;
  const extendedPct = totalCapUsdT > 0 ? Math.round((extendedCapUsdT / totalCapUsdT) * 100) : 0;

  return {
    totalCapUsdT,
    openCapUsdT,
    lunchCapUsdT,
    extendedCapUsdT,
    openPct,
    lunchPct,
    extendedPct,
    openCount,
    lunchCount,
    extendedCount,
    holidayCount,
  };
}
