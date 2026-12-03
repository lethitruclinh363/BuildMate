import { Link } from 'react-router-dom';
import { X, ExternalLink, ShieldCheck, AlertCircle, Clock, User, FileText, CheckCircle2, DollarSign } from 'lucide-react';
import { useI18n } from '@/locales';
import type { Complaint } from '../types/complaint.types';
import { ComplaintTimeline } from './ComplaintTimeline';
import {
  getComplaintTitle,
  getComplaintDescription,
  getComplaintResolutionSummary,
  formatAdminNote,
  formatVnd,
} from '../utils/complaintHelpers';

interface ComplaintDetailModalProps {
  complaint: Complaint | null;
  onClose: () => void;
  tag?: string;
}

export function ComplaintDetailModal({ complaint, onClose, tag }: ComplaintDetailModalProps) {
  const { t, locale } = useI18n();
  const dateTag = tag || (locale === 'en' ? 'en-US' : 'vi-VN');

  if (!complaint) return null;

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
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in duration-150">
      <div
        className="relative w-full max-w-2xl max-h-[90vh] flex flex-col rounded-2xl bg-white shadow-xl border border-slate-200/90 overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4 bg-slate-50/50">
          <div>
            <div className="flex items-center gap-2">
              <span className="font-mono text-xs font-bold text-navy-800">
                {complaint.code || `KN-${complaint.id.slice(-6).toUpperCase()}`}
              </span>
              <span className="text-xs text-slate-400">·</span>
              <span className="text-xs text-slate-500">
                {new Date(complaint.createdAt).toLocaleString(dateTag)}
              </span>
            </div>
            <h2 className="mt-1 text-lg font-bold text-navy-900 leading-snug">
              {title}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-600 transition-colors"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Modal Body - Scrollable */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {/* Section 1: Thông tin chung */}
          <div className="rounded-xl border border-slate-100 bg-slate-50/60 p-4">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-3">
              {t('complaint.secGeneral')}
            </h3>
            <div className="grid grid-cols-2 gap-3 text-xs">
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
                  {new Date(complaint.createdAt).toLocaleString(dateTag)}
                </span>
              </div>
              <div>
                <span className="text-slate-400 block mb-0.5">{t('complaint.fieldUpdatedAt')}</span>
                <span className="text-slate-700">
                  {new Date(complaint.updatedAt || complaint.createdAt).toLocaleString(dateTag)}
                </span>
              </div>
            </div>
          </div>

          {/* Section 2: Đơn sửa chữa liên quan */}
          {complaint.orderId && (
            <div className="rounded-xl border border-slate-200/90 p-4">
              <div className="flex items-center justify-between mb-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-navy-800">
                  {t('complaint.secRelatedOrder')}
                </h3>
                <Link
                  to={`/customer/orders/${complaint.orderId}`}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-navy-800 hover:text-copper-600 transition-colors"
                >
                  <span>{t('complaint.viewRelatedOrder')}</span>
                  <ExternalLink className="h-3 w-3" />
                </Link>
              </div>
              <div className="space-y-1.5 text-xs">
                {complaint.orderCode && (
                  <p className="font-mono text-copper-700 font-semibold">
                    {t('complaint.orderCodeLead', { code: complaint.orderCode })}
                  </p>
                )}
                {complaint.orderTitle && (
                  <p className="text-slate-800 font-medium text-sm">
                    {complaint.orderTitle}
                  </p>
                )}
                {complaint.contractorName && (
                  <p className="text-slate-500">
                    {t('complaint.contractorInChargeLead')}<span className="text-slate-700 font-medium">{complaint.contractorName}</span>
                  </p>
                )}
              </div>
            </div>
          )}

          {/* Section 3: Nội dung khiếu nại */}
          <div className="rounded-xl border border-slate-200/90 p-4">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">
              {t('complaint.secContent')}
            </h3>
            <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-line">
              {description}
            </p>

            {complaint.attachments && complaint.attachments.length > 0 && (
              <div className="mt-3 pt-3 border-t border-slate-100">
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
                      className="group relative flex h-16 w-16 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 overflow-hidden hover:border-navy-800 transition-colors"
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

          {/* Section 4: Tiến trình xử lý (Horizontal Stepper) */}
          <div className="rounded-xl border border-slate-200/90 p-5 bg-white">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-4">
              {t('complaint.secProgress')}
            </h3>
            <div className="py-2">
              <ComplaintTimeline status={complaint.status} />
            </div>
            <div className="mt-4 flex items-center justify-between text-[11px] text-slate-400 border-t border-slate-100 pt-3">
              <span>{t('complaint.statusReceived', { date: new Date(complaint.createdAt).toLocaleDateString(dateTag) })}</span>
              {complaint.status !== 'OPEN' && (
                <span>{t('complaint.statusLastUpdate', { date: new Date(complaint.updatedAt || complaint.createdAt).toLocaleDateString(dateTag) })}</span>
              )}
            </div>
          </div>

          {/* Section 5: Phản hồi từ BuildMate */}
          <div className="rounded-xl border border-blue-200/80 bg-blue-50/50 p-4">
            <div className="flex items-center gap-2 mb-2 text-navy-800">
              <ShieldCheck className="h-4 w-4 text-navy-800" />
              <h3 className="text-xs font-bold uppercase tracking-wider">
                {t('complaint.responseTitle')}
              </h3>
            </div>
            <p className="text-sm text-navy-950 font-medium leading-relaxed">
              {resolutionSummary}
            </p>
            {cleanAdminNote && cleanAdminNote !== resolutionSummary && (
              <div className="mt-2.5 rounded-lg bg-white/80 p-2.5 border border-blue-100 text-xs text-slate-700 leading-relaxed">
                <span className="font-semibold block text-slate-600 mb-0.5">{t('complaint.adminNoteDetail')}</span>
                {cleanAdminNote}
              </div>
            )}
          </div>

          {/* Section 6: Thông tin hoàn cọc (nếu có) */}
          {hasDepositInfo && (
            <div className="rounded-xl border border-emerald-200/80 bg-emerald-50/40 p-4">
              <div className="flex items-center gap-2 mb-3 text-emerald-900">
                <DollarSign className="h-4 w-4 text-emerald-700" />
                <h3 className="text-xs font-bold uppercase tracking-wider">
                  {t('complaint.depositRefundTitle')}
                </h3>
              </div>
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div>
                  <span className="text-slate-500 block mb-0.5">{t('complaint.depositPaidLead')}</span>
                  <span className="font-bold text-slate-800">
                    {formatVnd(complaint.depositAmount, locale)}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block mb-0.5">{t('complaint.refundAmountLead')}</span>
                  <span className="font-bold text-emerald-700">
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
                      {new Date(complaint.refundDate).toLocaleString(dateTag)}
                    </span>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Modal Footer */}
        <div className="flex items-center justify-end border-t border-slate-100 px-6 py-3.5 bg-slate-50/50">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-200/80 transition-colors"
          >
            {t('common.close')}
          </button>
        </div>
      </div>
    </div>
  );
}
