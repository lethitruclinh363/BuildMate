import { useCallback } from 'react';
import { contractorApi } from '@/lib/partner-api';
import { useCachedQuery } from '@/hooks/useCachedQuery';
import { CACHE_TTL } from '@/lib/cache';
import type { WorkspacePayload } from '@/types/partner';

export function useContractorWorkspace() {
  const fetcher = useCallback(async () => {
    const res = await contractorApi.workspace();
    return res.data.data;
  }, []);

  const { data, loading, error, refetch } = useCachedQuery<WorkspacePayload>(
    'contractor-workspace',
    fetcher,
    { staleTime: CACHE_TTL.PROFILE }
  );

  return {
    data: data || null,
    loading,
    error: error ? 'Could not load partner workspace' : '',
    refresh: refetch,
    approved: data?.profile?.verificationStatus === 'APPROVED',
  };
}
