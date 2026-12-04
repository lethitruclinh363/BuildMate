import { useCallback } from 'react';
import { contractorApi } from '@/lib/partner-api';
import { getApiErrorMessage } from '@/lib/api';
import { te } from '@/locales';
import { useCachedQuery } from '@/hooks/useCachedQuery';
import { CACHE_TTL } from '@/lib/cache';
import type { ContractorDashboardStats } from '../types/dashboard-stats';

export function useContractorDashboardStats() {
  const fetcher = useCallback(async () => {
    const res = await contractorApi.dashboardStats();
    return res.data.data;
  }, []);

  const { data, loading, error, refetch } = useCachedQuery<ContractorDashboardStats>(
    'contractor-dashboard-stats',
    fetcher,
    { staleTime: CACHE_TTL.DASHBOARD }
  );

  return {
    data: data || null,
    loading,
    error: error ? te(getApiErrorMessage(error)) : null,
    reload: refetch,
  };
}
