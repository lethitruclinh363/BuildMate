import { useCallback, useEffect, useRef, useState } from 'react';
import { queryCache, type QueryCacheOptions, CACHE_TTL } from '@/lib/cache';

export interface UseCachedQueryOptions<T> extends QueryCacheOptions {
  enabled?: boolean;
  onSuccess?: (data: T) => void;
  onError?: (err: unknown) => void;
}

export type CacheQueryKey = string | (string | number | boolean | undefined | null)[];

export function useCachedQuery<T>(
  rawKey: CacheQueryKey,
  fetcher: () => Promise<T>,
  options: UseCachedQueryOptions<T> = {}
) {
  const key = Array.isArray(rawKey) ? rawKey.filter((k) => k !== undefined && k !== null).join(':') : rawKey;
  const {
    enabled = true,
    staleTime = CACHE_TTL.ORDERS,
    gcTime,
    onSuccess,
    onError,
  } = options;

  const [data, setData] = useState<T | undefined>(() => queryCache.get<T>(key));
  const [loading, setLoading] = useState<boolean>(() => {
    if (!enabled) return false;
    const cached = queryCache.get<T>(key);
    return cached === undefined;
  });
  const [error, setError] = useState<unknown | null>(null);

  const fetcherRef = useRef(fetcher);
  fetcherRef.current = fetcher;

  const onSuccessRef = useRef(onSuccess);
  onSuccessRef.current = onSuccess;

  const onErrorRef = useRef(onError);
  onErrorRef.current = onError;

  const execute = useCallback(
    async (force = false) => {
      if (!enabled || !key) return;

      const cached = queryCache.get<T>(key);
      const isFresh = queryCache.isFresh(key, staleTime);

      if (cached !== undefined) {
        setData(cached);
        if (isFresh && !force) {
          setLoading(false);
          return cached;
        }
      } else {
        setLoading(true);
      }

      try {
        setError(null);
        const result = await queryCache.fetch<T>(key, () => fetcherRef.current(), {
          staleTime,
          gcTime,
          force,
        });
        setData(result);
        onSuccessRef.current?.(result);
        return result;
      } catch (err) {
        setError(err);
        onErrorRef.current?.(err);
      } finally {
        setLoading(false);
      }
    },
    [key, enabled, staleTime, gcTime]
  );

  useEffect(() => {
    void execute();

    const unsubscribe = queryCache.subscribe((changedKey) => {
      if (changedKey === '*' || changedKey === key) {
        const next = queryCache.get<T>(key);
        if (next !== undefined) {
          setData(next);
        } else {
          void execute(true);
        }
      }
    });

    return unsubscribe;
  }, [key, execute]);

  const refetch = useCallback(() => execute(true), [execute]);

  return {
    data,
    loading,
    error,
    refetch,
    setData: (updater: T | ((prev: T | undefined) => T)) => {
      setData((prev) => {
        const next = typeof updater === 'function' ? (updater as (p: T | undefined) => T)(prev) : updater;
        queryCache.set(key, next, gcTime);
        return next;
      });
    },
  };
}
