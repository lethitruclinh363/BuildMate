import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { AlertCircle, AlertTriangle, CheckCircle2, MessageSquare, Shield, ShieldCheck, Star } from 'lucide-react';
import { DashboardSkeleton } from '@/components/dashboard/Skeleton';
import { ConfirmModal } from '@/components/feedback/ConfirmModal';
import { Modal } from '@/components/ui/Modal';
import { ErrorState } from '@/components/feedback/ErrorState';
import { PageTransition } from '@/components/motion/PageTransition';
import { BackButton } from '@/components/navigation/BackButton';
import { Button } from '@/components/ui/Button';
import { useReturnState } from '@/lib/navigation';
import { OrderDetailView } from '@/features/orders/components/OrderDetail';
import { CustomerMaterialRequirementSection } from '@/features/orders/components/CustomerMaterialRequirementSection';
import { useOrderDetail } from '@/features/orders/hooks/useOrderDetail';
import { orderApi } from '@/features/orders/services/order.api';
import { canCancelOrder } from '@/features/orders/types/orderStatus';
import { getApiErrorMessage } from '@/lib/api';
import { vnd } from '@/lib/partner-api';
import { useI18n } from '@/locales';
import { useToastStore } from '@/store/toast.store';

export function CustomerOrderDetailPage() {
  const { id } = useParams();
  const { t, te } = useI18n();
  const back = useReturnState();
  const { order, progress, request, quotation, loading, error, reload } = useOrderDetail(id);
  const push = useToastStore((s) => s.push);
  const [confirm, setConfirm] = useState<'complete' | 'cancel' | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [confirmUnderstood, setConfirmUnderstood] = useState(false);
  const [busy, setBusy] = useState(false);

  if (loading) return <DashboardSkeleton />;
  if (error || !order) return <ErrorState body={error || undefined} onRetry={reload} />;

  const depositAmount =
    (order.finance as any)?.depositAmount || Math.round((order.amount || 0) * 0.15);
  const isRefunded =
    order.payment?.status === 'REFUNDED' || (order.escrow as any)?.status === 'REFUNDED';

  const run = async (fn: () => Promise<unknown>, success: string, toastId?: string) => {
    setBusy(true);
    try {
      await fn();
      push({ id: toastId, kind: 'success', title: success });
      reload();
    } catch (err) {
      push({ kind: 'error', title: te(getApiErrorMessage(err)) });
    } finally {
      setBusy(false);
      setConfirm(null);
    }
  };

  const handleCancelSubmit = async () => {
    if (cancelReason.trim().length < 4 || !confirmUnderstood) return;
    await run(() => orderApi.cancel(order.id, cancelReason.trim()), t('orders.cancel.done'));
  };

  return (
    <PageTransition>
      <div className="mb-4">
        <BackButton fallback="/customer/orders" />
      </div>

      <OrderDetailView
        order={order}
        progress={progress}
        request={request}
        quotation={quotation}
        customerView
        materialRequirementSection={
          <CustomerMaterialRequirementSection
            order={order}
            requestId={request?.id || order.requestId}
            contractorName={request?.contractor?.name}
          />
        }
        actions={
          <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs space-y-4">
            <h3 className="text-xs font-bold uppercase tracking-wider text-copper-600">
              {t('orders.orderActions')}
            </h3>

            {(request?.roomId || order.roomId) ? (
              <Button asChild variant="outline" className="w-full justify-center gap-2 border-slate-200 hover:border-navy-800/20 hover:bg-slate-50">
                <Link to={`/customer/chat/${request?.roomId || order.roomId}?repairOrderId=${order.id}&repairRequestId=${request?.id || order.requestId || ''}`} state={back}>
                  <MessageSquare className="h-4 w-4 text-copper-600" />
                  <span>{t('quote.backChat')}</span>
                </Link>
              </Button>
            ) : null}

            {order.status === 'DEPOSIT_PAID' || order.status === 'STARTED' || order.status === 'IN_PROGRESS' || order.status === 'COMPLETED' || order.status === 'CUSTOMER_ACCEPTED' ? (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 text-xs text-emerald-900 flex items-start gap-2.5">
                <ShieldCheck className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
                <p className="leading-relaxed font-medium">
                  {t('pay.escrowHeld')}
                </p>
              </div>
            ) : null}

            {order.status === 'CUSTOMER_ACCEPTED' ? (
              <Button asChild variant="copper" className="w-full justify-center gap-2 shadow-xs">
                <Link to={`/customer/orders/${order.id}/review`} state={back}>
                  <Star className="h-4 w-4" />
                  <span>{t('review.write')}</span>
                </Link>
              </Button>
            ) : null}

            {order.status === 'COMPLETED' ? (
              <Button className="w-full justify-center gap-2 shadow-xs" variant="copper" onClick={() => setConfirm('complete')}>
                <CheckCircle2 className="h-4 w-4" />
                <span>{t('orders.complete.cta')}</span>
              </Button>
            ) : null}

            {order.status !== 'CANCELLED' ? (
              <Button asChild variant="outline" className="w-full justify-center gap-2 border-slate-200 text-slate-700 hover:bg-slate-50">
                <Link to={`/customer/orders/${order.id}/complaint`} state={back}>
                  <AlertCircle className="h-4 w-4 text-amber-500" />
                  <span>{t('complaint.open')}</span>
                </Link>
              </Button>
            ) : null}

            {isRefunded ? (
              <div className="rounded-xl border border-emerald-300 bg-emerald-50 p-3.5 text-xs text-emerald-950 space-y-1.5">
                <div className="flex items-center gap-1.5 font-semibold text-emerald-900">
                  <span className="inline-block h-2 w-2 rounded-full bg-emerald-500" />
                  {t('orders.refund.title')}
                </div>
                <p className="text-emerald-900 leading-relaxed">
                  {t('orders.refund.customerBanner', { amount: vnd(depositAmount) })}
                </p>
                {(order.payment as any)?.metadata?.refundReason || (order.escrow as any)?.refundReason ? (
                  <p className="text-emerald-800">
                    <span className="font-medium">{t('orders.refund.reasonLabel')}</span>{' '}
                    {String((order.payment as any)?.metadata?.refundReason || (order.escrow as any)?.refundReason)}
                  </p>
                ) : null}
                <p className="text-[11px] text-emerald-700 italic border-t border-emerald-200/60 pt-1.5">
                  {t('orders.refund.mockNotice')}
                </p>
              </div>
            ) : order.status === 'CANCELLED' ? (
              <div className="rounded-xl border border-rose-200 bg-rose-50/80 p-3.5 text-xs text-rose-900 space-y-1.5">
                <p className="font-semibold text-rose-950">{t('orders.status.CANCELLED')}</p>
                {order.cancelReason ? (
                  <p className="text-rose-800">
                    <span className="font-medium">{t('orders.cancel.reasonLabel')}:</span>{' '}
                    {String(order.cancelReason)}
                  </p>
                ) : null}
                <p className="text-rose-700">
                  {order.escrow && typeof order.escrow === 'object' && (order.escrow as any).forfeited
                    ? t('orders.cancel.settlementForfeited', { amount: vnd(depositAmount) })
                    : t('orders.cancel.settlementFrozen')}
                </p>
              </div>
            ) : null}

            {canCancelOrder(order.status) ? (
              <Button
                variant="outline"
                className="w-full border-rose-200 text-rose-600 hover:bg-rose-50 hover:border-rose-300"
                onClick={() => {
                  setCancelReason('');
                  setConfirmUnderstood(false);
                  setConfirm('cancel');
                }}
              >
                {t('orders.cancel.cta')}
              </Button>
            ) : null}

            <div className="border-t border-slate-100 pt-3 text-[11px] text-slate-400 text-center flex items-center justify-center gap-1.5">
              <Shield className="h-3 w-3 text-slate-400" />
              {t('orders.secureEscrowNotice')}
            </div>
          </div>
        }
      />

      <ConfirmModal
        open={confirm === 'complete'}
        title={t('orders.complete.title')}
        description={`${t('orders.complete.body')} ${t('orders.complete.remainingAck')}`}
        busy={busy}
        onOpenChange={(open) => !open && setConfirm(null)}
        onConfirm={() => void run(() => orderApi.complete(order.id), t('orders.complete.done'), `orders.complete.done:${order.id}`)}
      />

      <Modal
        open={confirm === 'cancel'}
        onOpenChange={(open) => {
          if (!busy) {
            setConfirm(open ? 'cancel' : null);
            if (!open) {
              setCancelReason('');
              setConfirmUnderstood(false);
            }
          }
        }}
        title={t('orders.cancel.title')}
        description={t('orders.cancel.body')}
        size="lg"
      >
        <div className="space-y-4">
          <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-amber-900">
            <div className="flex items-start gap-3">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
              <div>
                <h4 className="font-semibold text-sm">{t('orders.cancel.warningTitle')}</h4>
                <p className="mt-1 text-xs leading-relaxed">
                  {t('orders.cancel.warningForfeit', { amount: vnd(depositAmount) })}
                </p>
              </div>
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              {t('orders.cancel.reasonLabel')}
            </label>
            <textarea
              className="w-full rounded-xl border border-slate-200 bg-white p-3 text-sm text-slate-800 placeholder:text-slate-400 focus:border-navy-800 focus:outline-hidden"
              rows={3}
              placeholder={t('orders.cancel.reasonPlaceholder')}
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
            />
            <div className="mt-1 flex justify-between text-xs text-slate-400">
              <span>{cancelReason.trim().length > 0 && cancelReason.trim().length < 4 ? t('orders.cancel.reasonRequired') : ''}</span>
              <span>{cancelReason.length}/500</span>
            </div>
          </div>

          <label className="flex items-start gap-2.5 cursor-pointer rounded-xl border border-slate-200 bg-slate-50/80 p-3.5">
            <input
              type="checkbox"
              className="mt-0.5 h-4 w-4 rounded border-slate-300 text-copper-600 focus:ring-copper-500"
              checked={confirmUnderstood}
              onChange={(e) => setConfirmUnderstood(e.target.checked)}
            />
            <span className="text-xs font-medium text-slate-700 select-none">
              {t('orders.cancel.confirmCheckbox', { amount: vnd(depositAmount) })}
            </span>
          </label>

          <div className="rounded-xl bg-slate-50 p-3 text-xs text-slate-500 space-y-1.5 border border-slate-100">
            <p>{t('orders.cancel.complaintSuggestion')}</p>
            <div className="flex flex-wrap gap-3">
              <Link
                to={`/customer/orders/${order.id}/complaint`}
                state={back}
                className="font-medium text-copper-600 hover:underline"
              >
                {t('orders.cancel.openComplaint')} →
              </Link>
              <Link
                to="/policies/refund"
                target="_blank"
                className="text-slate-400 hover:text-slate-600 hover:underline"
              >
                {t('orders.cancel.policyLink')} ↗
              </Link>
            </div>
          </div>

          <div className="flex items-center justify-end gap-3 pt-2">
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => {
                setConfirm(null);
                setCancelReason('');
                setConfirmUnderstood(false);
              }}
            >
              {t('orders.cancel.backButton')}
            </Button>
            <Button
              type="button"
              className="bg-red-600 text-white hover:bg-red-700 focus-visible:ring-red-400"
              loading={busy}
              disabled={busy || cancelReason.trim().length < 4 || !confirmUnderstood}
              onClick={handleCancelSubmit}
            >
              {t('orders.cancel.confirmButton')}
            </Button>
          </div>
        </div>
      </Modal>
    </PageTransition>
  );
}
