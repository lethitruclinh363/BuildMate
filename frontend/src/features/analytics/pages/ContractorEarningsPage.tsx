import { useMemo, useState } from 'react';
import { Wallet } from 'lucide-react';
import { Link } from 'react-router-dom';
import { PageHeader } from '@/components/dashboard/PageHeader';
import { DashboardSkeleton } from '@/components/dashboard/Skeleton';
import { EmptyState } from '@/components/dashboard/EmptyState';
import { ErrorState } from '@/components/feedback/ErrorState';
import { PageTransition } from '@/components/motion/PageTransition';
import { Badge } from '@/components/ui/Badge';
import { Card } from '@/components/ui/Card';
import { Pagination } from '@/components/ui/Pagination';
import { MixBars, StatCard } from '@/features/analytics/components/MixBars';
import { useEarnings } from '@/features/analytics/hooks/useEarnings';
import { useOrders } from '@/features/orders/hooks/useOrders';
import { vnd } from '@/lib/partner-api';
import { useI18n } from '@/locales';

export function ContractorEarningsPage() {
  const { t, locale } = useI18n();
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(20);
  const { data, loading, error, reload } = useEarnings({ page, limit });
  const { items: orders, loading: ordersLoading } = useOrders('contractor');
  const [filter, setFilter] = useState<'ALL' | 'COMPLETED' | 'CANCELLED' | 'REVERSED'>('ALL');
  const tag = locale === 'en' ? 'en-US' : 'vi-VN';

  const allRows = data?.allTransactions || data?.transactions || [];

  const monthly = useMemo(() => {
    if (Array.isArray(data?.monthlyBreakdown) && data.monthlyBreakdown.length > 0) {
      return data.monthlyBreakdown;
    }
    const map = new Map<string, number>();
    allRows.forEach((row) => {
      if (row.status !== 'POSTED') return;
      const key = row.createdAt.slice(0, 7);
      map.set(key, (map.get(key) || 0) + row.contractorAmount);
    });
    return [...map.entries()].map(([label, value]) => ({ label, value }));
  }, [allRows, data?.monthlyBreakdown]);

  const completed = data?.completedJobsCount ?? orders.filter((row) => row.status === 'CUSTOMER_ACCEPTED').length;

  const filteredRows = allRows.filter((r) => {
    if (filter === 'COMPLETED') return r.source === 'COMPLETED' && r.status === 'POSTED';
    if (filter === 'CANCELLED') return r.source === 'CANCELLED' && r.status === 'POSTED';
    if (filter === 'REVERSED') return r.status === 'REVERSED';
    return true;
  });

  if ((loading || ordersLoading) && !data) return <DashboardSkeleton />;
  if (error) return <ErrorState body={error} onRetry={reload} />;

  return (
    <PageTransition>
      <PageHeader eyebrow={t('earn.eyebrow')} title={t('earn.title')} description={t('earn.desc')} />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <StatCard label={t('earn.net')} value={vnd(data?.netEarning || 0)} />
        <StatCard label={t('earn.paidOut')} value={vnd(data?.paidOutEarning || 0)} />
        <StatCard label={t('earn.unpaid')} value={vnd(data?.unpaidEarning ?? 0)} />
        <StatCard label={t('earn.fromCompleted')} value={vnd(data?.earningCompleted || 0)} />
        <StatCard label={t('earn.fromCompensation')} value={vnd(data?.earningCompensation || 0)} />
      </div>

      <div className="mt-4 rounded-xl border border-sky-200 bg-sky-50 p-4 text-xs text-sky-950 leading-relaxed shadow-sm">
        <p className="font-semibold text-sky-900">{t('earn.policyTitle')}</p>
        <div className="mt-1 space-y-1">
          <p>• {t('earn.shareDesc')}</p>
          <p>• {t('earn.direct85Notice')}</p>
          <p>• {t('earn.compensationDesc')}</p>
        </div>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card hover={false}>
          <p className="mb-4 text-xs uppercase tracking-[0.18em] text-copper-500">{t('earn.chartEarn')}</p>
          {monthly.length ? <MixBars items={monthly.map((row) => ({ ...row, tone: 'copper' }))} /> : <p className="text-sm text-ink-400">—</p>}
        </Card>
        <Card hover={false}>
          <p className="mb-4 text-xs uppercase tracking-[0.18em] text-copper-500">{t('earn.chartJobs')}</p>
          <p className="text-2xl font-semibold text-navy-800">{completed}</p>
        </Card>
      </div>

      <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2 text-xs">
          <button
            type="button"
            className={`rounded-lg px-3 py-1.5 font-medium transition-colors ${filter === 'ALL' ? 'bg-navy-800 text-white shadow-sm' : 'bg-white text-ink-600 border border-navy-800/10 hover:bg-slate-50'}`}
            onClick={() => { setFilter('ALL'); setPage(1); }}
          >
            {t('earn.filterAll')} ({allRows.length})
          </button>
          <button
            type="button"
            className={`rounded-lg px-3 py-1.5 font-medium transition-colors ${filter === 'COMPLETED' ? 'bg-navy-800 text-white shadow-sm' : 'bg-white text-ink-600 border border-navy-800/10 hover:bg-slate-50'}`}
            onClick={() => { setFilter('COMPLETED'); setPage(1); }}
          >
            {t('earn.filterCompleted')} ({allRows.filter((r) => r.source === 'COMPLETED' && r.status === 'POSTED').length})
          </button>
          <button
            type="button"
            className={`rounded-lg px-3 py-1.5 font-medium transition-colors ${filter === 'CANCELLED' ? 'bg-navy-800 text-white shadow-sm' : 'bg-white text-ink-600 border border-navy-800/10 hover:bg-slate-50'}`}
            onClick={() => { setFilter('CANCELLED'); setPage(1); }}
          >
            {t('earn.filterCancelled')} ({allRows.filter((r) => r.source === 'CANCELLED' && r.status === 'POSTED').length})
          </button>
          <button
            type="button"
            className={`rounded-lg px-3 py-1.5 font-medium transition-colors ${filter === 'REVERSED' ? 'bg-navy-800 text-white shadow-sm' : 'bg-white text-ink-600 border border-navy-800/10 hover:bg-slate-50'}`}
            onClick={() => { setFilter('REVERSED'); setPage(1); }}
          >
            {t('earn.filterReversed')} ({allRows.filter((r) => r.status === 'REVERSED').length})
          </button>
        </div>
      </div>

      {filteredRows.length === 0 ? (
        <div className="mt-6">
          <EmptyState icon={<Wallet className="h-5 w-5" />} title={t('earn.empty')} body={t('earn.emptyBody')} />
        </div>
      ) : (
        <div className="mt-4 overflow-x-auto rounded-[22px] border border-navy-800/8 bg-white shadow-sm">
          <table className="min-w-[720px] w-full text-left text-sm">
            <thead className="bg-paper-100 text-xs uppercase tracking-wide text-ink-400">
              <tr>
                <th className="px-4 py-3">{t('earn.order')}</th>
                <th className="px-4 py-3">{t('earn.date')}</th>
                <th className="px-4 py-3">{t('earn.sourceCol')}</th>
                <th className="px-4 py-3">{t('earn.grossCol')}</th>
                <th className="px-4 py-3">{t('earn.feeCol')}</th>
                <th className="px-4 py-3">{t('earn.netCol')}</th>
                <th className="px-4 py-3">{t('earn.status')}</th>
                <th className="px-4 py-3">{t('earn.payoutCol')}</th>
              </tr>
            </thead>
            <tbody>
              {filteredRows.map((row) => {
                const order = orders.find((item) => String(item.id) === String(row.orderId));
                const isReversed = row.status === 'REVERSED';
                return (
                  <tr key={row.id} className="border-t border-navy-800/8 hover:bg-slate-50/50 transition-colors">
                    <td className="px-4 py-3 font-mono text-xs">
                      <Link
                        to={`/contractor/orders/${row.orderId}`}
                        className="font-semibold text-copper-600 hover:text-copper-700 hover:underline"
                      >
                        {row.orderCode || order?.orderCode || String(row.orderId).slice(-6)}
                      </Link>
                    </td>
                    <td className="px-4 py-3 text-ink-500 text-xs">{new Date(row.createdAt).toLocaleDateString(tag)}</td>
                    <td className="px-4 py-3">
                      <Badge tone={row.source === 'CANCELLED' ? 'warn' : 'success'}>
                        {row.source === 'CANCELLED' ? t('earn.sourceCancelled') : t('earn.sourceCompleted')}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 text-ink-700">{vnd(row.quoteTotal || row.platformAmount + row.contractorAmount)}</td>
                    <td className="px-4 py-3 text-ink-500">{vnd(row.platformAmount)}</td>
                    <td className={`px-4 py-3 font-semibold ${isReversed ? 'line-through text-ink-400' : 'text-navy-800'}`}>
                      <div>{vnd(row.contractorAmount)}</div>
                      {!isReversed && row.payoutAdjustment && row.expectedContractorAmount !== undefined ? (
                        <div className="mt-0.5 text-[11px] font-normal text-amber-700">
                          {t('earn.expectedDiffHint', {
                            expected: vnd(row.expectedContractorAmount),
                            diff: `${row.payoutAdjustment > 0 ? '+' : ''}${vnd(row.payoutAdjustment)}`,
                          })}
                        </div>
                      ) : null}
                    </td>
                    <td className="px-4 py-3">
                      <Badge tone={isReversed ? 'danger' : 'success'}>
                        {isReversed ? t('earn.statusReversed') : t('earn.statusPosted')}
                      </Badge>
                    </td>
                    <td className="px-4 py-3">
                      <Badge tone={row.payoutStatus === 'PAID' ? 'success' : 'mist'}>
                        {row.payoutStatus === 'PAID' ? t('earn.paidOut') : t('earn.unpaid')}
                      </Badge>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {data?.pagination && (data.pagination.totalPages > 1 || (data.pagination.total || 0) > 20) ? (
        <Pagination
          page={page}
          totalPages={data.pagination.totalPages}
          total={data.pagination.total}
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
