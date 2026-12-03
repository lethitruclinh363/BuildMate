import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CreditCard, Info } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAsync } from '@/hooks/useAsync';
import { loadAdminDirectory } from '@/hooks/useDirectory';
import { Badge } from '@/components/Badge';
import { DataTable } from '@/components/DataTable';
import { EmptyState } from '@/components/EmptyState';
import { ErrorState } from '@/components/ErrorState';
import { PageHeader } from '@/components/PageHeader';
import { Spinner } from '@/components/Spinner';
import { StatCard } from '@/components/StatCard';
import { AdminPagination } from '@/components/AdminPagination';
import { formatDate, paymentStatusLabel, vnd } from '@/lib/utils';
import { useReturnState } from '@/lib/navigation';

export function PaymentsPage() {
  const { t } = useTranslation();
  const back = useReturnState();
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(20);
  const { data, loading, error, reload } = useAsync(loadAdminDirectory, [], 'admin-directory');

  if (loading) return <Spinner />;
  if (error || !data) return <ErrorState body={error || undefined} onRetry={reload} />;

  const total = data.payments.length;
  const totalPages = Math.max(1, Math.ceil(total / limit));
  const pagedPayments = data.payments.slice((page - 1) * limit, page * limit);

  return (
    <div>
      <PageHeader
        eyebrow={t('pages.finance')}
        title={t('pages.payments')}
        description={t('pages.paymentsDesc')}
      />

      {/* Read-Only Notice */}
      <div className="mb-6 flex items-start gap-2.5 rounded-xl border border-sky-200 bg-sky-50 p-3.5 text-xs text-sky-900 leading-relaxed shadow-sm">
        <Info className="h-4 w-4 shrink-0 text-sky-600 mt-0.5" />
        <div>
          <p className="font-semibold text-sky-950">{t('adminPayments.ledgerTitle')}</p>
          <p className="mt-0.5">
            {t('adminPayments.ledgerDesc')}{' '}
            <Link to="/escrow" className="font-semibold text-[#173B4F] underline hover:text-[#2B6280]">
              {t('adminPayments.ledgerLink')}
            </Link>.
          </p>
        </div>
      </div>

      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <StatCard label={t('pages.revenue')} value={vnd(data.analytics.finance.commission)} />
        <StatCard label={t('pages.paidCount')} value={data.analytics.finance.paidCount} />
        <StatCard label={t('pages.visibleRows')} value={data.payments.length} />
      </div>

      <DataTable
        columns={[t('pages.amount'), t('pages.type'), t('pages.status'), t('pages.order'), t('pages.paidAt'), t('adminPayments.colStatusNotes')]}
        empty={<EmptyState icon={<CreditCard className="h-5 w-5" />} title={t('pages.noPayments')} />}
        rows={pagedPayments.map((row) => [
          vnd(row.amount),
          row.type,
          <Badge key={`${row.id}-s`} tone={row.status === 'PAID' ? 'success' : row.status === 'REFUNDED' ? 'warn' : 'navy'}>
            {paymentStatusLabel(row.status)}
          </Badge>,
          <Link key={`${row.id}-o`} to={`/orders/${row.orderId}`} state={back} className="font-semibold text-[#2B6280] hover:text-[#173B4F] hover:underline">
            {t('pages.openOrder')}
          </Link>,
          formatDate(row.paidAt),
          row.status === 'REFUNDED' ? (
            <span key={`${row.id}-ref`} className="text-xs text-amber-700 font-medium">
              {t('adminPayments.refundedNote', { date: row.refundedAt ? `(${formatDate(row.refundedAt)})` : '' })}
            </span>
          ) : (
            <span key={`${row.id}-paid`} className="text-xs text-emerald-700 font-medium">
              {t('adminPayments.paymentRecorded')}
            </span>
          ),
        ])}
      />
      {total > 20 || totalPages > 1 ? (
        <AdminPagination
          page={page}
          totalPages={totalPages}
          total={total}
          limit={limit}
          onPageChange={setPage}
          onLimitChange={(newLimit) => {
            setLimit(newLimit);
            setPage(1);
          }}
        />
      ) : null}
    </div>
  );
}
