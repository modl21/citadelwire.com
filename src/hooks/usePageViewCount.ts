import { useEffect, useRef } from 'react';
import type { NostrEvent } from '@nostrify/nostrify';
import { useNostr } from '@nostrify/react';
import { NLogin, NUser } from '@nostrify/react/login';
import { useQuery, useQueryClient, type QueryKey } from '@tanstack/react-query';
import { generateSecretKey, nip19 } from 'nostr-tools';

export const PAGE_VIEW_COUNTER_KIND = 3927;
export const HOME_PAGE_VIEW_ID = 'com.citadelwire.page-views.home';

const CANONICAL_SITE_URL = 'https://citadelwire.com/';
const VISITOR_SECRET_STORAGE_KEY = 'citadel-wire:page-view-visitor-secret';
const LAST_COUNT_KEY_PREFIX = 'citadel-wire:page-view-last-count:';
const LAST_PUBLISH_KEY_PREFIX = 'citadel-wire:page-view-last-published:';

const OUTLIER_TOLERANCE_WHEN_FLAT = 3;
const MAX_JUMP_ABOVE_MEDIAN = 50;
const PUBLISH_COOLDOWN_MS = 30 * 60 * 1000; // Count at most once per 30m per device
const ACTIVE_WINDOW_SEC = 30 * 60; // 30-minute active readers window
const LIVE_REFRESH_MS = 5 * 60 * 1000; // Subtle 5-minute background refresh

type NostrClient = ReturnType<typeof useNostr>['nostr'];

interface ParsedSample {
  pubkey: string;
  createdAt: number;
  count: number;
}

export interface PageViewSnapshot {
  count: number;
  sampledTotals: number[];
  sampledEvents: number;
  activeReaders30m: number;
  visitsPerHour: number | null;
}

function getTagValue(event: NostrEvent, tagName: string): string | undefined {
  return event.tags.find(([name]) => name === tagName)?.[1];
}

function parseCount(content: string): number | null {
  const normalized = content.trim();
  if (!/^\d+$/.test(normalized)) return null;
  const count = Number.parseInt(normalized, 10);
  return Number.isSafeInteger(count) && count >= 0 ? count : null;
}

function sanitizeCanonicalUrl(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol === 'https:' && parsed.hostname.endsWith('citadelwire.com')) {
      return `${parsed.origin}${parsed.pathname}`;
    }
  } catch {
    // Fall back to canonical root URL
  }
  return CANONICAL_SITE_URL;
}

function readCachedCount(pageId: string): number | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(`${LAST_COUNT_KEY_PREFIX}${pageId}`);
    if (!raw) return null;
    const parsed = Number.parseInt(raw, 10);
    return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
  } catch {
    return null;
  }
}

function writeCachedCount(pageId: string, count: number): void {
  if (typeof window === 'undefined' || !Number.isSafeInteger(count) || count <= 0) return;
  try {
    const existing = readCachedCount(pageId) ?? 0;
    if (count >= existing) {
      window.localStorage.setItem(`${LAST_COUNT_KEY_PREFIX}${pageId}`, String(count));
    }
  } catch {
    // Ignore storage write errors
  }
}

function wasRecentlyPublished(pageId: string, nowMs: number): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const raw = window.localStorage.getItem(`${LAST_PUBLISH_KEY_PREFIX}${pageId}`);
    if (!raw) return false;
    const lastMs = Number.parseInt(raw, 10);
    return Number.isFinite(lastMs) && nowMs - lastMs < PUBLISH_COOLDOWN_MS;
  } catch {
    return false;
  }
}

function markPublishedNow(pageId: string, nowMs: number): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(`${LAST_PUBLISH_KEY_PREFIX}${pageId}`, String(nowMs));
  } catch {
    // Ignore storage write errors
  }
}

function quantile(sortedValues: number[], ratio: number): number {
  if (sortedValues.length === 1) return sortedValues[0];
  const position = (sortedValues.length - 1) * ratio;
  const lowerIndex = Math.floor(position);
  const upperIndex = Math.ceil(position);
  const lowerValue = sortedValues[lowerIndex];
  const upperValue = sortedValues[upperIndex];
  if (lowerIndex === upperIndex) return lowerValue;
  const weight = position - lowerIndex;
  return lowerValue + (upperValue - lowerValue) * weight;
}

function filterOutlierSamples(samples: ParsedSample[]): ParsedSample[] {
  if (samples.length < 4) return samples;

  const sortedValues = samples.map((s) => s.count).sort((a, b) => a - b);
  const median = quantile(sortedValues, 0.5);
  const q1 = quantile(sortedValues, 0.25);
  const q3 = quantile(sortedValues, 0.75);
  const iqr = q3 - q1;

  if (iqr === 0) {
    const filtered = samples.filter((s) => Math.abs(s.count - median) <= OUTLIER_TOLERANCE_WHEN_FLAT);
    return filtered.length > 0 ? filtered : samples;
  }

  const lowerBound = q1 - 1.5 * iqr;
  const upperBound = Math.min(q3 + 1.5 * iqr, median + Math.max(MAX_JUMP_ABOVE_MEDIAN, 3 * iqr));
  const filtered = samples.filter((s) => s.count >= lowerBound && s.count <= upperBound);
  return filtered.length > 0 ? filtered : samples;
}

function getSnapshotFromEvents(events: NostrEvent[], pageId: string): PageViewSnapshot {
  const nowSec = Math.floor(Date.now() / 1000);
  const activeCutoffSec = nowSec - ACTIVE_WINDOW_SEC;

  // Deduplicate to at most 1 vote (the latest valid event) per unique pubkey so a single
  // actor cannot flood the recent window and bypass IQR outlier filtering.
  const latestByPubkey = new Map<string, ParsedSample>();
  const activePubkeys = new Set<string>();

  const sortedEvents = [...events].sort((a, b) => b.created_at - a.created_at);
  for (const event of sortedEvents) {
    if (event.kind !== PAGE_VIEW_COUNTER_KIND) continue;
    if (getTagValue(event, 'd') !== pageId) continue;

    const count = parseCount(event.content);
    if (count === null || count <= 0) continue;

    if (event.created_at >= activeCutoffSec && event.created_at <= nowSec + 120) {
      activePubkeys.add(event.pubkey);
    }

    if (!latestByPubkey.has(event.pubkey)) {
      latestByPubkey.set(event.pubkey, {
        pubkey: event.pubkey,
        createdAt: event.created_at,
        count,
      });
    }
  }

  const distinctSamples = Array.from(latestByPubkey.values())
    .sort((a, b) => b.createdAt - a.createdAt)
    .slice(0, 30);

  if (distinctSamples.length === 0) {
    return {
      count: 0,
      sampledTotals: [],
      sampledEvents: 0,
      activeReaders30m: 1,
      visitsPerHour: null,
    };
  }

  // Compute robust current total from the most recent distinct-author window
  const recentWindow = distinctSamples.slice(0, 12);
  const filteredRecent = filterOutlierSamples(recentWindow);
  const count = Math.max(...filteredRecent.map((s) => s.count));

  // Estimate visits/hour pace across all non-outlier distinct samples
  const filteredAll = filterOutlierSamples(distinctSamples).sort((a, b) => a.createdAt - b.createdAt);
  let visitsPerHour: number | null = null;
  if (filteredAll.length >= 2) {
    const oldest = filteredAll[0];
    const newest = filteredAll[filteredAll.length - 1];
    const elapsedHours = (newest.createdAt - oldest.createdAt) / 3600;
    const delta = newest.count - oldest.count;
    if (elapsedHours >= 5 / 60 && delta > 0) {
      visitsPerHour = Math.max(1, Math.round(delta / elapsedHours));
    }
  }

  return {
    count,
    sampledTotals: filteredRecent.map((s) => s.count),
    sampledEvents: distinctSamples.length,
    activeReaders30m: Math.max(1, activePubkeys.size),
    visitsPerHour,
  };
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function hexToBytes(hex: string): Uint8Array {
  const normalized = hex.trim().toLowerCase();
  if (!/^[0-9a-f]+$/.test(normalized) || normalized.length % 2 !== 0) {
    throw new Error('Invalid visitor secret key');
  }
  const bytes = new Uint8Array(normalized.length / 2);
  for (let index = 0; index < bytes.length; index += 1) {
    const offset = index * 2;
    const byte = Number.parseInt(normalized.slice(offset, offset + 2), 16);
    if (Number.isNaN(byte)) {
      throw new Error('Invalid visitor secret key');
    }
    bytes[index] = byte;
  }
  return bytes;
}

function getVisitorSecretKey(): Uint8Array {
  const existingKey = window.localStorage.getItem(VISITOR_SECRET_STORAGE_KEY);
  if (existingKey) {
    try {
      return hexToBytes(existingKey);
    } catch {
      window.localStorage.removeItem(VISITOR_SECRET_STORAGE_KEY);
    }
  }
  const generatedKey = generateSecretKey();
  window.localStorage.setItem(VISITOR_SECRET_STORAGE_KEY, bytesToHex(generatedKey));
  return generatedKey;
}

async function publishPageViewEvent(
  nostr: NostrClient,
  nextCount: number,
  pageId: string,
  pageUrl: string,
): Promise<void> {
  const secretKey = getVisitorSecretKey();
  const login = NLogin.fromNsec(nip19.nsecEncode(secretKey));
  const user = NUser.fromNsecLogin(login);
  const canonicalUrl = sanitizeCanonicalUrl(pageUrl);

  const signedEvent = await user.signer.signEvent({
    kind: PAGE_VIEW_COUNTER_KIND,
    created_at: Math.floor(Date.now() / 1000),
    tags: [
      ['d', pageId],
      ['u', canonicalUrl],
      ['t', 'view-count'],
      ['t', 'citadel-wire'],
      ['alt', `Page view counter update for ${pageId}`],
    ],
    content: String(nextCount),
  });

  await nostr.event(signedEvent, { signal: AbortSignal.timeout(5000) });
}

export function usePageViewCount(pageId: string, pageUrl: string) {
  const { nostr } = useNostr();
  const queryClient = useQueryClient();
  const hasAttemptedPublishRef = useRef(false);
  const queryKey: QueryKey = ['page-view-count', pageId];
  const cachedCount = readCachedCount(pageId);

  const query = useQuery<PageViewSnapshot>({
    queryKey,
    queryFn: async () => {
      const events = await nostr.query([
        {
          kinds: [PAGE_VIEW_COUNTER_KIND],
          '#d': [pageId],
          limit: 50,
        },
      ]);

      const snapshot = getSnapshotFromEvents(events, pageId);
      const stored = readCachedCount(pageId) ?? 0;
      const resolvedCount = Math.max(snapshot.count, stored);
      if (resolvedCount > 0) {
        writeCachedCount(pageId, resolvedCount);
      }

      return {
        ...snapshot,
        count: resolvedCount,
      };
    },
    placeholderData:
      cachedCount !== null
        ? {
            count: cachedCount,
            sampledTotals: [cachedCount],
            sampledEvents: 0,
            activeReaders30m: 1,
            visitsPerHour: null,
          }
        : undefined,
    staleTime: LIVE_REFRESH_MS,
    gcTime: 24 * 60 * 60 * 1000,
    refetchInterval: LIVE_REFRESH_MS,
    refetchIntervalInBackground: false,
    retry: 1,
    refetchOnMount: false,
  });

  useEffect(() => {
    // Only publish after a live relay response succeeds with real baseline samples,
    // never on error or empty response (prevents publishing "1" on flaky mobile connections),
    // and enforce a 30-minute per-device cooldown so refreshes don't inflate visits.
    if (
      hasAttemptedPublishRef.current ||
      query.isLoading ||
      query.isPlaceholderData ||
      query.isError ||
      !query.data ||
      query.data.sampledEvents === 0 ||
      query.data.count <= 0
    ) {
      return;
    }

    hasAttemptedPublishRef.current = true;

    const nowMs = Date.now();
    if (wasRecentlyPublished(pageId, nowMs)) {
      return;
    }

    const nextCount = query.data.count + 1;
    markPublishedNow(pageId, nowMs);
    writeCachedCount(pageId, nextCount);

    void publishPageViewEvent(nostr, nextCount, pageId, pageUrl)
      .then(() => {
        queryClient.setQueryData<PageViewSnapshot>(queryKey, (current) => ({
          count: Math.max(current?.count ?? 0, nextCount),
          sampledTotals: [...(current?.sampledTotals ?? []), nextCount].slice(-12),
          sampledEvents: Math.min((current?.sampledEvents ?? 0) + 1, 30),
          activeReaders30m: Math.max(1, current?.activeReaders30m ?? 1),
          visitsPerHour: current?.visitsPerHour ?? null,
        }));
      })
      .catch((error: unknown) => {
        console.warn('Failed to publish page view event', error);
      });
  }, [
    nostr,
    pageId,
    pageUrl,
    query.data,
    query.isError,
    query.isLoading,
    query.isPlaceholderData,
    queryClient,
  ]);

  return {
    count: query.data?.count ?? cachedCount ?? 0,
    activeReaders30m: query.data?.activeReaders30m ?? 1,
    visitsPerHour: query.data?.visitsPerHour ?? null,
    isLoading: query.isLoading && cachedCount === null,
    isError: query.isError,
  };
}
