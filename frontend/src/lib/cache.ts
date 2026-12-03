type CacheEntry<T = unknown> = {
  data: T;
  timestamp: number;
  inflight: Promise<T> | null;
  gcTimer?: ReturnType<typeof setTimeout>;
};

export interface QueryCacheOptions {
  staleTime?: number;
  gcTime?: number;
  force?: boolean;
}

export const CACHE_TTL = {
  PROFILE: 5 * 60 * 1000, // 5 min
  CATALOG: 5 * 60 * 1000, // 5 min
  ORDERS: 30 * 1000, // 30 sec
  DASHBOARD: 15 * 1000, // 15 sec
  NOTIFICATIONS: 10 * 1000, // 10 sec
  CHAT_ROOMS: 15 * 1000, // 15 sec
  FINANCIAL: 5 * 1000, // 5 sec (strictly fresh, never blind cache)
} as const;

class QueryCache {
  private cache = new Map<string, CacheEntry>();
  private listeners = new Set<(key: string) => void>();

  get<T>(key: string): T | undefined {
    const entry = this.cache.get(key);
    return entry ? (entry.data as T) : undefined;
  }

  isFresh(key: string, staleTime: number = CACHE_TTL.ORDERS): boolean {
    const entry = this.cache.get(key);
    if (!entry) return false;
    return Date.now() - entry.timestamp < staleTime;
  }

  async fetch<T>(
    key: string,
    fetcher: () => Promise<T>,
    options: QueryCacheOptions = {}
  ): Promise<T> {
    const { staleTime = CACHE_TTL.ORDERS, gcTime = 5 * 60 * 1000, force = false } = options;
    const existing = this.cache.get(key);

    // If fresh and not forced, return cached data immediately
    if (!force && existing && existing.data !== undefined && Date.now() - existing.timestamp < staleTime) {
      return existing.data as T;
    }

    // Reuse inflight promise to deduplicate simultaneous requests
    if (existing?.inflight) {
      return existing.inflight as Promise<T>;
    }

    if (existing?.gcTimer) {
      clearTimeout(existing.gcTimer);
    }

    const inflight = fetcher()
      .then((data) => {
        const gcTimer = setTimeout(() => {
          this.cache.delete(key);
        }, gcTime);

        this.cache.set(key, {
          data,
          timestamp: Date.now(),
          inflight: null,
          gcTimer,
        });

        this.notify(key);
        return data;
      })
      .catch((err) => {
        // If fetcher fails, clear inflight; preserve existing data if any
        if (existing) {
          existing.inflight = null;
        } else {
          this.cache.delete(key);
        }
        throw err;
      });

    this.cache.set(key, {
      data: existing?.data,
      timestamp: existing?.timestamp || 0,
      inflight,
    });

    return inflight;
  }

  set<T>(key: string, data: T, gcTime: number = 5 * 60 * 1000): void {
    const existing = this.cache.get(key);
    if (existing?.gcTimer) clearTimeout(existing.gcTimer);

    const gcTimer = setTimeout(() => {
      this.cache.delete(key);
    }, gcTime);

    this.cache.set(key, {
      data,
      timestamp: Date.now(),
      inflight: null,
      gcTimer,
    });
    this.notify(key);
  }

  invalidate(patternOrKey?: string): void {
    if (!patternOrKey) {
      this.clear();
      return;
    }

    const isWildcard = patternOrKey.endsWith('*');
    const prefix = isWildcard ? patternOrKey.slice(0, -1) : patternOrKey;

    for (const key of this.cache.keys()) {
      if (isWildcard ? key.startsWith(prefix) : key === prefix) {
        const entry = this.cache.get(key);
        if (entry?.gcTimer) clearTimeout(entry.gcTimer);
        this.cache.delete(key);
        this.notify(key);
      }
    }
  }

  clear(): void {
    for (const entry of this.cache.values()) {
      if (entry.gcTimer) clearTimeout(entry.gcTimer);
    }
    this.cache.clear();
    this.notify('*');
  }

  subscribe(listener: (key: string) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private notify(key: string): void {
    for (const listener of this.listeners) {
      try {
        listener(key);
      } catch {
        /* ignore */
      }
    }
  }
}

export const queryCache = new QueryCache();
