import { useParams } from 'react-router-dom';
import { AdminBackButton } from '@/components/AdminBackButton';
import { useTranslation } from 'react-i18next';
import { useState } from 'react';
import { Check } from 'lucide-react';
import { useAsync } from '@/hooks/useAsync';
import { adminApi } from '@/services/admin.api';
import { Badge } from '@/components/Badge';
import { Button } from '@/components/Button';
import { ErrorState } from '@/components/ErrorState';
import { GlassCard } from '@/components/GlassCard';
import { PageHeader } from '@/components/PageHeader';
import { Spinner } from '@/components/Spinner';
import { cn, formatDate, orderStatusLabel, paymentStatusLabel, vnd } from '@/lib/utils';
import { getApiErrorMessage } from '@/services/api';
import { useToastStore } from '@/stores/toast.store';
import { EscrowReleaseModal } from '@/finance/EscrowReleaseModal';

export function OrderDetailPage() {
  const { t } = useTranslation();
  const { id = '' } = useParams();
  const push = useToastStore((s) => s.push);
  const [busy, setBusy] = useState(false);
  const [showReleaseModal, setShowReleaseModal] = useState(false);
  const { data, loading, error, reload } = useAsync(async () => {
    const [order, payments] = await Promise.all([adminApi.getOrder(id), adminApi.getOrderPayments(id)]);
    return { order, payments };
  }, [id]);

  if (loading) return <Spinner />;
  if (error || !data) return <ErrorState body={error || undefined} onRetry={reload} />;

  const handleConfirmRelease = async (orderId: string) => {
    setBusy(true);
    try {
      await adminApi.settleEscrow(orderId);
      push('success', t('escrow.releaseSuccessToast', 'Đã ghi nhận giải ngân 5% giá trị đơn hàng cho đội thợ thành công.'));
      setShowReleaseModal(false);
      await reload();
    } catch (err) {
      push('error', getApiErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const { order, payments } = data;
  const isPaidOut = Boolean(
    order.isPaidOut ||
    order.payoutStatus === 'PAID' ||
    order.escrow?.payoutStatus === 'PAID' ||
    payments.summary?.payoutStatus === 'PAID' ||
    payments.summary?.isPaidOut ||
    (order.escrow?.payoutAmount ?? 0) > 0 ||
    (payments.summary?.payoutAmount ?? 0) > 0 ||
    (order.escrow?.releasedAmount ?? 0) > 0 ||
    (payments.summary?.releasedAmount ?? 0) > 0
  );

  const fallbackPayoutBlock = (() => {
    if (isPaidOut) return null;
    if (order.paymentStatus !== 'PAID') return 'DEPOSIT_NOT_PAID';
    if (order.pendingComplaint) return 'ESCROW_FROZEN_BY_COMPLAINT';
    if (order.escrow?.status === 'REFUNDED' || order.escrow?.status === 'CANCELLED_SETTLED' || order.status === 'CANCELLED') {
      return 'ESCROW_CLOSED';
    }
    if (order.escrow?.status === 'REFUND_PENDING') return 'REFUND_IN_FLIGHT';
    if (order.escrow?.status === 'FROZEN') return 'ESCROW_FROZEN';
    if (order.status !== 'CUSTOMER_ACCEPTED') return 'CUSTOMER_ACCEPTANCE_REQUIRED';
    if (!order.escrow?.remainingSettled) return 'REMAINING_SETTLEMENT_REQUIRED';
    return null;
  })();

  const canPayout = !isPaidOut && (order.escrowActions ? order.escrowActions.canPayout : fallbackPayoutBlock === null);
  const payoutBlock = order.escrowActions ? order.escrowActions.payoutBlock : fallbackPayoutBlock;

  return (
    <div>
      <AdminBackButton fallback="/orders" label={t('pages.orders')} />
      <PageHeader
        eyebrow={order.orderCode}
        title={order.title}
        description={order.description}
        actions={<Badge tone={order.status === 'COMPLETED' ? 'success' : 'copper'}>{orderStatusLabel(order.status)}</Badge>}
      />
      <GlassCard className="space-y-2 text-sm text-[#16283C]">
        <p>{t('pages.amount')}: {vnd(order.amount)}</p>
        <p>
          {t('pages.payment')}:{' '}
          {order.isMaterialOrder
            ? `${t('adminOrders.codPayment')} · ${paymentStatusLabel(order.paymentStatus)}`
            : paymentStatusLabel(order.paymentStatus)}
        </p>
        <p>
          {t('pages.customer')}:{' '}
          {order.customerName ? `${order.customerName} (${order.customerId})` : order.customerId}
        </p>
        <p>
          {order.isMaterialOrder ? t('adminOrders.storeLabel') : t('pages.contractor')}:{' '}
          {order.storeName ? `${order.storeName} (${order.storeId || order.contractorId})` : order.contractorId}
        </p>
        {order.deliveryAddress ? <p>{t('adminOrders.deliveryAddressLabel')} {order.deliveryAddress}</p> : null}
        <p>{t('pages.created')}: {formatDate(order.createdAt)}</p>
        {order.completedAt ? <p>{t('pages.completedAt')}: {formatDate(order.completedAt)}</p> : null}
        {payments.summary.escrowStatus ? (
          <p>{t('pages.escrowStatus')}: {t(`escrowStatus.${payments.summary.escrowStatus}`, payments.summary.escrowStatus)}</p>
        ) : null}
        {!order.isMaterialOrder && (
          isPaidOut ? (
            <Button
              className={cn(
                'mt-3',
                isPaidOut && 'bg-emerald-50 text-emerald-700 border border-emerald-200 cursor-not-allowed opacity-90 hover:bg-emerald-50 shadow-none'
              )}
              disabled={busy || isPaidOut}
              aria-disabled={isPaidOut}
              onClick={() => {
                if (isPaidOut) return;
                setShowReleaseModal(true);
              }}
            >
              <Check className="h-4 w-4 text-emerald-600" />
              {t('escrow.alreadyPaidOut', 'Đã giải ngân')}
            </Button>
          ) : canPayout ? (
            <Button
              className="mt-3"
              disabled={busy}
              onClick={() => setShowReleaseModal(true)}
            >
              {t('pages.payout10')}
            </Button>
          ) : (
            <div className="mt-3 flex flex-col items-start gap-1.5">
              <Button
                variant="outline"
                className="cursor-not-allowed opacity-60 shadow-none"
                disabled
                aria-disabled="true"
              >
                {t('pages.payout10')}
              </Button>
              <p className="text-xs font-medium text-amber-700">
                {t(`escrow.payoutBlockReasons.${payoutBlock || 'DEFAULT'}`, {
                  defaultValue: t('escrow.payoutBlockReasons.DEFAULT'),
                })}
              </p>
            </div>
          )
        )}
        {order.statusHistory && order.statusHistory.length > 0 ? (
          <div className="mt-4 border-t border-[#E1E7ED] pt-3">
            <p className="font-semibold text-[#16283C] mb-2">{t('adminOrders.statusHistoryTitle')}</p>
            <ul className="space-y-1 text-xs text-[#526477]">
              {order.statusHistory.map((h, idx) => (
                <li key={idx} className="flex flex-wrap gap-2">
                  <span className="font-semibold text-[#2B6280]">{orderStatusLabel(h.status)}</span>
                  {h.actorRole ? <span className="text-[#526477]">[{h.actorRole}]</span> : null}
                  <span>· {formatDate(h.createdAt || '')}</span>
                  {h.note ? <span className="text-[#526477]">({h.note})</span> : null}
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </GlassCard>
      {!order.isMaterialOrder ? (() => {
        const totalOrder = Number(order.finance?.totalAmount ?? order.amount ?? 0);
        const depositAmount = Number(order.finance?.depositAmount ?? Math.round(totalOrder * 0.15));
        const platformFeeDefault = Math.round(totalOrder * 0.10);
        const connectionFeeStatus = order.connectionFee?.status
          ?? (order.isPaidOut ? 'RECORDED' : order.paymentStatus === 'REFUNDED' ? 'REVERSED' : 'PENDING');
        const connectionFeeAmount = connectionFeeStatus === 'RECORDED'
          ? Number(order.connectionFee?.recordedAmount ?? order.finance?.platformFee ?? platformFeeDefault)
          : Number(order.connectionFee?.amount ?? order.finance?.platformFee ?? platformFeeDefault);
        const contractorHoldAmount = Number(order.finance?.contractorHold ?? (depositAmount - platformFeeDefault));
        const directRemainingAmount = Number(order.finance?.remainingAmount ?? (totalOrder - depositAmount));
        const recordedAt = order.connectionFee?.recordedAt ?? order.escrow?.releasedAt ?? null;
        return (
          <GlassCard className="mt-6">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs uppercase tracking-[0.16em] text-[#526477]">{t('adminOrders.financeBreakdownTitle')}</p>
              <Badge tone={connectionFeeStatus === 'RECORDED' ? 'success' : connectionFeeStatus === 'REVERSED' ? 'danger' : 'warn'}>
                {connectionFeeStatus === 'RECORDED'
                  ? t('escrow.feeStatusRecorded')
                  : connectionFeeStatus === 'REVERSED'
                    ? t('escrow.feeStatusReversed')
                    : t('escrow.feeStatusPending')}
              </Badge>
            </div>
            <dl className="grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-3">
              <div className="rounded-xl border border-[#E1E7ED] bg-[#F8FAFC] p-3">
                <dt className="text-xs text-[#526477]">{t('escrow.colFeeOrderTotal')}</dt>
                <dd className="mt-1 font-semibold text-[#16283C]">{vnd(totalOrder)}</dd>
              </div>
              <div className="rounded-xl border border-[#E1E7ED] bg-[#F8FAFC] p-3">
                <dt className="text-xs text-[#526477]">{t('escrow.colFeeDeposit15')}</dt>
                <dd className="mt-1 font-semibold text-[#16283C]">{vnd(depositAmount)}</dd>
              </div>
              <div className="rounded-xl border border-[#E1E7ED] bg-[#F8FAFC] p-3">
                <dt className="text-xs text-[#526477]">{t('escrow.colFeeConnection10')}</dt>
                <dd className={`mt-1 font-semibold ${connectionFeeStatus === 'RECORDED' ? 'text-emerald-700' : connectionFeeStatus === 'REVERSED' ? 'text-red-600 line-through' : 'text-[#16283C]'}`}>
                  {vnd(connectionFeeAmount)}
                </dd>
              </div>
              <div className="rounded-xl border border-[#E1E7ED] bg-[#F8FAFC] p-3">
                <dt className="text-xs text-[#526477]">{t('escrow.colFeePayout5')}</dt>
                <dd className="mt-1 font-semibold text-[#16283C]">{vnd(contractorHoldAmount)}</dd>
              </div>
              <div className="rounded-xl border border-[#E1E7ED] bg-[#F8FAFC] p-3">
                <dt className="text-xs text-[#526477]">{t('adminOrders.directPayment85')}</dt>
                <dd className="mt-1 font-semibold text-[#16283C]">{vnd(directRemainingAmount)}</dd>
              </div>
              <div className="rounded-xl border border-[#E1E7ED] bg-[#F8FAFC] p-3">
                <dt className="text-xs text-[#526477]">{t('escrow.colFeeRecordedDate')}</dt>
                <dd className="mt-1 font-medium text-[#16283C]">
                  {connectionFeeStatus === 'RECORDED' && recordedAt ? formatDate(recordedAt) : t('escrow.notRecordedYet')}
                </dd>
              </div>
            </dl>
          </GlassCard>
        );
      })() : null}
      <GlassCard className="mt-6">
        <p className="mb-4 text-xs uppercase tracking-[0.16em] text-[#526477]">{t('pages.payments')}</p>
        {order.isMaterialOrder ? (
          <div className="rounded-xl border border-[#E1E7ED] bg-[#F8FAFC] p-4 text-sm text-[#16283C]">
            <p className="font-semibold text-[#16283C]">{t('adminOrders.codDirectTitle')}</p>
            <p className="mt-1 text-xs text-[#526477]">
              {t('adminOrders.codDirectDesc')}
            </p>
            <div className="mt-3 flex items-center justify-between border-t border-[#E1E7ED] pt-2">
              <span>{t('adminOrders.codCollectionStatus')}</span>
              <Badge tone={order.paymentStatus === 'PAID' ? 'success' : 'warn'}>
                {order.paymentStatus === 'PAID' ? t('adminOrders.codCollected') : t('adminOrders.codNotCollected')}
              </Badge>
            </div>
          </div>
        ) : (
          <>
            <p className="mb-4 text-sm text-[#526477]">
              {t('pages.paidOf', { paid: vnd(payments.summary.paidAmount), total: vnd(payments.summary.amount) })}
            </p>
            <div className="mt-4 space-y-3">
              {payments.items.map((item) => (
                <div key={item.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E1E7ED] bg-[#F8FAFC] px-4 py-3">
                  <div>
                    <p className="text-sm font-semibold text-[#16283C]">{item.type} · {vnd(item.amount)}</p>
                    <p className="text-xs text-[#526477]">{paymentStatusLabel(item.status)} · {item.transactionCode || t('pages.noTxn')}</p>
                  </div>
                  <Badge tone={item.status === 'PAID' ? 'success' : item.status === 'REFUNDED' ? 'warn' : 'navy'}>
                    {paymentStatusLabel(item.status)}
                  </Badge>
                </div>
              ))}
            </div>
          </>
        )}
      </GlassCard>

      <EscrowReleaseModal
        open={showReleaseModal}
        target={order ? {
          orderId: order.id,
          orderCode: order.orderCode || order.id,
          contractorName: order.contractorName || order.contractorId,
          quoteTotal: order.amount,
          depositAmount: order.finance?.depositAmount ?? Math.round(order.amount * 0.15),
          holdAmount: order.finance?.contractorHold ?? (Math.round(order.amount * 0.15) - Math.round(order.amount * 0.10)),
        } : null}
        busy={busy}
        onClose={() => setShowReleaseModal(false)}
        onConfirm={handleConfirmRelease}
      />
    </div>
  );
}
