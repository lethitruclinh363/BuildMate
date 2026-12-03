import { useEffect, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { CheckCircle2, Star, Store as StoreIcon } from 'lucide-react';
import { DashboardSkeleton } from '@/components/dashboard/Skeleton';
import { ErrorState } from '@/components/feedback/ErrorState';
import { ImageViewer, type ViewerSlide } from '@/components/media/ProfileMedia';
import { PageTransition } from '@/components/motion/PageTransition';
import { BackButton } from '@/components/navigation/BackButton';
import { getApiErrorMessage } from '@/lib/api';
import { cn } from '@/lib/cn';
import { mediaUrl } from '@/lib/partner-api';
import { materialRequirementApi, type MaterialRequirementList } from '@/lib/material-requirement-api';
import { useI18n } from '@/locales';
import { useToastStore } from '@/store/toast.store';
import { ReviewForm } from '../components/ReviewForm';
import { reviewApi } from '../services/review.api';
import type { CustomerReviewItem } from '../types/review.types';

export function CustomerMaterialReviewPage() {
  const { id } = useParams<{ id: string }>();
  const { t, te, locale } = useI18n();
  const push = useToastStore((s) => s.push);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [list, setList] = useState<MaterialRequirementList | null>(null);
  const [existingReviews, setExistingReviews] = useState<CustomerReviewItem[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [viewer, setViewer] = useState<{ slides: ViewerSlide[]; index: number } | null>(null);

  const loadData = async () => {
    if (!id) return;
    setLoading(true);
    setError(null);
    try {
      const [listRes, reviewsRes] = await Promise.all([
        materialRequirementApi.get(id),
        reviewApi.mine({ status: 'reviewed' }).catch(() => null),
      ]);
      setList(listRes.data?.data || null);
      const allMine = (reviewsRes?.data?.data as CustomerReviewItem[]) || [];
      const matched = allMine.filter(
        (r) =>
          r.targetType === 'MATERIAL_STORE' &&
          (String(r.materialRequirementId) === String(id) || String(r.orderId) === String(id))
      );
      setExistingReviews(matched);
    } catch (err) {
      setError(getApiErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
  }, [id]);

  if (loading) return <DashboardSkeleton />;
  if (error || !list) return <ErrorState body={error || undefined} onRetry={() => void loadData()} />;

  const isCompleted = list.status === 'COMPLETED';
  const requestCode = list.requestCode || `MR-${String(list.id).slice(-6).toUpperCase()}`;
  const storeName = list.storeName || t('review.optStore');

  const getRatingDescription = (r: number) => {
    switch (r) {
      case 1: return t('stars.one');
      case 2: return t('stars.two');
      case 3: return t('stars.three');
      case 4: return t('stars.four');
      case 5: return t('stars.five');
      default: return '';
    }
  };

  const handleSubmit = async (payload: { rating: number; comment: string; images: string[] }) => {
    if (submitting) return;
    setSubmitting(true);
    try {
      await reviewApi.create({
        materialRequirementId: list.id,
        rating: payload.rating,
        comment: payload.comment,
        images: payload.images,
      });
      push({
        kind: 'success',
        title: t('review.submitSuccessTitle') || 'Gửi đánh giá thành công',
        message: t('review.submitSuccessMessage') || 'Cảm ơn bạn đã chia sẻ trải nghiệm.',
      });
      await loadData();
    } catch (err) {
      push({ kind: 'error', title: te(getApiErrorMessage(err)) });
    } finally {
      setSubmitting(false);
    }
  };

  const openLightbox = (images: string[], clickedIdx: number) => {
    const slides: ViewerSlide[] = images.map((src, i) => ({
      src: mediaUrl(src),
      alt: `Review photo ${i + 1}`,
    }));
    setViewer({ slides, index: clickedIdx });
  };

  return (
    <PageTransition>
      <div className="mx-auto max-w-xl space-y-6">
        <BackButton fallback={`/customer/material-lists/${list.id}`} />

        {!isCompleted ? (
          <div className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-xs text-sm text-slate-500 text-center space-y-2">
            <Star className="h-6 w-6 text-slate-300 mx-auto" />
            <p className="font-semibold text-navy-800">{t('review.locked')}</p>
          </div>
        ) : (
          <div className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-xs space-y-6">
            {/* Header / Info Card */}
            <div className="space-y-3">
              <div className="space-y-1">
                <div className="flex items-center gap-1.5 text-copper-600">
                  <Star className="h-4 w-4 fill-copper-600" />
                  <span className="text-xs font-semibold uppercase tracking-wider">
                    {t('review.eyebrow')}
                  </span>
                </div>
                <h1 className="text-xl sm:text-2xl font-bold text-navy-800">
                  {t('mrl.reviewPageTitle')}
                </h1>
              </div>

              <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-3.5 space-y-2 text-xs">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1">
                  <span className="font-semibold text-slate-600">{t('mrl.customerTitle')}:</span>
                  <span className="font-medium text-navy-800">{list.title || list.requestTitle || t('review.optStore')}</span>
                </div>
                <div className="flex items-center justify-between gap-1">
                  <span className="font-semibold text-slate-600">{t('review.materialRequestCode')}:</span>
                  <span className="font-mono text-copper-600 font-bold">{requestCode}</span>
                </div>
                <div className="flex items-center justify-between gap-1">
                  <span className="inline-flex items-center gap-1 font-semibold text-slate-600">
                    <StoreIcon className="h-3.5 w-3.5 text-slate-500" />
                    {t('review.partnerBadgeStore')}:
                  </span>
                  <span className="font-medium text-navy-800">{storeName}</span>
                </div>
              </div>
            </div>

            <div className="border-t border-slate-100" />

            {/* Existing Review or Form */}
            {existingReviews.length > 0 ? (
              <div className="space-y-4">
                <div className="flex items-center gap-2 text-emerald-800 bg-emerald-50 border border-emerald-200 p-3 rounded-xl text-xs font-semibold">
                  <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                  <span>{t('review.existsStore')}</span>
                </div>

                {existingReviews.map((rev) => (
                  <div key={rev.id} className="rounded-xl border border-slate-100 bg-slate-50/70 p-4 space-y-3.5">
                    <div className="flex items-center justify-between border-b border-slate-200/60 pb-3">
                      <h2 className="text-sm sm:text-base font-bold text-navy-800">
                        {t('mrl.reviewPageTitle')}
                      </h2>
                      <span className="inline-flex items-center rounded-full bg-emerald-100 px-3 py-1 text-xs font-semibold text-emerald-800 border border-emerald-200">
                        {t('mrl.statusReviewed')}
                      </span>
                    </div>

                    <div className="space-y-1">
                      <div className="flex items-center gap-1">
                        {[1, 2, 3, 4, 5].map((s) => (
                          <Star
                            key={s}
                            className={cn(
                              'h-5 w-5',
                              s <= (rev.rating || 5)
                                ? 'fill-copper-500 text-copper-500'
                                : 'fill-slate-100 text-slate-200'
                            )}
                          />
                        ))}
                      </div>
                      <p className="text-sm font-semibold text-navy-800 pt-0.5">
                        {getRatingDescription(rev.rating)}
                      </p>
                    </div>

                    {rev.comment && (
                      <p className="text-sm text-slate-700 whitespace-pre-line leading-relaxed">
                        {rev.comment}
                      </p>
                    )}

                    <p className="text-xs text-slate-400">
                      {new Date(rev.createdAt || rev.date).toLocaleDateString(locale === 'en' ? 'en-US' : 'vi-VN')}
                    </p>

                    {rev.images && rev.images.length > 0 && (
                      <div className="flex flex-wrap gap-2 pt-1">
                        {rev.images.map((src, imgIdx) => (
                          <button
                            key={imgIdx}
                            type="button"
                            onClick={() => openLightbox(rev.images || [], imgIdx)}
                            className="h-20 w-20 overflow-hidden rounded-xl border border-slate-200 bg-slate-100 hover:opacity-90 transition"
                          >
                            <img src={mediaUrl(src)} alt="" className="h-full w-full object-cover" />
                          </button>
                        ))}
                      </div>
                    )}

                    {rev.contractorReply && (
                      <div className="mt-2 rounded-lg bg-white border border-slate-200 p-3 text-xs space-y-1">
                        <span className="block font-semibold uppercase tracking-wider text-copper-600">
                          {t('review.providerReply')}
                        </span>
                        <p className="text-slate-700">{rev.contractorReply}</p>
                      </div>
                    )}

                    <div className="pt-2">
                      <Link
                        to={`/customer/material-lists/${list.id}`}
                        className="w-full inline-flex items-center justify-center py-2.5 px-4 rounded-xl border border-slate-200 bg-white text-navy-800 font-semibold hover:bg-slate-50 transition text-sm shadow-xs"
                      >
                        {t('mrl.backToMaterialList')}
                      </Link>
                    </div>
                  </div>
                ))}

                <div className="pt-2 text-center">
                  <Link
                    to="/customer/reviews"
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-copper-600 hover:underline"
                  >
                    {t('review.viewSubmittedReviews')} &rarr;
                  </Link>
                </div>
              </div>
            ) : (
              <ReviewForm
                busy={submitting}
                title={t('review.storeReviewPrompt')}
                placeholder={t('review.storeReviewPlaceholder')}
                onSubmit={handleSubmit}
              />
            )}
          </div>
        )}

        <ImageViewer
          slides={viewer?.slides || []}
          index={viewer ? viewer.index : null}
          onClose={() => setViewer(null)}
          onChange={(next) => setViewer((cur) => (cur ? { ...cur, index: next } : cur))}
        />
      </div>
    </PageTransition>
  );
}
