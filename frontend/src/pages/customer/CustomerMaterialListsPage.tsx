import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ChevronRight,
  Package,
  Search,
  SearchX,
  Store,
  X,
} from 'lucide-react';
import { PageTransition } from '@/components/motion/PageTransition';
import { Button } from '@/components/ui/Button';
import { Pagination } from '@/components/ui/Pagination';
import { ErrorState } from '@/components/feedback/ErrorState';
import {
  materialRequirementApi,
  normalizeMaterialRequirementLists,
  type MaterialRequirementList,
  type MaterialRequirementStoreOption,
} from '@/lib/material-requirement-api';
import { useCachedQuery } from '@/hooks/useCachedQuery';
import { CACHE_TTL } from '@/lib/cache';
import { useSocket } from '@/providers/SocketProvider';
import { useReturnState } from '@/lib/navigation';
import { labeled, useI18n } from '@/locales';
import { cn } from '@/lib/cn';
import type { PaginationMeta } from '@/types/user';

type MaterialListFilter = 'all' | 'draft' | 'sent' | 'quoted' | 'confirmed' | 'rejected';

function formatDateTime(val?: string | Date, locale = 'vi') {
  if (!val) return '—';
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return '—';
  return new Intl.DateTimeFormat(locale === 'en' ? 'en-GB' : 'vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(d);
}

export function CustomerMaterialListsPage() {
  const { t, locale } = useI18n();
  const back = useReturnState();
  const { socket } = useSocket();

  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(20);
  const [filter, setFilter] = useState<MaterialListFilter>('all');
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [storeFilter, setStoreFilter] = useState('all');
  const [sort, setSort] = useState('newest');

  // Debounce search query
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  // Fetcher for useCachedQuery
  const fetchMaterialLists = useCallback(async () => {
    const res = await materialRequirementApi.mine({
      page,
      limit,
      status: filter === 'all' ? undefined : filter,
      search: debouncedSearch || undefined,
      storeId: storeFilter === 'all' ? undefined : storeFilter,
      sort,
    });
    return {
      items: normalizeMaterialRequirementLists(res.data?.data),
      pagination: res.data.pagination,
      serverStores: res.data.meta?.stores || (res.data?.data as any)?.stores || [],
    };
  }, [page, limit, filter, debouncedSearch, storeFilter, sort]);

  const { data, loading, error, refetch } = useCachedQuery<{
    items: MaterialRequirementList[];
    pagination?: PaginationMeta;
    serverStores?: MaterialRequirementStoreOption[];
  }>(
    [
      'material-lists:customer',
      page,
      limit,
      filter,
      debouncedSearch,
      storeFilter,
      sort,
    ],
    fetchMaterialLists,
    { staleTime: CACHE_TTL.ORDERS }
  );

  // Invalidate on socket update
  useEffect(() => {
    if (!socket) return;
    const onUpdate = () => {
      void refetch();
    };
    socket.on('mrl:update', onUpdate);
    return () => {
      socket.off('mrl:update', onUpdate);
    };
  }, [socket, refetch]);

  const items = useMemo(() => data?.items || [], [data?.items]);
  const pagination = data?.pagination;

  // Extract distinct stores for filter dropdown
  const storeOptions = useMemo(() => {
    const list = [...(data?.serverStores || [])];
    items.forEach((item) => {
      if (item.storeId && item.storeName) {
        if (!list.some((s) => s.id === item.storeId)) {
          list.push({ id: item.storeId, name: item.storeName });
        }
      }
    });
    return list;
  }, [data?.serverStores, items]);

  const statusTabs: { key: MaterialListFilter; label: string }[] = [
    { key: 'all', label: t('materialRequest.tabAll') },
    { key: 'draft', label: t('materialRequest.tabDraft') },
    { key: 'sent', label: t('materialRequest.tabSent') },
    { key: 'quoted', label: t('materialRequest.tabQuoted') },
    { key: 'confirmed', label: t('materialRequest.tabConfirmed') },
    { key: 'rejected', label: t('materialRequest.tabRejected') },
  ];

  const sortOptions = [
    { value: 'newest', label: t('orders.sort.newest') },
    { value: 'oldest', label: t('orders.sort.oldest') },
  ];

  const renderStatusBadge = (row: MaterialRequirementList) => {
    const status = row.status;
    switch (status) {
      case 'DRAFT':
        return (
          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-slate-100 text-slate-700 border border-slate-200">
            {t('materialRequest.tabDraft')}
          </span>
        );
      case 'SENT':
        if (row.kind === 'SOURCE' && !row.storeId) {
          return (
            <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-sky-50 text-sky-700 border border-sky-200/80">
              {t('mrl.sentByContractor')}
            </span>
          );
        }
        return (
          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-50 text-amber-700 border border-amber-200/80">
            {t('materialRequest.tabSent')}
          </span>
        );
      case 'QUOTED':
        return (
          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-copper-50 text-copper-700 border border-copper-200/80">
            {t('materialRequest.tabQuoted')}
          </span>
        );
      case 'CONFIRMED':
      case 'PREPARING':
      case 'DELIVERING':
      case 'DELIVERED':
        return (
          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200/80">
            {t('materialRequest.tabConfirmed')}
          </span>
        );
      case 'REJECTED':
        return (
          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-rose-50 text-rose-700 border border-rose-200/80">
            {t('materialRequest.tabRejected')}
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-slate-100 text-slate-600 border border-slate-200">
            {labeled(t, 'mrl.status', status)}
          </span>
        );
    }
  };

  const handleStatusChange = (newStatus: MaterialListFilter) => {
    setFilter(newStatus);
    setPage(1);
  };

  const handleStoreChange = (newStore: string) => {
    setStoreFilter(newStore);
    setPage(1);
  };

  const handleSortChange = (newSort: string) => {
    setSort(newSort);
    setPage(1);
  };

  const handleResetFilters = () => {
    setSearchInput('');
    setDebouncedSearch('');
    setFilter('all');
    setStoreFilter('all');
    setSort('newest');
    setPage(1);
  };

  const hasActiveFilters =
    debouncedSearch.length > 0 ||
    filter !== 'all' ||
    storeFilter !== 'all' ||
    sort !== 'newest';

  return (
    <PageTransition>
      {/* 1. Header */}
      <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <span className="text-xs font-semibold uppercase tracking-wider text-copper-600">
            {t('materialRequest.eyebrow')}
          </span>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-navy-800 sm:text-3xl">
            {t('materialRequest.listTitle')}
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            {t('materialRequest.listDesc')}
          </p>
        </div>

        {/* Action button */}
        <Button
          asChild
          variant="outline"
          className="shrink-0 self-start border-slate-300 font-semibold text-navy-800 hover:bg-slate-50 sm:self-center shadow-xs"
        >
          <Link to="/customer/explore" state={back} className="inline-flex items-center gap-2">
            <Store className="h-4 w-4 text-copper-600" />
            <span>{t('materialRequest.btnFindStore')}</span>
          </Link>
        </Button>
      </div>

      {/* 2. Toolbar: Search, Store Filter, Sort & Status Tabs */}
      <div className="mb-6 space-y-3 rounded-2xl border border-slate-200/90 bg-white p-4 shadow-xs">
        {/* Row 1: Search + Store Filter + Sort Dropdowns */}
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          {/* Search box */}
          <div className="relative flex-1">
            <Search className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder={t('materialRequest.searchPlaceholder')}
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

          {/* Store + Sort dropdowns */}
          <div className="flex items-center gap-2.5 shrink-0">
            {/* Store Filter */}
            <div className="relative">
              <select
                value={storeFilter}
                onChange={(e) => handleStoreChange(e.target.value)}
                aria-label={t('materialRequest.storeAll')}
                className="h-10 rounded-xl border border-slate-200 bg-slate-50/50 px-3 pr-8 text-xs sm:text-sm font-medium text-slate-700 transition hover:border-slate-300 focus:border-[#173B4F] focus:bg-white focus:outline-none focus:ring-1 focus:ring-[#173B4F]"
              >
                <option value="all">{t('materialRequest.allStores')}</option>
                <option value="none">{t('materialRequest.noStoreSelected')}</option>
                {storeOptions.map((store) => (
                  <option key={store.id} value={store.id}>
                    {store.name}
                  </option>
                ))}
              </select>
            </div>

            {/* Sort Dropdown */}
            <div className="relative">
              <select
                value={sort}
                onChange={(e) => handleSortChange(e.target.value)}
                aria-label={t('orders.sort.newest')}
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

        {/* Row 2: Status Filter Tabs */}
        <div className="flex items-center gap-1.5 overflow-x-auto pt-1 scrollbar-none">
          {statusTabs.map((tb) => {
            const active = filter === tb.key;
            return (
              <button
                key={tb.key}
                type="button"
                onClick={() => handleStatusChange(tb.key)}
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

      {/* 3. Error State */}
      {Boolean(error) && !loading && (
        <div className="mb-6">
          <ErrorState
            body={t('materialRequest.errorLoad')}
            onRetry={() => void refetch()}
          />
        </div>
      )}

      {/* 4. Table / List Card */}
      <div className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-xs">
        {/* Table Header (Desktop) */}
        <div className="hidden sm:grid sm:grid-cols-12 items-center border-b border-slate-100 bg-slate-50/80 px-6 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wider">
          <div className="sm:col-span-4 lg:col-span-4">{t('materialRequest.colList')}</div>
          <div className="sm:col-span-2 lg:col-span-2">{t('materialRequest.colItems')}</div>
          <div className="sm:col-span-3 lg:col-span-2">{t('materialRequest.colStore')}</div>
          <div className="hidden lg:block lg:col-span-2">{t('complaint.fieldUpdatedAt')}</div>
          <div className="sm:col-span-3 lg:col-span-2 text-right">{t('materialRequest.colStatus')}</div>
        </div>

        {/* Body states */}
        {loading ? (
          /* Table Skeleton */
          <div className="divide-y divide-slate-100">
            {[...Array(5)].map((_, i) => (
              <div
                key={i}
                className="grid grid-cols-12 items-center px-4 py-4 sm:px-6 animate-pulse"
              >
                <div className="col-span-6 sm:col-span-4 lg:col-span-4 space-y-2 pr-3">
                  <div className="h-4 w-44 rounded bg-slate-200/80" />
                  <div className="h-3 w-24 rounded bg-slate-200/60" />
                </div>
                <div className="col-span-2 sm:col-span-2 lg:col-span-2">
                  <div className="h-4 w-16 rounded bg-slate-200/70" />
                </div>
                <div className="hidden sm:block sm:col-span-3 lg:col-span-2">
                  <div className="h-4 w-28 rounded bg-slate-200/70" />
                </div>
                <div className="hidden lg:block lg:col-span-2">
                  <div className="h-3 w-32 rounded bg-slate-200/60" />
                </div>
                <div className="col-span-4 sm:col-span-3 lg:col-span-2 flex items-center justify-end gap-2">
                  <div className="h-6 w-24 rounded-full bg-slate-200/70" />
                </div>
              </div>
            ))}
          </div>
        ) : items.length === 0 ? (
          /* Empty States */
          <div className="p-8 text-center sm:p-12">
            {hasActiveFilters ? (
              <div>
                <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-slate-100 text-slate-500">
                  <SearchX className="h-6 w-6" />
                </div>
                <h3 className="text-base font-semibold text-navy-900">
                  {t('materialRequest.filterEmptyTitle')}
                </h3>
                <p className="mx-auto mt-1 max-w-md text-sm text-slate-500">
                  {t('materialRequest.filterEmptyDesc')}
                </p>
                <div className="mt-6 flex justify-center">
                  <Button
                    variant="outline"
                    onClick={handleResetFilters}
                    className="border-slate-300 hover:bg-slate-50"
                  >
                    {t('materialRequest.clearFilters')}
                  </Button>
                </div>
              </div>
            ) : (
              <div>
                <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-copper-50 text-copper-600">
                  <Package className="h-6 w-6" />
                </div>
                <h3 className="text-base font-semibold text-navy-900">
                  {t('materialRequest.emptyTitle')}
                </h3>
                <p className="mx-auto mt-1 max-w-md text-sm text-slate-500">
                  {t('materialRequest.emptyDesc')}
                </p>
                <div className="mt-6 flex justify-center">
                  <Button asChild variant="copper" className="shadow-xs">
                    <Link to="/customer/explore" state={back} className="inline-flex items-center gap-1.5">
                      <Store className="h-4 w-4" />
                      <span>{t('materialRequest.btnFindStore')}</span>
                    </Link>
                  </Button>
                </div>
              </div>
            )}
          </div>
        ) : (
          /* Table Rows */
          <div className="divide-y divide-slate-100">
            {items.map((row) => {
              const itemCount = (row.items || []).length;
              const formattedDate = formatDateTime(row.updatedAt || row.createdAt, locale);
              const storeLabel = row.storeName || '—';
              const titleText =
                row.title ||
                row.requestTitle ||
                row.requestCode ||
                t('materialRequest.listTitle');

              return (
                <Link
                  key={row.id}
                  to={`/customer/material-lists/${row.id}`}
                  state={back}
                  className="group block px-4 py-4 transition-colors duration-150 hover:bg-slate-50/80 sm:px-6"
                >
                  {/* Desktop Layout */}
                  <div className="hidden sm:grid sm:grid-cols-12 sm:items-center">
                    {/* Col 1: Name + Code */}
                    <div className="sm:col-span-4 lg:col-span-4 pr-3">
                      <h3 className="line-clamp-2 text-sm sm:text-base font-semibold text-navy-900 group-hover:text-copper-600 transition-colors">
                        {titleText}
                      </h3>
                      {row.requestCode && (
                        <p className="mt-0.5 font-mono text-xs font-semibold text-copper-600">
                          {row.requestCode}
                        </p>
                      )}
                    </div>

                    {/* Col 2: Item Count */}
                    <div className="sm:col-span-2 lg:col-span-2">
                      <span className="text-sm font-medium text-slate-700">
                        {itemCount}
                      </span>
                    </div>

                    {/* Col 3: Store Name */}
                    <div className="sm:col-span-3 lg:col-span-2">
                      <span className="line-clamp-1 text-sm text-slate-600">
                        {storeLabel}
                      </span>
                    </div>

                    {/* Col 4: Updated At (Large screen only) */}
                    <div className="hidden lg:block lg:col-span-2">
                      <span className="text-xs text-slate-500">
                        {formattedDate}
                      </span>
                    </div>

                    {/* Col 5: Status Badge + Chevron */}
                    <div className="sm:col-span-3 lg:col-span-2 flex items-center justify-end gap-2">
                      {renderStatusBadge(row)}
                      <ChevronRight className="h-4 w-4 shrink-0 text-slate-300 transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-navy-900" />
                    </div>
                  </div>

                  {/* Mobile Layout */}
                  <div className="sm:hidden flex flex-col gap-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <h3 className="line-clamp-2 text-sm font-semibold text-navy-900 group-hover:text-copper-600 transition-colors">
                          {titleText}
                        </h3>
                        {row.requestCode && (
                          <p className="mt-0.5 font-mono text-xs font-semibold text-copper-600">
                            {row.requestCode}
                          </p>
                        )}
                      </div>
                      <div className="shrink-0">
                        {renderStatusBadge(row)}
                      </div>
                    </div>

                    <div className="flex items-center justify-between text-xs text-slate-500 pt-1 border-t border-slate-100">
                      <span>{itemCount} {t('materialRequest.unitItems')} · {storeLabel}</span>
                      <ChevronRight className="h-4 w-4 text-slate-300 group-hover:text-navy-900" />
                    </div>
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </div>

      {/* 5. Pagination */}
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
    </PageTransition>
  );
}
