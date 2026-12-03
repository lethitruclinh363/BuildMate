import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useParams } from 'react-router-dom';
import { AdminBackButton } from '@/components/AdminBackButton';
import { useAsync } from '@/hooks/useAsync';
import { adminApi } from '@/services/admin.api';
import { Badge } from '@/components/Badge';
import { Button } from '@/components/Button';
import { ErrorState } from '@/components/ErrorState';
import { GlassCard } from '@/components/GlassCard';
import { PageHeader } from '@/components/PageHeader';
import { Spinner } from '@/components/Spinner';
import { TextArea } from '@/components/Input';
import { complaintStatusLabel } from '@/lib/utils';
import { getApiErrorMessage } from '@/services/api';
import { useToastStore } from '@/stores/toast.store';
import type { ComplaintStatus } from '@/types/admin';

const complaintTone = (status: ComplaintStatus): 'warn' | 'info' | 'success' | 'danger' => {
  switch (status) {
    case 'OPEN':
      return 'warn';
    case 'PROCESSING':
      return 'info';
    case 'RESOLVED':
      return 'success';
    case 'REJECTED':
      return 'danger';
    default:
      return 'warn';
  }
};

export function ComplaintDetailPage() {
  const { t } = useTranslation();
  const { id = '' } = useParams();
  const push = useToastStore((s) => s.push);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const { data, loading, error, reload } = useAsync(async () => {
    const items = await adminApi.listComplaints('');
    const row = items.find((item) => item.id === id);
    if (!row) return { row: null, order: null };
    try {
      const order = await adminApi.getOrder(row.orderId);
      return { row, order };
    } catch {
      return { row, order: null };
    }
  }, [id]);

  const row = data?.row;
  const steps = useMemo(() => ['OPEN', 'PROCESSING', 'RESOLVED', 'REJECTED'] as const, []);
  const closed = row?.status === 'RESOLVED' || row?.status === 'REJECTED';
  const isRefundApproved = Boolean(
    (row?.adminNote || '').toUpperCase().includes('REFUND_APPROVED') ||
    (row as any)?.decision === 'REFUND_APPROVED' ||
    (row as any)?.outcome === 'REFUND_APPROVED'
  );

  if (loading) return <Spinner />;
  if (error) return <ErrorState body={error} onRetry={reload} />;
  if (!row) return <ErrorState body={t('pages.notFoundComplaint')} onRetry={reload} />;

  const patch = async (status: ComplaintStatus, customNote?: string, decision?: string) => {
    setBusy(true);
    try {
      const finalNote = (customNote || note).trim() ||
        (status === 'PROCESSING'
          ? (decision === 'REFUND_APPROVED' ? `[REFUND_APPROVED] ${t('adminComplaints.btnApproveCancellation')}` : t('pages.processingNote'))
          : status === 'RESOLVED'
            ? `[REFUND_APPROVED] ${t('adminComplaints.btnApproveCancellation')}`
            : t('adminComplaints.btnRejectCancellation'));

      await adminApi.patchComplaint(row.id, {
        status,
        adminNote: finalNote,
        decision,
      });

      if (decision === 'REFUND_APPROVED') {
        push('success', t('adminComplaints.refundApprovedToast'));
      } else if (status === 'REJECTED') {
        push('info', t('adminComplaints.rejectRefundToast'));
      } else {
        push('success', t('pages.complaintUpdated'));
      }
      await reload();
    } catch (err) {
      push('error', getApiErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <AdminBackButton fallback="/complaints" label={t('pages.backComplaints')} />
      <PageHeader
        eyebrow={t('pages.case')}
        title={row.reason}
        description={data?.order?.orderCode}
        actions={
          <Badge tone={complaintTone(row.status)}>
            {isRefundApproved && row.status === 'PROCESSING' ? t('adminComplaints.refundApprovedWaitingRefund') : complaintStatusLabel(row.status)}
          </Badge>
        }
      />
      <div className="grid gap-6 lg:grid-cols-3">
        <GlassCard className="lg:col-span-2 space-y-4 text-sm text-[#16283C]">
          <p className="leading-6">{row.description}</p>
          <p>{t('pages.orderLabel')}: {data?.order?.title || row.orderId}</p>
          <p>
            {t('pages.parties')}: {row.createdBy} → {row.againstUser}
          </p>
          {row.adminNote ? (
            <div className="rounded-lg bg-slate-50 border border-[#E1E7ED] p-3 text-xs">
              <span className="font-semibold text-[#173B4F]">{t('pages.adminNote')}: </span>
              <span className="text-[#2B6280]">{row.adminNote}</span>
            </div>
          ) : null}

          {/* Refund Approved Notice Banner */}
          {isRefundApproved ? (
            <div className="rounded-xl border border-sky-300 bg-sky-50 p-4 text-xs text-sky-950 space-y-2">
              <div className="flex items-center gap-1.5 font-semibold text-sky-900">
                <span className="inline-block h-2.5 w-2.5 rounded-full bg-sky-500 animate-pulse" />
                {t('adminComplaints.decisionApprovedTitle')}
              </div>
              <p className="leading-relaxed text-sky-900">
                {t('adminComplaints.decisionApprovedDesc')}
              </p>
              <div className="pt-1">
                <Link
                  to="/escrow"
                  className="inline-flex items-center rounded-lg px-3 py-1.5 text-xs font-semibold bg-[#173B4F] text-white hover:bg-[#2B6280] shadow-sm transition-colors"
                >
                  {t('adminComplaints.goToEscrowCta')}
                </Link>
              </div>
            </div>
          ) : null}

          <div className="flex gap-2 pt-2">
            {steps.map((step) => (
              <span key={step} className={`rounded-full px-2 py-1 text-[11px] ${row.status === step ? 'bg-[#2B6280] text-white font-medium shadow-sm' : 'bg-[#F1F5F9] text-[#526477]'}`}>
                {complaintStatusLabel(step)}
              </span>
            ))}
          </div>
        </GlassCard>

        <GlassCard className="space-y-4">
          <p className="text-xs font-semibold uppercase tracking-wider text-[#526477]">{t('adminComplaints.actionSectionTitle')}</p>
          <TextArea label={t('pages.adminNote')} value={note} onChange={setNote} placeholder={t('adminComplaints.notePlaceholder')} />

          {row.status === 'OPEN' && !closed && !isRefundApproved ? (
            <Button
              className="w-full"
              variant="outline"
              loading={busy}
              disabled={busy}
              onClick={() => void patch('PROCESSING')}
            >
              {t('adminComplaints.btnAcceptProcessing')}
            </Button>
          ) : null}

          {!closed ? (
            <>
              {!isRefundApproved ? (
                <Button
                  className="w-full bg-[#173B4F] hover:bg-[#2B6280] text-white"
                  loading={busy}
                  disabled={busy}
                  onClick={() => void patch('PROCESSING', note.trim() || `[REFUND_APPROVED] ${t('adminComplaints.btnApproveCancellation')}`, 'REFUND_APPROVED')}
                >
                  {t('adminComplaints.btnApproveCancellation')}
                </Button>
              ) : (
                <div className="rounded-lg bg-sky-50 border border-sky-200 p-3 text-xs text-sky-900 space-y-1">
                  <p className="font-semibold">{t('adminComplaints.approvedNoticeTitle')}</p>
                  <p className="text-sky-800">
                    {t('adminComplaints.approvedNoticeDesc')}
                  </p>
                </div>
              )}

              <Button
                className="w-full"
                variant="danger"
                loading={busy}
                disabled={busy}
                onClick={() => void patch('REJECTED', note.trim() || t('adminComplaints.btnRejectCancellation'), 'REJECTED')}
              >
                {t('adminComplaints.btnRejectCancellation')}
              </Button>
            </>
          ) : (
            <div className="rounded-lg bg-slate-100 p-3 text-center text-xs text-[#526477]">
              {t('adminComplaints.caseCompletedNotice', { status: complaintStatusLabel(row.status) })}
            </div>
          )}
        </GlassCard>
      </div>
    </div>
  );
}
