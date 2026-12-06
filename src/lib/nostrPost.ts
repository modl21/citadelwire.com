import { useMemo } from 'react';
import { useNostr } from '@nostrify/react';
import { useQuery } from '@tanstack/react-query';
import type { NostrEvent, NostrFilter } from '@nostrify/nostrify';
import { nip19 } from 'nostr-tools';
import { CITADEL_FEED_RELAYS, CITADEL_PUBKEY } from '@/hooks/useCitadelFeed';
import { findEventInStaticArchive } from '@/lib/archiveClient';
import { readCachedCitadelPosts } from '@/lib/citadelFeedStore';

declare global {
  interface Window {
    __CITADEL_CANONICAL_PATH__?: string;
  }
}

const POST_ID_PREFIX_LENGTH = 16;
const HEX_EVENT_ID_RE = /^[0-9a-f]{8,64}$/i;
const UTC_POST_SLUG_RE = /^(\d{4})-(\d{2})-(\d{2})-(\d{2})(\d{2})(\d{2})$/;

export interface PostPointer {
  id?: string;
  idPrefix?: string;
  createdAt?: number;
  author?: string;
  relays: string[];
}

function padUtcPart(value: number): string {
  return value.toString().padStart(2, '0');
}

export function getPostIdPrefix(event: NostrEvent): string {
  return event.id.slice(0, POST_ID_PREFIX_LENGTH);
}

export function getPostUtcSlug(event: NostrEvent): string {
  const date = new Date(event.created_at * 1000);
  const year = date.getUTCFullYear();
  const month = padUtcPart(date.getUTCMonth() + 1);
  const day = padUtcPart(date.getUTCDate());
  const hour = padUtcPart(date.getUTCHours());
  const minute = padUtcPart(date.getUTCMinutes());
  const second = padUtcPart(date.getUTCSeconds());

  return `${year}-${month}-${day}-${hour}${minute}${second}`;
}

export function encodePostPath(event: NostrEvent): string {
  return `/posts/${getPostUtcSlug(event)}`;
}

export function getCanonicalPathFromDocument(): string | undefined {
  if (typeof document !== 'undefined') {
    const metaPath = document.querySelector<HTMLMetaElement>('meta[name="citadel:canonical-path"]')?.content;
    if (metaPath) return metaPath;
  }
  if (typeof window !== 'undefined' && window.__CITADEL_CANONICAL_PATH__) {
    return window.__CITADEL_CANONICAL_PATH__;
  }
  return undefined;
}

export function parsePostPointer(identifier: string | undefined): PostPointer | null {
  if (!identifier) {
    const canonicalIdentifier = getCanonicalPathFromDocument()?.match(/^\/posts\/([^/?#]+)/)?.[1];
    if (canonicalIdentifier) return parsePostPointer(canonicalIdentifier);
  }

  if (!identifier) return null;

  const utcSlug = identifier.match(UTC_POST_SLUG_RE);
  if (utcSlug) {
    const [, year, month, day, hour, minute, second] = utcSlug;
    const createdAt = Math.floor(Date.UTC(
      Number.parseInt(year, 10),
      Number.parseInt(month, 10) - 1,
      Number.parseInt(day, 10),
      Number.parseInt(hour, 10),
      Number.parseInt(minute, 10),
      Number.parseInt(second, 10),
    ) / 1000);

    return {
      createdAt,
      author: CITADEL_PUBKEY,
      relays: CITADEL_FEED_RELAYS,
    };
  }

  if (HEX_EVENT_ID_RE.test(identifier)) {
    const normalized = identifier.toLowerCase();
    return normalized.length === 64
      ? {
          id: normalized,
          author: CITADEL_PUBKEY,
          relays: CITADEL_FEED_RELAYS,
        }
      : {
          idPrefix: normalized,
          author: CITADEL_PUBKEY,
          relays: CITADEL_FEED_RELAYS,
        };
  }

  try {
    const decoded = nip19.decode(identifier);

    if (decoded.type === 'note') {
      return {
        id: decoded.data,
        relays: CITADEL_FEED_RELAYS,
      };
    }

    if (decoded.type === 'nevent') {
      return {
        id: decoded.data.id,
        author: decoded.data.author,
        relays: decoded.data.relays && decoded.data.relays.length > 0 ? decoded.data.relays : CITADEL_FEED_RELAYS,
      };
    }

    return null;
  } catch {
    return null;
  }
}

export function getPreferredRelay(event: NostrEvent): string {
  const relayHint = event.tags.find(([name, , relay]) => name === 'e' && relay?.startsWith('wss://'))?.[2];
  return relayHint ?? CITADEL_FEED_RELAYS[0];
}

export function getEventCoordinate(event: NostrEvent): string | null {
  if (event.kind < 30000 || event.kind >= 40000) return null;
  const identifier = event.tags.find(([name]) => name === 'd')?.[1];
  if (!identifier) return null;
  return `${event.kind}:${event.pubkey}:${identifier}`;
}

export function buildEventReferenceTags(event: NostrEvent, relay = getPreferredRelay(event)): string[][] {
  const tags: string[][] = [
    ['e', event.id, relay, event.pubkey],
    ['p', event.pubkey, relay],
    ['k', String(event.kind)],
  ];

  const coordinate = getEventCoordinate(event);
  if (coordinate) {
    tags.push(['a', coordinate, relay, event.pubkey]);
  }

  return tags;
}

export function getReplyRootId(event: NostrEvent): string {
  const root = event.tags.find(([name, , , marker]) => name === 'e' && marker === 'root')?.[1];
  return root ?? event.id;
}

export function getDirectReplyId(event: NostrEvent): string {
  const markedReply = event.tags.find(([name, , , marker]) => name === 'e' && marker === 'reply')?.[1];
  if (markedReply) return markedReply;

  const eTags = event.tags.filter(([name]) => name === 'e');
  const lastETag = eTags[eTags.length - 1]?.[1];
  return lastETag ?? event.id;
}

export function getEventTitle(event: NostrEvent): string {
  const firstLine = event.content
    .split('\n')
    .map((line) => line.trim())
    .find(Boolean);

  if (!firstLine) return 'CITADEL WIRE post';
  return firstLine.length > 92 ? `${firstLine.slice(0, 89)}…` : firstLine;
}

function matchPointerInEvents(events: NostrEvent[], pointer: PostPointer): NostrEvent | null {
  if (pointer.id) {
    return events.find((candidate) => candidate.id === pointer.id) ?? null;
  }
  if (pointer.createdAt) {
    return events.find((candidate) => candidate.created_at === pointer.createdAt) ?? null;
  }
  if (pointer.idPrefix) {
    return events.find((candidate) => candidate.id.startsWith(pointer.idPrefix!)) ?? null;
  }
  return null;
}

/** Resolve with the first non-null NostrEvent from any parallel source, or null once all finish. */
function raceFirstFound(promises: Promise<NostrEvent | null>[]): Promise<NostrEvent | null> {
  return new Promise((resolve) => {
    let remaining = promises.length;
    if (remaining === 0) {
      resolve(null);
      return;
    }
    let settled = false;
    for (const p of promises) {
      p.then((value) => {
        if (!settled && value) {
          settled = true;
          resolve(value);
          return;
        }
        remaining--;
        if (!settled && remaining === 0) {
          settled = true;
          resolve(null);
        }
      }).catch(() => {
        remaining--;
        if (!settled && remaining === 0) {
          settled = true;
          resolve(null);
        }
      });
    }
  });
}

export function useNostrEvent(pointer: PostPointer | null, initialEvent?: NostrEvent) {
  const { nostr } = useNostr();
  const relayListKey = pointer?.relays?.join('|') ?? '';
  const lookupKey = pointer?.id ?? pointer?.idPrefix ?? (pointer?.createdAt ? `utc:${pointer.createdAt}` : '');
  const relayGroup = useMemo(() => {
    const relays = pointer?.relays && pointer.relays.length > 0 ? pointer.relays : CITADEL_FEED_RELAYS;
    return nostr.group(Array.from(new Set([...relays, ...CITADEL_FEED_RELAYS])));
  }, [nostr, relayListKey]);

  return useQuery<NostrEvent | null>({
    queryKey: ['nostr', 'event', lookupKey, pointer?.author ?? '', relayListKey],
    queryFn: async ({ signal }) => {
      if (!pointer?.id && !pointer?.idPrefix && !pointer?.createdAt) return initialEvent ?? null;

      const filter: NostrFilter = {
        kinds: [1],
        limit: pointer.id ? 1 : 100,
      };

      if (pointer.id) {
        filter.ids = [pointer.id];
      }

      if (pointer.createdAt) {
        // Nostr relay implementations can treat since/until boundaries differently.
        // Use a tiny window around the permalink timestamp so direct post URLs don't
        // fail to resolve when a relay interprets equal since/until as an empty range.
        filter.since = pointer.createdAt - 1;
        filter.until = pointer.createdAt + 1;
        filter.limit = 20;
      }

      if (pointer.author) {
        filter.authors = [pointer.author];
      }

      const isCitadelAuthor = !pointer.author || pointer.author === CITADEL_PUBKEY;
      const relayAbort = new AbortController();
      const onParentAbort = () => relayAbort.abort();
      signal.addEventListener('abort', onParentAbort, { once: true });

      try {
        const sources: Promise<NostrEvent | null>[] = [];

        if (isCitadelAuthor) {
          // 1. Local IndexedDB cache (<5ms for returning visitors)
          sources.push(
            readCachedCitadelPosts()
              .then((cached) => matchPointerInEvents(cached, pointer))
              .catch(() => null),
          );
          // 2. Static CDN snapshot (/latest-feed.json) + monthly shard (/archive/YYYY-MM.json) (~30ms)
          sources.push(
            findEventInStaticArchive({
              id: pointer.id,
              idPrefix: pointer.idPrefix,
              createdAt: pointer.createdAt,
            }).catch(() => null),
          );
        }

        // 3. Live Nostr relays in parallel (zero added latency for brand-new posts)
        const relaySignal = typeof AbortSignal.any === 'function'
          ? AbortSignal.any([relayAbort.signal, AbortSignal.timeout(10000)])
          : relayAbort.signal;
        sources.push(
          relayGroup
            .query([filter], { signal: relaySignal })
            .then((events) => matchPointerInEvents(events, pointer))
            .catch(() => null),
        );

        const found = await raceFirstFound(sources);
        // Cancel relay query if static/cache won the race
        relayAbort.abort();
        return found ?? initialEvent ?? null;
      } finally {
        signal.removeEventListener('abort', onParentAbort);
      }
    },
    enabled: Boolean(pointer?.id || pointer?.idPrefix || pointer?.createdAt),
    initialData: initialEvent,
    staleTime: initialEvent ? 10 * 1000 : 60 * 1000,
    gcTime: 10 * 60 * 1000,
    retry: 2,
    retryDelay: (attemptIndex) => Math.min(1000 * 2 ** attemptIndex, 4000),
  });
}
