import { getApiErrorMessage } from '@/lib/api';
import { te } from '@/locales';
import { useCachedQuery } from '@/hooks/useCachedQuery';
import { CACHE_TTL } from '@/lib/cache';
import { complaintApi } from '../services/complaint.api';
import type { Complaint, ComplaintCounts, ComplaintQueryParams } from '../types/complaint.types';
import type { PaginationMeta } from '@/types/user';

export function useMyComplaints(options: ComplaintQueryParams = {}) {
  const { page = 1, limit = 20, status = '', type = '', search = '', sort = 'newest' } = options;
  const {
    data,
    loading,
    error: queryError,
    refetch,
  } = useCachedQuery<{ items: Complaint[]; pagination?: PaginationMeta; counts?: ComplaintCounts }>(
    ['my-complaints', page, limit, status, type, search, sort],
    async () => {
      const res = await complaintApi.mine({ page, limit, status, type, search, sort });
      const items = Array.isArray(res.data.data) ? res.data.data : [];
      const pagination = res.data.pagination;
      const counts = res.data.meta?.counts;
      return { items, pagination, counts };
    },
    {
      staleTime: CACHE_TTL.ORDERS,
    }
  );

  const error = queryError ? te(getApiErrorMessage(queryError)) : null;

  return {
    items: data?.items || [],
    pagination: data?.pagination,
    counts: data?.counts || { open: 0, processing: 0, resolved: 0, rejected: 0, total: 0 },
    loading,
    error,
    reload: refetch,
  };
}
