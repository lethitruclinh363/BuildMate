import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  CheckCircle2,
  MessageSquareQuote,
  Search,
  SearchX,
  Star,
  Store,
  User,
  X,
} from 'lucide-react';
import { PageTransition } from '@/components/motion/PageTransition';
import { Button } from '@/components/ui/Button';
import { Pagination } from '@/components/ui/Pagination';
import { ErrorState } from '@/components/feedback/ErrorState';
import { ImageViewer, type ViewerSlide } from '@/components/media/ProfileMedia';
import { mediaUrl } from '@/lib/partner-api';
import { reviewApi } from '@/features/reviews/services/review.api';
import type {
  CustomerReviewItem,
  CustomerReviewsCounts,
} from '@/features/reviews/types/review.types';
import { useCachedQuery } from '@/hooks/useCachedQuery';
import { CACHE_TTL } from '@/lib/cache';
import { useReturnState } from '@/lib/navigation';
import { useI18n } from '@/locales';
import { cn } from '@/lib/cn';
import type { PaginationMeta } from '@/types/user';

type ReviewTab = 'all' | 'unreviewed' | 'reviewed';

function formatDate(val?: string | Date, locale = 'vi') {
  if (!val) return '—';
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return '—';
  return new Intl.DateTimeFormat(locale === 'en' ? 'en-GB' : 'vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(d);
}

function StarRating({ rating = 5 }: { rating?: number }) {
  return (
    <div className="flex items-center gap-0.5">
      {[1, 2, 3, 4, 5].map((star) => (
        <Star
          key={star}
          className={cn(
            'h-4 w-4',
            star <= rating
              ? 'text-amber-400 fill-amber-400'
              : 'text-slate-200 fill-slate-100'
          )}
        />
      ))}
    </div>
  );
}

export function CustomerReviewsPage() {
  const { t, locale } = useI18n();
  const back = useReturnState();

  const [tab, setTab] = useState<ReviewTab>('all');
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [partnerType, setPartnerType] = useState('all');
  const [sort, setSort] = useState('newest');
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(20);
  const [viewer, setViewer] = useState<{ slides: ViewerSlide[]; index: number } | null>(null);

  // Debounce search query
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const fetchReviews = useCallback(async () => {
    const res = await reviewApi.mine({
      status: tab,
      search: debouncedSearch || undefined,
      targetType: partnerType === 'all' ? undefined : partnerType,
      sort: sort as 'newest' | 'oldest',
      page,
      limit,
    });
    return {
      items: Array.isArray(res.data.data) ? res.data.data : [],
      pagination: res.data.pagination,
      counts: res.data.meta?.counts || { unreviewed: 0, reviewed: 0, total: 0 },
    };
  }, [tab, debouncedSearch, partnerType, sort, page, limit]);

  const { data, loading, error, refetch } = useCachedQuery<{
    items: CustomerReviewItem[];
    pagination?: PaginationMeta;
    counts: CustomerReviewsCounts;
  }>(
    ['reviews:customer', tab, debouncedSearch, partnerType, sort, page, limit],
    fetchReviews,
    { staleTime: CACHE_TTL.ORDERS }
  );

  const items = useMemo(() => data?.items || [], [data?.items]);
  const pagination = data?.pagination;
  const counts = data?.counts || { unreviewed: 0, reviewed: 0, total: 0 };

  const tabs: { key: ReviewTab; label: string }[] = [
    { key: 'all', label: t('review.tabAll') },
    { key: 'unreviewed', label: t('review.tabUnreviewed') },
    { key: 'reviewed', label: t('review.tabReviewed') },
  ];

  const partnerOptions = [
    { value: 'all', label: t('review.optAllPartners') },
    { value: 'CONTRACTOR', label: t('review.optContractor') },
    { value: 'MATERIAL_STORE', label: t('review.optStore') },
  ];

  const sortOptions = [
    { value: 'newest', label: t('review.optNewest') },
    { value: 'oldest', label: t('review.optOldest') },
  ];

  const handleTabChange = (newTab: ReviewTab) => {
    setTab(newTab);
    setPage(1);
  };

  const handlePartnerTypeChange = (newType: string) => {
    setPartnerType(newType);
    setPage(1);
  };

  const handleSortChange = (newSort: string) => {
    setSort(newSort);
    setPage(1);
  };

  const handleResetFilters = () => {
    setTab('all');
    setSearchInput('');
    setDebouncedSearch('');
    setPartnerType('all');
    setSort('newest');
    setPage(1);
  };

  const hasActiveFilters =
    debouncedSearch.length > 0 ||
    partnerType !== 'all' ||
    sort !== 'newest' ||
    tab !== 'all';

  return (
    <PageTransition>
      {/* 1. Header */}
      <div className="mb-6">
        <span className="text-xs font-semibold uppercase tracking-wider text-copper-600">
          {t('review.eyebrow')}
        </span>
        <h1 className="mt-1 text-2xl font-bold tracking-tight text-navy-800 sm:text-3xl">
          {t('review.title')}
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          {t('review.desc')}
        </p>
      </div>

      {/* 2. Statistics Cards */}
      <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-2">
        {/* Card: Chưa đánh giá */}
        <button
          type="button"
          onClick={() => handleTabChange('unreviewed')}
          className={cn(
            'flex items-center gap-4 rounded-2xl border p-4 text-left transition-all duration-150',
            tab === 'unreviewed'
              ? 'border-copper-500 bg-copper-50/40 shadow-xs'
              : 'border-slate-200/90 bg-white hover:border-slate-300 hover:shadow-xs'
          )}
        >
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-copper-50 text-copper-600 border border-copper-100">
            <Star className="h-5 w-5 text-copper-600 fill-copper-600/30" />
          </div>
          <div>
            <span className="text-xs font-medium text-slate-500">{t('review.unreviewed')}</span>
            <div className="text-2xl font-bold text-navy-800">
              {counts.unreviewed}
            </div>
          </div>
        </button>

        {/* Card: Đã đánh giá */}
        <button
          type="button"
          onClick={() => handleTabChange('reviewed')}
          className={cn(
            'flex items-center gap-4 rounded-2xl border p-4 text-left transition-all duration-150',
            tab === 'reviewed'
              ? 'border-emerald-500 bg-emerald-50/40 shadow-xs'
              : 'border-slate-200/90 bg-white hover:border-slate-300 hover:shadow-xs'
          )}
        >
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600 border border-emerald-100">
            <CheckCircle2 className="h-5 w-5 text-emerald-600" />
          </div>
          <div>
            <span className="text-xs font-medium text-slate-500">{t('review.reviewed')}</span>
            <div className="text-2xl font-bold text-navy-800">
              {counts.reviewed}
            </div>
          </div>
        </button>
      </div>

      {/* 3. Toolbar: Status Tabs + Search + Partner Type + Sort */}
      <div className="mb-6 space-y-3 rounded-2xl border border-slate-200/90 bg-white p-4 shadow-xs">
        {/* Row 1: Search + Dropdowns */}
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          {/* Search box */}
          <div className="relative flex-1">
            <Search className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder={t('review.searchPlaceholder')}
              className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50/50 pl-10 pr-9 text-sm text-navy-800 placeholder:text-slate-400 transition hover:border-slate-300 focus:border-[#173B4F] focus:bg-white focus:outline-none focus:ring-1 focus:ring-[#173B4F]"
            />
            {searchInput && (
              <button
                type="button"
                onClick={() => setSearchInput('')}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                aria-label={t('common.clear')}
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          {/* Partner Type + Sort */}
          <div className="flex items-center gap-2.5 shrink-0">
            {/* Partner Type Filter */}
            <div className="relative">
              <select
                value={partnerType}
                onChange={(e) => handlePartnerTypeChange(e.target.value)}
                aria-label={t('review.optAllPartners')}
                className="h-10 rounded-xl border border-slate-200 bg-slate-50/50 px-3 pr-8 text-xs sm:text-sm font-medium text-slate-700 transition hover:border-slate-300 focus:border-[#173B4F] focus:bg-white focus:outline-none focus:ring-1 focus:ring-[#173B4F]"
              >
                {partnerOptions.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            {/* Sort Dropdown */}
            <div className="relative">
              <select
                value={sort}
                onChange={(e) => handleSortChange(e.target.value)}
                aria-label={t('review.optNewest')}
                className="h-10 rounded-xl border border-slate-200 bg-slate-50/50 px-3 pr-8 text-xs sm:text-sm font-medium text-slate-700 transition hover:border-slate-300 focus:border-[#173B4F] focus:bg-white focus:outline-none focus:ring-1 focus:ring-[#173B4F]"
              >
                {sortOptions.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        {/* Row 2: Status Tabs */}
        <div className="flex items-center gap-1.5 overflow-x-auto pt-1 scrollbar-none">
          {tabs.map((tb) => {
            const active = tab === tb.key;
            return (
              <button
                key={tb.key}
                type="button"
                onClick={() => handleTabChange(tb.key)}
                className={cn(
                  'shrink-0 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-all duration-150',
                  active
                    ? 'bg-[#173B4F] text-white shadow-xs'
                    : 'border border-slate-200/80 bg-white text-slate-600 hover:border-slate-300 hover:bg-slate-50 hover:text-navy-800'
                )}
              >
                {tb.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* 4. Error State */}
      {Boolean(error) && !loading && (
        <div className="mb-6">
          <ErrorState
            body={t('review.errorLoad') || t('common.errorLoading')}
            onRetry={() => void refetch()}
          />
        </div>
      )}

      {/* 5. Content Container */}
      <div className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-xs">
        {loading ? (
          /* Skeleton Loading */
          <div className="divide-y divide-slate-100">
            {[...Array(4)].map((_, i) => (
              <div key={i} className="p-5 sm:p-6 animate-pulse space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <div className="h-10 w-10 rounded-full bg-slate-200/80" />
                    <div className="space-y-1.5">
                      <div className="h-4 w-36 rounded bg-slate-200/80" />
                      <div className="h-3 w-48 rounded bg-slate-200/60" />
                    </div>
                  </div>
                  <div className="h-8 w-24 rounded-lg bg-slate-200/70" />
                </div>
                <div className="h-3 w-full rounded bg-slate-200/50" />
              </div>
            ))}
          </div>
        ) : items.length === 0 ? (
          /* Empty States */
          <div className="p-8 text-center sm:p-12">
            {hasActiveFilters && counts.total > 0 ? (
              /* Case D: Filter has no match */
              <div>
                <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-slate-100 text-slate-500">
                  <SearchX className="h-6 w-6" />
                </div>
                <h3 className="text-base font-semibold text-navy-900">
                  {t('orders.filterEmptyTitle')}
                </h3>
                <p className="mx-auto mt-1 max-w-md text-sm text-slate-500">
                  {t('orders.filterEmptyDesc')}
                </p>
                <div className="mt-6 flex justify-center">
                  <Button
                    variant="outline"
                    onClick={handleResetFilters}
                    className="border-slate-300 hover:bg-slate-50"
                  >
                    {t('orders.clearFilters')}
                  </Button>
                </div>
              </div>
            ) : tab === 'unreviewed' ? (
              /* Case: All eligible jobs already reviewed */
              <div>
                <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-emerald-50 text-emerald-600">
                  <CheckCircle2 className="h-6 w-6" />
                </div>
                <h3 className="text-base font-semibold text-navy-900">
                  {t('review.allReviewedSuccess')}
                </h3>
                <p className="mx-auto mt-1 max-w-md text-sm text-slate-500">
                  {t('review.allReviewedThanks')}
                </p>
                {counts.reviewed > 0 && (
                  <div className="mt-6 flex justify-center">
                    <Button
                      variant="outline"
                      onClick={() => handleTabChange('reviewed')}
                      className="border-slate-300 hover:bg-slate-50"
                    >
                      {t('review.viewSubmittedReviews')}
                    </Button>
                  </div>
                )}
              </div>
            ) : tab === 'reviewed' ? (
              /* Case: No reviews submitted yet */
              <div>
                <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-copper-50 text-copper-600">
                  <Star className="h-6 w-6" />
                </div>
                <h3 className="text-base font-semibold text-navy-900">
                  {t('review.noReviewsSubmitted')}
                </h3>
                <p className="mx-auto mt-1 max-w-md text-sm text-slate-500">
                  {counts.unreviewed > 0
                    ? t('review.unreviewedAvailable', { n: counts.unreviewed })
                    : t('review.savedReviewsWillShow')}
                </p>
                {counts.unreviewed > 0 && (
                  <div className="mt-6 flex justify-center">
                    <Button
                      variant="copper"
                      onClick={() => handleTabChange('unreviewed')}
                      className="shadow-xs"
                    >
                      {t('review.viewUnreviewedJobs')}
                    </Button>
                  </div>
                )}
              </div>
            ) : (
              /* Case A: No eligible jobs & no reviews at all */
              <div>
                <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-slate-100 text-slate-500">
                  <Star className="h-6 w-6" />
                </div>
                <h3 className="text-base font-semibold text-navy-900">
                  {t('review.emptyTitle')}
                </h3>
                <p className="mx-auto mt-1 max-w-md text-sm text-slate-500">
                  {t('review.emptyDesc')}
                </p>
                <div className="mt-6 flex justify-center">
                  <Button asChild variant="copper" className="shadow-xs">
                    <Link to="/customer/orders" state={back} className="inline-flex items-center gap-2">
                      <CheckCircle2 className="h-4 w-4" />
                      <span>{t('review.viewCompletedOrders')}</span>
                    </Link>
                  </Button>
                </div>
              </div>
            )}
          </div>
        ) : (
          /* List of Items */
          <div className="divide-y divide-slate-100">
            {items.map((item) => {
              const formattedDate = formatDate(item.date, locale);
              const isUnreviewed = item.itemType === 'UNREVIEWED';
              const partnerBadge =
                item.targetType === 'MATERIAL_STORE'
                  ? t('review.partnerBadgeStore')
                  : t('review.partnerBadgeContractor');

              if (isUnreviewed) {
                /* Unreviewed Job Row */
                return (
                  <div
                    key={item.id}
                    className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6 transition-colors duration-150 hover:bg-slate-50/70"
                  >
                    <div className="min-w-0 space-y-1.5 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        {item.targetType === 'MATERIAL_STORE' ? (
                          <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-600 border border-slate-200">
                            <Store className="h-3 w-3 text-slate-500" />
                            {partnerBadge}
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-md bg-copper-50 px-2 py-0.5 text-xs font-semibold text-copper-700 border border-copper-200/80">
                            <User className="h-3 w-3 text-copper-600" />
                            {partnerBadge}
                          </span>
                        )}
                        <h4 className="font-semibold text-navy-900 text-sm sm:text-base">
                          {item.targetName}
                        </h4>
                      </div>

                      <div className="text-sm font-medium text-slate-800">
                        {item.title}
                        {item.orderCode ? (
                          <span className="ml-2 font-mono text-xs font-semibold text-copper-600">
                            {item.orderCode}
                          </span>
                        ) : null}
                      </div>

                      <p className="text-xs text-slate-500">
                        {t('review.handoverDate', { date: formattedDate })}
                      </p>
                    </div>

                    <div className="flex items-center gap-3 shrink-0 self-start sm:self-center">
                      <span className="inline-flex items-center rounded-full border border-amber-200/80 bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-700">
                        {t('review.unreviewed')}
                      </span>
                      <Button asChild size="sm" variant="copper" className="shadow-xs">
                        <Link
                          to={
                            item.materialRequirementId
                              ? `/customer/material-lists/${item.materialRequirementId}/review`
                              : `/customer/orders/${item.orderId}/review`
                          }
                          state={back}
                          className="inline-flex items-center gap-1.5"
                        >
                          <Star className="h-3.5 w-3.5 fill-white" />
                          <span>{t('review.writeReview')}</span>
                        </Link>
                      </Button>
                    </div>
                  </div>
                );
              }

              /* Reviewed Item Row */
              return (
                <div
                  key={item.id}
                  className="p-5 sm:p-6 transition-colors duration-150 hover:bg-slate-50/70 space-y-3"
                >
                  {/* Top: Partner & Stars */}
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        {item.targetType === 'MATERIAL_STORE' ? (
                          <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-600 border border-slate-200">
                            <Store className="h-3 w-3 text-slate-500" />
                            {partnerBadge}
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-md bg-copper-50 px-2 py-0.5 text-xs font-semibold text-copper-700 border border-copper-200/80">
                            <User className="h-3 w-3 text-copper-600" />
                            {partnerBadge}
                          </span>
                        )}
                        <h4 className="font-semibold text-navy-900 text-sm sm:text-base">
                          {item.targetName}
                        </h4>
                      </div>
                      <div className="mt-1 text-xs text-slate-600">
                        {item.title}
                        {item.orderCode ? (
                          <span className="ml-2 font-mono text-xs font-semibold text-copper-600">
                            {item.orderCode}
                          </span>
                        ) : null}
                      </div>
                    </div>

                    <div className="flex items-center gap-2.5 shrink-0">
                      <StarRating rating={item.rating} />
                      <span className="text-xs text-slate-400">· {formattedDate}</span>
                    </div>
                  </div>

                  {/* Comment */}
                  {item.comment && (
                    <p className="text-sm text-slate-700 whitespace-pre-line leading-relaxed">
                      {item.comment}
                    </p>
                  )}

                  {/* Attached images */}
                  {item.images && item.images.length > 0 && (
                    <div className="flex flex-wrap gap-2 pt-1">
                      {item.images.map((imgUrl, idx) => (
                        <button
                          key={idx}
                          type="button"
                          onClick={() =>
                            setViewer({
                              slides: (item.images || []).map((s, i) => ({
                                src: mediaUrl(s),
                                alt: `Review photo ${i + 1}`,
                              })),
                              index: idx,
                            })
                          }
                          className="h-16 w-16 overflow-hidden rounded-lg border border-slate-200 transition-opacity hover:opacity-90"
                        >
                          <img
                            src={mediaUrl(imgUrl)}
                            alt={`Review photo ${idx + 1}`}
                            className="h-full w-full object-cover"
                          />
                        </button>
                      ))}
                    </div>
                  )}

                  {/* Contractor / Store Reply */}
                  {item.contractorReply && (
                    <div className="mt-2.5 rounded-xl border border-slate-200/80 bg-slate-50/80 p-3.5 space-y-1">
                      <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                        <MessageSquareQuote className="h-3.5 w-3.5 text-copper-600" />
                        <span>{t('review.partnerReply')}</span>
                        {item.repliedAt && (
                          <span className="font-normal text-slate-400">
                            · {formatDate(item.repliedAt, locale)}
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-600 whitespace-pre-line">
                        {item.contractorReply}
                      </p>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* 6. Pagination */}
      {pagination && (pagination.totalPages > 1 || (pagination.total || 0) > 0) ? (
        <div className="mt-6">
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
        </div>
      ) : null}

      {/* 7. Guidance Note */}
      <div className="mt-6 flex items-start gap-2 text-xs text-slate-500">
        <span className="font-bold text-slate-600 shrink-0">{t('review.guidanceTitle')}:</span>
        <p>
          {t('review.guidanceBody')}
        </p>
      </div>

      <ImageViewer
        slides={viewer?.slides || []}
        index={viewer ? viewer.index : null}
        onClose={() => setViewer(null)}
        onChange={(next) => setViewer((cur) => (cur ? { ...cur, index: next } : cur))}
      />
    </PageTransition>
  );
}
