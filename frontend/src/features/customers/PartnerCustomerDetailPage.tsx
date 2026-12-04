import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  CheckCircle2,
  ChevronRight,
  ClipboardList,
  Clock,
  ExternalLink,
  FileText,
  Mail,
  MapPin,
  Package,
  Phone,
  Search,
  Wrench,
} from 'lucide-react';
import { EmptyState } from '@/components/dashboard/EmptyState';
import { PageHeader } from '@/components/dashboard/PageHeader';
import { DashboardSkeleton } from '@/components/dashboard/Skeleton';
import { ErrorState } from '@/components/feedback/ErrorState';
import { PageTransition } from '@/components/motion/PageTransition';
import { Avatar } from '@/components/ui/Avatar';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { Pagination } from '@/components/ui/Pagination';
import { Select } from '@/components/ui/Select';
import { getApiErrorMessage } from '@/lib/api';
import { cn } from '@/lib/cn';
import { goBackOrFallback } from '@/lib/navigation';
import { mediaUrl, vnd } from '@/lib/partner-api';
import { labeled, te as translateError, useI18n } from '@/locales';
import {
  partnerCustomersApi,
  type ContractorCustomerDetail,
  type PartnerCustomerMode,
  type StoreCustomerDetail,
} from './partnerCustomers.api';

interface PartnerCustomerDetailPageProps {
  mode: PartnerCustomerMode;
}

type ContractorTab = 'requests' | 'orders' | 'payments';
type StoreTab = 'material_requests' | 'material_quotes';
type HistoryTab = ContractorTab | StoreTab;

function pad2(n: number) {
  return String(n).padStart(2, '0');
}

function formatDateParts(value: string | null | undefined): { date: string; time: string } | null {
  if (!value) return null;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return null;
  const date = `${pad2(d.getDate())}/${pad2(d.getMonth() + 1)}/${d.getFullYear()}`;
  const time = `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
  return { date, time };
}

function formatCompactDateTime(value: string | null | undefined) {
  const parts = formatDateParts(value);
  if (!parts) return '—';
  return `${parts.date} – ${parts.time}`;
}

function pillClass(status: string) {
  if (['PENDING', 'SENT', 'UNPAID'].includes(status)) {
    return 'bg-amber-50 text-amber-800 border border-amber-200/80';
  }
  if (['ACCEPTED', 'CONFIRMED', 'COMPLETED', 'CUSTOMER_ACCEPTED', 'PAID'].includes(status)) {
    return 'bg-emerald-50 text-emerald-700 border border-emerald-200/80';
  }
  if (['REJECTED', 'CANCELLED', 'FAILED', 'REFUNDED'].includes(status)) {
    return 'bg-red-50 text-red-700 border border-red-200/80';
  }
  if (['QUOTED', 'DEPOSIT_PAID', 'STARTED', 'IN_PROGRESS', 'DELIVERED'].includes(status)) {
    return 'bg-copper-50 text-copper-700 border border-copper-200/80';
  }
  return 'bg-mist-100 text-ink-600 border border-navy-800/10';
}

export function PartnerCustomerDetailPage({ mode }: PartnerCustomerDetailPageProps) {
  const { customerId } = useParams<{ customerId: string }>();
  const navigate = useNavigate();
  const location = useLocation();
  const { t } = useI18n();

  const listRoute = mode === 'contractor' ? '/contractor/customers' : '/store/customers';
  const defaultTab: HistoryTab = mode === 'contractor' ? 'requests' : 'material_requests';

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [detail, setDetail] = useState<ContractorCustomerDetail | StoreCustomerDetail | null>(null);

  const [activeTab, setActiveTab] = useState<HistoryTab>(defaultTab);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [sortOrder, setSortOrder] = useState<'latest' | 'oldest'>('latest');
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);

  useEffect(() => {
    setActiveTab(mode === 'contractor' ? 'requests' : 'material_requests');
    setSearch('');
    setStatusFilter('all');
    setSortOrder('latest');
    setPage(1);
  }, [mode, customerId]);

  const loadDetail = useCallback(async () => {
    if (!customerId) return;
    setLoading(true);
    setError(null);
    try {
      const res = await partnerCustomersApi.detail(mode, customerId);
      setDetail(res.data.data);
    } catch (err) {
      setError(translateError(getApiErrorMessage(err)));
    } finally {
      setLoading(false);
    }
  }, [mode, customerId]);

  useEffect(() => {
    void loadDetail();
  }, [loadDetail]);

  const handleTabChange = (tab: HistoryTab) => {
    setActiveTab(tab);
    setSearch('');
    setStatusFilter('all');
    setSortOrder('latest');
    setPage(1);
  };

  const contractorDetail = mode === 'contractor' ? (detail as ContractorCustomerDetail | null) : null;
  const storeDetail = mode === 'store' ? (detail as StoreCustomerDetail | null) : null;

  // Normalize rows for the active tab for unified search/filter/sort/pagination
  const activeRows = useMemo(() => {
    if (mode === 'contractor' && contractorDetail) {
      if (activeTab === 'requests') {
        return contractorDetail.repairRequests.map((r) => ({
          id: r.id,
          code: r.code,
          title: r.title || r.serviceName || '—',
          address: r.address || '',
          date: r.createdAt,
          amount: r.quotedAmount,
          status: r.status,
          statusLabel: labeled(t, 'status', r.status),
          link: `/contractor/requests/${r.id}`,
        }));
      }
      if (activeTab === 'orders') {
        return contractorDetail.orders.map((o) => ({
          id: o.id,
          code: o.orderCode,
          title: o.title || o.serviceName || '—',
          address: o.address || '',
          date: o.createdAt,
          amount: o.amount,
          status: o.status,
          statusLabel: labeled(t, 'status', o.status),
          link: `/contractor/orders/${o.id}`,
        }));
      }
      return contractorDetail.payments.map((p) => ({
        id: p.id,
        code: p.orderCode || p.id,
        title: labeled(t, 'paymentType', p.paymentType),
        address: '',
        date: p.paidAt || p.createdAt,
        amount: p.amount,
        status: p.status,
        statusLabel: labeled(t, 'status', p.status),
        link: p.orderId ? `/contractor/orders/${p.orderId}` : '',
      }));
    }

    if (mode === 'store' && storeDetail) {
      if (activeTab === 'material_requests') {
        return storeDetail.materialRequests.map((r) => ({
          id: r.id,
          code: r.code,
          title: r.title || '—',
          address: r.address || '',
          date: r.createdAt,
          amount: r.quoteTotal,
          status: r.status,
          statusLabel: t(`mrl.status.${r.status}`, { defaultValue: r.status }),
          link: `/store/material-requests/${r.id}`,
        }));
      }
      return storeDetail.materialQuotes.map((q) => ({
        id: q.id,
        code: q.listCode,
        title: q.listTitle || '—',
        address: '',
        date: q.createdAt,
        amount: q.totalAmount,
        status: q.status,
        statusLabel: labeled(t, 'status', q.status),
        link: `/store/material-requests/${q.listId}`,
      }));
    }

    return [];
  }, [mode, contractorDetail, storeDetail, activeTab, t]);

  const availableStatuses = useMemo(() => {
    const map = new Map<string, string>();
    for (const row of activeRows) {
      if (row.status && !map.has(row.status)) {
        map.set(row.status, row.statusLabel);
      }
    }
    return Array.from(map.entries());
  }, [activeRows]);

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    const rows = activeRows.filter((row) => {
      if (statusFilter !== 'all' && row.status !== statusFilter) return false;
      if (q) {
        const matchCode = row.code.toLowerCase().includes(q);
        const matchTitle = row.title.toLowerCase().includes(q);
        if (!matchCode && !matchTitle) return false;
      }
      return true;
    });

    rows.sort((a, b) => {
      const ta = a.date ? new Date(a.date).getTime() : 0;
      const tb = b.date ? new Date(b.date).getTime() : 0;
      return sortOrder === 'oldest' ? ta - tb : tb - ta;
    });

    return rows;
  }, [activeRows, search, statusFilter, sortOrder]);

  const total = filteredRows.length;
  const totalPages = Math.max(1, Math.ceil(total / limit));
  const safePage = Math.min(page, totalPages);
  const pagedRows = useMemo(() => {
    const start = (safePage - 1) * limit;
    return filteredRows.slice(start, start + limit);
  }, [filteredRows, safePage, limit]);

  if (loading && !detail) return <DashboardSkeleton />;
  if (error && !detail) return <ErrorState body={error} onRetry={() => void loadDetail()} />;
  if (!detail) return null;

  const { customer } = detail;

  const tabs: Array<{ key: HistoryTab; label: string; count: number }> =
    mode === 'contractor' && contractorDetail
      ? [
          {
            key: 'requests',
            label: t('customers.tabs.repairRequests'),
            count: contractorDetail.repairRequests.length,
          },
          {
            key: 'orders',
            label: t('customers.tabs.orders'),
            count: contractorDetail.orders.length,
          },
          {
            key: 'payments',
            label: t('customers.tabs.payments'),
            count: contractorDetail.payments.length,
          },
        ]
      : storeDetail
        ? [
            {
              key: 'material_requests',
              label: t('customers.tabs.materialRequests'),
              count: storeDetail.materialRequests.length,
            },
            {
              key: 'material_quotes',
              label: t('customers.tabs.materialQuotes'),
              count: storeDetail.materialQuotes.length,
            },
          ]
        : [];

  const showAddressColumn = activeTab !== 'payments' && activeTab !== 'material_quotes';
  const secondColumnHeader =
    mode === 'contractor'
      ? activeTab === 'payments'
        ? t('customers.history.paymentType')
        : t('customers.history.service')
      : t('customers.history.material');

  return (
    <PageTransition>
      {/* 1. Breadcrumb & Back */}
      <div className="mb-4 flex flex-wrap items-center gap-2 text-sm text-ink-500">
        <button
          type="button"
          onClick={() => goBackOrFallback(navigate, location, listRoute)}
          className="inline-flex items-center gap-1.5 font-medium text-navy-700 hover:text-navy-900 hover:underline"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden />
          {t('customers.backToList')}
        </button>
        <ChevronRight className="h-4 w-4 text-ink-300" aria-hidden />
        <span className="font-semibold text-navy-800">{t('customers.detail.title')}</span>
      </div>

      {/* 2. Page Header */}
      <PageHeader
        eyebrow={t('customers.eyebrow')}
        title={t('customers.detail.title')}
        description={
          mode === 'contractor'
            ? t('customers.detail.contractorSubtitle')
            : t('customers.detail.storeSubtitle')
        }
      />

      {/* 3. Customer Info Horizontal Card */}
      <Card hover={false} className="mb-6 p-5 sm:p-6">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex min-w-0 items-center gap-4">
            <Avatar
              name={customer.fullName || 'Customer'}
              src={customer.avatar ? mediaUrl(customer.avatar) : undefined}
              size="lg"
              className="shrink-0"
            />
            <div className="min-w-0 space-y-1.5">
              <h2 className="truncate font-display text-xl font-semibold text-navy-800">
                {customer.fullName || '—'}
              </h2>
              <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-sm text-ink-600">
                <span className="inline-flex items-center gap-1.5 truncate">
                  <Mail className="h-4 w-4 shrink-0 text-ink-400" />
                  <span className="truncate">{customer.email || '—'}</span>
                </span>
                <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                  <Phone className="h-4 w-4 shrink-0 text-ink-400" />
                  <span>{customer.phoneNumber || '—'}</span>
                </span>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 border-t border-navy-800/8 pt-4 sm:grid-cols-2 lg:border-l lg:border-t-0 lg:pl-6 lg:pt-0">
            <div>
              <p className="text-xs font-medium text-ink-400">
                {t('customers.detail.firstInteraction')}
              </p>
              <p className="mt-1 whitespace-nowrap font-semibold tabular-nums text-sm text-navy-800">
                {formatCompactDateTime(customer.firstInteractionAt)}
              </p>
            </div>
            <div>
              <p className="text-xs font-medium text-ink-400">
                {t('customers.detail.lastInteraction')}
              </p>
              <p className="mt-1 whitespace-nowrap font-semibold tabular-nums text-sm text-navy-800">
                {formatCompactDateTime(customer.lastInteractionAt)}
              </p>
            </div>
          </div>
        </div>
      </Card>

      {/* 4. Standardized Stat Cards */}
      {mode === 'contractor' && contractorDetail ? (
        <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-[repeat(5,minmax(0,1fr))]">
          <StatCardBox
            icon={<ClipboardList className="h-4 w-4" />}
            label={t('customers.summary.totalRequests')}
            value={contractorDetail.summary.repairRequestsCount}
          />
          <StatCardBox
            icon={<Clock className="h-4 w-4" />}
            label={t('customers.summary.pendingRequests')}
            value={contractorDetail.summary.pendingRequestsCount}
          />
          <StatCardBox
            icon={<FileText className="h-4 w-4" />}
            label={t('customers.summary.quotationsSent')}
            value={contractorDetail.summary.quotationsCount}
          />
          <StatCardBox
            icon={<Wrench className="h-4 w-4" />}
            label={t('customers.summary.ongoingOrders')}
            value={contractorDetail.summary.ongoingOrdersCount}
          />
          <StatCardBox
            icon={<CheckCircle2 className="h-4 w-4" />}
            label={t('customers.summary.completedOrders')}
            value={contractorDetail.summary.completedOrdersCount}
          />
        </div>
      ) : null}

      {mode === 'store' && storeDetail ? (
        <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-[repeat(4,minmax(0,1fr))]">
          <StatCardBox
            icon={<Package className="h-4 w-4" />}
            label={t('customers.summary.materialRequests')}
            value={storeDetail.summary.materialRequestsCount}
          />
          <StatCardBox
            icon={<Clock className="h-4 w-4" />}
            label={t('customers.summary.pendingQuote')}
            value={storeDetail.summary.pendingQuoteCount}
          />
          <StatCardBox
            icon={<FileText className="h-4 w-4" />}
            label={t('customers.summary.quoted')}
            value={storeDetail.summary.quotedCount}
          />
          <StatCardBox
            icon={<CheckCircle2 className="h-4 w-4" />}
            label={t('customers.summary.confirmed')}
            value={storeDetail.summary.confirmedCount}
          />
        </div>
      ) : null}

      {/* 5. History Tabs */}
      <div className="mb-4 flex flex-wrap gap-2" role="tablist">
        {tabs.map((tab) => {
          const active = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => handleTabChange(tab.key)}
              className={cn(
                'inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition-colors',
                active
                  ? 'bg-navy-800 text-white shadow-sm'
                  : 'border border-navy-800/10 bg-white text-ink-600 hover:bg-mist-100'
              )}
            >
              <span>{tab.label}</span>
              <span
                className={cn(
                  'rounded-full px-2 py-0.5 text-xs tabular-nums',
                  active ? 'bg-white/15 text-white' : 'bg-mist-100 text-ink-500'
                )}
              >
                {tab.count}
              </span>
            </button>
          );
        })}
      </div>

      {/* 6. Search, Status Filter & Sort */}
      <Card hover={false} className="mb-4 p-4">
        <div className="grid gap-3 md:grid-cols-12 md:items-center">
          <div className="md:col-span-6">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" />
              <Input
                id="customer-history-search"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder={t('customers.history.searchPlaceholder')}
                className="pl-9"
              />
            </div>
          </div>
          <div className="md:col-span-3">
            <Select
              id="customer-history-status"
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPage(1);
              }}
            >
              <option value="all">{t('customers.history.allStatuses')}</option>
              {availableStatuses.map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </Select>
          </div>
          <div className="md:col-span-3">
            <Select
              id="customer-history-sort"
              value={sortOrder}
              onChange={(e) => {
                setSortOrder(e.target.value as 'latest' | 'oldest');
                setPage(1);
              }}
            >
              <option value="latest">{t('customers.history.sortLatest')}</option>
              <option value="oldest">{t('customers.history.sortOldest')}</option>
            </Select>
          </div>
        </div>
        <div className="mt-3 flex items-center justify-between text-xs text-ink-500">
          <span>{t('customers.history.totalResults', { count: total })}</span>
          {search || statusFilter !== 'all' || sortOrder !== 'latest' ? (
            <button
              type="button"
              onClick={() => {
                setSearch('');
                setStatusFilter('all');
                setSortOrder('latest');
                setPage(1);
              }}
              className="font-semibold text-copper-600 hover:underline"
            >
              {t('customers.clearFilters')}
            </button>
          ) : null}
        </div>
      </Card>

      {/* 7. History Table */}
      {pagedRows.length === 0 ? (
        <EmptyState
          icon={<ClipboardList className="h-5 w-5" />}
          title={t('customers.history.emptyTitle')}
          body={t('customers.history.empty')}
        />
      ) : (
        <div className="overflow-hidden rounded-2xl border border-navy-800/10 bg-white shadow-card">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px] table-fixed text-left text-sm">
              <colgroup>
                <col className="w-[11%]" />
                <col className="w-[34%]" />
                <col className="w-[15%]" />
                <col className="w-[15%]" />
                <col className="w-[17%]" />
                <col className="w-[8%]" />
              </colgroup>
              <thead className="border-b border-navy-800/10 bg-mist-100/70 text-xs uppercase tracking-wide text-ink-500">
                <tr>
                  <th className="px-4 py-3.5 whitespace-nowrap">{t('customers.history.code')}</th>
                  <th className="px-4 py-3.5">{secondColumnHeader}</th>
                  <th className="px-4 py-3.5 whitespace-nowrap">{t('customers.history.createdAt')}</th>
                  <th className="px-4 py-3.5 text-right whitespace-nowrap">{t('customers.history.amount')}</th>
                  <th className="px-4 py-3.5 whitespace-nowrap">{t('customers.history.status')}</th>
                  <th className="px-4 py-3.5 text-right whitespace-nowrap">{t('customers.history.action')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-navy-800/8">
                {pagedRows.map((row) => {
                  const dateParts = formatDateParts(row.date);
                  return (
                    <tr key={row.id} className="align-middle transition-colors hover:bg-mist-50/60">
                      <td className="px-4 py-3.5 align-middle font-mono text-xs font-semibold whitespace-nowrap text-navy-800">
                        {row.code}
                      </td>
                      <td className="px-4 py-3.5 align-middle">
                        <p className="line-clamp-2 font-medium text-navy-800" title={row.title}>
                          {row.title}
                        </p>
                        {showAddressColumn && row.address ? (
                          <p
                            className="mt-1 flex items-center gap-1 text-xs text-ink-400"
                            title={row.address}
                          >
                            <MapPin className="h-3.5 w-3.5 shrink-0" />
                            <span className="truncate">{row.address}</span>
                          </p>
                        ) : null}
                      </td>
                      <td className="px-4 py-3.5 align-middle whitespace-nowrap">
                        {dateParts ? (
                          <div className="leading-tight tabular-nums">
                            <p className="text-xs font-medium text-navy-800">{dateParts.date}</p>
                            <p className="mt-0.5 text-xs text-ink-400">{dateParts.time}</p>
                          </div>
                        ) : (
                          <span className="text-xs text-ink-400">—</span>
                        )}
                      </td>
                      <td className="px-4 py-3.5 align-middle text-right font-semibold tabular-nums whitespace-nowrap text-navy-800">
                        {row.amount != null ? vnd(row.amount) : '—'}
                      </td>
                      <td className="px-4 py-3.5 align-middle whitespace-nowrap">
                        <span
                          className={cn(
                            'inline-flex h-6 items-center whitespace-nowrap rounded-full px-2.5 text-xs font-semibold leading-none',
                            pillClass(row.status)
                          )}
                        >
                          {row.statusLabel}
                        </span>
                      </td>
                      <td className="px-4 py-3.5 align-middle text-right whitespace-nowrap">
                        {row.link ? (
                          <Link
                            to={row.link}
                            className="inline-flex items-center gap-1 whitespace-nowrap text-xs font-semibold text-copper-600 hover:text-copper-700 hover:underline"
                          >
                            <span>{t('customers.history.view')}</span>
                            <ExternalLink className="h-3.5 w-3.5 shrink-0" />
                          </Link>
                        ) : (
                          <span className="text-xs text-ink-300">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 8. Pagination */}
      {total > 0 ? (
        <div className="mt-4">
          <Pagination
            page={safePage}
            totalPages={totalPages}
            total={total}
            limit={limit}
            limitOptions={[10, 20, 50]}
            onPageChange={setPage}
            onLimitChange={(nextLimit) => {
              setLimit(nextLimit);
              setPage(1);
            }}
          />
        </div>
      ) : null}
    </PageTransition>
  );
}

function StatCardBox({
  icon,
  label,
  value,
}: {
  icon: ReactNode;
  label: string;
  value: number;
}) {
  return (
    <div className="flex h-full flex-col rounded-2xl border border-navy-800/10 bg-white p-4 shadow-card">
      <div className="mb-2.5 inline-flex h-8 w-8 items-center justify-center rounded-lg bg-navy-800/5 text-copper-600">
        {icon}
      </div>
      <p className="min-h-[2.5rem] text-xs font-medium leading-5 text-ink-500">{label}</p>
      <p className="mt-auto pt-2 font-display text-2xl font-semibold leading-none tabular-nums text-navy-800">
        {value}
      </p>
    </div>
  );
}
