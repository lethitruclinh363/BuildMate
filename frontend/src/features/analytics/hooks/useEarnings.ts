import { getApiErrorMessage } from '@/lib/api';
import { te } from '@/locales';
import { useCachedQuery } from '@/hooks/useCachedQuery';
import { CACHE_TTL } from '@/lib/cache';
import { earningsApi } from '@/features/payments/services/payment.api';
import type { EarningsPayload } from '@/features/payments/types/payment.types';

export function useEarnings(params?: { page?: number; limit?: number }) {
  const page = params?.page ?? 1;
  const limit = params?.limit ?? 20;
  const {
    data = null,
    loading,
    error: queryError,
    refetch,
  } = useCachedQuery<EarningsPayload | null>(
    ['contractor-earnings', page, limit],
    async () => {
      const res = await earningsApi.mine({ page, limit });
      return res.data.data;
    },
    {
      staleTime: CACHE_TTL.FINANCIAL,
    }
  );

  const error = queryError ? te(getApiErrorMessage(queryError)) : null;

  return { data, loading, error, reload: refetch };
}
