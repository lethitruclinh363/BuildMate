import { useCallback, useEffect, useState } from 'react';
import { getApiErrorMessage } from '@/services/api';
import { queryCache } from '@/lib/cache';

export function useAsync<T>(factory: () => Promise<T>, deps: unknown[] = [], cacheKey?: string) {
  const initialData = cacheKey ? (queryCache.get<T>(cacheKey) ?? null) : null;
  const [data, setData] = useState<T | null>(initialData);
  const [loading, setLoading] = useState(() => !initialData);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async (force = false) => {
    const hasData = cacheKey ? Boolean(queryCache.get<T>(cacheKey)) : Boolean(data);
    if (!hasData || force) setLoading(true);
    setError(null);
    try {
      const res = await factory();
      setData(res);
      if (cacheKey) queryCache.set(cacheKey, res);
    } catch (err) {
      setError(getApiErrorMessage(err));
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);

  useEffect(() => {
    void reload();
  }, [reload]);

  return { data, loading, error, reload, setData };
}
