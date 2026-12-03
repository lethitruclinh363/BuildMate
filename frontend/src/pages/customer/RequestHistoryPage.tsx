import { useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Calendar,
  Clock,
  Compass,
  Eye,
  MapPin,
  MessageSquare,
  Search,
  User,
  Wrench,
  X,
  XCircle,
} from 'lucide-react';
import { ConfirmModal } from '@/components/feedback/ConfirmModal';
import { PageTransition } from '@/components/motion/PageTransition';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { Pagination } from '@/components/ui/Pagination';
import { repairApi } from '@/features/chat/services/sprint4.api';
import { formatPreferredRepairTime } from '@/features/repair/preferredRepairTime';
import { getApiErrorMessage } from '@/lib/api';
import { mediaUrl } from '@/lib/partner-api';
import { useReturnState } from '@/lib/navigation';
import { labeled, useI18n } from '@/locales';
import { useCachedQuery } from '@/hooks/useCachedQuery';
import { CACHE_TTL } from '@/lib/cache';
import type { RepairRequest, RequestStatus } from '@/types/sprint4';
import type { PaginationMeta } from '@/types/user';

const statusTones: Record<RequestStatus, 'warn' | 'success' | 'danger' | 'mist'> = {
  PENDING: 'warn',
  ACCEPTED: 'success',
  REJECTED: 'danger',
  COMPLETED: 'mist',
  CANCELLED: 'danger',
};

function RequestCardSkeleton() {
  return (
    <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-2xs space-y-3.5">
      <div className="flex items-center justify-between">
        <div className="h-5 w-24 rounded-full bg-slate-200/80 animate-pulse" />
        <div className="h-4 w-24 rounded bg-slate-200/70 animate-pulse" />
      </div>
      <div className="flex items-start justify-between gap-4">
        <div className="space-y-2 flex-1">
          <div className="h-5 w-3/4 rounded bg-slate-200/90 animate-pulse" />
          <div className="h-4 w-1/3 rounded bg-slate-100 animate-pulse" />
          <div className="h-4 w-5/6 rounded bg-slate-100 animate-pulse" />
        </div>
        <div className="h-20 w-20 rounded-xl bg-slate-200/70 animate-pulse shrink-0" />
      </div>
      <div className="space-y-2 pt-1">
        <div className="h-4 w-44 rounded bg-slate-100 animate-pulse" />
        <div className="h-4 w-56 rounded bg-slate-100 animate-pulse" />
      </div>
      <div className="flex justify-between items-center border-t border-slate-100 pt-3">
        <div className="h-4 w-32 rounded bg-slate-100 animate-pulse" />
        <div className="flex gap-2">
          <div className="h-8 w-20 rounded-lg bg-slate-200/70 animate-pulse" />
          <div className="h-8 w-24 rounded-lg bg-slate-200/70 animate-pulse" />
        </div>
      </div>
    </div>
  );
}

export function RequestHistoryPage() {
  const { t, te, locale } = useI18n();
  const back = useReturnState();
  const [target, setTarget] = useState<RepairRequest | null>(null);
  const [selectedDetail, setSelectedDetail] = useState<RepairRequest | null>(null);
  const [cancellingId, setCancellingId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const cancelling = useRef(false);

  // Pagination state
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(20);

  // Search & Filter state
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedStatus, setSelectedStatus] = useState<RequestStatus | 'all'>('all');

  const {
    data,
    loading,
    refetch,
    error: queryError,
  } = useCachedQuery<{ items: RepairRequest[]; pagination?: PaginationMeta }>(
    ['customer-repair-requests', page, limit],
    async () => {
      const res = await repairApi.mine({ page, limit });
      const items = Array.isArray(res.data.data) ? res.data.data : (res.data.data as any)?.items || [];
      const pagination = res.data.pagination || (res.data.data as any)?.pagination;
      return { items, pagination };
    },
    { staleTime: CACHE_TTL.ORDERS }
  );

  const rawRows = data?.items || [];
  const pagination = data?.pagination;

  const requestStatusLabels: Record<RequestStatus, string> = {
    PENDING: t('request.kpiPending'),
    ACCEPTED: t('request.kpiAccepted'),
    COMPLETED: t('request.kpiCompleted'),
    CANCELLED: t('request.kpiCancelled'),
    REJECTED: t('request.kpiRejected'),
  };

  const filterOptions: { key: string; label: string; value: RequestStatus | 'all' }[] = [
    { key: 'all', label: t('request.kpiAll'), value: 'all' },
    { key: 'PENDING', label: t('request.kpiPending'), value: 'PENDING' },
    { key: 'ACCEPTED', label: t('request.kpiAccepted'), value: 'ACCEPTED' },
    { key: 'COMPLETED', label: t('request.kpiCompleted'), value: 'COMPLETED' },
    { key: 'CANCELLED', label: t('request.kpiCancelled'), value: 'CANCELLED' },
    { key: 'REJECTED', label: t('request.kpiRejected'), value: 'REJECTED' },
  ];

  // Client-side filtering across current cached records
  const filteredRows = useMemo(() => {
    return rawRows.filter((item) => {
      if (selectedStatus !== 'all' && item.status !== selectedStatus) {
        return false;
      }
      if (searchQuery.trim()) {
        const query = searchQuery.trim().toLowerCase();
        const titleMatch = item.title?.toLowerCase().includes(query);
        const descMatch = item.description?.toLowerCase().includes(query);
        const contractorMatch = item.contractor?.name?.toLowerCase().includes(query);
        const code = item.requestCode || item.code || (item.id ? `BM-REQ-${item.id.slice(-6).toUpperCase()}` : '');
        const codeMatch = code.toLowerCase().includes(query) || item.id?.toLowerCase().includes(query);
        const categoryMatch = labeled(t, 'category', item.category)?.toLowerCase().includes(query);
        return Boolean(titleMatch || descMatch || contractorMatch || codeMatch || categoryMatch);
      }
      return true;
    });
  }, [rawRows, selectedStatus, searchQuery, t]);

  const error = actionError || (queryError ? te(getApiErrorMessage(queryError)) : null);

  async function confirmCancel() {
    if (!target || cancelling.current) return;
    cancelling.current = true;
    setCancellingId(target.id);
    setActionError(null);
    try {
      await repairApi.cancel(target.id);
      setTarget(null);
      if (selectedDetail?.id === target.id) {
        setSelectedDetail(null);
      }
      void refetch();
    } catch (err) {
      setActionError(te(getApiErrorMessage(err)));
      void refetch();
    } finally {
      cancelling.current = false;
      setCancellingId(null);
    }
  }

  function handlePageChange(newPage: number) {
    setPage(newPage);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  return (
    <PageTransition>
      {/* 1. PAGE HEADER */}
      <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-copper-600">
              {t('request.historyEyebrow')}
            </span>
            <span className="text-xs text-slate-400">·</span>
            <span className="text-xs font-medium text-slate-500">{t('request.eyebrow')}</span>
          </div>

          <div className="mt-1 flex items-center gap-3">
            <h1 className="text-2xl font-bold tracking-tight text-navy-800 sm:text-3xl">
              {t('request.historyTitle')}
            </h1>
            {pagination?.total != null ? (
              <span className="inline-flex items-center rounded-full border border-slate-200/80 bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-700 shadow-2xs">
                {pagination.total} {t('request.unitRequests')}
              </span>
            ) : null}
          </div>

          <p className="mt-1 text-sm text-slate-500 max-w-2xl">
            {t('request.historyDesc')}
          </p>
        </div>

        {/* Header Action */}
        <div className="flex items-center shrink-0">
          <Button asChild variant="outline" size="sm" className="border-slate-200 hover:bg-slate-50 text-slate-700">
            <Link to="/customer/explore" className="inline-flex items-center gap-1.5">
              <Compass className="h-4 w-4 text-slate-500" />
              <span>{t('request.findAnother')}</span>
            </Link>
          </Button>
        </div>
      </div>

      {/* ERROR BANNER */}
      {error ? (
        <div className="mb-5 rounded-xl border border-red-200 bg-red-50 p-3.5 text-sm text-red-700 flex items-center justify-between">
          <span>{error}</span>
          <Button variant="ghost" size="sm" onClick={() => void refetch()} className="text-xs text-red-700 hover:bg-red-100">
            {t('common.retry')}
          </Button>
        </div>
      ) : null}

      {/* 2. SEARCH & FILTER TOOLBAR */}
      <div className="mb-6 rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs space-y-3">
        {/* Search input */}
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              setPage(1);
            }}
            placeholder={t('request.searchPlaceholder')}
            className="w-full rounded-xl border border-slate-200 bg-slate-50/60 pl-9 pr-9 py-2 text-sm text-navy-800 placeholder-slate-400 transition-colors focus:border-navy-700 focus:bg-white focus:outline-hidden focus:ring-1 focus:ring-navy-700"
          />
          {searchQuery ? (
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setPage(1);
              }}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-full p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              aria-label={t('common.clear')}
            >
              <X className="h-3.5 w-3.5" />
            </button>
          ) : null}
        </div>

        {/* Status filter pills */}
        <div className="flex flex-wrap items-center gap-1.5 pt-1">
          {filterOptions.map((opt) => {
            const isActive = selectedStatus === opt.value;
            return (
              <button
                key={opt.key}
                type="button"
                onClick={() => {
                  setSelectedStatus(opt.value);
                  setPage(1);
                }}
                className={`rounded-full px-3 py-1 text-xs font-medium transition-all duration-150 ${
                  isActive
                    ? 'bg-navy-800 text-white shadow-2xs'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200/80 hover:text-navy-800 border border-slate-200/60'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* 3. REQUEST LIST OR SKELETON OR EMPTY STATE */}
      {loading && !rawRows.length ? (
        <div className="space-y-4">
          <RequestCardSkeleton />
          <RequestCardSkeleton />
          <RequestCardSkeleton />
        </div>
      ) : rawRows.length === 0 ? (
        /* Empty State: Customer has no requests at all */
        <div className="rounded-2xl border border-slate-200/90 bg-white p-8 sm:p-12 text-center shadow-2xs">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-copper-50 text-copper-600 shadow-2xs mb-4">
            <Wrench className="h-7 w-7" />
          </div>
          <h3 className="text-lg font-bold text-navy-800">{t('request.emptyTitle')}</h3>
          <p className="mt-1 text-sm text-slate-500 max-w-md mx-auto leading-relaxed">
            {t('request.emptyBody')}
          </p>
          <div className="mt-6 flex justify-center">
            <Button asChild variant="copper">
              <Link to="/customer/explore">
                <Compass className="h-4 w-4 mr-1.5" />
                {t('request.findContractorCta')}
              </Link>
            </Button>
          </div>
        </div>
      ) : filteredRows.length === 0 ? (
        /* Empty Filter State: Filter / Search found 0 results */
        <div className="rounded-2xl border border-slate-200/90 bg-white p-8 sm:p-10 text-center shadow-2xs">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 text-slate-500 mb-3">
            <Search className="h-6 w-6" />
          </div>
          <h3 className="text-base font-bold text-navy-800">{t('request.filterEmptyTitle')}</h3>
          <p className="mt-1 text-sm text-slate-500 max-w-sm mx-auto">
            {t('request.filterEmptyDesc')}
          </p>
          <div className="mt-5">
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setSearchQuery('');
                setSelectedStatus('all');
                setPage(1);
              }}
              className="border-slate-200 text-slate-700 hover:bg-slate-50"
            >
              {t('request.clearFilters')}
            </Button>
          </div>
        </div>
      ) : (
        /* Compact Card List */
        <div className="space-y-4">
          {filteredRows.map((item) => {
            const hasPreferredTime = item.preferredTimeUnit === 'HOUR' || item.preferredTimeUnit === 'DAY';
            const preferredTimeText = hasPreferredTime
              ? formatPreferredRepairTime(item.preferredTimeUnit, item.preferredTimeValue, t)
              : t('request.timeNotSet');
            const hasImages = Array.isArray(item.images) && item.images.length > 0;
            const requestCode =
              item.requestCode || item.code || (item.id ? `BM-REQ-${item.id.slice(-6).toUpperCase()}` : '');
            const createdDateStr = item.createdAt
              ? new Intl.DateTimeFormat(locale === 'en' ? 'en-GB' : 'vi-VN', {
                  day: '2-digit',
                  month: '2-digit',
                  year: 'numeric',
                }).format(new Date(item.createdAt))
              : '';

            return (
              <div
                key={item.id}
                className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-2xs transition-all duration-150 hover:border-navy-800/25 hover:shadow-xs"
              >
                {/* Card Top Row: Status Badge & Creation Date */}
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Badge tone={statusTones[item.status]}>
                      {requestStatusLabels[item.status] || labeled(t, 'status', item.status)}
                    </Badge>
                  </div>
                  {createdDateStr ? (
                    <span className="inline-flex items-center gap-1.5 text-xs text-slate-500">
                      <Calendar className="h-3.5 w-3.5 text-slate-400" />
                      {createdDateStr}
                    </span>
                  ) : null}
                </div>

                {/* Card Main Section: Title, Category, Description, and Thumbnail */}
                <div className="mt-3 flex items-start justify-between gap-4">
                  <div className="min-w-0 flex-1">
                    <h3 className="text-base sm:text-lg font-bold text-navy-800 hover:text-copper-600 transition-colors line-clamp-1">
                      {item.title}
                    </h3>
                    <p className="mt-0.5 text-xs sm:text-sm font-medium text-slate-500">
                      {labeled(t, 'category', item.category)}
                      {item.serviceName ? ` · ${labeled(t, 'serviceCatalog', item.serviceName) || item.serviceName}` : ''}
                    </p>
                    {item.description ? (
                      <p className="mt-1.5 text-xs sm:text-sm text-slate-600 line-clamp-2 leading-relaxed">
                        {item.description}
                      </p>
                    ) : null}
                  </div>

                  {/* Thumbnail Image preview if present */}
                  {hasImages ? (
                    <div
                      className="group relative h-20 w-20 sm:h-22 sm:w-22 shrink-0 cursor-pointer overflow-hidden rounded-xl border border-slate-200/80 shadow-2xs"
                      onClick={() => setSelectedDetail(item)}
                      title={t('request.clickToViewImage')}
                    >
                      <img
                        src={mediaUrl(item.images[0])}
                        alt={item.title}
                        width={88}
                        height={88}
                        loading="lazy"
                        decoding="async"
                        className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-105"
                      />
                      {item.images.length > 1 ? (
                        <span className="absolute bottom-1 right-1 rounded-md bg-navy-900/75 px-1.5 py-0.5 text-[10px] font-bold text-white backdrop-blur-xs">
                          +{item.images.length - 1}
                        </span>
                      ) : null}
                      <div className="absolute inset-0 bg-navy-900/20 opacity-0 transition-opacity group-hover:opacity-100 flex items-center justify-center">
                        <Eye className="h-4 w-4 text-white" />
                      </div>
                    </div>
                  ) : null}
                </div>

                {/* Card Info Rows: Contractor & Preferred Repair Time */}
                <div className="mt-3.5 space-y-1.5 border-t border-slate-100/90 pt-3 text-xs sm:text-sm text-slate-600">
                  <div className="flex items-center gap-2">
                    <User className="h-4 w-4 text-slate-400 shrink-0" />
                    <span>{t('request.contractorLead')}</span>
                    <span
                      className={
                        item.contractor?.name ? 'font-semibold text-navy-800' : 'italic text-slate-500'
                      }
                    >
                      {item.contractor?.name || t('request.noContractorYet')}
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    <Clock className="h-4 w-4 text-slate-400 shrink-0" />
                    <span>{t('request.preferredTime')}</span>
                    <span className={hasPreferredTime ? 'font-semibold text-navy-800' : 'text-slate-500'}>
                      {preferredTimeText}
                    </span>
                  </div>
                </div>

                {/* Card Bottom Row: Request Code & Action Buttons */}
                <div className="mt-4 flex flex-wrap items-center justify-between gap-2.5 border-t border-slate-100 pt-3.5">
                  <div className="text-xs text-slate-500">
                    {t('request.requestCode')}{' '}
                    <span className="font-mono font-medium text-navy-800">{requestCode}</span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {/* View Details CTA */}
                    <Button
                      size="sm"
                      variant="outline"
                      className="border-slate-200 text-slate-700 hover:bg-slate-50"
                      onClick={() => setSelectedDetail(item)}
                    >
                      {t('request.btnDetail')}
                    </Button>

                    {/* Cancel Request CTA: Only when status is PENDING */}
                    {item.status === 'PENDING' ? (
                      <Button
                        size="sm"
                        variant="outline"
                        className="border-rose-200 text-rose-600 hover:bg-rose-50 hover:border-rose-300"
                        disabled={Boolean(cancellingId)}
                        onClick={() => setTarget(item)}
                      >
                        <XCircle className="h-3.5 w-3.5 mr-1" />
                        {t('request.cancelCta')}
                      </Button>
                    ) : null}

                    {/* Open Chat CTA: Only when roomId exists */}
                    {item.roomId ? (
                      <Button asChild size="sm" variant="copper" className="shadow-xs font-medium">
                        <Link
                          to={`/customer/chat/${item.roomId}?repairRequestId=${item.id}`}
                          state={back}
                          className="inline-flex items-center gap-1.5"
                        >
                          <MessageSquare className="h-3.5 w-3.5" />
                          <span>{t('request.openChat')}</span>
                        </Link>
                      </Button>
                    ) : null}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* 4. SERVER-SIDE PAGINATION */}
      {pagination && (pagination.totalPages > 1 || (pagination.total || 0) > 20) ? (
        <div className="mt-6">
          <Pagination
            page={page}
            totalPages={pagination.totalPages}
            total={pagination.total}
            limit={limit}
            onPageChange={handlePageChange}
            onLimitChange={(newLimit) => {
              setLimit(newLimit);
              setPage(1);
            }}
          />
        </div>
      ) : null}

      {/* 5. REQUEST DETAIL MODAL */}
      <Modal
        open={Boolean(selectedDetail)}
        onOpenChange={(open) => {
          if (!open) setSelectedDetail(null);
        }}
        title={selectedDetail?.title || t('request.detailModalTitle')}
        size="lg"
      >
        {selectedDetail ? (
          <div className="space-y-4 pt-1 text-sm text-slate-700">
            {/* Modal status and code header */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <Badge tone={statusTones[selectedDetail.status]}>
                  {requestStatusLabels[selectedDetail.status] ||
                    labeled(t, 'status', selectedDetail.status)}
                </Badge>
                <span className="text-xs text-slate-500">
                  {labeled(t, 'category', selectedDetail.category)}
                  {selectedDetail.serviceName ? ` · ${labeled(t, 'serviceCatalog', selectedDetail.serviceName) || selectedDetail.serviceName}` : ''}
                </span>
              </div>
              <span className="font-mono text-xs text-slate-500">
                {selectedDetail.requestCode ||
                  selectedDetail.code ||
                  (selectedDetail.id ? `BM-REQ-${selectedDetail.id.slice(-6).toUpperCase()}` : '')}
              </span>
            </div>

            {/* Description */}
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">{t('request.descLabel')}</p>
              <p className="mt-1 leading-relaxed text-navy-800 whitespace-pre-wrap">
                {selectedDetail.description || t('request.noDesc')}
              </p>
            </div>

            {/* Address */}
            {selectedDetail.address ? (
              <div className="flex items-start gap-2 rounded-xl bg-slate-50 p-3">
                <MapPin className="h-4 w-4 text-copper-600 mt-0.5 shrink-0" />
                <div>
                  <p className="text-xs font-medium text-slate-500">{t('request.siteLocation')}</p>
                  <p className="text-xs sm:text-sm font-semibold text-navy-800">{selectedDetail.address}</p>
                </div>
              </div>
            ) : null}

            {/* Contractor & Preferred Time */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="rounded-xl border border-slate-100 bg-slate-50/60 p-3">
                <p className="text-xs font-medium text-slate-500 flex items-center gap-1.5">
                  <User className="h-3.5 w-3.5 text-slate-400" />
                  {t('request.contractorLead')}
                </p>
                <p className="mt-1 font-semibold text-navy-800">
                  {selectedDetail.contractor?.name || t('request.noContractorYet')}
                </p>
                {selectedDetail.contractor?.phone ? (
                  <p className="text-xs text-slate-500 mt-0.5">{t('request.phoneLead')} {selectedDetail.contractor.phone}</p>
                ) : null}
              </div>

              <div className="rounded-xl border border-slate-100 bg-slate-50/60 p-3">
                <p className="text-xs font-medium text-slate-500 flex items-center gap-1.5">
                  <Clock className="h-3.5 w-3.5 text-slate-400" />
                  {t('request.preferredTime')}
                </p>
                <p className="mt-1 font-semibold text-navy-800">
                  {selectedDetail.preferredTimeUnit === 'HOUR' || selectedDetail.preferredTimeUnit === 'DAY'
                    ? formatPreferredRepairTime(
                        selectedDetail.preferredTimeUnit,
                        selectedDetail.preferredTimeValue,
                        t
                      )
                    : t('request.timeNotSet')}
                </p>
              </div>
            </div>

            {/* Images Gallery */}
            {Array.isArray(selectedDetail.images) && selectedDetail.images.length > 0 ? (
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">
                  {t('request.sitePhotosCount', { n: selectedDetail.images.length })}
                </p>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                  {selectedDetail.images.map((img, idx) => (
                    <a
                      key={idx}
                      href={mediaUrl(img)}
                      target="_blank"
                      rel="noreferrer"
                      className="group relative aspect-square overflow-hidden rounded-xl border border-slate-200 block"
                    >
                      <img
                        src={mediaUrl(img)}
                        alt={`Attachment ${idx + 1}`}
                        className="h-full w-full object-cover transition-transform group-hover:scale-105"
                      />
                      <div className="absolute inset-0 bg-navy-900/30 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                        <Eye className="h-5 w-5 text-white" />
                      </div>
                    </a>
                  ))}
                </div>
              </div>
            ) : null}

            {/* Modal Actions */}
            <div className="mt-6 flex flex-wrap items-center justify-end gap-2.5 border-t border-slate-100 pt-4">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setSelectedDetail(null)}
                className="border-slate-200"
              >
                {t('common.close')}
              </Button>

              {selectedDetail.status === 'PENDING' ? (
                <Button
                  size="sm"
                  variant="outline"
                  className="border-rose-200 text-rose-600 hover:bg-rose-50"
                  onClick={() => {
                    setTarget(selectedDetail);
                  }}
                >
                  <XCircle className="h-3.5 w-3.5 mr-1" />
                  {t('request.cancelCta')}
                </Button>
              ) : null}

              {selectedDetail.roomId ? (
                <Button asChild size="sm" variant="copper" className="shadow-xs font-medium">
                  <Link
                    to={`/customer/chat/${selectedDetail.roomId}?repairRequestId=${selectedDetail.id}`}
                    state={back}
                    className="inline-flex items-center gap-1.5"
                  >
                    <MessageSquare className="h-3.5 w-3.5" />
                    <span>{t('request.openChat')}</span>
                  </Link>
                </Button>
              ) : null}
            </div>
          </div>
        ) : null}
      </Modal>

      {/* 6. CONFIRM CANCEL REQUEST MODAL */}
      <ConfirmModal
        open={Boolean(target)}
        title={t('request.cancelTitle')}
        description={t('request.cancelBody')}
        confirmLabel={t('request.confirmCancel')}
        cancelLabel={t('request.cancelBack')}
        tone="danger"
        busy={Boolean(cancellingId)}
        onOpenChange={(open) => {
          if (!open && !cancellingId) setTarget(null);
        }}
        onConfirm={() => void confirmCancel()}
      />
    </PageTransition>
  );
}
