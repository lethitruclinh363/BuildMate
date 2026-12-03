import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useAsync } from '@/hooks/useAsync';
import { adminApi } from '@/services/admin.api';
import { Badge } from '@/components/Badge';
import { DataTable } from '@/components/DataTable';
import { EmptyState } from '@/components/EmptyState';
import { ErrorState } from '@/components/ErrorState';
import { PageHeader } from '@/components/PageHeader';
import { Spinner } from '@/components/Spinner';
import { AdminPagination } from '@/components/AdminPagination';
import { auditActionLabel, formatDate, shortenId } from '@/lib/utils';
import { ScrollText } from 'lucide-react';

function getActionTone(action: string): 'success' | 'danger' | 'info' | 'warn' | 'copper' | 'purple' | 'navy' {
  const act = action.toUpperCase();
  if (act.includes('APPROVE') || act.includes('ACCEPTED') || act.includes('COMPLETED') || act.includes('RESOLVED')) {
    return 'success';
  }
  if (
    act.includes('REJECT') ||
    act.includes('REFUND') ||
    act.includes('CANCEL') ||
    act.includes('REPORTED') ||
    act.includes('COMPLAINT') ||
    act.includes('FAIL') ||
    act.includes('DELETE')
  ) {
    return 'danger';
  }
  if (act.includes('COMMISSION')) {
    return 'purple';
  }
  if (act.includes('PAID')) {
    return 'success';
  }
  if (act.includes('PAYMENT')) {
    return 'warn';
  }
  if (act.includes('REVIEW')) {
    return 'warn';
  }
  if (act.includes('PROGRESS') || act.includes('SENT') || act.includes('UPDATE')) {
    return 'info';
  }
  if (act.includes('ORDER') || act.includes('CREATED') || act.includes('POLICY') || act.includes('REQUEST')) {
    return 'copper';
  }
  return 'navy';
}

export function AuditPage() {
  const { t } = useTranslation();
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(20);
  const { data, loading, error, reload } = useAsync(
    () => adminApi.auditLogs({ page, limit }),
    [page, limit],
    `admin-audit-logs-${page}-${limit}`
  );

  if (loading && !data) return <Spinner />;
  if (error || !data) return <ErrorState body={error || undefined} onRetry={reload} />;

  return (
    <div>
      <PageHeader eyebrow={t('pages.compliance')} title={t('pages.audit')} description={t('pages.auditDesc')} />
      <DataTable
        columns={[t('pages.action'), t('pages.entity'), t('pages.actor'), t('pages.when')]}
        empty={<EmptyState icon={<ScrollText className="h-5 w-5" />} title={t('pages.noAudit')} />}
        rows={data.map((row) => [
          <Badge key={`${row.id}-a`} tone={getActionTone(row.action)}>
            {auditActionLabel(row.action)}
          </Badge>,
          `${row.entityType} · ${shortenId(row.entityId)}`,
          row.actor?.name || row.actorRole || t('pages.system'),
          formatDate(row.createdAt),
        ])}
      />
      {(data as any)?.pagination && ((data as any).pagination.totalPages > 1 || ((data as any).pagination.total || 0) > 20) ? (
        <AdminPagination
          page={page}
          totalPages={(data as any).pagination.totalPages}
          total={(data as any).pagination.total}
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
