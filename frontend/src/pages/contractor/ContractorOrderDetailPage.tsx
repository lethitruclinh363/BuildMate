import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { DashboardSkeleton } from '@/components/dashboard/Skeleton';
import { ConfirmModal } from '@/components/feedback/ConfirmModal';
import { ErrorState } from '@/components/feedback/ErrorState';
import { PageTransition } from '@/components/motion/PageTransition';
import { BackButton } from '@/components/navigation/BackButton';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Modal } from '@/components/ui/Modal';
import { Select } from '@/components/ui/Select';
import { TextArea } from '@/components/ui/TextArea';
import { Input } from '@/components/ui/Input';
import { Badge } from '@/components/ui/Badge';
import { OrderDetailView } from '@/features/orders/components/OrderDetail';
import { ContractorMaterialRequirementSection } from '@/features/orders/components/ContractorMaterialRequirementSection';
import { useOrderDetail } from '@/features/orders/hooks/useOrderDetail';
import { orderApi } from '@/features/orders/services/order.api';
import { allowedProgressStatuses } from '@/features/orders/types/orderStatus';
import type { OrderStatus } from '@/features/orders/types/order.types';
import { ProgressUpdateForm } from '@/features/progress/components/ProgressUpdateForm';
import { getApiErrorMessage } from '@/lib/api';
import { useReturnState } from '@/lib/navigation';
import { vnd } from '@/lib/partner-api';
import { labeled, useI18n } from '@/locales';
import { useToastStore } from '@/store/toast.store';
import { AlertTriangle, CheckCircle2, Clock, HelpCircle } from 'lucide-react';

const READY_TO_START: OrderStatus[] = ['DEPOSIT_PAID'];

export function ContractorOrderDetailPage() {
  const { id } = useParams();
  const { t, te } = useI18n();
  const back = useReturnState();
  const { order, progress, request, quotation, loading, error, reload, noteProgress } = useOrderDetail(id);
  const push = useToastStore((s) => s.push);

  const [startOpen, setStartOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  // Decline state
  const [declineOpen, setDeclineOpen] = useState(false);
  const [declineReasonType, setDeclineReasonType] = useState('overload');
  const [customDeclineReason, setCustomDeclineReason] = useState('');
  const [declineNote, setDeclineNote] = useState('');
  const [declineBusy, setDeclineBusy] = useState(false);

  // Issue / Assistance state
  const [issueOpen, setIssueOpen] = useState(false);
  const [issueReasonType, setIssueReasonType] = useState('force_majeure');
  const [customIssueReason, setCustomIssueReason] = useState('');
  const [issueDescription, setIssueDescription] = useState('');
  const [issueBusy, setIssueBusy] = useState(false);

  if (loading) return <DashboardSkeleton />;
  if (error || !order) return <ErrorState body={error || undefined} onRetry={reload} />;

  const progressChoices = allowedProgressStatuses(order.status);
  const depositAmount =
    (order.finance as any)?.depositAmount || Math.round((order.amount || 0) * 0.15);
  const contractorCompensation =
    (order.finance as any)?.contractorHold || Math.round(depositAmount * 0.05);
  const isRefunded =
    order.payment?.status === 'REFUNDED' || (order.escrow as any)?.status === 'REFUNDED';

  const pendingRequest = (order as any).pendingContractorRequest || order.pendingComplaint;
  const latestRequest = (order as any).latestContractorRequest || order.latestComplaint;

  const isPending = Boolean(
    pendingRequest &&
    (pendingRequest.status === 'OPEN' || pendingRequest.status === 'PROCESSING')
  );

  const isRefundApproved = Boolean(
    (order as any).refundApproved ||
    latestRequest?.decision === 'REFUND_APPROVED' ||
    (latestRequest as any)?.outcome === 'REFUND_APPROVED' ||
    (order.latestComplaint as any)?.decision === 'REFUND_APPROVED' ||
    (latestRequest?.adminNote || '').toUpperCase().includes('REFUND_APPROVED') ||
    ((order.latestComplaint as any)?.adminNote || '').toUpperCase().includes('REFUND_APPROVED')
  );

  const isRejected =
    !isPending &&
    !isRefundApproved &&
    (latestRequest?.status === 'REJECTED' || (latestRequest as any)?.decision === 'REJECTED');

  const handleDeclineSubmit = async () => {
    let finalReason = '';
    if (declineReasonType === 'overload') finalReason = t('orders.contractorRequest.declineReasonOverload');
    else if (declineReasonType === 'schedule') finalReason = t('orders.contractorRequest.declineReasonSchedule');
    else if (declineReasonType === 'distance') finalReason = t('orders.contractorRequest.declineReasonDistance');
    else if (declineReasonType === 'personal') finalReason = t('orders.contractorRequest.declineReasonPersonal');
    else if (declineReasonType === 'technical') finalReason = t('orders.contractorRequest.declineReasonTechnical');
    else finalReason = customDeclineReason.trim() || t('orders.contractorRequest.declineReasonOther');

    if (!finalReason || finalReason.length < 4) {
      push({ kind: 'error', title: t('orders.cancel.reasonRequired') });
      return;
    }

    setDeclineBusy(true);
    try {
      await orderApi.contractorDecline(order.id, {
        reason: finalReason,
        description: declineNote.trim() || undefined,
      });
      push({
        id: `orders.decline.success:${order.id}`,
        kind: 'success',
        title: t('orders.contractorRequest.declineSuccess'),
      });
      setDeclineOpen(false);
      reload();
    } catch (err) {
      push({ kind: 'error', title: te(getApiErrorMessage(err)) });
    } finally {
      setDeclineBusy(false);
    }
  };

  const handleIssueSubmit = async () => {
    let finalReason = '';
    if (issueReasonType === 'force_majeure') finalReason = t('orders.contractorRequest.issueReasonForceMajeure');
    else if (issueReasonType === 'customer_uncooperative') finalReason = t('orders.contractorRequest.issueReasonCustomerUncooperative');
    else if (issueReasonType === 'scope_dispute') finalReason = t('orders.contractorRequest.issueReasonScopeDispute');
    else if (issueReasonType === 'safety_technical') finalReason = t('orders.contractorRequest.issueReasonSafetyTechnical');
    else finalReason = customIssueReason.trim();

    if (!finalReason || finalReason.length < 4) {
      push({ kind: 'error', title: t('orders.contractorRequest.issueReasonLabel') });
      return;
    }

    if (!issueDescription.trim() || issueDescription.trim().length < 10) {
      push({ kind: 'error', title: t('orders.contractorRequest.issueDescLabel') });
      return;
    }

    setIssueBusy(true);
    try {
      await orderApi.contractorIssue(order.id, {
        reason: finalReason,
        description: issueDescription.trim(),
      });
      push({
        id: `orders.issue.success:${order.id}`,
        kind: 'success',
        title: t('orders.contractorRequest.issueSuccess'),
      });
      setIssueOpen(false);
      reload();
    } catch (err) {
      push({ kind: 'error', title: te(getApiErrorMessage(err)) });
    } finally {
      setIssueBusy(false);
    }
  };

  return (
    <PageTransition>
      <BackButton fallback="/contractor/orders" />
      <OrderDetailView
        order={order}
        progress={progress}
        request={request}
        quotation={quotation}
        materialRequirementSection={
          <ContractorMaterialRequirementSection
            order={order}
            requestId={request?.id || order.requestId}
          />
        }
        actions={
          <Card hover={false} className="space-y-3">
            {(request?.roomId || order.roomId) ? (
              <Button asChild variant="outline" className="w-full">
                <Link to={`/contractor/chat/${request?.roomId || order.roomId}?repairOrderId=${order.id}&repairRequestId=${request?.id || order.requestId || ''}`} state={back}>{t('quote.backChat')}</Link>
              </Button>
            ) : null}
            {order.status === 'QUOTATION_ACCEPTED' ? (
              <p className="text-sm text-ink-500">{t('materialOrder.waitDeposit')}</p>
            ) : null}
            {order.status === 'DEPOSIT_PAID' || order.status === 'STARTED' || order.status === 'IN_PROGRESS' ? (
              <p className="text-sm text-ink-500">{t('materialOrder.escrowHeld')}</p>
            ) : null}

            {/* Refunded Banner */}
            {isRefunded ? (
              <div className="rounded-xl border border-emerald-300 bg-emerald-50 p-3.5 text-xs text-emerald-950 space-y-1.5">
                <div className="flex items-center gap-1.5 font-semibold text-emerald-900">
                  <span className="inline-block h-2 w-2 rounded-full bg-emerald-500" />
                  {t('orders.refund.title')}
                </div>
                <p className="text-emerald-900 leading-relaxed">
                  {t('orders.refund.contractorBanner', { amount: vnd(depositAmount) })}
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
              <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-900 space-y-1.5">
                <p className="font-semibold">{t('orders.cancel.contractorCancelledTitle')}</p>
                {order.cancelReason ? (
                  <p className="text-ink-700">
                    <span className="font-medium text-ink-900">{t('orders.cancel.reasonLabel')}:</span>{' '}
                    {String(order.cancelReason)}
                  </p>
                ) : null}
                {order.cancelledAt ? (
                  <p className="text-ink-500 text-[11px]">
                    {new Date(String(order.cancelledAt)).toLocaleString('vi-VN')}
                  </p>
                ) : null}
                <div className="mt-2 rounded-lg bg-white/70 p-2 text-ink-700">
                  <p className="font-medium">
                    {order.escrow && typeof order.escrow === 'object' && (order.escrow as any).forfeited
                      ? t('orders.cancel.contractorCompensation', { amount: vnd(contractorCompensation) })
                      : t('orders.cancel.settlementFrozen')}
                  </p>
                </div>
              </div>
            ) : null}

            {/* Admin Refund Approved Notice (TC05) */}
            {isRefundApproved && !isRefunded && order.status !== 'CANCELLED' ? (
              <div className="rounded-xl border border-emerald-300 bg-emerald-50 p-3.5 text-xs text-emerald-950 space-y-1.5">
                <div className="flex items-center gap-1.5 font-semibold text-emerald-900">
                  <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                  <span>{t('orders.contractorRequest.approvedNoticeTitle')}</span>
                </div>
                <p className="text-emerald-900 leading-relaxed">
                  {t('orders.contractorRequest.approvedNoticeDesc')}
                </p>
                {latestRequest?.adminNote ? (
                  <p className="text-emerald-800 bg-white/70 p-2 rounded-lg border border-emerald-200/50">
                    <span className="font-semibold text-emerald-950">{t('orders.contractorRequest.adminNoteLabel')}</span>{' '}
                    {latestRequest.adminNote}
                  </p>
                ) : null}
              </div>
            ) : null}

            {/* Pending Complaint / Request Notice (TC02, TC03) */}
            {isPending && !isRefundApproved && !isRefunded && order.status !== 'CANCELLED' ? (
              <div className="rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-xs text-amber-950 space-y-2">
                <div className="flex items-center justify-between gap-2 font-semibold text-amber-900">
                  <div className="flex items-center gap-1.5">
                    <Clock className="h-4 w-4 text-amber-600 animate-pulse" />
                    <span>{t('orders.contractorRequest.pendingNoticeTitle')}</span>
                  </div>
                  <Badge tone="warn">{labeled(t, 'complaintStatus', pendingRequest?.status || 'OPEN')}</Badge>
                </div>
                <p className="text-amber-900 leading-relaxed">
                  {t('orders.contractorRequest.pendingNoticeDesc')}
                </p>
                <div className="rounded-lg bg-white/80 p-2.5 text-ink-800 space-y-1 border border-amber-200/60">
                  <p>
                    <span className="font-semibold text-ink-900">{t('orders.contractorRequest.declineReasonLabel')}</span>{' '}
                    {pendingRequest?.reason}
                  </p>
                  {pendingRequest?.description ? (
                    <p className="text-ink-600">
                      <span className="font-medium text-ink-700">{t('orders.contractorRequest.declineNoteLabel')}:</span>{' '}
                      {pendingRequest.description}
                    </p>
                  ) : null}
                  {pendingRequest?.createdAt ? (
                    <p className="text-[11px] text-ink-400 pt-1 border-t border-navy-800/5">
                      {t('orders.contractorRequest.requestDate')}: {new Date(pendingRequest.createdAt).toLocaleString('vi-VN')}
                    </p>
                  ) : null}
                </div>
              </div>
            ) : null}

            {/* Rejected Request Notice (TC04) */}
            {isRejected && !isPending && !isRefundApproved && !isRefunded && order.status !== 'CANCELLED' ? (
              <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-900 space-y-1.5">
                <div className="flex items-center gap-1.5 font-semibold text-rose-800">
                  <AlertTriangle className="h-4 w-4 text-rose-600" />
                  <span>{t('orders.contractorRequest.rejectedNoticeTitle')}</span>
                </div>
                <p className="text-rose-800 leading-relaxed">{t('orders.contractorRequest.rejectedNoticeDesc')}</p>
                {latestRequest?.adminNote ? (
                  <p className="text-ink-700 bg-white/70 p-2 rounded-lg border border-rose-200/50">
                    <span className="font-semibold text-ink-900">{t('orders.contractorRequest.adminNoteLabel')}</span>{' '}
                    {latestRequest.adminNote}
                  </p>
                ) : null}
              </div>
            ) : null}

            {/* Case A: Action Buttons when DEPOSIT_PAID (TC01 & TC04) */}
            {READY_TO_START.includes(order.status) && !isPending && !isRefundApproved ? (
              <div className="space-y-2">
                <Button
                  className="w-full"
                  variant="copper"
                  loading={busy}
                  disabled={busy}
                  onClick={() => setStartOpen(true)}
                >
                  {t('orders.progress.accept')}
                </Button>
                <Button
                  className="w-full border-red-200 text-red-700 hover:bg-red-50 hover:border-red-300"
                  variant="outline"
                  disabled={busy}
                  onClick={() => setDeclineOpen(true)}
                >
                  {t('orders.contractorRequest.declineBtn')}
                </Button>
                <p className="text-[11px] text-ink-400 leading-relaxed pt-1">
                  {t('orders.contractorCannotCancel')}
                </p>
              </div>
            ) : null}

            {/* Progress Update Form for Started / In Progress */}
            {progressChoices.length && !isPending && !isRefundApproved ? (
              <ProgressUpdateForm
                currentStatus={order.status}
                busy={busy}
                onSubmit={async (payload) => {
                  setBusy(true);
                  try {
                    const res = await orderApi.addProgress(order.id, payload);
                    noteProgress(res.data.data);
                    push({ id: `orders.progress.saved:${order.id}:${payload.status}`, kind: 'success', title: t('orders.progress.saved') });
                    reload();
                  } catch (err) {
                    push({ kind: 'error', title: te(getApiErrorMessage(err)) });
                    throw err;
                  } finally {
                    setBusy(false);
                  }
                }}
              />
            ) : null}

            {/* Case B: Report Issue / Request Assistance when STARTED or IN_PROGRESS */}
            {(order.status === 'STARTED' || order.status === 'IN_PROGRESS') && !isPending && !isRefundApproved ? (
              <div className="mt-3 rounded-xl border border-navy-800/10 bg-slate-50 p-3 space-y-2">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-ink-800">
                  <HelpCircle className="h-4 w-4 text-amber-600" />
                  <span>{t('orders.contractorRequest.issueSectionTitle')}</span>
                </div>
                <p className="text-[11px] text-ink-500 leading-relaxed">
                  {t('orders.contractorRequest.issueSectionDesc')}
                </p>
                <Button
                  variant="outline"
                  size="sm"
                  className="w-full text-xs border-amber-400/50 text-amber-800 hover:bg-amber-50"
                  onClick={() => setIssueOpen(true)}
                >
                  {t('orders.contractorRequest.issueBtn')}
                </Button>
              </div>
            ) : null}
          </Card>
        }
      />

      {/* Confirm Start Modal */}
      <ConfirmModal
        open={startOpen}
        title={t('orders.progress.confirmStartTitle')}
        description={t('orders.progress.confirmStartBody')}
        busy={busy}
        onOpenChange={(open) => {
          if (!busy) setStartOpen(open);
        }}
        onConfirm={() => {
          if (busy) return;
          setBusy(true);
          void orderApi
            .addProgress(order.id, { status: 'STARTED', description: t('orders.progress.acceptNote') })
            .then((res) => {
              noteProgress(res.data.data);
              push({ id: `orders.progress.accepted:${order.id}`, kind: 'success', title: t('orders.progress.accepted') });
              setStartOpen(false);
              reload();
            })
            .catch((err) => push({ kind: 'error', title: te(getApiErrorMessage(err)) }))
            .finally(() => setBusy(false));
        }}
      />

      {/* Case A: Modal Yêu cầu hủy đơn thi công */}
      <Modal
        open={declineOpen}
        onOpenChange={(open) => {
          if (!declineBusy) setDeclineOpen(open);
        }}
        title={t('orders.contractorRequest.declineModalTitle')}
        description={t('orders.contractorRequest.declineModalDesc')}
      >
        <div className="space-y-4 pt-2">
          <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3 text-xs text-amber-900 leading-relaxed">
            {t('orders.contractorRequest.declineModalNotice')}
          </div>

          <Select
            label={t('orders.contractorRequest.declineReasonLabel')}
            value={declineReasonType}
            onChange={(e) => setDeclineReasonType(e.target.value)}
          >
            <option value="overload">{t('orders.contractorRequest.declineReasonOverload')}</option>
            <option value="schedule">{t('orders.contractorRequest.declineReasonSchedule')}</option>
            <option value="distance">{t('orders.contractorRequest.declineReasonDistance')}</option>
            <option value="personal">{t('orders.contractorRequest.declineReasonPersonal')}</option>
            <option value="technical">{t('orders.contractorRequest.declineReasonTechnical')}</option>
            <option value="other">{t('orders.contractorRequest.declineReasonOther')}</option>
          </Select>

          {declineReasonType === 'other' ? (
            <Input
              label={t('orders.contractorRequest.declineReasonOther')}
              placeholder={t('orders.cancel.reasonPlaceholder')}
              value={customDeclineReason}
              onChange={(e) => setCustomDeclineReason(e.target.value)}
            />
          ) : null}

          <TextArea
            label={t('orders.contractorRequest.declineNoteLabel')}
            placeholder={t('orders.contractorRequest.declineNotePlaceholder')}
            value={declineNote}
            onChange={(e) => setDeclineNote(e.target.value)}
          />

          <div className="flex gap-3 pt-2">
            <Button
              variant="outline"
              className="flex-1"
              disabled={declineBusy}
              onClick={() => setDeclineOpen(false)}
            >
              {t('orders.contractorRequest.cancelBtn')}
            </Button>
            <Button
              variant="outline"
              className="flex-1 border-red-300 text-red-600 hover:bg-red-50 hover:border-red-400"
              loading={declineBusy}
              disabled={declineBusy || (declineReasonType === 'other' && customDeclineReason.trim().length > 0 && customDeclineReason.trim().length < 4)}
              onClick={handleDeclineSubmit}
            >
              {t('orders.contractorRequest.confirmDecline')}
            </Button>
          </div>
        </div>
      </Modal>

      {/* Case B: Modal Báo sự cố / Yêu cầu Admin hỗ trợ */}
      <Modal
        open={issueOpen}
        onOpenChange={(open) => {
          if (!issueBusy) setIssueOpen(open);
        }}
        size="lg"
        title={t('orders.contractorRequest.issueModalTitle')}
      >
        <div className="space-y-4 pt-1">
          {/* Order Summary */}
          <div className="rounded-xl border border-navy-800/10 bg-slate-50/80 p-3.5 space-y-2">
            <p className="text-xs font-semibold text-ink-700 tracking-wider uppercase">
              {t('orders.contractorRequest.orderSummary')}
            </p>
            <div className="grid grid-cols-2 gap-2 text-xs">
              <div>
                <span className="text-ink-400">{t('orders.contractorRequest.orderCode')}:</span>{' '}
                <span className="font-semibold text-ink-800">{order.orderCode || order.id}</span>
              </div>
              <div>
                <span className="text-ink-400">{t('orders.contractorRequest.customer')}:</span>{' '}
                <span className="font-semibold text-ink-800">{order.customer?.name || t('orders.materialOrder.customer')}</span>
              </div>
              <div>
                <span className="text-ink-400">{t('orders.contractorRequest.quoteTotal')}:</span>{' '}
                <span className="font-semibold text-ink-800">{vnd(order.amount || 0)}</span>
              </div>
              <div>
                <span className="text-ink-400">{t('orders.contractorRequest.depositAmount')}:</span>{' '}
                <span className="font-semibold text-copper-600">{vnd(depositAmount)}</span>
              </div>
              <div className="col-span-2">
                <span className="text-ink-400">{t('orders.contractorRequest.currentStatus')}:</span>{' '}
                <Badge tone="mist">{labeled(t, 'orders.status', order.status)}</Badge>
              </div>
            </div>
          </div>

          <Select
            label={t('orders.contractorRequest.issueReasonLabel')}
            value={issueReasonType}
            onChange={(e) => setIssueReasonType(e.target.value)}
          >
            <option value="force_majeure">{t('orders.contractorRequest.issueReasonForceMajeure')}</option>
            <option value="customer_uncooperative">{t('orders.contractorRequest.issueReasonCustomerUncooperative')}</option>
            <option value="scope_dispute">{t('orders.contractorRequest.issueReasonScopeDispute')}</option>
            <option value="safety_technical">{t('orders.contractorRequest.issueReasonSafetyTechnical')}</option>
            <option value="other">{t('orders.contractorRequest.issueReasonOther')}</option>
          </Select>

          {issueReasonType === 'other' ? (
            <Input
              label={t('orders.contractorRequest.issueReasonLabel')}
              placeholder={t('orders.cancel.reasonPlaceholder')}
              value={customIssueReason}
              onChange={(e) => setCustomIssueReason(e.target.value)}
            />
          ) : null}

          <TextArea
            label={t('orders.contractorRequest.issueDescLabel')}
            placeholder={t('orders.contractorRequest.issueDescPlaceholder')}
            value={issueDescription}
            onChange={(e) => setIssueDescription(e.target.value)}
          />

          <div className="flex gap-3 pt-2">
            <Button
              variant="outline"
              className="flex-1"
              disabled={issueBusy}
              onClick={() => setIssueOpen(false)}
            >
              {t('orders.contractorRequest.cancelBtn')}
            </Button>
            <Button
              variant="copper"
              className="flex-1"
              loading={issueBusy}
              disabled={issueBusy || issueDescription.trim().length < 10 || (issueReasonType === 'other' && customIssueReason.trim().length < 4)}
              onClick={handleIssueSubmit}
            >
              {t('orders.contractorRequest.submitIssue')}
            </Button>
          </div>
        </div>
      </Modal>
    </PageTransition>
  );
}
