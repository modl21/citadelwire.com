import type { NostrEvent } from '@nostrify/nostrify';
import type { PostType } from '@/hooks/useCitadelFeed';

const CITADEL_PUBKEY = '01d077c7b21bfee89a6883edabcd408ef324e9ab431f46bf57d5860430bcb97c';

export interface ArchiveMonthMeta {
  month: string;
  count: number;
  newest: number;
  oldest: number;
  file: string;
}

export interface ArchiveIndex {
  version: number;
  updatedAt: number;
  totalPosts: number;
  months: ArchiveMonthMeta[];
}

export interface ArchiveSearchEntry {
  id: string;
  slug: string;
  created_at: number;
  type: PostType;
  month: string;
  title: string;
  snippet: string;
  text: string;
}

let cachedIndexPromise: Promise<ArchiveIndex | null> | null = null;
let cachedSearchPromise: Promise<ArchiveSearchEntry[]> | null = null;
let cachedLatestPromise: Promise<NostrEvent[]> | null = null;
const monthCache = new Map<string, Promise<NostrEvent[]>>();

function isValidEvent(item: unknown): item is NostrEvent {
  if (!item || typeof item !== 'object') return false;
  const candidate = item as Partial<NostrEvent>;
  return (
    typeof candidate.id === 'string' &&
    candidate.pubkey === CITADEL_PUBKEY &&
    typeof candidate.created_at === 'number' &&
    candidate.kind === 1 &&
    Array.isArray(candidate.tags) &&
    typeof candidate.content === 'string' &&
    typeof candidate.sig === 'string'
  );
}

export function getUtcMonthFromUnix(unixSeconds: number): string {
  const d = new Date(unixSeconds * 1000);
  const year = d.getUTCFullYear();
  const month = String(d.getUTCMonth() + 1).padStart(2, '0');
  return `${year}-${month}`;
}

export function fetchLatestFeedSnapshot(): Promise<NostrEvent[]> {
  if (!cachedLatestPromise) {
    cachedLatestPromise = fetch('/latest-feed.json', { signal: AbortSignal.timeout(4000) })
      .then((res) => (res.ok ? res.json() : []))
      .then((data: unknown) => (Array.isArray(data) ? data.filter(isValidEvent) : []))
      .catch(() => []);
  }
  return cachedLatestPromise;
}

export function fetchArchiveIndex(): Promise<ArchiveIndex | null> {
  if (!cachedIndexPromise) {
    cachedIndexPromise = fetch('/archive/index.json', { signal: AbortSignal.timeout(4000) })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: unknown) => {
        if (!data || typeof data !== 'object') return null;
        const candidate = data as Partial<ArchiveIndex>;
        if (!Array.isArray(candidate.months)) return null;
        return {
          version: typeof candidate.version === 'number' ? candidate.version : 1,
          updatedAt: typeof candidate.updatedAt === 'number' ? candidate.updatedAt : 0,
          totalPosts: typeof candidate.totalPosts === 'number' ? candidate.totalPosts : 0,
          months: candidate.months,
        };
      })
      .catch(() => null);
  }
  return cachedIndexPromise;
}

export function fetchArchiveMonth(month: string): Promise<NostrEvent[]> {
  if (!/^\d{4}-\d{2}$/.test(month)) return Promise.resolve([]);
  const existing = monthCache.get(month);
  if (existing) return existing;

  const promise = fetchArchiveIndex()
    .then((index) => {
      if (!index || !index.months.some((m) => m.month === month)) return [];
      return fetch(`/archive/${month}.json`, { signal: AbortSignal.timeout(6000) })
        .then((res) => (res.ok ? res.json() : []))
        .then((data: unknown) => (Array.isArray(data) ? data.filter(isValidEvent) : []));
    })
    .catch(() => []);

  monthCache.set(month, promise);
  return promise;
}

export function fetchArchiveSearchIndex(): Promise<ArchiveSearchEntry[]> {
  if (!cachedSearchPromise) {
    cachedSearchPromise = fetch('/archive/search-index.json', { signal: AbortSignal.timeout(6000) })
      .then((res) => (res.ok ? res.json() : []))
      .then((data: unknown) => (Array.isArray(data) ? (data as ArchiveSearchEntry[]) : []))
      .catch(() => []);
  }
  return cachedSearchPromise;
}

export interface ArchiveEventPointer {
  id?: string;
  idPrefix?: string;
  createdAt?: number;
}

function matchPointer(events: NostrEvent[], pointer: ArchiveEventPointer): NostrEvent | null {
  if (pointer.id) {
    return events.find((e) => e.id === pointer.id) ?? null;
  }
  if (pointer.createdAt) {
    return events.find((e) => e.created_at === pointer.createdAt) ?? null;
  }
  if (pointer.idPrefix) {
    return events.find((e) => e.id.startsWith(pointer.idPrefix!)) ?? null;
  }
  return null;
}

/**
 * Look up a CITADEL WIRE post in the static CDN archive (/latest-feed.json and
 * /archive/YYYY-MM.json) so post permalinks load instantaneously and remain
 * accessible even when Nostr relays are unreachable or pruned.
 */
export async function findEventInStaticArchive(pointer: ArchiveEventPointer): Promise<NostrEvent | null> {
  // 1. Fast check in the latest 100 snapshot
  const latest = await fetchLatestFeedSnapshot();
  const fromLatest = matchPointer(latest, pointer);
  if (fromLatest) return fromLatest;

  // 2. Direct O(1) month shard lookup when permalink encodes createdAt (/posts/YYYY-MM-DD-HHMMSS)
  if (pointer.createdAt) {
    const month = getUtcMonthFromUnix(pointer.createdAt);
    const monthEvents = await fetchArchiveMonth(month);
    const fromMonth = matchPointer(monthEvents, pointer);
    if (fromMonth) return fromMonth;
    return null;
  }

  // 3. Fallback for hex id / idPrefix lookups via the compact search index -> exact month shard
  if (pointer.id || pointer.idPrefix) {
    const searchIndex = await fetchArchiveSearchIndex();
    const hit = pointer.id
      ? searchIndex.find((entry) => entry.id === pointer.id)
      : searchIndex.find((entry) => entry.id.startsWith(pointer.idPrefix!));
    if (hit?.month) {
      const monthEvents = await fetchArchiveMonth(hit.month);
      return matchPointer(monthEvents, pointer);
    }
  }

  return null;
}
