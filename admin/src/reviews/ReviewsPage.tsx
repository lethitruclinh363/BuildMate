import { useState, useEffect, useMemo, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import {
  Star,
  Search,
  Wrench,
  Store,
  MessageSquare,
  ShieldCheck,
  Eye,
  Filter,
  Users,
  X,
} from 'lucide-react';
import { adminApi } from '@/services/admin.api';
import { Badge } from '@/components/Badge';
import { DataTable } from '@/components/DataTable';
import { EmptyState } from '@/components/EmptyState';
import { ErrorState } from '@/components/ErrorState';
import { PageHeader } from '@/components/PageHeader';
import { Spinner } from '@/components/Spinner';
import { StatCard } from '@/components/StatCard';
import { AdminPagination } from '@/components/AdminPagination';
import { formatDate } from '@/lib/utils';
import { ReviewDetailModal } from './ReviewDetailModal';
import type { AdminReviewSummary, AdminPartnerRating, AdminReviewItem } from '@/types/admin';

type TabType = 'CONTRACTOR' | 'MATERIAL_STORE' | 'all';

export function ReviewsPage() {
  const { t } = useTranslation();

  // Tab & Filter states
  const [activeTab, setActiveTab] = useState<TabType>('CONTRACTOR');
  const [partnerFilter, setPartnerFilter] = useState<string>('');
  const [ratingFilter, setRatingFilter] = useState<string>('');
  const [search, setSearch] = useState<string>('');
  const [debouncedSearch, setDebouncedSearch] = useState<string>('');
  const [sort, setSort] = useState<string>('newest');
  const [page, setPage] = useState<number>(1);
  const [limit, setLimit] = useState<number>(10);

  // Data states
  const [summary, setSummary] = useState<AdminReviewSummary | null>(null);
  const [partners, setPartners] = useState<AdminPartnerRating[]>([]);
  const [reviewsData, setReviewsData] = useState<{
    items: AdminReviewItem[];
    pagination: { page: number; limit: number; total: number; totalPages: number };
  }>({
    items: [],
    pagination: { page: 1, limit: 10, total: 0, totalPages: 1 },
  });

  const [loadingSummary, setLoadingSummary] = useState<boolean>(true);
  const [loadingList, setLoadingList] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  // Modal detail state
  const [detailReview, setDetailReview] = useState<AdminReviewItem | null>(null);

  // Debounce search input
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(search);
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [search]);

  // Load summary
  const loadSummary = useCallback(async () => {
    try {
      setLoadingSummary(true);
      const data = await adminApi.getReviewSummary();
      setSummary(data);
    } catch (err: unknown) {
      console.error('Failed to load review summary:', err);
    } finally {
      setLoadingSummary(false);
    }
  }, []);

  // Load partners for current tab
  const loadPartners = useCallback(async () => {
    try {
      const data = await adminApi.getPartnerRatings({
        targetType: activeTab === 'all' ? undefined : activeTab,
      });
      setPartners(data || []);
    } catch (err: unknown) {
      console.error('Failed to load partner ratings:', err);
    }
  }, [activeTab]);

  // Load reviews list
  const loadReviews = useCallback(async () => {
    try {
      setLoadingList(true);
      setError(null);
      const result = await adminApi.listReviews({
        page,
        limit,
        targetType: activeTab === 'all' ? undefined : activeTab,
        rating: ratingFilter ? Number(ratingFilter) : undefined,
        partnerId: partnerFilter || undefined,
        search: debouncedSearch || undefined,
        sort,
      });
      setReviewsData(result);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to load reviews';
      setError(msg);
    } finally {
      setLoadingList(false);
    }
  }, [page, limit, activeTab, ratingFilter, partnerFilter, debouncedSearch, sort]);

  // Initial load
  useEffect(() => {
    void loadSummary();
  }, [loadSummary]);

  useEffect(() => {
    void loadPartners();
  }, [loadPartners]);

  useEffect(() => {
    void loadReviews();
  }, [loadReviews]);

  // Active distribution based on current tab
  const currentDistribution = useMemo(() => {
    if (!summary) return { counts: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 }, percentages: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 } };
    if (activeTab === 'CONTRACTOR') return summary.contractor.distribution;
    if (activeTab === 'MATERIAL_STORE') return summary.store.distribution;
    return summary.distribution;
  }, [summary, activeTab]);

  // Selected partner name
  const selectedPartner = useMemo(() => {
    if (!partnerFilter) return null;
    return partners.find((p) => p.partnerId === partnerFilter);
  }, [partners, partnerFilter]);

  if (loadingSummary && !summary) {
    return <Spinner />;
  }

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <PageHeader
          eyebrow={t('adminReviews.eyebrow')}
          title={t('adminReviews.title')}
          description={t('adminReviews.description')}
        />
        <div className="inline-flex items-center gap-2 rounded-xl bg-slate-100 px-3.5 py-1.5 text-xs font-semibold text-slate-600 border border-slate-200">
          <ShieldCheck className="h-4 w-4 text-emerald-600" />
          <span>{t('adminReviews.readOnlyNotice')}</span>
        </div>
      </div>

      {/* Summary Statistics Cards (Section 3.1) */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label={t('adminReviews.statTotalReviews')}
          value={summary?.total ?? 0}
        />
        <StatCard
          label={t('adminReviews.statAverageRating')}
          value={
            summary?.total
              ? `${summary.average.toFixed(1)} / 5.0`
              : '0.0 / 5.0'
          }
        />
        <StatCard
          label={t('adminReviews.statContractorReviews')}
          value={
            summary?.contractor.total
              ? `${summary.contractor.total} (${summary.contractor.average.toFixed(1)} ★)`
              : '0'
          }
        />
        <StatCard
          label={t('adminReviews.statStoreReviews')}
          value={
            summary?.store.total
              ? `${summary.store.total} (${summary.store.average.toFixed(1)} ★)`
              : '0'
          }
        />
      </div>

      {/* Rating Distribution (Section 3.2) */}
      <div className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-xs">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 border-b border-slate-100 pb-4 mb-4">
          <div>
            <h3 className="font-display text-base font-bold text-[#173B4F]">
              {t('adminReviews.ratingDistribution')}
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              {activeTab === 'CONTRACTOR'
                ? t('adminReviews.tabContractors')
                : activeTab === 'MATERIAL_STORE'
                  ? t('adminReviews.tabStores')
                  : t('adminReviews.tabAll')}
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            <Star className="h-5 w-5 fill-amber-400 text-amber-400" />
            <span className="text-lg font-extrabold text-[#173B4F]">
              {activeTab === 'CONTRACTOR'
                ? (summary?.contractor.average ?? 0).toFixed(1)
                : activeTab === 'MATERIAL_STORE'
                  ? (summary?.store.average ?? 0).toFixed(1)
                  : (summary?.average ?? 0).toFixed(1)}
            </span>
            <span className="text-xs text-slate-400 font-medium">/ 5.0</span>
          </div>
        </div>

        <div className="space-y-3">
          {[5, 4, 3, 2, 1].map((stars) => {
            const count = currentDistribution.counts[stars] || 0;
            const percentage = currentDistribution.percentages[stars] || 0;
            return (
              <div key={stars} className="flex items-center gap-3 text-xs">
                <button
                  type="button"
                  onClick={() => {
                    setRatingFilter((prev) => (prev === String(stars) ? '' : String(stars)));
                    setPage(1);
                  }}
                  className={`flex items-center gap-1 w-14 font-semibold transition-colors ${
                    ratingFilter === String(stars)
                      ? 'text-amber-700 font-bold underline'
                      : 'text-slate-600 hover:text-[#173B4F]'
                  }`}
                >
                  <span>{stars}</span>
                  <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
                </button>
                <div className="flex-1 h-3 rounded-full bg-slate-100 overflow-hidden">
                  <div
                    className="h-full bg-amber-400 rounded-full transition-all duration-500"
                    style={{ width: `${percentage}%` }}
                  />
                </div>
                <div className="w-20 text-right font-medium text-slate-600">
                  <span>{count}</span>
                  <span className="text-slate-400 ml-1.5">({percentage}%)</span>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Category Tabs (Section 3.3) */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-2">
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => {
              setActiveTab('CONTRACTOR');
              setPartnerFilter('');
              setPage(1);
            }}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition-all ${
              activeTab === 'CONTRACTOR'
                ? 'bg-[#173B4F] text-white shadow-sm'
                : 'bg-white text-slate-600 border border-slate-200/80 hover:bg-slate-50'
            }`}
          >
            <Wrench className="h-4 w-4" />
            <span>{t('adminReviews.tabContractors')}</span>
            <span
              className={`rounded-full px-2 py-0.5 text-xs font-bold ${
                activeTab === 'CONTRACTOR' ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-600'
              }`}
            >
              {summary?.contractor.total ?? 0}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveTab('MATERIAL_STORE');
              setPartnerFilter('');
              setPage(1);
            }}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition-all ${
              activeTab === 'MATERIAL_STORE'
                ? 'bg-[#173B4F] text-white shadow-sm'
                : 'bg-white text-slate-600 border border-slate-200/80 hover:bg-slate-50'
            }`}
          >
            <Store className="h-4 w-4" />
            <span>{t('adminReviews.tabStores')}</span>
            <span
              className={`rounded-full px-2 py-0.5 text-xs font-bold ${
                activeTab === 'MATERIAL_STORE' ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-600'
              }`}
            >
              {summary?.store.total ?? 0}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveTab('all');
              setPartnerFilter('');
              setPage(1);
            }}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition-all ${
              activeTab === 'all'
                ? 'bg-[#173B4F] text-white shadow-sm'
                : 'bg-white text-slate-600 border border-slate-200/80 hover:bg-slate-50'
            }`}
          >
            <Users className="h-4 w-4" />
            <span>{t('adminReviews.tabAll')}</span>
            <span
              className={`rounded-full px-2 py-0.5 text-xs font-bold ${
                activeTab === 'all' ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-600'
              }`}
            >
              {summary?.total ?? 0}
            </span>
          </button>
        </div>
      </div>

      {/* Partner Rating Overview (Section 3.4) */}
      <div className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 border-b border-slate-100 pb-3">
          <div>
            <h3 className="font-display text-base font-bold text-[#173B4F]">
              {t('adminReviews.partnerOverview')}
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              {t('adminReviews.partnerOverviewDesc')}
            </p>
          </div>
          {partnerFilter ? (
            <button
              type="button"
              onClick={() => {
                setPartnerFilter('');
                setPage(1);
              }}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-rose-600 hover:text-rose-700 bg-rose-50 px-3 py-1.5 rounded-lg border border-rose-200 transition-colors"
            >
              <X className="h-3.5 w-3.5" />
              <span>{t('adminReviews.clearPartnerFilter')}</span>
            </button>
          ) : null}
        </div>

        {partnerFilter && selectedPartner ? (
          <div className="rounded-xl bg-blue-50/70 border border-blue-200 p-3.5 flex items-center justify-between text-xs">
            <div className="flex items-center gap-2">
              <Filter className="h-4 w-4 text-blue-600" />
              <span className="font-medium text-blue-900">
                {t('adminReviews.filterPartnerActive', { name: selectedPartner.partnerName })}
              </span>
              <Badge tone="info">
                {selectedPartner.partnerType === 'CONTRACTOR'
                  ? t('adminReviews.contractorType')
                  : t('adminReviews.storeType')}
              </Badge>
            </div>
            <button
              type="button"
              onClick={() => {
                setPartnerFilter('');
                setPage(1);
              }}
              className="text-blue-700 font-bold hover:underline"
            >
              {t('adminReviews.clearPartnerFilter')}
            </button>
          </div>
        ) : null}

        {partners.length === 0 ? (
          <div className="py-8 text-center text-xs text-slate-400">
            {t('adminReviews.noPartners')}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {partners.map((p) => {
              const isSelected = partnerFilter === p.partnerId;
              const isContractor = p.partnerType === 'CONTRACTOR';
              return (
                <div
                  key={`${p.partnerId}-${p.partnerType}`}
                  onClick={() => {
                    setPartnerFilter((prev) => (prev === p.partnerId ? '' : p.partnerId));
                    setPage(1);
                  }}
                  className={`group cursor-pointer rounded-xl border p-4 transition-all duration-200 ${
                    isSelected
                      ? 'border-[#173B4F] bg-slate-50 ring-2 ring-[#173B4F]/20 shadow-sm'
                      : 'border-slate-200/90 bg-white hover:border-[#173B4F]/40 hover:shadow-xs'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-sm text-[#173B4F] truncate">
                          {p.partnerName}
                        </span>
                        <Badge tone={isContractor ? 'info' : 'success'}>
                          {isContractor
                            ? t('adminReviews.contractorType')
                            : t('adminReviews.storeType')}
                        </Badge>
                      </div>
                      {p.email ? (
                        <p className="text-xs text-slate-400 truncate mt-0.5">{p.email}</p>
                      ) : null}
                    </div>

                    <div className="flex items-center gap-1 rounded-lg bg-amber-50 px-2 py-1 text-xs font-bold text-amber-800 border border-amber-200/60">
                      <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
                      <span>{p.averageRating.toFixed(1)}</span>
                    </div>
                  </div>

                  <div className="mt-3 flex items-center justify-between text-xs text-slate-500 pt-3 border-t border-slate-100">
                    <div className="flex items-center gap-1.5">
                      <MessageSquare className="h-3.5 w-3.5 text-slate-400" />
                      <span className="font-semibold text-slate-700">{p.totalReviews}</span>
                      <span>{t('adminReviews.statTotalReviews').toLowerCase()}</span>
                    </div>

                    {p.latestReviewAt ? (
                      <span className="text-[11px] text-slate-400">
                        {formatDate(p.latestReviewAt)}
                      </span>
                    ) : null}
                  </div>

                  {/* Star breakdown mini bar */}
                  <div className="mt-2 flex items-center gap-1">
                    {[5, 4, 3, 2, 1].map((s) => (
                      <span
                        key={s}
                        className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${
                          (p.distribution[s] || 0) > 0
                            ? 'bg-amber-100 text-amber-900 font-bold'
                            : 'bg-slate-100 text-slate-400'
                        }`}
                      >
                        {s}★: {p.distribution[s] || 0}
                      </span>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Review List & Filters (Section 3.5) */}
      <div className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-xs space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 border-b border-slate-100 pb-4">
          <div>
            <h3 className="font-display text-base font-bold text-[#173B4F]">
              {t('adminReviews.reviewsList')}
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              {reviewsData.pagination.total} {t('adminReviews.statTotalReviews').toLowerCase()}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {/* Search */}
            <div className="relative w-64">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <input
                type="text"
                placeholder={t('adminReviews.searchPlaceholder')}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white pl-9 pr-3.5 py-2 text-xs font-medium text-slate-700 placeholder:text-slate-400 shadow-xs focus:border-[#173B4F] focus:outline-hidden"
              />
            </div>

            {/* Rating Filter Dropdown */}
            <select
              value={ratingFilter}
              onChange={(e) => {
                setRatingFilter(e.target.value);
                setPage(1);
              }}
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 shadow-xs focus:border-[#173B4F] focus:outline-hidden"
            >
              <option value="">{t('adminReviews.filterAllStars')}</option>
              <option value="5">5 ★★★★★</option>
              <option value="4">4 ★★★★☆</option>
              <option value="3">3 ★★★☆☆</option>
              <option value="2">2 ★★☆☆☆</option>
              <option value="1">1 ★☆☆☆☆</option>
            </select>

            {/* Sort Dropdown */}
            <select
              value={sort}
              onChange={(e) => {
                setSort(e.target.value);
                setPage(1);
              }}
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 shadow-xs focus:border-[#173B4F] focus:outline-hidden"
            >
              <option value="newest">{t('adminReviews.sortNewest')}</option>
              <option value="oldest">{t('adminReviews.sortOldest')}</option>
              <option value="rating_desc">{t('adminReviews.sortRatingDesc')}</option>
              <option value="rating_asc">{t('adminReviews.sortRatingAsc')}</option>
            </select>
          </div>
        </div>

        {error ? (
          <ErrorState body={error} onRetry={loadReviews} />
        ) : loadingList ? (
          <div className="py-12 flex justify-center">
            <Spinner />
          </div>
        ) : (
          <>
            <DataTable
              columns={[
                t('adminReviews.colIndex'),
                t('adminReviews.colPartner'),
                t('adminReviews.colCustomer'),
                t('adminReviews.colOrder'),
                t('adminReviews.colRating'),
                t('adminReviews.colComment'),
                t('adminReviews.colDate'),
                t('adminReviews.colActions'),
              ]}
              empty={
                <EmptyState
                  icon={<Star className="h-5 w-5" />}
                  title={t('adminReviews.noReviewsFound')}
                  body={t('adminReviews.noReviewsFoundDesc')}
                />
              }
              rows={reviewsData.items.map((row, index) => [
                <span key={`${row.id}-idx`} className="text-xs text-slate-400 font-medium">
                  {(page - 1) * limit + index + 1}
                </span>,
                <div key={`${row.id}-p`} className="max-w-[180px]">
                  <p className="font-semibold text-xs text-[#173B4F] truncate">
                    {row.partner.name}
                  </p>
                  <p className="text-[11px] text-slate-400 truncate">
                    {row.targetType === 'CONTRACTOR'
                      ? t('adminReviews.contractorType')
                      : t('adminReviews.storeType')}
                  </p>
                </div>,
                <div key={`${row.id}-c`} className="max-w-[150px]">
                  <p className="font-semibold text-xs text-slate-800 truncate">
                    {row.customer.name}
                  </p>
                  {row.customer.email ? (
                    <p className="text-[11px] text-slate-400 truncate">{row.customer.email}</p>
                  ) : null}
                </div>,
                row.order ? (
                  <Link
                    key={`${row.id}-ord`}
                    to={`/orders/${row.order.id}`}
                    className="font-semibold text-xs text-[#2B6280] hover:text-[#173B4F] hover:underline"
                  >
                    {row.order.orderCode}
                  </Link>
                ) : (
                  <span key={`${row.id}-ord`} className="text-slate-400 text-xs">—</span>
                ),
                <div key={`${row.id}-rate`} className="flex items-center gap-1">
                  <Star className="h-4 w-4 fill-amber-400 text-amber-400" />
                  <span className="font-bold text-xs text-slate-800">{row.rating}</span>
                </div>,
                <div key={`${row.id}-cmt`} className="max-w-[260px]">
                  {row.comment ? (
                    <p className="line-clamp-2 text-xs text-slate-700" title={row.comment}>
                      {row.comment}
                    </p>
                  ) : (
                    <span className="text-[11px] text-slate-400 italic">
                      {t('adminReviews.noWrittenComment')}
                    </span>
                  )}
                  {row.contractorReply ? (
                    <span className="mt-1 inline-block text-[10px] text-blue-600 font-medium">
                      ↳ {t('adminReviews.replyLabel')}
                    </span>
                  ) : null}
                </div>,
                <span key={`${row.id}-date`} className="text-xs text-slate-500 whitespace-nowrap">
                  {formatDate(row.createdAt)}
                </span>,
                <button
                  key={`${row.id}-btn`}
                  type="button"
                  onClick={() => setDetailReview(row)}
                  className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold text-[#2B6280] hover:bg-slate-100 transition-colors"
                >
                  <Eye className="h-3.5 w-3.5" />
                  <span>{t('adminReviews.viewDetail')}</span>
                </button>,
              ])}
            />

            {/* Pagination */}
            {reviewsData.pagination.total > 0 ? (
              <AdminPagination
                page={page}
                totalPages={reviewsData.pagination.totalPages}
                total={reviewsData.pagination.total}
                limit={limit}
                onPageChange={setPage}
                onLimitChange={(newLimit) => {
                  setLimit(newLimit);
                  setPage(1);
                }}
              />
            ) : null}
          </>
        )}
      </div>

      {/* Review Detail Modal (Section 4) */}
      <ReviewDetailModal
        open={Boolean(detailReview)}
        review={detailReview}
        onClose={() => setDetailReview(null)}
      />
    </div>
  );
}
