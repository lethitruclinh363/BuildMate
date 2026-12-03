import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import {
  Inbox,
  Clock,
  CheckCircle2,
  XCircle,
  Search,
  X,
  ChevronRight,
  FilterX,
  HelpCircle,
  ArrowRight,
} from 'lucide-react';
import { PageTransition } from '@/components/motion/PageTransition';
import { Pagination } from '@/components/ui/Pagination';
import { ErrorState } from '@/components/feedback/ErrorState';
import { useI18n } from '@/locales';
import { useMyComplaints } from '../hooks/useComplaints';
import { ComplaintTimeline } from '../components/ComplaintTimeline';
import { ComplaintDetailModal } from '../components/ComplaintDetailModal';
import type { Complaint, ComplaintStatus } from '../types/complaint.types';
import {
  getComplaintTitle,
  getComplaintDescription,
} from '../utils/complaintHelpers';

export function CustomerComplaintsPage() {
  const { t, locale } = useI18n();
  const tag = locale === 'en' ? 'en-US' : 'vi-VN';

  // Filters state
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('');
  const [typeFilter, setTypeFilter] = useState<string>('');
  const [sort, setSort] = useState<'newest' | 'oldest'>('newest');
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(20);

  // Selected complaint for modal
  const [selectedComplaint, setSelectedComplaint] = useState<Complaint | null>(null);

  // Debounce search input (300ms)
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(search);
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [search]);

  // Query complaints with server-side pagination and filters
  const { items, pagination, counts, loading, error, reload } = useMyComplaints({
    page,
    limit,
    status: statusFilter,
    type: typeFilter,
    search: debouncedSearch,
    sort,
  });

  const hasActiveFilter = Boolean(search || statusFilter || typeFilter || sort !== 'newest');

  const clearFilters = () => {
    setSearch('');
    setDebouncedSearch('');
    setStatusFilter('');
    setTypeFilter('');
    setSort('newest');
    setPage(1);
  };

  const handleStatCardClick = (targetStatus: string) => {
    if (statusFilter === targetStatus) {
      setStatusFilter('');
    } else {
      setStatusFilter(targetStatus);
    }
    setPage(1);
  };

  const renderStatusBadge = (status: ComplaintStatus) => {
    switch (status) {
      case 'OPEN':
        return (
          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-50 text-amber-700 border border-amber-200/80">
            {t('complaint.statusOpen')}
          </span>
        );
      case 'PROCESSING':
        return (
          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-sky-50 text-sky-700 border border-sky-200/80">
            {t('complaint.statusProcessing')}
          </span>
        );
      case 'RESOLVED':
        return (
          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200/80">
            {t('complaint.statusResolved')}
          </span>
        );
      case 'REJECTED':
        return (
          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-rose-50 text-rose-700 border border-rose-200/80">
            {t('complaint.statusRejected')}
          </span>
        );
    }
  };

  const renderCount = (count?: number) => {
    if (loading && !counts) {
      return <span className="inline-block h-6 w-8 animate-pulse rounded bg-slate-200" />;
    }
    if (error) return '—';
    return count ?? 0;
  };

  return (
    <PageTransition>
      <div className="space-y-6 pb-12">
        {/* Page Header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <span className="text-xs font-bold uppercase tracking-wider text-copper-600">
              {t('complaint.eyebrow')}
            </span>
            <h1 className="mt-1 text-2xl font-bold tracking-tight text-navy-900 sm:text-3xl">
              {t('complaint.title')}
            </h1>
            <p className="mt-1 text-sm text-slate-500">
              {t('complaint.subtitle')}
            </p>
          </div>

          <div className="flex items-center gap-2 self-start sm:self-auto rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs text-slate-600">
            <HelpCircle className="h-4 w-4 text-copper-600 shrink-0" />
            <span>{t('complaint.deadlineNote')}</span>
          </div>
        </div>

        {/* 4 Interactive Statistics Cards (2x2 Grid) */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-2 gap-3.5">
          {/* 1. Đã tiếp nhận */}
          <button
            type="button"
            onClick={() => handleStatCardClick('OPEN')}
            className={`group relative flex items-center justify-between p-4 rounded-2xl border text-left transition-all duration-150 ${statusFilter === 'OPEN'
              ? 'border-amber-400 bg-amber-50/40 shadow-xs ring-2 ring-amber-400/20'
              : 'border-slate-200/90 bg-white hover:border-amber-300 hover:shadow-xs'
              }`}
          >
            <div className="flex items-center gap-3.5">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-700 transition-transform group-hover:scale-105">
                <Inbox className="h-5 w-5" />
              </div>
              <div>
                <span className="text-xs font-medium text-slate-500">{t('complaint.statusOpen')}</span>
                <p className="text-xl font-bold text-navy-900">{renderCount(counts?.open)}</p>
              </div>
            </div>
            <ChevronRight className="h-4 w-4 text-slate-400 transition-transform group-hover:translate-x-0.5" />
          </button>

          {/* 2. Đang xử lý */}
          <button
            type="button"
            onClick={() => handleStatCardClick('PROCESSING')}
            className={`group relative flex items-center justify-between p-4 rounded-2xl border text-left transition-all duration-150 ${statusFilter === 'PROCESSING'
              ? 'border-sky-400 bg-sky-50/40 shadow-xs ring-2 ring-sky-400/20'
              : 'border-slate-200/90 bg-white hover:border-sky-300 hover:shadow-xs'
              }`}
          >
            <div className="flex items-center gap-3.5">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-sky-100 text-sky-700 transition-transform group-hover:scale-105">
                <Clock className="h-5 w-5" />
              </div>
              <div>
                <span className="text-xs font-medium text-slate-500">{t('complaint.statusProcessing')}</span>
                <p className="text-xl font-bold text-navy-900">{renderCount(counts?.processing)}</p>
              </div>
            </div>
            <ChevronRight className="h-4 w-4 text-slate-400 transition-transform group-hover:translate-x-0.5" />
          </button>

          {/* 3. Đã giải quyết */}
          <button
            type="button"
            onClick={() => handleStatCardClick('RESOLVED')}
            className={`group relative flex items-center justify-between p-4 rounded-2xl border text-left transition-all duration-150 ${statusFilter === 'RESOLVED'
              ? 'border-emerald-400 bg-emerald-50/40 shadow-xs ring-2 ring-emerald-400/20'
              : 'border-slate-200/90 bg-white hover:border-emerald-300 hover:shadow-xs'
              }`}
          >
            <div className="flex items-center gap-3.5">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700 transition-transform group-hover:scale-105">
                <CheckCircle2 className="h-5 w-5" />
              </div>
              <div>
                <span className="text-xs font-medium text-slate-500">{t('complaint.statusResolved')}</span>
                <p className="text-xl font-bold text-navy-900">{renderCount(counts?.resolved)}</p>
              </div>
            </div>
            <ChevronRight className="h-4 w-4 text-slate-400 transition-transform group-hover:translate-x-0.5" />
          </button>

          {/* 4. Từ chối */}
          <button
            type="button"
            onClick={() => handleStatCardClick('REJECTED')}
            className={`group relative flex items-center justify-between p-4 rounded-2xl border text-left transition-all duration-150 ${statusFilter === 'REJECTED'
              ? 'border-rose-400 bg-rose-50/40 shadow-xs ring-2 ring-rose-400/20'
              : 'border-slate-200/90 bg-white hover:border-rose-300 hover:shadow-xs'
              }`}
          >
            <div className="flex items-center gap-3.5">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-rose-100 text-rose-700 transition-transform group-hover:scale-105">
                <XCircle className="h-5 w-5" />
              </div>
              <div>
                <span className="text-xs font-medium text-slate-500">{t('complaint.statusRejected')}</span>
                <p className="text-xl font-bold text-navy-900">{renderCount(counts?.rejected)}</p>
              </div>
            </div>
            <ChevronRight className="h-4 w-4 text-slate-400 transition-transform group-hover:translate-x-0.5" />
          </button>
        </div>

        {/* Toolbar: Search & Filters */}
        <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-xs space-y-3">
          {/* Search bar */}
          <div className="relative w-full">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t('complaint.searchPlaceholder')}
              className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50/50 pl-10 pr-9 text-xs text-slate-800 placeholder-slate-400 outline-none transition-all focus:border-navy-800 focus:bg-white focus:ring-2 focus:ring-navy-800/10"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          {/* Dropdown Filters Row */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="flex flex-wrap items-center gap-2">
              {/* Status dropdown */}
              <select
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value);
                  setPage(1);
                }}
                className="h-9 rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 outline-none hover:border-slate-300 focus:border-navy-800 focus:ring-2 focus:ring-navy-800/10"
              >
                <option value="">{t('complaint.allStatuses')}</option>
                <option value="OPEN">{t('complaint.statusOpen')}</option>
                <option value="PROCESSING">{t('complaint.statusProcessing')}</option>
                <option value="RESOLVED">{t('complaint.statusResolved')}</option>
                <option value="REJECTED">{t('complaint.statusRejected')}</option>
              </select>

              {/* Type dropdown */}
              <select
                value={typeFilter}
                onChange={(e) => {
                  setTypeFilter(e.target.value);
                  setPage(1);
                }}
                className="h-9 rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 outline-none hover:border-slate-300 focus:border-navy-800 focus:ring-2 focus:ring-navy-800/10"
              >
                <option value="">{t('complaint.allTypes')}</option>
                <option value="CONTRACTOR_CANCEL">{t('complaint.cancelRequestTitle')}</option>
                <option value="CONTRACTOR_ISSUE">{t('complaint.issueReportTitle')}</option>
                <option value="PAYMENT">{t('complaint.refundRequestTitle')}</option>
                <option value="QUALITY">{t('complaint.qualityIssueTitle')}</option>
                <option value="DELAY">{t('complaint.delayIssueTitle')}</option>
                <option value="CONDUCT">{t('complaint.conductIssueTitle')}</option>
                <option value="SAFETY">{t('complaint.safetyIssueTitle')}</option>
                <option value="OTHER">{t('complaintReason.OTHER')}</option>
              </select>

              {/* Sort dropdown */}
              <select
                value={sort}
                onChange={(e) => {
                  setSort(e.target.value as 'newest' | 'oldest');
                  setPage(1);
                }}
                className="h-9 rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 outline-none hover:border-slate-300 focus:border-navy-800 focus:ring-2 focus:ring-navy-800/10"
              >
                <option value="newest">{t('orders.sort.newest')}</option>
                <option value="oldest">{t('orders.sort.oldest')}</option>
              </select>
            </div>

            {hasActiveFilter && (
              <button
                type="button"
                onClick={clearFilters}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-navy-800 transition-colors"
              >
                <FilterX className="h-3.5 w-3.5" />
                <span>{t('complaint.clearFilters')}</span>
              </button>
            )}
          </div>
        </div>

        {/* Complaints List or Feedback States */}
        {error ? (
          <ErrorState
            title={t('complaint.loadErrorTitle')}
            body={t('complaint.loadErrorBody')}
            onRetry={reload}
          />
        ) : loading && !items.length ? (
          /* Skeletons */
          <div className="space-y-3.5">
            {[1, 2, 3].map((n) => (
              <div
                key={n}
                className="animate-pulse rounded-2xl border border-slate-200/80 bg-white p-5 space-y-4"
              >
                <div className="flex items-center justify-between">
                  <div className="h-4 w-48 rounded bg-slate-200" />
                  <div className="h-6 w-20 rounded-full bg-slate-200" />
                </div>
                <div className="h-5 w-64 rounded bg-slate-200" />
                <div className="h-4 w-full rounded bg-slate-100" />
                <div className="h-8 w-full rounded bg-slate-100" />
              </div>
            ))}
          </div>
        ) : items.length === 0 ? (
          /* Empty States */
          hasActiveFilter ? (
            <div className="rounded-2xl border border-slate-200/90 bg-white p-12 text-center shadow-xs">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 text-slate-400 mb-3">
                <Search className="h-6 w-6" />
              </div>
              <h3 className="text-base font-bold text-navy-900">
                {t('complaint.filterEmptyTitle')}
              </h3>
              <p className="mt-1 text-xs text-slate-500 max-w-sm mx-auto">
                {t('complaint.filterEmptyDesc')}
              </p>
              <button
                type="button"
                onClick={clearFilters}
                className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold text-navy-800 bg-slate-100 hover:bg-slate-200 transition-colors"
              >
                <FilterX className="h-3.5 w-3.5" />
                <span>{t('complaint.clearFilters')}</span>
              </button>
            </div>
          ) : (
            <div className="rounded-2xl border border-slate-200/90 bg-white p-12 text-center shadow-xs">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-50 text-amber-600 mb-3">
                <Inbox className="h-6 w-6" />
              </div>
              <h3 className="text-base font-bold text-navy-900">
                {t('complaint.emptyCustomerTitle')}
              </h3>
              <p className="mt-1 text-xs text-slate-500 max-w-sm mx-auto">
                {t('complaint.emptyCustomerDesc')}
              </p>
              <div className="mt-5">
                <Link
                  to="/customer/orders"
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold text-white bg-navy-800 hover:bg-navy-900 transition-colors shadow-xs"
                >
                  <span>{t('complaint.viewOrders')}</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            </div>
          )
        ) : (
          /* List-Card Layout */
          <div className="space-y-3.5">
            {items.map((row) => {
              const title = getComplaintTitle(row, t);
              const description = getComplaintDescription(row, t);
              const code = row.code || `KN-${row.id.slice(-6).toUpperCase()}`;
              const isContractorSender = row.senderType === 'CONTRACTOR';

              return (
                <div
                  key={row.id}
                  className="group relative rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs transition-all duration-150 hover:border-navy-800/25 hover:shadow-sm"
                >
                  {/* Top Meta & Badge */}
                  <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-3">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-mono font-bold text-navy-900">
                        {code}
                      </span>
                      <span className="text-slate-400">·</span>
                      <span className="text-slate-500">
                        {new Date(row.createdAt).toLocaleDateString(tag)}
                      </span>
                      {row.orderCode && (
                        <>
                          <span className="text-slate-400">·</span>
                          <span className="font-mono text-copper-700 font-medium">
                            {row.orderCode}
                          </span>
                        </>
                      )}
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-medium ${isContractorSender
                          ? 'bg-slate-100 text-slate-700'
                          : 'bg-blue-50 text-navy-800'
                          }`}
                      >
                        {isContractorSender ? t('complaint.senderContractorBadge') : t('complaint.senderCustomerBadge')}
                      </span>
                    </div>

                    <div>{renderStatusBadge(row.status)}</div>
                  </div>

                  {/* Body Content */}
                  <div className="mt-3">
                    <h3 className="text-base font-bold text-navy-900 leading-snug">
                      {title}
                    </h3>
                    <p className="mt-1 text-xs text-slate-600 line-clamp-2 leading-relaxed">
                      {description}
                    </p>
                  </div>

                  {/* Horizontal Stepper (Progress Timeline) */}
                  <div className="mt-4 pt-3 border-t border-slate-100">
                    <ComplaintTimeline status={row.status} compact />
                  </div>

                  {/* Card Footer: Updated At & Action Button */}
                  <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3 text-xs text-slate-400">
                    <span>
                      {t('complaint.updatedAt')} {new Date(row.updatedAt || row.createdAt).toLocaleDateString(tag)}
                    </span>

                    <button
                      type="button"
                      onClick={() => setSelectedComplaint(row)}
                      className="inline-flex items-center gap-1 font-semibold text-navy-800 hover:text-copper-600 transition-colors"
                    >
                      <span>{t('complaint.viewDetail')}</span>
                      <ChevronRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Global Pagination */}
        {pagination && pagination.totalPages > 1 && (
          <div className="pt-2">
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
        )}

        {/* Quick View / Detail Modal */}
        <ComplaintDetailModal
          complaint={selectedComplaint}
          onClose={() => setSelectedComplaint(null)}
          tag={tag}
        />
      </div>
    </PageTransition>
  );
}
