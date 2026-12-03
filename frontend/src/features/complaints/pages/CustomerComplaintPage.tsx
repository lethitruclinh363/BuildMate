import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { ShieldAlert } from 'lucide-react';
import { DashboardSkeleton } from '@/components/dashboard/Skeleton';
import { ErrorState } from '@/components/feedback/ErrorState';
import { PageTransition } from '@/components/motion/PageTransition';
import { BackButton } from '@/components/navigation/BackButton';
import { useOrderDetail } from '@/features/orders/hooks/useOrderDetail';
import { getApiErrorMessage } from '@/lib/api';
import { useI18n } from '@/locales';
import { useToastStore } from '@/store/toast.store';
import { ComplaintForm } from '../components/ComplaintForm';
import { complaintApi } from '../services/complaint.api';

export function CustomerComplaintPage() {
  const { id } = useParams();
  const { t, te } = useI18n();
  const { order, loading, error, reload } = useOrderDetail(id);
  const push = useToastStore((s) => s.push);
  const [busy, setBusy] = useState(false);

  if (loading) return <DashboardSkeleton />;
  if (error || !order) return <ErrorState body={error || undefined} onRetry={reload} />;

  const submit = async (payload: { reason: string; description: string }) => {
    if (busy) return;
    setBusy(true);
    try {
      await complaintApi.create({
        orderId: order.id,
        againstUser: order.contractorId || '',
        reason: payload.reason,
        description: payload.description,
      });
      push({ kind: 'success', title: t('complaint.success') });
    } catch (err) {
      push({ kind: 'error', title: te(getApiErrorMessage(err)) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <PageTransition>
      <div className="mx-auto max-w-xl space-y-6">
        <BackButton fallback={`/customer/orders/${order.id}`} />

        <div className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-xs">
          <div className="flex items-center gap-2 text-rose-600 mb-1">
            <ShieldAlert className="h-5 w-5" />
            <span className="text-xs font-semibold uppercase tracking-wider">
              {t('complaint.eyebrow')}
            </span>
          </div>
          <h1 className="text-2xl font-bold text-navy-800">
            {order.title}
          </h1>
          {order.orderCode ? (
            <p className="mt-1 font-mono text-xs text-copper-600">
              {t('orders.orderCodeLabel')} {order.orderCode}
            </p>
          ) : null}
        </div>

        <div className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-xs">
          <ComplaintForm onSubmit={(p) => void submit(p)} busy={busy} />
        </div>
      </div>
    </PageTransition>
  );
}
