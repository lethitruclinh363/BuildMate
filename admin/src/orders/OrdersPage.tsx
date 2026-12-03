import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ClipboardList, Search, RotateCcw } from 'lucide-react';
import { adminApi } from '@/services/admin.api';
import { Badge } from '@/components/Badge';
import { DataTable } from '@/components/DataTable';
import { EmptyState } from '@/components/EmptyState';
import { ErrorState } from '@/components/ErrorState';
import { PageHeader } from '@/components/PageHeader';
import { Spinner } from '@/components/Spinner';
import { StatCard } from '@/components/StatCard';
import { AdminPagination } from '@/components/AdminPagination';
import { formatDate, orderStatusLabel, paymentStatusLabel, vnd } from '@/lib/utils';
import { useReturnState } from '@/lib/navigation';
import { MaterialOrderDetailModal } from './MaterialOrderDetailModal';
import type { PaginationMeta } from '@/types/api';
import type { AdminOrderListItem, AdminOrdersStatistics } from '@/types/admin';

type OrderTab = 'REPAIR' | 'MATERIAL';

export function OrdersPage() {
  const { t } = useTranslation();
  const back = useReturnState();

  const [activeTab, setActiveTab] = useState<OrderTab>('MATERIAL');
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(20);

  // Filters
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [sortOrder, setSortOrder] = useState<'newest' | 'oldest'>('newest');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [dateError, setDateError] = useState('');

  // Selected material order for detail modal
  const [selectedMaterialId, setSelectedMaterialId] = useState<string | null>(null);

  // Data states
  const [items, setItems] = useState<AdminOrderListItem[]>([]);
  const [pagination, setPagination] = useState<PaginationMeta>({
    page: 1,
    limit: 20,
    total: 0,
    totalPages: 1,
    hasNextPage: false,
    hasPreviousPage: false,
  });
  const [statistics, setStatistics] = useState<AdminOrdersStatistics>({ total: 0, completed: 0, cancelled: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // 300ms debounce for search query
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  // Date range validation
  useEffect(() => {
    if (fromDate && toDate && fromDate > toDate) {
      setDateError(t('orders.invalidDateRange', 'Từ ngày không được lớn hơn Đến ngày'));
    } else {
      setDateError('');
    }
  }, [fromDate, toDate, t]);

  const loadData = async () => {
    if (fromDate && toDate && fromDate > toDate) return;
    setLoading(true);
    setError(null);
    try {
      const res = await adminApi.listOrders({
        orderType: activeTab,
        status: statusFilter,
        search: debouncedSearch,
        fromDate: fromDate || undefined,
        toDate: toDate || undefined,
        sort: sortOrder,
        page,
        limit,
      });
      setItems(res.items);
      setPagination(res.pagination);
      setStatistics(res.statistics);
    } catch (err: any) {
      setError(err?.response?.data?.message || err?.message || 'Không thể tải danh sách đơn hàng');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [activeTab, page, limit, statusFilter, debouncedSearch, sortOrder, fromDate, toDate]);

  const handleTabChange = (tab: OrderTab) => {
    if (tab === activeTab) return;
    setActiveTab(tab);
    setPage(1);
    setStatusFilter('ALL');
  };

  const handleResetFilters = () => {
    setSearchInput('');
    setDebouncedSearch('');
    setStatusFilter('ALL');
    setSortOrder('newest');
    setFromDate('');
    setToDate('');
    setDateError('');
    setPage(1);
  };

  const materialStatusTone = (status: string) => {
    switch (status) {
      case 'COMPLETED':
        return 'success';
      case 'DELIVERED':
        return 'warn';
      case 'CANCELLED':
        return 'danger';
      case 'CONFIRMED':
        return 'info';
      default:
        return 'neutral';
    }
  };

  const materialStatusText = (status: string) => {
    switch (status) {
      case 'CONFIRMED':
        return t('orderStatus.materialConfirmed', 'Đã chấp nhận báo giá');
      case 'DELIVERED':
        return t('orderStatus.materialDelivered', 'Chờ khách hàng xác nhận');
      case 'COMPLETED':
        return t('orderStatus.materialCompleted', 'Đã hoàn thành');
      case 'CANCELLED':
        return t('orderStatus.materialCancelled', 'Đã hủy');
      default:
        return status;
    }
  };

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <PageHeader
        eyebrow={t('pages.jobs', 'Quản lý giao dịch')}
        title={t('pages.orders', 'Đơn hàng')}
        description={t('pages.ordersDesc', 'Theo dõi và thống kê các giao dịch trên hệ thống.')}
      />

      {/* Tabs: Đơn sửa chữa | Đơn vật liệu */}
      <div className="flex items-center gap-2 border-b border-slate-200/80 pb-2">
        <button
          type="button"
          onClick={() => handleTabChange('REPAIR')}
          className={`px-4 py-2 text-sm font-bold rounded-lg transition-all ${
            activeTab === 'REPAIR'
              ? 'bg-[#173B4F] text-white shadow-xs'
              : 'text-slate-600 hover:text-navy-800 hover:bg-slate-100'
          }`}
        >
          {t('pages.repairOrdersTab', 'Đơn sửa chữa')}
        </button>
        <button
          type="button"
          onClick={() => handleTabChange('MATERIAL')}
          className={`px-4 py-2 text-sm font-bold rounded-lg transition-all ${
            activeTab === 'MATERIAL'
              ? 'bg-[#173B4F] text-white shadow-xs'
              : 'text-slate-600 hover:text-navy-800 hover:bg-slate-100'
          }`}
        >
          {t('pages.materialOrdersTab', 'Đơn vật liệu')}
        </button>
      </div>

      {/* 3 Stat Cards */}
      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard
          label={t('pages.totalAnalytics', 'Tổng số đơn')}
          value={statistics.total}
        />
        <StatCard
          label={t('pages.completed', 'Hoàn thành')}
          value={statistics.completed}
        />
        <StatCard
          label={t('pages.cancelled', 'Đã hủy')}
          value={statistics.cancelled}
        />
      </div>

      {/* Filter Bar */}
      <div className="rounded-2xl border border-slate-200/90 bg-white p-4 space-y-3 shadow-xs">
        {/* Row 1: Search, Status, Sort */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
          {/* Search */}
          <div className="relative md:col-span-6">
            <Search className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder={t('orders.searchPlaceholder', 'Tìm mã đơn, tiêu đề, khách hàng, đối tác...')}
              className="w-full rounded-xl border border-slate-200 bg-slate-50/50 py-2 pl-10 pr-4 text-sm text-slate-800 placeholder-slate-400 focus:border-[#2B6280] focus:bg-white focus:outline-hidden focus:ring-1 focus:ring-[#2B6280]"
            />
          </div>

          {/* Status Dropdown */}
          <div className="md:col-span-3">
            <select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPage(1);
              }}
              className="w-full rounded-xl border border-slate-200 bg-slate-50/50 py-2 px-3 text-sm text-slate-800 focus:border-[#2B6280] focus:bg-white focus:outline-hidden focus:ring-1 focus:ring-[#2B6280]"
            >
              <option value="ALL">{t('orders.filter.all', 'Tất cả trạng thái')}</option>
              {activeTab === 'REPAIR' ? (
                <>
                  <option value="IN_PROGRESS">{t('orders.filter.in_progress', 'Đang tiến hành')}</option>
                  <option value="COMPLETED">{t('orders.filter.completed', 'Hoàn thành')}</option>
                  <option value="CANCELLED">{t('orders.filter.cancelled', 'Đã hủy')}</option>
                </>
              ) : (
                <>
                  <option value="CONFIRMED">{t('orderStatus.materialConfirmed', 'Đã chấp nhận báo giá')}</option>
                  <option value="DELIVERED">{t('orderStatus.materialDelivered', 'Chờ khách hàng xác nhận')}</option>
                  <option value="COMPLETED">{t('orderStatus.materialCompleted', 'Đã hoàn thành')}</option>
                  <option value="CANCELLED">{t('orderStatus.materialCancelled', 'Đã hủy')}</option>
                </>
              )}
            </select>
          </div>

          {/* Sort Dropdown */}
          <div className="md:col-span-3">
            <select
              value={sortOrder}
              onChange={(e) => {
                setSortOrder(e.target.value as 'newest' | 'oldest');
                setPage(1);
              }}
              className="w-full rounded-xl border border-slate-200 bg-slate-50/50 py-2 px-3 text-sm text-slate-800 focus:border-[#2B6280] focus:bg-white focus:outline-hidden focus:ring-1 focus:ring-[#2B6280]"
            >
              <option value="newest">{t('orders.sort.newest', 'Mới nhất')}</option>
              <option value="oldest">{t('orders.sort.oldest', 'Cũ nhất')}</option>
            </select>
          </div>
        </div>

        {/* Row 2: Date Pickers & Reset Button */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1 border-t border-slate-100">
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2 text-xs text-slate-600">
              <span className="font-medium shrink-0">{t('orders.fromDate', 'Từ ngày')}:</span>
              <input
                type="date"
                value={fromDate}
                onChange={(e) => {
                  setFromDate(e.target.value);
                  setPage(1);
                }}
                className="rounded-lg border border-slate-200 bg-slate-50/50 py-1.5 px-2.5 text-xs text-slate-800 focus:border-[#2B6280] focus:bg-white focus:outline-hidden"
              />
            </div>

            <div className="flex items-center gap-2 text-xs text-slate-600">
              <span className="font-medium shrink-0">{t('orders.toDate', 'Đến ngày')}:</span>
              <input
                type="date"
                value={toDate}
                onChange={(e) => {
                  setToDate(e.target.value);
                  setPage(1);
                }}
                className="rounded-lg border border-slate-200 bg-slate-50/50 py-1.5 px-2.5 text-xs text-slate-800 focus:border-[#2B6280] focus:bg-white focus:outline-hidden"
              />
            </div>
          </div>

          <button
            type="button"
            onClick={handleResetFilters}
            className="inline-flex items-center gap-1.5 self-start sm:self-auto text-xs font-semibold text-slate-600 hover:text-navy-800 hover:bg-slate-100 px-3 py-1.5 rounded-lg border border-slate-200 transition-colors"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>{t('orders.resetFilters', 'Đặt lại bộ lọc')}</span>
          </button>
        </div>

        {dateError && <p className="text-xs text-rose-500 font-medium">{dateError}</p>}
      </div>

      {/* Counter */}
      <div className="flex items-center justify-between text-xs text-slate-500 px-1">
        <span>
          {t('orders.displayCount', 'Hiển thị {{count}} đơn hàng', { count: pagination.total || items.length })}
        </span>
      </div>

      {/* Orders Table */}
      {loading ? (
        <div className="py-20">
          <Spinner />
        </div>
      ) : error ? (
        <ErrorState body={error} onRetry={loadData} />
      ) : activeTab === 'REPAIR' ? (
        <DataTable
          columns={[
            t('pages.code', 'Mã đơn'),
            t('pages.title', 'Tiêu đề'),
            t('pages.customer', 'Khách hàng'),
            t('pages.contractor', 'Đội thợ'),
            t('pages.amount', 'Giá trị'),
            t('pages.status', 'Trạng thái'),
            t('pages.payment', 'Thanh toán'),
            t('pages.created', 'Ngày tạo'),
            '',
          ]}
          empty={<EmptyState icon={<ClipboardList className="h-5 w-5" />} title={t('pages.noOrderIds', 'Không tìm thấy đơn hàng')} />}
          rows={items.map((order) => [
            order.orderCode,
            order.title,
            order.customerName || '—',
            order.contractorName || '—',
            vnd(order.amount),
            <Badge key={`${order.id}-s`}>{orderStatusLabel(order.status)}</Badge>,
            <Badge key={`${order.id}-p`} tone={order.paymentStatus === 'PAID' ? 'success' : 'warn'}>
              {paymentStatusLabel(order.paymentStatus || 'UNPAID')}
            </Badge>,
            formatDate(order.createdAt),
            <Link
              key={`${order.id}-l`}
              to={`/orders/${order.id}`}
              state={back}
              className="inline-flex items-center gap-1 font-semibold text-[#2B6280] hover:text-[#173B4F] hover:underline"
            >
              <span>{t('pages.view', 'Xem')}</span>
            </Link>,
          ])}
        />
      ) : (
        <DataTable
          columns={[
            t('pages.orderCodeAndTitle', 'Mã đơn / Tiêu đề'),
            t('pages.amount', 'Giá trị'),
            t('pages.status', 'Trạng thái'),
            '',
          ]}
          empty={<EmptyState icon={<ClipboardList className="h-5 w-5" />} title={t('pages.noOrderIds', 'Không tìm thấy đơn hàng')} />}
          rows={items.map((order) => [
            <div key={`${order.id}-title`} className="space-y-0.5 py-1">
              <span className="font-mono text-xs font-bold text-[#2B6280]">
                {order.requestCode || order.orderCode}
              </span>
              <p className="font-semibold text-sm text-navy-800 line-clamp-1">{order.title}</p>
              <div className="flex items-center gap-2 text-xs text-slate-500">
                <span>{order.storeName}</span>
                {order.customerName && <span>• KH: {order.customerName}</span>}
              </div>
            </div>,
            <span key={`${order.id}-val`} className="font-semibold text-sm text-slate-800">
              {vnd(order.totalAmount || order.amount)}
            </span>,
            <Badge key={`${order.id}-st`} tone={materialStatusTone(order.status)}>
              {materialStatusText(order.status)}
            </Badge>,
            <button
              key={`${order.id}-act`}
              type="button"
              onClick={() => setSelectedMaterialId(order.id)}
              className="inline-flex items-center gap-1 font-semibold text-xs text-[#2B6280] hover:text-[#173B4F] hover:underline"
            >
              <span>{t('pages.view', 'Xem')}</span>
            </button>,
          ])}
        />
      )}

      {/* Pagination */}
      {pagination && (pagination.totalPages > 1 || (pagination.total || 0) > 20) ? (
        <AdminPagination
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

      {/* Material Order Detail Modal */}
      <MaterialOrderDetailModal
        id={selectedMaterialId}
        open={Boolean(selectedMaterialId)}
        onClose={() => setSelectedMaterialId(null)}
      />
    </div>
  );
}
