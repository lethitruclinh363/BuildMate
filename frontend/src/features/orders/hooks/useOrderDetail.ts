import { useCallback, useEffect, useRef, useState } from 'react';
import { repairApi, quotationApi } from '@/features/chat/services/sprint4.api';
import { getApiErrorMessage } from '@/lib/api';
import { queryCache, CACHE_TTL } from '@/lib/cache';
import { te } from '@/locales';
import type { Quotation, RepairRequest } from '@/types/sprint4';
import { orderApi } from '../services/order.api';
import { useOrderLiveStore } from '../store/order-live.store';
import type { Order, OrderDetail, ProgressUpdate } from '../types/order.types';

type OrderDetailCachePayload = {
  order: OrderDetail;
  progress: ProgressUpdate[];
  request: RepairRequest | null;
  quotation: Quotation | null;
};

export function useOrderDetail(id: string | undefined) {
  const version = useOrderLiveStore((s) => s.version);
  const cacheKey = id ? `order-detail:${id}` : '';
  const initialCached = id ? queryCache.get<OrderDetailCachePayload>(cacheKey) : undefined;

  const [order, setOrder] = useState<OrderDetail | null>(() => initialCached?.order ?? null);
  const [progress, setProgress] = useState<ProgressUpdate[]>(() => initialCached?.progress ?? []);
  const [request, setRequest] = useState<RepairRequest | null>(() => initialCached?.request ?? null);
  const [quotation, setQuotation] = useState<Quotation | null>(() => initialCached?.quotation ?? null);
  const [loading, setLoading] = useState(() => !initialCached && Boolean(id));
  const [error, setError] = useState<string | null>(null);
  const loadedFor = useRef<string | null>(initialCached ? id || null : null);

  const load = useCallback(() => {
    if (!id) {
      setLoading(false);
      loadedFor.current = null;
      return;
    }
    const cached = queryCache.get<OrderDetailCachePayload>(cacheKey);
    const silent = loadedFor.current === id || Boolean(cached);
    if (!silent) {
      setLoading(true);
      setError(null);
    }
    Promise.all([
      orderApi.get(id),
      orderApi.progress(id),
    ])
      .then(async ([orderRes, progressRes]) => {
        const detail = orderRes.data.data;
        setOrder(detail);
        setProgress(progressRes.data.data || []);
        setError(null);
        loadedFor.current = id;
        const [reqRes, quoteRes] = await Promise.all([
          detail.requestId
            ? repairApi
                .get(detail.requestId)
                .then((res) => res.data.data)
                .catch(() => null)
            : Promise.resolve(null),
          detail.quotationId
            ? quotationApi
                .get(detail.quotationId)
                .then((res) => res.data.data)
                .catch(() => null)
            : Promise.resolve(null),
        ]);
        setRequest(reqRes);
        setQuotation(quoteRes);
        queryCache.set(
          cacheKey,
          {
            order: detail,
            progress: progressRes.data.data || [],
            request: reqRes,
            quotation: quoteRes,
          },
          CACHE_TTL.ORDERS
        );
      })
      .catch((err) => {
        if (!silent) setError(te(getApiErrorMessage(err)));
      })
      .finally(() => setLoading(false));
  }, [id, cacheKey]);

  const noteProgress = useCallback((update: { order: Order; progress: ProgressUpdate }) => {
    setOrder((prev) => (prev ? { ...prev, status: update.order.status, updatedAt: update.order.updatedAt } : prev));
    setProgress((rows) => (rows.some((row) => row.id === update.progress.id) ? rows : [...rows, update.progress]));
  }, []);

  useEffect(() => {
    load();
  }, [load, version]);

  return { order, progress, request, quotation, loading, error, reload: load, noteProgress };
}
