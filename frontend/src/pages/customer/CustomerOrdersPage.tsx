import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Calendar,
  ChevronRight,
  ClipboardList,
  Search,
  SearchX,
  X,
  Package,
  Wrench,
  Star,
} from 'lucide-react';
import { PageTransition } from '@/components/motion/PageTransition';
import { Button } from '@/components/ui/Button';
import { Pagination } from '@/components/ui/Pagination';
import { ErrorState } from '@/components/feedback/ErrorState';
import { OrderStatusBadge } from '@/features/orders/components/OrderStatusBadge';
import { useOrders } from '@/features/orders/hooks/useOrders';
import type { OrderFilter } from '@/features/orders/types/order.types';
import { repairApi } from '@/features/chat/services/sprint4.api';
import { materialRequirementApi, quoteTotalOf, type MaterialRequirementList } from '@/lib/material-requirement-api';
import { useReturnState } from '@/lib/navigation';
import { vnd } from '@/lib/partner-api';
import { useI18n } from '@/locales';
import { cn } from '@/lib/cn';
import type { RepairRequest } from '@/types/sprint4';

function formatDate(val?: string | Date, locale = 'vi') {
  if (!val) return '';
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat(locale === 'en' ? 'en-GB' : 'vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(d);
}

export function CustomerOrdersPage() {
  const { t, locale } = useI18n();
  const back = useReturnState();

  const [orderCategory, setOrderCategory] = useState<'REPAIR' | 'MATERIAL'>('REPAIR');
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(20);
  const [filter, setFilter] = useState<OrderFilter>('all');
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [timeRange, setTimeRange] = useState('all');
  const [sort, setSort] = useState('newest');

  const [requests, setRequests] = useState<RepairRequest[]>([]);

  // Material Orders states
  const [materialLists, setMaterialLists] = useState<MaterialRequirementList[]>([]);
  const [materialLoading, setMaterialLoading] = useState(false);
  const [materialFilter, setMaterialFilter] = useState<'ALL' | 'CONFIRMED' | 'DELIVERED' | 'COMPLETED' | 'CANCELLED'>('ALL');

  const tr = (k: string, fb: string) => {
    try {
      const v = t(k);
      return v && v !== k ? v : fb;
    } catch {
      return fb;
    }
  };
  useEffect(() => {
    if (orderCategory === 'MATERIAL') {
      setMaterialLoading(true);
      materialRequirementApi
        .mine({ page: 1, limit: 100 })
        .then((res) => {
          const allLists = res.data.data || [];
          const orders = allLists.filter(
            (l) =>
              ['CONFIRMED', 'DELIVERED', 'COMPLETED'].includes(l.status) ||
              (l.status === 'CANCELLED' && (l.confirmedAt || l.quotes?.some((q) => q.status === 'ACCEPTED')))
          );
          setMaterialLists(orders);
        })
        .catch(() => undefined)
        .finally(() => setMaterialLoading(false));
    }
  }, [orderCategory]);

  // 300ms debounce for search query
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  // Load customer repair requests for contractor fallback name
  useEffect(() => {
    repairApi
      .mine()
      .then((res) => setRequests(res.data.data || []))
      .catch(() => undefined);
  }, []);

  const { items, pagination, loading, error, reload } = useOrders('customer', {
    page,
    limit,
    status: filter,
    search: debouncedSearch,
    timeRange,
    sort,
  });

  const statusTabs: { key: OrderFilter; label: string }[] = [
    { key: 'all', label: t('orders.filter.all') },
    { key: 'processing', label: t('orders.filter.processing') },
    { key: 'in_progress', label: t('orders.filter.in_progress') },
    { key: 'waiting', label: t('orders.filter.waiting') },
    { key: 'completed', label: t('orders.filter.completed') },
    { key: 'cancelled', label: t('orders.filter.cancelled') },
  ];

  const timeOptions = [
    { value: 'all', label: t('orders.timeRange.all') },
    { value: '7d', label: t('orders.timeRange.7d') },
    { value: '30d', label: t('orders.timeRange.30d') },
    { value: '90d', label: t('orders.timeRange.90d') },
    { value: 'year', label: t('orders.timeRange.year') },
  ];

  const sortOptions = [
    { value: 'newest', label: t('orders.sort.newest') },
    { value: 'oldest', label: t('orders.sort.oldest') },
  ];

  const handleStatusChange = (newStatus: OrderFilter) => {
    setFilter(newStatus);
    setPage(1);
  };

  const handleTimeChange = (newTime: string) => {
    setTimeRange(newTime);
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
    setTimeRange('all');
    setSort('newest');
    setPage(1);
  };

  const hasActiveFilters =
    debouncedSearch.length > 0 || filter !== 'all' || timeRange !== 'all' || sort !== 'newest';

  return (
    <PageTransition>
      {/* 1. Header */}
      <div className="mb-6">
        <span className="text-xs font-semibold uppercase tracking-wider text-copper-600">
          {t('orders.listEyebrow')}
        </span>
        <h1 className="mt-1 text-2xl font-bold tracking-tight text-navy-800 sm:text-3xl">
          {t('orders.listTitle')}
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          {t('orders.listDesc')}
        </p>
      </div>

      {/* Category Tabs: Đơn sửa chữa | Đơn vật liệu */}
      <div className="mb-6 flex items-center gap-2 border-b border-slate-200/80 pb-3">
        <button
          type="button"
          onClick={() => {
            setOrderCategory('REPAIR');
            setPage(1);
          }}
          className={cn(
            'inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-bold transition-all',
            orderCategory === 'REPAIR'
              ? 'bg-[#173B4F] text-white shadow-xs'
              : 'border border-slate-200/80 bg-white text-slate-600 hover:border-slate-300 hover:bg-slate-50 hover:text-navy-900'
          )}
        >
          <Wrench className="h-4 w-4" />
          <span>{tr('orders.repairOrdersTab', 'Đơn sửa chữa')}</span>
        </button>
        <button
          type="button"
          onClick={() => {
            setOrderCategory('MATERIAL');
            setPage(1);
          }}
          className={cn(
            'inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-bold transition-all',
            orderCategory === 'MATERIAL'
              ? 'bg-[#173B4F] text-white shadow-xs'
              : 'border border-slate-200/80 bg-white text-slate-600 hover:border-slate-300 hover:bg-slate-50 hover:text-navy-900'
          )}
        >
          <Package className="h-4 w-4" />
          <span>{tr('orders.materialOrdersTab', 'Đơn vật liệu')}</span>
        </button>
      </div>

      {orderCategory === 'MATERIAL' ? (
        <div className="space-y-4">
          {/* Status Tabs for Material Orders */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none">
            {[
              { key: 'ALL', label: tr('orders.filter.all', 'Tất cả') },
              { key: 'CONFIRMED', label: tr('mrl.status.CONFIRMED', 'Đã chấp nhận') },
              { key: 'DELIVERED', label: tr('orderStatus.materialDelivered', 'Chờ xác nhận') },
              { key: 'COMPLETED', label: tr('orderStatus.materialCompleted', 'Đã hoàn thành') },
              { key: 'CANCELLED', label: tr('mrl.status.CANCELLED', 'Đã hủy') },
            ].map((st) => (
              <button
                key={st.key}
                type="button"
                onClick={() => setMaterialFilter(st.key as any)}
                className={cn(
                  'shrink-0 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-all duration-150',
                  materialFilter === st.key
                    ? 'bg-[#173B4F] text-white shadow-xs'
                    : 'border border-slate-200/80 bg-white text-slate-600 hover:border-slate-300 hover:bg-slate-50 hover:text-navy-800'
                )}
              >
                {st.label}
              </button>
            ))}
          </div>

          <div className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-xs">
            <div className="grid grid-cols-12 items-center border-b border-slate-100 bg-slate-50/80 px-4 py-3 text-xs font-semibold text-slate-500 sm:px-6">
              <div className="col-span-6 sm:col-span-6">{tr('orders.colOrder', 'Đơn hàng')}</div>
              <div className="col-span-3 sm:col-span-3">{tr('orders.colTotal', 'Tổng tiền')}</div>
              <div className="col-span-3 sm:col-span-3 text-right">{tr('orders.colStatus', 'Trạng thái')}</div>
            </div>

            {materialLoading ? (
              <div className="divide-y divide-slate-100">
                {[...Array(3)].map((_, i) => (
                  <div key={i} className="grid grid-cols-12 items-center px-4 py-4 sm:px-6 animate-pulse">
                    <div className="col-span-6 space-y-2 pr-3">
                      <div className="h-3 w-32 rounded bg-slate-200/70" />
                      <div className="h-4 w-48 rounded bg-slate-200/80" />
                    </div>
                    <div className="col-span-3">
                      <div className="h-5 w-20 rounded bg-slate-200/70" />
                    </div>
                    <div className="col-span-3 flex justify-end">
                      <div className="h-6 w-24 rounded-full bg-slate-200/70" />
                    </div>
                  </div>
                ))}
              </div>
            ) : materialLists.filter((m) => {
                if (materialFilter !== 'ALL' && m.status !== materialFilter) return false;
                if (debouncedSearch) {
                  const q = debouncedSearch.toLowerCase();
                  const code = (m.requestCode || '').toLowerCase();
                  const title = (m.title || m.requestTitle || '').toLowerCase();
                  const store = (m.storeName || '').toLowerCase();
                  if (!code.includes(q) && !title.includes(q) && !store.includes(q)) return false;
                }
                return true;
              }).length === 0 ? (
              <div className="p-8 text-center sm:p-12">
                <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-slate-100 text-slate-500">
                  <Package className="h-6 w-6" />
                </div>
                <h3 className="text-base font-semibold text-navy-900">
                  Chưa có đơn hàng vật liệu nào
                </h3>
                <p className="mx-auto mt-1 max-w-md text-sm text-slate-500">
                  Quý khách có thể yêu cầu báo giá từ các cửa hàng vật liệu trong hệ thống.
                </p>
                <div className="mt-6 flex justify-center">
                  <Button asChild variant="copper" className="shadow-xs">
                    <Link to="/customer/material-lists" state={back} className="inline-flex items-center gap-1.5">
                      <ClipboardList className="h-4 w-4" />
                      <span>Xem danh sách yêu cầu vật tư</span>
                    </Link>
                  </Button>
                </div>
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {materialLists
                  .filter((m) => {
                    if (materialFilter !== 'ALL' && m.status !== materialFilter) return false;
                    if (debouncedSearch) {
                      const q = debouncedSearch.toLowerCase();
                      const code = (m.requestCode || '').toLowerCase();
                      const title = (m.title || m.requestTitle || '').toLowerCase();
                      const store = (m.storeName || '').toLowerCase();
                      if (!code.includes(q) && !title.includes(q) && !store.includes(q)) return false;
                    }
                    return true;
                  })
                  .map((m) => {
                    const quote = m.quotes?.[0];
                    const total = quote ? quoteTotalOf(quote) : 0;
                    const formattedDate = formatDate(m.createdAt, locale);

                    return (
                      <div
                        key={m.id}
                        className="group grid grid-cols-12 items-center px-4 py-4 transition-colors duration-150 hover:bg-slate-50/80 sm:px-6"
                      >
                        {/* Col 1: Material order info */}
                        <div className="col-span-6 pr-3 sm:col-span-6">
                          <span className="font-mono text-xs font-semibold text-copper-600">
                            {m.requestCode || `MR-${m.id.slice(-6).toUpperCase()}`}
                          </span>
                          <h3 className="line-clamp-1 text-sm sm:text-base font-bold text-navy-900 group-hover:text-copper-600 transition-colors">
                            {m.title || m.requestTitle || tr('orders.materialOrder', 'Đơn vật liệu')}
                          </h3>
                          <p className="mt-0.5 text-xs text-slate-500">
                            {m.storeName || 'Cửa hàng vật liệu'}
                            {formattedDate ? ` · ${formattedDate}` : ''}
                          </p>
                        </div>

                        {/* Col 2: Total quote amount */}
                        <div className="col-span-3 sm:col-span-3">
                          <span className="text-sm sm:text-base font-bold text-navy-900">
                            {vnd(total)}
                          </span>
                        </div>

                        {/* Col 3: Status Badge + Direct Links */}
                        <div className="col-span-3 flex flex-col sm:flex-row items-end sm:items-center justify-end gap-2 sm:col-span-3">
                          <span
                            className={cn(
                              'inline-flex items-center rounded-full px-2.5 py-1 text-xs font-semibold',
                              m.status === 'COMPLETED'
                                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                : m.status === 'DELIVERED'
                                ? 'bg-amber-50 text-amber-700 border border-amber-200'
                                : m.status === 'CANCELLED'
                                ? 'bg-rose-50 text-rose-700 border border-rose-200'
                                : 'bg-blue-50 text-blue-700 border border-blue-200'
                            )}
                          >
                            {m.status === 'COMPLETED'
                              ? tr('orderStatus.materialCompleted', 'Đã hoàn thành')
                              : m.status === 'DELIVERED'
                              ? tr('orderStatus.materialDelivered', 'Chờ xác nhận')
                              : m.status === 'CANCELLED'
                              ? tr('mrl.status.CANCELLED', 'Đã hủy')
                              : tr('mrl.status.CONFIRMED', 'Đã chấp nhận')}
                          </span>

                          <div className="flex items-center gap-1.5 mt-1 sm:mt-0">
                            {m.status === 'COMPLETED' && (
                              <Link
                                to={`/customer/material-lists/${m.id}/review`}
                                state={back}
                                className="inline-flex items-center gap-1 rounded-lg border border-amber-200 bg-amber-50/80 px-2.5 py-1 text-xs font-semibold text-amber-800 hover:bg-amber-100 transition-colors"
                              >
                                <Star className="h-3 w-3 fill-amber-500 text-amber-500" />
                                <span className="hidden sm:inline">Đánh giá</span>
                              </Link>
                            )}
                            <Link
                              to={`/customer/material-lists/${m.id}`}
                              state={back}
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors"
                            >
                              <span>Xem</span>
                              <ChevronRight className="h-3.5 w-3.5" />
                            </Link>
                          </div>
                        </div>
                      </div>
                    );
                  })}
              </div>
            )}
          </div>
        </div>
      ) : (
        <>

      {/* 2. Toolbar: Search, Time Filter, Sort & Status Tabs */}
      <div className="mb-6 space-y-3 rounded-2xl border border-slate-200/90 bg-white p-4 shadow-xs">
        {/* Row 1: Search + Time dropdown + Sort dropdown */}
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          {/* Search box */}
          <div className="relative flex-1">
            <Search className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder={t('orders.searchPlaceholder')}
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

          {/* Time range + Sort dropdowns */}
          <div className="flex items-center gap-2.5 shrink-0">
            {/* Time Filter */}
            <div className="relative">
              <div className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400">
                <Calendar className="h-3.5 w-3.5" />
              </div>
              <select
                value={timeRange}
                onChange={(e) => handleTimeChange(e.target.value)}
                aria-label={t('orders.timeRange.all')}
                className="h-10 rounded-xl border border-slate-200 bg-slate-50/50 pl-8 pr-8 text-xs sm:text-sm font-medium text-slate-700 transition hover:border-slate-300 focus:border-[#173B4F] focus:bg-white focus:outline-none focus:ring-1 focus:ring-[#173B4F]"
              >
                {timeOptions.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            {/* Sort */}
            <div>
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
      {error && !loading && (
        <div className="mb-6">
          <ErrorState body={error} onRetry={reload} />
        </div>
      )}

      {/* 4. Table / List Card */}
      <div className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-xs">
        {/* Table Header */}
        <div className="grid grid-cols-12 items-center border-b border-slate-100 bg-slate-50/80 px-4 py-3 text-xs font-semibold text-slate-500 sm:px-6">
          <div className="col-span-6 sm:col-span-7">{t('orders.colOrder')}</div>
          <div className="col-span-3 sm:col-span-3">{t('orders.colTotal')}</div>
          <div className="col-span-3 sm:col-span-2 text-right">{t('orders.colStatus')}</div>
        </div>

        {/* Body states */}
        {loading ? (
          /* High-fidelity Skeleton */
          <div className="divide-y divide-slate-100">
            {[...Array(5)].map((_, i) => (
              <div
                key={i}
                className="grid grid-cols-12 items-center px-4 py-4 sm:px-6 animate-pulse"
              >
                <div className="col-span-6 space-y-2 sm:col-span-7 pr-3">
                  <div className="h-3 w-32 rounded bg-slate-200/70" />
                  <div className="h-4 w-52 rounded bg-slate-200/80" />
                  <div className="h-3 w-40 rounded bg-slate-200/60" />
                </div>
                <div className="col-span-3 sm:col-span-3">
                  <div className="h-5 w-24 rounded bg-slate-200/70" />
                </div>
                <div className="col-span-3 flex items-center justify-end gap-2 sm:col-span-2">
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
            ) : (
              <div>
                <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-copper-50 text-copper-600">
                  <ClipboardList className="h-6 w-6" />
                </div>
                <h3 className="text-base font-semibold text-navy-900">
                  {t('orders.emptyTitle')}
                </h3>
                <p className="mx-auto mt-1 max-w-md text-sm text-slate-500">
                  {t('orders.emptyBody')}
                </p>
                <div className="mt-6 flex justify-center">
                  <Button asChild variant="copper" className="shadow-xs">
                    <Link to="/customer/explore" state={back} className="inline-flex items-center gap-1.5">
                      <Search className="h-4 w-4" />
                      <span>{t('orders.exploreContractors')}</span>
                    </Link>
                  </Button>
                </div>
              </div>
            )}
          </div>
        ) : (
          /* Table Rows */
          <div className="divide-y divide-slate-100">
            {items.map((order) => {
              const request = requests.find((r) => String(r.id) === String(order.requestId));
              const contractorName =
                (order as any).contractor?.fullName ||
                (order as any).contractor?.name ||
                request?.contractor?.name ||
                t('chat.crewFallback');
              const formattedDate = formatDate(order.createdAt, locale);

              return (
                <Link
                  key={order.id}
                  to={`/customer/orders/${order.id}`}
                  state={back}
                  className="group grid grid-cols-12 items-center px-4 py-4 transition-colors duration-150 hover:bg-slate-50/80 sm:px-6"
                >
                  {/* Col 1: Order info */}
                  <div className="col-span-6 pr-3 sm:col-span-7">
                    {order.orderCode && (
                      <span className="font-mono text-xs font-semibold text-copper-600">
                        {order.orderCode}
                      </span>
                    )}
                    <h3 className="line-clamp-1 text-sm sm:text-base font-bold text-navy-900 group-hover:text-copper-600 transition-colors">
                      {order.title || t('orders.colOrder')}
                    </h3>
                    <p className="mt-0.5 text-xs text-slate-500">
                      {contractorName}
                      {formattedDate ? ` · ${formattedDate}` : ''}
                    </p>
                  </div>

                  {/* Col 2: Total amount */}
                  <div className="col-span-3 sm:col-span-3">
                    <span className="text-sm sm:text-base font-bold text-navy-900">
                      {vnd(order.amount ?? 0)}
                    </span>
                  </div>

                  {/* Col 3: Status Badge + Navigation Chevron */}
                  <div className="col-span-3 flex items-center justify-end gap-2 sm:col-span-2">
                    <OrderStatusBadge status={order.status} customerView />
                    <ChevronRight className="h-4 w-4 shrink-0 text-slate-300 transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-navy-900" />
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
      </>
      )}
    </PageTransition>
  );
}
