import { useTranslation } from 'react-i18next';
import { X, Star, User, Store, Wrench, Package, Calendar, CornerDownRight, ExternalLink } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Badge } from '@/components/Badge';
import { Button } from '@/components/Button';
import { formatDate } from '@/lib/utils';
import type { AdminReviewItem } from '@/types/admin';

interface ReviewDetailModalProps {
  open: boolean;
  review: AdminReviewItem | null;
  onClose: () => void;
}

export function ReviewDetailModal({ open, review, onClose }: ReviewDetailModalProps) {
  const { t } = useTranslation();

  if (!open || !review) return null;

  const isContractor = review.targetType === 'CONTRACTOR';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm animate-in fade-in duration-200"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden rounded-2xl bg-white shadow-2xl border border-slate-200 animate-in zoom-in-95 duration-200"
        role="dialog"
        aria-modal="true"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4 bg-slate-50/50">
          <div>
            <div className="flex items-center gap-2">
              <h3 className="font-display text-lg font-bold text-[#173B4F]">
                {t('adminReviews.detailTitle')}
              </h3>
              <Badge tone="info">
                {isContractor ? t('adminReviews.contractorType') : t('adminReviews.storeType')}
              </Badge>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              {t('adminReviews.detailSubtitle')}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600 transition-colors"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Content Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {/* Top Score & Date banner */}
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl bg-amber-50/60 border border-amber-200/80 p-4">
            <div className="flex items-center gap-3">
              <div className="flex items-center gap-1">
                {[1, 2, 3, 4, 5].map((star) => (
                  <Star
                    key={star}
                    className={`h-6 w-6 ${
                      star <= review.rating
                        ? 'fill-amber-400 text-amber-400'
                        : 'text-slate-200 fill-slate-100'
                    }`}
                  />
                ))}
              </div>
              <span className="text-xl font-extrabold text-amber-800">
                {review.rating}.0 <span className="text-xs font-medium text-amber-600">/ 5.0</span>
              </span>
            </div>

            <div className="flex items-center gap-1.5 text-xs text-slate-500">
              <Calendar className="h-4 w-4 text-slate-400" />
              <span>{formatDate(review.createdAt)}</span>
            </div>
          </div>

          {/* Customer & Partner cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {/* Customer Box */}
            <div className="rounded-xl border border-slate-200/90 bg-white p-4 space-y-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-500 uppercase tracking-wider">
                <User className="h-4 w-4 text-copper-600" />
                <span>{t('adminReviews.customerInfo')}</span>
              </div>
              <div className="pt-1">
                <p className="font-bold text-navy-800 text-sm">
                  {review.customer.name}
                </p>
                {review.customer.email ? (
                  <p className="text-xs text-slate-500 truncate">{review.customer.email}</p>
                ) : null}
                {review.customer.phone ? (
                  <p className="text-xs text-slate-500 mt-0.5">{review.customer.phone}</p>
                ) : null}
              </div>
            </div>

            {/* Partner Box */}
            <div className="rounded-xl border border-slate-200/90 bg-white p-4 space-y-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-500 uppercase tracking-wider">
                {isContractor ? (
                  <Wrench className="h-4 w-4 text-blue-600" />
                ) : (
                  <Store className="h-4 w-4 text-emerald-600" />
                )}
                <span>{t('adminReviews.partnerInfo')}</span>
              </div>
              <div className="pt-1">
                <p className="font-bold text-navy-800 text-sm">
                  {review.partner.name}
                </p>
                {review.partner.email ? (
                  <p className="text-xs text-slate-500 truncate">{review.partner.email}</p>
                ) : null}
                {review.partner.phone ? (
                  <p className="text-xs text-slate-500 mt-0.5">{review.partner.phone}</p>
                ) : null}
              </div>
            </div>
          </div>

          {/* Associated Order */}
          {review.order ? (
            <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3.5 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="rounded-lg bg-white p-2 border border-slate-200 text-[#173B4F]">
                  <Package className="h-4 w-4" />
                </div>
                <div>
                  <p className="text-xs text-slate-500">{t('adminReviews.orderInfo')}</p>
                  <p className="font-semibold text-sm text-[#173B4F]">
                    {review.order.orderCode}
                  </p>
                </div>
              </div>
              <Link
                to={`/orders/${review.order.id}`}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#2B6280] hover:text-[#173B4F] hover:underline"
              >
                <span>{t('pages.view')}</span>
                <ExternalLink className="h-3.5 w-3.5" />
              </Link>
            </div>
          ) : null}

          {/* Review Content */}
          <div className="space-y-2">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600">
              {t('adminReviews.commentLabel')}
            </h4>
            <div className="rounded-xl border border-slate-200 bg-slate-50/50 p-4">
              {review.comment ? (
                <p className="text-sm text-slate-800 leading-relaxed whitespace-pre-line">
                  {review.comment}
                </p>
              ) : (
                <p className="text-sm text-slate-400 italic">
                  {t('adminReviews.noWrittenComment')}
                </p>
              )}
            </div>
          </div>

          {/* Media Attachments */}
          {review.media && review.media.length > 0 ? (
            <div className="space-y-2">
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600">
                {t('adminReviews.attachedMedia', { n: review.media.length })}
              </h4>
              <div className="grid grid-cols-3 gap-3">
                {review.media.map((img) => (
                  <a
                    key={img.id}
                    href={img.url}
                    target="_blank"
                    rel="noreferrer"
                    className="block group aspect-square rounded-lg overflow-hidden border border-slate-200 bg-slate-100 relative"
                  >
                    <img
                      src={img.url}
                      alt="Review attachment"
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                    />
                    <div className="absolute inset-0 bg-black/20 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity">
                      <ExternalLink className="h-4 w-4 text-white" />
                    </div>
                  </a>
                ))}
              </div>
            </div>
          ) : null}

          {/* Partner Reply */}
          {review.contractorReply ? (
            <div className="rounded-xl border border-blue-200 bg-blue-50/40 p-4 space-y-2">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5 text-xs font-bold text-blue-800">
                  <CornerDownRight className="h-4 w-4" />
                  <span>{t('adminReviews.replyLabel')}</span>
                </div>
                {review.repliedAt ? (
                  <span className="text-[11px] text-blue-600">
                    {formatDate(review.repliedAt)}
                  </span>
                ) : null}
              </div>
              <p className="text-sm text-slate-800 leading-relaxed whitespace-pre-line pl-5">
                {review.contractorReply}
              </p>
            </div>
          ) : null}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-slate-100 px-6 py-4 bg-slate-50/50">
          <p className="text-xs text-slate-400 italic">
            {t('adminReviews.readOnlyNotice')}
          </p>
          <Button variant="outline" onClick={onClose}>
            {t('adminReviews.close')}
          </Button>
        </div>
      </div>
    </div>
  );
}
