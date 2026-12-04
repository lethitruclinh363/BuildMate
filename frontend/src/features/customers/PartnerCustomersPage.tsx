import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Eye, Mail, Phone, RotateCcw, Search, Users } from 'lucide-react';
import { EmptyState } from '@/components/dashboard/EmptyState';
import { PageHeader } from '@/components/dashboard/PageHeader';
import { DashboardSkeleton } from '@/components/dashboard/Skeleton';
import { ErrorState } from '@/components/feedback/ErrorState';
import { PageTransition } from '@/components/motion/PageTransition';
import { Avatar } from '@/components/ui/Avatar';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { Pagination } from '@/components/ui/Pagination';
import { Select } from '@/components/ui/Select';
import { getApiErrorMessage } from '@/lib/api';
import { cn } from '@/lib/cn';
import { useReturnState } from '@/lib/navigation';
import { mediaUrl } from '@/lib/partner-api';
import { te as translateError, useI18n } from '@/locales';
import {
  partnerCustomersApi,
  type CustomerFilter,
  type CustomerSort,
  type PartnerCustomerListPayload,
  type PartnerCustomerMode,
} from './partnerCustomers.api';

interface PartnerCustomersPageProps {
  mode: PartnerCustomerMode;
}

function formatDate(value: string | null | undefined, locale: string) {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return new Intl.DateTimeFormat(locale === 'en' ? 'en-GB' : 'vi-VN', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(d);
}

const VALID_FILTERS = new Set<CustomerFilter>(['all', 'new', 'ongoing', 'completed', 'pending_request']);
const VALID_SORTS = new Set<CustomerSort>(['latest', 'oldest', 'name_asc', 'requests_desc']);

export function PartnerCustomersPage({ mode }: PartnerCustomersPageProps) {
  const { t, locale } = useI18n();
  const back = useReturnState();
  const [searchParams, setSearchParams] = useSearchParams();

  const initialSearch = searchParams.get('q') || '';
  const rawFilter = searchParams.get('filter') as CustomerFilter | null;
  const initialFilter: CustomerFilter = rawFilter && VALID_FILTERS.has(rawFilter) ? rawFilter : 'all';
  const rawSort = searchParams.get('sort') as CustomerSort | null;
  const initialSort: CustomerSort = rawSort && VALID_SORTS.has(rawSort) ? rawSort : 'latest';
  const initialPage = Math.max(1, Number(searchParams.get('page')) || 1);
  const rawLimit = Number(searchParams.get('limit')) || 10;
  const initialLimit = [10, 20, 50].includes(rawLimit) ? rawLimit : 10;

  const [search, setSearch] = useState(initialSearch);
  const [debouncedSearch, setDebouncedSearch] = useState(initialSearch.trim());
  const [filter, setFilter] = useState<CustomerFilter>(initialFilter);
  const [sort, setSort] = useState<CustomerSort>(initialSort);
  const [page, setPage] = useState(initialPage);
  const [limit, setLimit] = useState(initialLimit);

  const [payload, setPayload] = useState<PartnerCustomerListPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      const next = search.trim();
      setDebouncedSearch((prev) => {
        if (prev !== next) setPage(1);
        return next;
      });
    }, 300);
    return () => window.clearTimeout(timer);
  }, [search]);

  // Sync filters to URL so navigating back from detail preserves state
  useEffect(() => {
    const next = new URLSearchParams();
    if (debouncedSearch) next.set('q', debouncedSearch);
    if (filter !== 'all') next.set('filter', filter);
    if (sort !== 'latest') next.set('sort', sort);
    if (page > 1) next.set('page', String(page));
    if (limit !== 10) next.set('limit', String(limit));
    setSearchParams(next, { replace: true });
  }, [debouncedSearch, filter, sort, page, limit, setSearchParams]);

  const loadList = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await partnerCustomersApi.list(mode, {
        search: debouncedSearch || undefined,
        filter,
        sort,
        page,
        limit,
      });
      setPayload(res.data.data);
    } catch (err) {
      setError(translateError(getApiErrorMessage(err)));
    } finally {
      setLoading(false);
    }
  }, [mode, debouncedSearch, filter, sort, page, limit]);

  useEffect(() => {
    void loadList();
  }, [loadList]);

  const resetFilters = () => {
    setSearch('');
    setDebouncedSearch('');
    setFilter('all');
    setSort('latest');
    setPage(1);
  };

  const stats = payload?.stats || {
    totalCustomers: 0,
    newCustomers: 0,
    ongoingCustomers: 0,
    completedCustomers: 0,
  };
  const items = payload?.items || [];
  const pagination = payload?.pagination;
  const hasActiveFilters = Boolean(debouncedSearch || filter !== 'all' || sort !== 'latest');
  const isCompletelyEmpty = !loading && !error && stats.totalCustomers === 0 && !hasActiveFilters;

  const baseRoute = mode === 'contractor' ? '/contractor/customers' : '/store/customers';

  if (loading && !payload) return <DashboardSkeleton />;
  if (error && !payload) return <ErrorState body={error} onRetry={() => void loadList()} />;

  const statCards: Array<{ key: CustomerFilter; label: string; value: number }> = [
    { key: 'all', label: t('customers.stats.total'), value: stats.totalCustomers },
    { key: 'new', label: t('customers.stats.new'), value: stats.newCustomers },
    { key: 'ongoing', label: t('customers.stats.ongoing'), value: stats.ongoingCustomers },
    { key: 'completed', label: t('customers.stats.completed'), value: stats.completedCustomers },
  ];

  return (
    <PageTransition>
      <PageHeader
        eyebrow={t('customers.eyebrow')}
        title={t('customers.title')}
        description={
          mode === 'contractor'
            ? t('customers.contractorDescription')
            : t('customers.storeDescription')
        }
      />

      {/* Stats Cards */}
      <div className="mb-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {statCards.map((card) => (
          <button
            key={card.key}
            type="button"
            onClick={() => {
              setFilter(card.key);
              setPage(1);
            }}
            className="text-left"
          >
            <Card
              className={cn(
                'h-full p-4 transition-all',
                filter === card.key && 'ring-2 ring-copper-400'
              )}
            >
              <p className="text-xs font-medium uppercase tracking-[0.12em] text-ink-400">
                {card.label}
              </p>
              <p className="mt-1.5 font-display text-2xl font-semibold tabular-nums text-navy-800">
                {card.value}
              </p>
            </Card>
          </button>
        ))}
      </div>

      {/* Search, Filter, Sort Bar */}
      <Card hover={false} className="mb-6 p-4">
        <div className="grid gap-3 md:grid-cols-12 md:items-end">
          <div className="md:col-span-5">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" />
              <Input
                id="partner-customer-search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={t('customers.searchPlaceholder')}
                className="pl-9"
              />
            </div>
          </div>
          <div className="md:col-span-3">
            <Select
              id="partner-customer-filter"
              value={filter}
              onChange={(e) => {
                setFilter(e.target.value as CustomerFilter);
                setPage(1);
              }}
            >
              <option value="all">{t('customers.filter.all')}</option>
              <option value="new">{t('customers.filter.new')}</option>
              <option value="ongoing">{t('customers.filter.ongoing')}</option>
              <option value="completed">{t('customers.filter.completed')}</option>
              <option value="pending_request">{t('customers.filter.pendingRequest')}</option>
            </Select>
          </div>
          <div className="md:col-span-3">
            <Select
              id="partner-customer-sort"
              value={sort}
              onChange={(e) => {
                setSort(e.target.value as CustomerSort);
                setPage(1);
              }}
            >
              <option value="latest">{t('customers.sort.latest')}</option>
              <option value="oldest">{t('customers.sort.oldest')}</option>
              <option value="name_asc">{t('customers.sort.nameAsc')}</option>
              <option value="requests_desc">{t('customers.sort.requestsDesc')}</option>
            </Select>
          </div>
          <div className="md:col-span-1 flex justify-end">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={!hasActiveFilters}
              onClick={resetFilters}
              title={t('customers.clearFilters')}
              className="w-full md:w-auto"
            >
              <RotateCcw className="h-4 w-4" />
              <span className="ml-1.5 md:hidden">{t('customers.clearFilters')}</span>
            </Button>
          </div>
        </div>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-ink-500">
          <span>
            {t('customers.totalResults', { count: pagination?.total ?? items.length })}
          </span>
          {hasActiveFilters ? (
            <button
              type="button"
              onClick={resetFilters}
              className="font-semibold text-copper-600 hover:underline"
            >
              {t('customers.clearFilters')}
            </button>
          ) : null}
        </div>
      </Card>

      {/* Content */}
      {isCompletelyEmpty ? (
        <EmptyState
          icon={<Users className="h-5 w-5" />}
          title={t('customers.emptyTitle')}
          body={t('customers.emptyBody')}
        />
      ) : items.length === 0 ? (
        <EmptyState
          icon={<Users className="h-5 w-5" />}
          title={t('customers.noMatchTitle')}
          body={t('customers.noMatchBody')}
          actionLabel={t('customers.clearFilters')}
          onAction={resetFilters}
        />
      ) : (
        <div className="overflow-hidden rounded-2xl border border-navy-800/10 bg-white shadow-card">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-navy-800/10 bg-mist-100/70 text-xs uppercase tracking-wide text-ink-500">
                <tr>
                  <th className="px-5 py-3.5">{t('customers.columns.customer')}</th>
                  <th className="px-5 py-3.5">{t('customers.columns.contact')}</th>
                  {mode === 'contractor' ? (
                    <>
                      <th className="px-4 py-3.5 text-center">{t('customers.columns.repairRequests')}</th>
                      <th className="px-4 py-3.5 text-center">{t('customers.columns.ongoingOrders')}</th>
                      <th className="px-4 py-3.5 text-center">{t('customers.columns.completedOrders')}</th>
                    </>
                  ) : (
                    <>
                      <th className="px-4 py-3.5 text-center">{t('customers.columns.materialRequests')}</th>
                      <th className="px-4 py-3.5 text-center">{t('customers.columns.quotations')}</th>
                      <th className="px-4 py-3.5 text-center">{t('customers.columns.confirmedTransactions')}</th>
                    </>
                  )}
                  <th className="px-5 py-3.5">{t('customers.columns.lastInteraction')}</th>
                  <th className="px-5 py-3.5 text-right">{t('customers.columns.actions')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-navy-800/8">
                {items.map((item) => (
                  <tr key={item.id} className="transition-colors hover:bg-mist-50/60">
                    <td className="px-5 py-3.5">
                      <div className="flex items-center gap-3">
                        <Avatar
                          name={item.fullName || 'Customer'}
                          src={item.avatar ? mediaUrl(item.avatar) : undefined}
                          size="sm"
                        />
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <p className="truncate font-semibold text-navy-800">
                              {item.fullName || '—'}
                            </p>
                            {item.isNew ? (
                              <Badge tone="copper">{t('customers.badgeNew')}</Badge>
                            ) : null}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="px-5 py-3.5 text-xs text-ink-600">
                      <div className="space-y-1">
                        <p className="flex items-center gap-1.5 truncate">
                          <Mail className="h-3.5 w-3.5 shrink-0 text-ink-400" />
                          <span className="truncate">{item.email || '—'}</span>
                        </p>
                        <p className="flex items-center gap-1.5">
                          <Phone className="h-3.5 w-3.5 shrink-0 text-ink-400" />
                          <span>{item.phoneNumber || '—'}</span>
                        </p>
                      </div>
                    </td>
                    {mode === 'contractor' ? (
                      <>
                        <td className="px-4 py-3.5 text-center font-semibold tabular-nums text-navy-800">
                          {item.repairRequestsCount ?? 0}
                        </td>
                        <td className="px-4 py-3.5 text-center">
                          <Badge tone={(item.ongoingOrdersCount ?? 0) > 0 ? 'copper' : 'mist'}>
                            {item.ongoingOrdersCount ?? 0}
                          </Badge>
                        </td>
                        <td className="px-4 py-3.5 text-center">
                          <Badge tone={(item.completedOrdersCount ?? 0) > 0 ? 'success' : 'mist'}>
                            {item.completedOrdersCount ?? 0}
                          </Badge>
                        </td>
                      </>
                    ) : (
                      <>
                        <td className="px-4 py-3.5 text-center font-semibold tabular-nums text-navy-800">
                          {item.materialRequestsCount ?? 0}
                        </td>
                        <td className="px-4 py-3.5 text-center">
                          <Badge tone={(item.quotationsCount ?? 0) > 0 ? 'copper' : 'mist'}>
                            {item.quotationsCount ?? 0}
                          </Badge>
                        </td>
                        <td className="px-4 py-3.5 text-center">
                          <Badge tone={(item.confirmedTransactionsCount ?? 0) > 0 ? 'success' : 'mist'}>
                            {item.confirmedTransactionsCount ?? 0}
                          </Badge>
                        </td>
                      </>
                    )}
                    <td className="px-5 py-3.5 text-xs whitespace-nowrap text-ink-500">
                      {formatDate(item.lastInteractionAt, locale)}
                    </td>
                    <td className="px-5 py-3.5 text-right whitespace-nowrap">
                      <Button asChild size="sm" variant="outline">
                        <Link to={`${baseRoute}/${item.id}`} state={back}>
                          <Eye className="mr-1.5 h-3.5 w-3.5" />
                          {t('customers.viewDetails')}
                        </Link>
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {pagination && pagination.total > 0 ? (
        <div className="mt-4">
          <Pagination
            page={pagination.page}
            totalPages={pagination.totalPages}
            total={pagination.total}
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
