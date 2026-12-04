import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ClipboardList, Search, RotateCcw, MessageSquare, Eye, FileText } from 'lucide-react';
import { PageHeader } from '@/components/dashboard/PageHeader';
import { DashboardSkeleton } from '@/components/dashboard/Skeleton';
import { EmptyState } from '@/components/dashboard/EmptyState';
import { ErrorState } from '@/components/feedback/ErrorState';
import { PageTransition } from '@/components/motion/PageTransition';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Pagination } from '@/components/ui/Pagination';
import type { PaginationMeta } from '@/types/user';
import { getApiErrorMessage } from '@/lib/api';
import { formatQtyWithUnit } from '@/lib/mrl-display';
import {
  materialRequirementApi,
  quoteTotalOf,
  type MaterialRequirementList,
} from '@/lib/material-requirement-api';
import { vnd } from '@/lib/partner-api';
import { useI18n } from '@/locales';
import { useSocket } from '@/providers/SocketProvider';
import { useCachedQuery } from '@/hooks/useCachedQuery';
import { CACHE_TTL, queryCache } from '@/lib/cache';

type MainTab = 'ALL' | 'SENT' | 'QUOTED' | 'CONFIRMED' | 'HISTORY';
type DetailStatusFilter = 'ALL' | 'SENT' | 'QUOTED' | 'CONFIRMED' | 'DELIVERED' | 'COMPLETED' | 'REJECTED_STORE' | 'REJECTED_CUSTOMER' | 'CANCELLED';
type SortOrder = 'NEWEST' | 'OLDEST';

function getEffectiveStatus(row: MaterialRequirementList): 'SENT' | 'QUOTED' | 'CONFIRMED' | 'DELIVERED' | 'COMPLETED' | 'REJECTED_STORE' | 'REJECTED_CUSTOMER' | 'CANCELLED' {
  const quote = row.quotes?.[0];
  if (row.rejectedBy === 'STORE' || (row.status === 'REJECTED' && row.rejectReason)) {
    return 'REJECTED_STORE';
  }
  if (quote?.status === 'REJECTED' || row.rejectedBy === 'CUSTOMER' || row.status === 'REJECTED') {
    return 'REJECTED_CUSTOMER';
  }
  if (row.status === 'COMPLETED') return 'COMPLETED';
  if (row.status === 'DELIVERED') return 'DELIVERED';
  if (quote?.status === 'ACCEPTED' || row.status === 'CONFIRMED') return 'CONFIRMED';
  if (row.status === 'QUOTED') return 'QUOTED';
  if (row.status === 'CANCELLED') return 'CANCELLED';
  if (row.status === 'SENT') return 'SENT';
  return (row.status as any) || 'SENT';
}

function getStatusBadge(status: string, t: (k: string, opt?: any) => string): { label: string; tone: 'warn' | 'copper' | 'success' | 'danger' | 'mist' } {
  switch (status) {
    case 'SENT':
      return { label: t('mrl.pendingQuote'), tone: 'warn' };
    case 'QUOTED':
      return { label: t('mrl.status.QUOTED'), tone: 'copper' };
    case 'CONFIRMED':
      return { label: t('mrl.status.CONFIRMED'), tone: 'success' };
    case 'DELIVERED':
      return { label: t('orderStatus.materialDelivered', 'Chờ khách hàng xác nhận'), tone: 'copper' };
    case 'COMPLETED':
      return { label: t('orderStatus.materialCompleted', 'Đã hoàn thành'), tone: 'success' };
    case 'REJECTED_STORE':
      return { label: t('mrl.storeRejected'), tone: 'danger' };
    case 'REJECTED_CUSTOMER':
      return { label: t('mrl.customerRejected'), tone: 'danger' };
    case 'CANCELLED':
      return { label: t('mrl.status.CANCELLED'), tone: 'mist' };
    default:
      return { label: status, tone: 'mist' };
  }
}

function formatVnDate(dateStr?: string, locale: string = 'vi'): string {
  if (!dateStr) return '—';
  try {
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return '—';
    return d.toLocaleDateString(locale === 'en' ? 'en-US' : 'vi-VN', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      timeZone: 'Asia/Ho_Chi_Minh',
    });
  } catch {
    return '—';
  }
}

export function StoreMaterialRequestsPage() {
  const { t, te, locale } = useI18n();
  const { socket } = useSocket();
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(20);
  const [mainTab, setMainTab] = useState<MainTab>('ALL');
  const [detailStatus, setDetailStatus] = useState<DetailStatusFilter>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [sortOrder, setSortOrder] = useState<SortOrder>('NEWEST');

  const {
    data,
    loading,
    error: queryError,
    refetch: reload,
  } = useCachedQuery<{ items: MaterialRequirementList[]; pagination?: PaginationMeta }>(
    ['store-material-requests', page, limit],
    async () => {
      const res = await materialRequirementApi.mine({ page, limit });
      return {
        items: res.data.data || [],
        pagination: res.data.pagination,
      };
    },
    { staleTime: CACHE_TTL.ORDERS }
  );

  const rows = data?.items || [];
  const pagination = data?.pagination;

  const error = queryError ? te(getApiErrorMessage(queryError)) : '';

  useEffect(() => {
    if (!socket) return;
    const onUpdate = (list: MaterialRequirementList) => {
      if (!list?.id) return;
      queryCache.invalidate('store-material-requests');
      void reload();
    };
    socket.on('mrl:update', onUpdate);
    return () => {
      socket.off('mrl:update', onUpdate);
    };
  }, [socket, reload]);

  // Thống kê số lượng thực tế
  const stats = useMemo(() => {
    let pending = 0;
    let quoted = 0;
    let confirmed = 0;
    for (const row of rows) {
      const status = getEffectiveStatus(row);
      if (status === 'SENT') pending++;
      else if (status === 'QUOTED') quoted++;
      else if (status === 'CONFIRMED') confirmed++;
    }
    return { pending, quoted, confirmed };
  }, [rows]);

  // Bộ lọc tổng hợp
  const visible = useMemo(() => {
    return rows
      .filter((row) => {
        const effStatus = getEffectiveStatus(row);

        // 1. Lọc theo Tab chính
        if (mainTab === 'SENT' && effStatus !== 'SENT') return false;
        if (mainTab === 'QUOTED' && effStatus !== 'QUOTED') return false;
        if (mainTab === 'CONFIRMED' && !['CONFIRMED', 'DELIVERED'].includes(effStatus)) return false;
        if (mainTab === 'HISTORY' && !['CONFIRMED', 'DELIVERED', 'COMPLETED', 'REJECTED_STORE', 'REJECTED_CUSTOMER', 'CANCELLED'].includes(effStatus)) {
          return false;
        }

        // 2. Lọc theo Dropdown Trạng thái chi tiết (nếu có chọn)
        if (detailStatus !== 'ALL' && effStatus !== detailStatus) {
          return false;
        }

        // 3. Tìm kiếm theo mã, khách hàng, tên vật tư hoặc tiêu đề
        if (searchQuery.trim()) {
          const q = searchQuery.trim().toLowerCase();
          const matchCode = (row.requestCode || '').toLowerCase().includes(q) || (row.id || '').toLowerCase().includes(q);
          const matchCustomer = (row.customerName || '').toLowerCase().includes(q);
          const matchTitle = (row.title || '').toLowerCase().includes(q) || (row.requestTitle || '').toLowerCase().includes(q);
          const matchItems = (row.items || []).some((item) => (item.name || '').toLowerCase().includes(q));
          if (!matchCode && !matchCustomer && !matchTitle && !matchItems) {
            return false;
          }
        }

        // 4. Lọc khoảng ngày tạo yêu cầu
        if (fromDate) {
          const rowTime = new Date(row.createdAt || 0).getTime();
          const startOfFrom = new Date(`${fromDate}T00:00:00`).getTime();
          if (rowTime < startOfFrom) return false;
        }
        if (toDate) {
          const rowTime = new Date(row.createdAt || 0).getTime();
          const endOfTo = new Date(`${toDate}T23:59:59.999`).getTime();
          if (rowTime > endOfTo) return false;
        }

        return true;
      })
      .sort((a, b) => {
        const timeA = new Date(a.createdAt || 0).getTime();
        const timeB = new Date(b.createdAt || 0).getTime();
        return sortOrder === 'NEWEST' ? timeB - timeA : timeA - timeB;
      });
  }, [rows, mainTab, detailStatus, searchQuery, fromDate, toDate, sortOrder]);

  const hasActiveFilters =
    mainTab !== 'ALL' ||
    detailStatus !== 'ALL' ||
    searchQuery.trim() !== '' ||
    fromDate !== '' ||
    toDate !== '' ||
    sortOrder !== 'NEWEST';

  const resetFilters = () => {
    setMainTab('ALL');
    setDetailStatus('ALL');
    setSearchQuery('');
    setFromDate('');
    setToDate('');
    setSortOrder('NEWEST');
    setPage(1);
  };

  if (loading && !rows.length) return <DashboardSkeleton />;
  if (error) return <ErrorState body={error} onRetry={() => void reload()} />;

  return (
    <PageTransition>
      <PageHeader
        eyebrow={t('mrl.storeEyebrow')}
        title={t('mrl.storeEyebrow')}
        description={t('mrl.storeBody')}
      />

      {/* Thẻ thống kê nhỏ */}
      <div className="mb-6 grid grid-cols-3 gap-3 md:gap-4 max-w-xl">
        <div className="rounded-2xl border border-navy-800/10 bg-white p-3.5 shadow-xs">
          <p className="text-xs font-medium text-ink-500">{t('mrl.pendingQuote')}</p>
          <p className="mt-1 font-display text-2xl font-bold text-amber-600">
            {String(stats.pending).padStart(2, '0')}
          </p>
        </div>
        <div className="rounded-2xl border border-navy-800/10 bg-white p-3.5 shadow-xs">
          <p className="text-xs font-medium text-ink-500">{t('mrl.status.QUOTED')}</p>
          <p className="mt-1 font-display text-2xl font-bold text-copper-600">
            {String(stats.quoted).padStart(2, '0')}
          </p>
        </div>
        <div className="rounded-2xl border border-navy-800/10 bg-white p-3.5 shadow-xs">
          <p className="text-xs font-medium text-ink-500">{t('mrl.status.CONFIRMED')}</p>
          <p className="mt-1 font-display text-2xl font-bold text-emerald-600">
            {String(stats.confirmed).padStart(2, '0')}
          </p>
        </div>
      </div>

      {/* Nhóm tab chính */}
      <div className="mb-4 flex flex-wrap gap-2">
        <button
          type="button"
          className={`rounded-full px-4 py-1.5 text-sm font-medium transition-colors ${
            mainTab === 'ALL'
              ? 'bg-navy-800 text-white shadow-sm'
              : 'border border-navy-800/10 bg-white text-ink-600 hover:bg-paper-100'
          }`}
          onClick={() => {
            setMainTab('ALL');
            if (detailStatus !== 'ALL') setDetailStatus('ALL');
            setPage(1);
          }}
        >
          {t('mrl.filterAll')}
        </button>
        <button
          type="button"
          className={`rounded-full px-4 py-1.5 text-sm font-medium transition-colors ${
            mainTab === 'SENT'
              ? 'bg-navy-800 text-white shadow-sm'
              : 'border border-navy-800/10 bg-white text-ink-600 hover:bg-paper-100'
          }`}
          onClick={() => {
            setMainTab('SENT');
            if (detailStatus !== 'ALL') setDetailStatus('ALL');
            setPage(1);
          }}
        >
          {t('mrl.pendingQuote')}
        </button>
        <button
          type="button"
          className={`rounded-full px-4 py-1.5 text-sm font-medium transition-colors ${
            mainTab === 'QUOTED'
              ? 'bg-navy-800 text-white shadow-sm'
              : 'border border-navy-800/10 bg-white text-ink-600 hover:bg-paper-100'
          }`}
          onClick={() => {
            setMainTab('QUOTED');
            if (detailStatus !== 'ALL') setDetailStatus('ALL');
            setPage(1);
          }}
        >
          {t('mrl.status.QUOTED')}
        </button>
        <button
          type="button"
          className={`rounded-full px-4 py-1.5 text-sm font-medium transition-colors ${
            mainTab === 'CONFIRMED'
              ? 'bg-navy-800 text-white shadow-sm'
              : 'border border-navy-800/10 bg-white text-ink-600 hover:bg-paper-100'
          }`}
          onClick={() => {
            setMainTab('CONFIRMED');
            if (detailStatus !== 'ALL') setDetailStatus('ALL');
            setPage(1);
          }}
        >
          {t('mrl.status.CONFIRMED')}
        </button>
        <button
          type="button"
          className={`rounded-full px-4 py-1.5 text-sm font-medium transition-colors ${
            mainTab === 'HISTORY'
              ? 'bg-navy-800 text-white shadow-sm'
              : 'border border-navy-800/10 bg-white text-ink-600 hover:bg-paper-100'
          }`}
          onClick={() => {
            setMainTab('HISTORY');
            if (detailStatus !== 'ALL') setDetailStatus('ALL');
            setPage(1);
          }}
        >
          {t('mrl.historyTab')}
        </button>
      </div>

      {/* Thanh tìm kiếm & bộ lọc chi tiết */}
      <div className="mb-4 space-y-3 rounded-2xl border border-navy-800/10 bg-white p-4 shadow-sm">
        {/* Tìm kiếm */}
        <div className="relative">
          <Search className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" />
          <input
            type="text"
            className="h-10 w-full rounded-xl border border-navy-800/10 bg-paper-50 pl-10 pr-4 text-sm text-ink-800 placeholder:text-ink-400 focus:border-navy-800 focus:bg-white focus:outline-hidden"
            placeholder={t('mrl.storeSearchPlaceholder')}
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              setPage(1);
            }}
          />
        </div>

        {/* Lọc dropdown, sắp xếp, ngày */}
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label className="mb-1 block text-xs font-medium text-ink-600">{t('mrl.detailStatus')}</label>
            <select
              className="h-9 w-full rounded-lg border border-navy-800/10 bg-paper-50 px-3 text-xs text-ink-800 focus:border-navy-800 focus:bg-white focus:outline-hidden"
              value={detailStatus}
              onChange={(e) => {
                setDetailStatus(e.target.value as DetailStatusFilter);
                setPage(1);
              }}
            >
              <option value="ALL">{t('mrl.allStatuses')}</option>
              <option value="SENT">{t('mrl.pendingQuote')}</option>
              <option value="QUOTED">{t('mrl.status.QUOTED')}</option>
              <option value="CONFIRMED">{t('mrl.status.CONFIRMED')}</option>
              <option value="REJECTED_STORE">{t('mrl.storeRejected')}</option>
              <option value="REJECTED_CUSTOMER">{t('mrl.customerRejected')}</option>
              <option value="CANCELLED">{t('mrl.status.CANCELLED')}</option>
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-ink-600">{t('mrl.sort')}</label>
            <select
              className="h-9 w-full rounded-lg border border-navy-800/10 bg-paper-50 px-3 text-xs text-ink-800 focus:border-navy-800 focus:bg-white focus:outline-hidden"
              value={sortOrder}
              onChange={(e) => {
                setSortOrder(e.target.value as SortOrder);
                setPage(1);
              }}
            >
              <option value="NEWEST">{t('orders.sort.newest')}</option>
              <option value="OLDEST">{t('orders.sort.oldest')}</option>
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-ink-600">{t('mrl.fromDate')}</label>
            <input
              type="date"
              className="h-9 w-full rounded-lg border border-navy-800/10 bg-paper-50 px-3 text-xs text-ink-800 focus:border-navy-800 focus:bg-white focus:outline-hidden"
              value={fromDate}
              onChange={(e) => {
                setFromDate(e.target.value);
                setPage(1);
              }}
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-ink-600">{t('mrl.toDate')}</label>
            <input
              type="date"
              className="h-9 w-full rounded-lg border border-navy-800/10 bg-paper-50 px-3 text-xs text-ink-800 focus:border-navy-800 focus:bg-white focus:outline-hidden"
              value={toDate}
              onChange={(e) => {
                setToDate(e.target.value);
                setPage(1);
              }}
            />
          </div>
        </div>

        {/* Thanh đếm kết quả và nút xóa bộ lọc */}
        <div className="flex items-center justify-between border-t border-navy-800/5 pt-2 text-xs">
          <span className="text-ink-500">
            {t('mrl.showingRequests', { count: visible.length })}
          </span>
          {hasActiveFilters ? (
            <button
              type="button"
              onClick={resetFilters}
              className="flex items-center gap-1 font-medium text-copper-600 hover:text-copper-700 hover:underline"
            >
              <RotateCcw className="h-3 w-3" />
              {t('orders.clearFilters')}
            </button>
          ) : null}
        </div>
      </div>

      {/* Danh sách yêu cầu */}
      {!visible.length ? (
        <EmptyState
          icon={<ClipboardList className="h-6 w-6" />}
          title={hasActiveFilters ? t('mrl.noMatchingRequests') : t('mrl.storeEmpty')}
          body={
            hasActiveFilters
              ? t('mrl.noMatchingRequestsHint')
              : t('mrl.storeBody')
          }
        />
      ) : (
        <div className="space-y-3">
          {visible.map((row) => {
            const effStatus = getEffectiveStatus(row);
            const badge = getStatusBadge(effStatus, t);
            const quote = row.quotes?.[0] || null;
            const quoteTotal = quote ? quoteTotalOf(quote) : 0;
            const itemCount = (row.items || []).length;
            const summaryTitle =
              row.title ||
              (row.items?.[0]
                ? `${row.items[0].name}${
                    row.items[0].quantity ? ` - ${formatQtyWithUnit(row.items[0].quantity, row.items[0].unit)}` : ''
                  }`
                : row.requestTitle || t('mrl.listLabel'));

            return (
              <div
                key={row.id}
                className="rounded-2xl border border-navy-800/10 bg-white p-4 shadow-sm transition-all hover:border-navy-800/30 hover:shadow-md"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="font-semibold text-base text-navy-800">
                      {row.customerName || `${t('mrl.listLabel')} ${row.id.slice(-6)}`}
                    </h3>
                    <p className="mt-0.5 text-xs text-ink-400">
                      {row.requestCode || `MR-${row.id.slice(-6).toUpperCase()}`} · {formatVnDate(row.createdAt, locale)}
                    </p>
                  </div>
                  <Badge tone={badge.tone}>{badge.label}</Badge>
                </div>

                <div className="mt-2.5">
                  <p className="text-sm font-medium text-ink-800 line-clamp-1">{summaryTitle}</p>
                  {row.requestTitle && row.requestTitle !== summaryTitle ? (
                    <p className="mt-0.5 text-xs text-ink-500">
                      <span className="font-medium text-navy-800">{t('mrl.requestTitleLead')}:</span> {row.requestTitle}
                    </p>
                  ) : null}
                  {itemCount > 1 ? (
                    <p className="mt-0.5 text-xs text-ink-400">
                      {t('mrl.moreItemsCount', { count: itemCount - 1 })}
                    </p>
                  ) : null}
                </div>

                <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-navy-800/5 pt-3">
                  <div>
                    {quote ? (
                      <p className="text-sm font-semibold text-copper-700">{vnd(quoteTotal)}</p>
                    ) : (
                      <p className="text-sm italic text-ink-400">{t('mrl.noQuoteYet')}</p>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      asChild
                      size="sm"
                      variant="outline"
                      className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl px-3.5 py-1.5 text-xs font-semibold border-navy-800/20 bg-white text-navy-800 hover:bg-paper-100"
                    >
                      <Link to={`/store/chat?mrl=${row.id}`}>
                        <MessageSquare className="h-3.5 w-3.5 shrink-0" />
                        <span>{t('chat.openChat')}</span>
                      </Link>
                    </Button>
                    <Button
                      asChild
                      size="sm"
                      variant={quote ? 'copper' : 'outline'}
                      className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl px-3.5 py-1.5 text-xs font-semibold"
                    >
                      <Link to={`/store/material-requests/${row.id}`}>
                        {quote ? <Eye className="h-3.5 w-3.5 shrink-0" /> : <FileText className="h-3.5 w-3.5 shrink-0" />}
                        <span>{quote ? t('mrl.viewQuote') : t('mrl.viewDetails')}</span>
                      </Link>
                    </Button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {pagination && (pagination.totalPages > 1 || (pagination.total || 0) > 20) ? (
        <Pagination
          page={page}
          totalPages={pagination.totalPages}
          total={pagination.total}
          limit={limit}
          onPageChange={setPage}
          onLimitChange={(newLimit) => {
            setLimit(newLimit);
            setPage(1);
          }}
        />
      ) : null}
    </PageTransition>
  );
}
