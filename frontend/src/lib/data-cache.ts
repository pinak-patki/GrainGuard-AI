"use client";

/**
 * Lightweight bounded in-memory Stale-While-Revalidate (SWR) cache.
 *
 * Uses a strictly capped LRU Map (max 24 entries, 60s TTL) with zero
 * sessionStorage duplication or background polling so browser RAM & CPU stay low.
 */

interface CacheEntry<T = unknown> {
  data: T;
  timestamp: number;
}

const DEFAULT_TTL_MS = 60_000;
const MAX_CACHE_ENTRIES = 24;

const memoryCache = new Map<string, CacheEntry>();
const inflightRequests = new Map<string, Promise<unknown>>();

function tokenScope(accessToken?: string): string {
  if (!accessToken) return "anon";
  return accessToken.slice(-16);
}

export function buildCacheKey(path: string, accessToken?: string): string {
  return `${tokenScope(accessToken)}:${path}`;
}

export function readCachedQuery<T>(
  path: string,
  accessToken?: string,
  maxAgeMs = DEFAULT_TTL_MS
): T | null {
  const key = buildCacheKey(path, accessToken);
  const now = Date.now();
  const entry = memoryCache.get(key);
  if (!entry) return null;

  if (now - entry.timestamp > maxAgeMs) {
    memoryCache.delete(key);
    return null;
  }

  // Refresh LRU recency
  memoryCache.delete(key);
  memoryCache.set(key, entry);
  return entry.data as T;
}

export function writeCachedQuery<T>(path: string, data: T, accessToken?: string): void {
  const key = buildCacheKey(path, accessToken);
  if (memoryCache.has(key)) {
    memoryCache.delete(key);
  } else if (memoryCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = memoryCache.keys().next().value;
    if (oldestKey !== undefined) {
      memoryCache.delete(oldestKey);
    }
  }
  memoryCache.set(key, { data, timestamp: Date.now() });
}

export function invalidateQueryCache(prefix?: string): void {
  if (!prefix) {
    memoryCache.clear();
    return;
  }

  for (const key of Array.from(memoryCache.keys())) {
    const colonIdx = key.indexOf(":");
    const path = colonIdx >= 0 ? key.slice(colonIdx + 1) : key;
    if (path.startsWith(prefix)) {
      memoryCache.delete(key);
    }
  }
}

export function getInflightRequest<T>(key: string): Promise<T> | undefined {
  return inflightRequests.get(key) as Promise<T> | undefined;
}

export function setInflightRequest<T>(key: string, promise: Promise<T>): void {
  inflightRequests.set(key, promise);
  const cleanup = () => {
    if (inflightRequests.get(key) === promise) {
      inflightRequests.delete(key);
    }
  };
  // Attach both fulfillment and rejection handlers so cleanup never spawns an unhandled rejection.
  promise.then(cleanup, cleanup);
}
