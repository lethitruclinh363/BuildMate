import { useCallback, useEffect } from 'react';
import { getApiErrorMessage } from '@/lib/api';
import { te } from '@/locales';
import { orderApi } from '../services/order.api';
import { useOrderLiveStore } from '../store/order-live.store';
import { useCachedQuery } from '@/hooks/useCachedQuery';
import { CACHE_TTL } from '@/lib/cache';
import type { Order } from '../types/order.types';
import type { PaginationMeta } from '@/types/user';

export interface UseOrdersOptions {
  page?: number;
  limit?: number;
  status?: string;
  search?: string;
  timeRange?: string;
  sort?: string;
}

export function useOrders(
  role: 'customer' | 'contractor',
  options: UseOrdersOptions = {}
) {
  const { page = 1, limit = 20, status, search, timeRange, sort } = options;
  const version = useOrderLiveStore((s) => s.version);

  const fetchOrders = useCallback(async () => {
    const params = {
      page,
      limit,
      status: status && status !== 'all' ? status : undefined,
      search: search && search.trim() ? search.trim() : undefined,
      timeRange: timeRange && timeRange !== 'all' ? timeRange : undefined,
      sort: sort && sort !== 'newest' ? sort : undefined,
    };
    const req = role === 'customer' ? orderApi.customer(params) : orderApi.contractor(params);
    const res = await req;
    return {
      items: Array.isArray(res.data.data) ? res.data.data : [],
      pagination: res.data.pagination,
    };
  }, [role, page, limit, status, search, timeRange, sort]);

  const { data, loading, error, refetch } = useCachedQuery<{ items: Order[]; pagination?: PaginationMeta }>(
    [`orders-list:${role}`, page, limit, status || 'all', search || '', timeRange || 'all', sort || 'newest'],
    fetchOrders,
    { staleTime: CACHE_TTL.ORDERS }
  );

  useEffect(() => {
    if (version > 0) {
      void refetch();
    }
  }, [version, refetch]);

  const errorMessage = error ? te(getApiErrorMessage(error)) : null;

  return {
    items: data?.items || [],
    pagination: data?.pagination,
    loading,
    error: errorMessage,
    reload: refetch,
  };
}
