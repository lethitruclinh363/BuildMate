import { useState, useEffect } from 'react';
import { useParams, Link } from 'react-router-dom';
import {
  ExternalLink,
  ShieldCheck,
  AlertCircle,
  Clock,
  User,
  FileText,
  CheckCircle2,
  DollarSign,
} from 'lucide-react';
import { BackButton } from '@/components/navigation/BackButton';
import { PageTransition } from '@/components/motion/PageTransition';
import { DashboardSkeleton } from '@/components/dashboard/Skeleton';
import { ErrorState } from '@/components/feedback/ErrorState';
import { useI18n } from '@/locales';
import { complaintApi } from '../services/complaint.api';
import type { Complaint } from '../types/complaint.types';
import { ComplaintTimeline } from '../components/ComplaintTimeline';
import {
  getComplaintTitle,
  getComplaintDescription,
  getComplaintResolutionSummary,
  formatAdminNote,
  formatVnd,
} from '../utils/complaintHelpers';

export function CustomerComplaintDetailPage() {
  const { id = '' } = useParams<{ id: string }>();
  const { t, locale } = useI18n();
  const tag = locale === 'en' ? 'en-US' : 'vi-VN';

  const [complaint, setComplaint] = useState<Complaint | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadData = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await complaintApi.getById(id);
      if (res.data?.data) {
        setComplaint(res.data.data);
      } else {
        setError(t('complaint.loadDetailNotFound'));
      }
    } catch {
      setError(t('complaint.loadDetailError'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (id) {
      void loadData();
    }
  }, [id]);

  if (loading) return <DashboardSkeleton />;
  if (error || !complaint) {
    return (
      <ErrorState
        title={t('complaint.loadDetailError')}
        body={error || t('complaint.loadErrorBody')}
        onRetry={loadData}
      />
    );
  }

  const title = getComplaintTitle(complaint, t);
  const description = getComplaintDescription(complaint, t);
  const resolutionSummary = getComplaintResolutionSummary(complaint, t, locale);
  const cleanAdminNote = formatAdminNote(complaint.adminNote);
  const isContractorSender = complaint.senderType === 'CONTRACTOR';
  const hasDepositInfo = Boolean(complaint.depositAmount || complaint.refundedAmount || complaint.refundStatus);

  const getStatusBadge = () => {
    switch (complaint.status) {
      case 'OPEN':
        return <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold bg-amber-50 text-amber-700 border border-amber-200">{t('complaint.statusOpen')}</span>;
      case 'PROCESSING':
        return <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold bg-sky-50 text-sky-700 border border-sky-200">{t('complaint.statusProcessing')}</span>;
      case 'RESOLVED':
        return <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">{t('complaint.statusResolved')}</span>;
      case 'REJECTED':
        return <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold bg-rose-50 text-rose-700 border border-rose-200">{t('complaint.statusRejected')}</span>;
    }
  };

  return (
    <PageTransition>
      <div className="mx-auto max-w-3xl space-y-6 pb-12">
        <BackButton fallback="/customer/complaints" label={t('complaint.detailBack')} />

        {/* Page Header */}
        <div className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-xs">
          <div className="flex items-center gap-2">
            <span className="font-mono text-xs font-bold text-navy-800">
              {complaint.code || `KN-${complaint.id.slice(-6).toUpperCase()}`}
            </span>
            <span className="text-xs text-slate-400">·</span>
            <span className="text-xs text-slate-500">
              {new Date(complaint.createdAt).toLocaleString(tag)}
            </span>
          </div>
          <h1 className="mt-1 text-2xl font-bold text-navy-900">
            {title}
          </h1>
          <div className="mt-3 flex flex-wrap items-center gap-3">
            {getStatusBadge()}
            <span className="text-xs text-slate-500">
              {isContractorSender ? t('complaint.senderContractorLead') : t('complaint.senderCustomerLead')}
            </span>
          </div>
        </div>

        {/* Section 1: Thông tin chung */}
        <div className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-xs">
          <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-4">
            {t('complaint.secGeneral')}
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <div>
              <span className="text-slate-400 block mb-0.5">{t('complaint.fieldCurrentStatus')}</span>
              <div>{getStatusBadge()}</div>
            </div>
            <div>
              <span className="text-slate-400 block mb-0.5">{t('complaint.fieldSender')}</span>
              <span className="font-semibold text-slate-700 flex items-center gap-1">
                <User className="h-3.5 w-3.5 text-slate-400" />
                {isContractorSender
                  ? t('complaint.senderContractor', { name: complaint.contractorName || t('complaint.partnerFallback') })
                  : t('complaint.senderCustomer')}
              </span>
            </div>
            <div>
              <span className="text-slate-400 block mb-0.5">{t('complaint.fieldCreatedAt')}</span>
              <span className="text-slate-700">
                {new Date(complaint.createdAt).toLocaleString(tag)}
              </span>
            </div>
            <div>
              <span className="text-slate-400 block mb-0.5">{t('complaint.fieldUpdatedAt')}</span>
              <span className="text-slate-700">
                {new Date(complaint.updatedAt || complaint.createdAt).toLocaleString(tag)}
              </span>
            </div>
          </div>
        </div>

        {/* Section 2: Đơn sửa chữa liên quan */}
        {complaint.orderId && (
          <div className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-xs">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-xs font-bold uppercase tracking-wider text-navy-800">
                {t('complaint.secRelatedOrder')}
              </h2>
              <Link
                to={`/customer/orders/${complaint.orderId}`}
                className="inline-flex items-center gap-1 text-xs font-semibold text-navy-800 hover:text-copper-600 transition-colors"
              >
                <span>{t('complaint.viewRelatedOrder')}</span>
                <ExternalLink className="h-3.5 w-3.5" />
              </Link>
            </div>
            <div className="space-y-2 text-xs">
              {complaint.orderCode && (
                <p className="font-mono text-copper-700 font-semibold text-sm">
                  {t('complaint.orderCodeLead', { code: complaint.orderCode })}
                </p>
              )}
              {complaint.orderTitle && (
                <p className="text-slate-800 font-semibold text-base">
                  {complaint.orderTitle}
                </p>
              )}
              {complaint.contractorName && (
                <p className="text-slate-500">
                  {t('complaint.contractorInChargeLead')}<span className="text-slate-800 font-medium">{complaint.contractorName}</span>
                </p>
              )}
            </div>
          </div>
        )}

        {/* Section 3: Nội dung khiếu nại */}
        <div className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-xs">
          <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-3">
            {t('complaint.secContent')}
          </h2>
          <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-line">
            {description}
          </p>

          {complaint.attachments && complaint.attachments.length > 0 && (
            <div className="mt-4 pt-4 border-t border-slate-100">
              <span className="text-xs font-semibold text-slate-500 block mb-2">
                {t('complaint.attachmentsLead', { n: complaint.attachments.length })}
              </span>
              <div className="flex flex-wrap gap-2">
                {complaint.attachments.map((url, i) => (
                  <a
                    key={i}
                    href={url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="group relative flex h-20 w-20 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 overflow-hidden hover:border-navy-800 transition-colors"
                  >
                    <img
                      src={url}
                      alt={`Attachment ${i + 1}`}
                      className="h-full w-full object-cover"
                      onError={(e) => {
                        e.currentTarget.style.display = 'none';
                      }}
                    />
                    <FileText className="h-5 w-5 text-slate-400 group-hover:text-navy-800" />
                  </a>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Section 4: Tiến trình xử lý */}
        <div className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-xs">
          <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-5">
            {t('complaint.secProgress')}
          </h2>
          <div className="py-2">
            <ComplaintTimeline status={complaint.status} />
          </div>
          <div className="mt-6 flex items-center justify-between text-xs text-slate-400 border-t border-slate-100 pt-3">
            <span>{t('complaint.statusReceived', { date: new Date(complaint.createdAt).toLocaleDateString(tag) })}</span>
            {complaint.status !== 'OPEN' && (
              <span>{t('complaint.statusLastUpdate', { date: new Date(complaint.updatedAt || complaint.createdAt).toLocaleDateString(tag) })}</span>
            )}
          </div>
        </div>

        {/* Section 5: Phản hồi từ BuildMate */}
        <div className="rounded-2xl border border-blue-200/80 bg-blue-50/50 p-6 shadow-xs">
          <div className="flex items-center gap-2 mb-2 text-navy-800">
            <ShieldCheck className="h-5 w-5 text-navy-800" />
            <h2 className="text-xs font-bold uppercase tracking-wider">
              {t('complaint.responseTitle')}
            </h2>
          </div>
          <p className="text-sm text-navy-950 font-semibold leading-relaxed">
            {resolutionSummary}
          </p>
          {cleanAdminNote && cleanAdminNote !== resolutionSummary && (
            <div className="mt-3 rounded-xl bg-white/80 p-3.5 border border-blue-100 text-xs text-slate-700 leading-relaxed">
              <span className="font-semibold block text-slate-600 mb-1">{t('complaint.adminNoteDetailAdmin')}</span>
              {cleanAdminNote}
            </div>
          )}
        </div>

        {/* Section 6: Thông tin hoàn cọc (nếu có) */}
        {hasDepositInfo && (
          <div className="rounded-2xl border border-emerald-200/80 bg-emerald-50/40 p-6 shadow-xs">
            <div className="flex items-center gap-2 mb-4 text-emerald-900">
              <DollarSign className="h-5 w-5 text-emerald-700" />
              <h2 className="text-xs font-bold uppercase tracking-wider">
                {t('complaint.depositRefundTitle')}
              </h2>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div>
                <span className="text-slate-500 block mb-0.5">{t('complaint.depositPaidLead')}</span>
                <span className="font-bold text-slate-800 text-sm">
                  {formatVnd(complaint.depositAmount, locale)}
                </span>
              </div>
              <div>
                <span className="text-slate-500 block mb-0.5">{t('complaint.refundAmountLead')}</span>
                <span className="font-bold text-emerald-700 text-sm">
                  {formatVnd(complaint.refundedAmount || (complaint.refundStatus === 'REFUNDED' ? complaint.depositAmount : 0), locale)}
                </span>
              </div>
              <div>
                <span className="text-slate-500 block mb-0.5">{t('complaint.refundStatusLabel')}</span>
                <div>
                  {complaint.refundStatus === 'REFUNDED' ? (
                    <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      {t('complaint.refundStatusRecorded')}
                    </span>
                  ) : complaint.refundStatus === 'REFUND_APPROVED' ? (
                    <span className="inline-flex items-center gap-1 font-semibold text-amber-700">
                      <Clock className="h-3.5 w-3.5" />
                      {t('complaint.refundStatusApproved')}
                    </span>
                  ) : complaint.status === 'REJECTED' ? (
                    <span className="inline-flex items-center gap-1 font-semibold text-rose-700">
                      <AlertCircle className="h-3.5 w-3.5" />
                      {t('complaint.refundStatusRejected')}
                    </span>
                  ) : (
                    <span className="text-slate-600">{t('complaint.refundStatusReviewing')}</span>
                  )}
                </div>
              </div>
              {complaint.refundDate && (
                <div>
                  <span className="text-slate-500 block mb-0.5">{t('complaint.refundDateLead')}</span>
                  <span className="text-slate-700">
                    {new Date(complaint.refundDate).toLocaleString(tag)}
                  </span>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </PageTransition>
  );
}
