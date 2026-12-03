import { useMemo, useState } from 'react';
import { useParams } from 'react-router-dom';
import { CheckCircle2, Star } from 'lucide-react';
import { DashboardSkeleton } from '@/components/dashboard/Skeleton';
import { ErrorState } from '@/components/feedback/ErrorState';
import { ImageViewer, type ViewerSlide } from '@/components/media/ProfileMedia';
import { PageTransition } from '@/components/motion/PageTransition';
import { BackButton } from '@/components/navigation/BackButton';
import { useOrderDetail } from '@/features/orders/hooks/useOrderDetail';
import { getApiErrorMessage } from '@/lib/api';
import { cn } from '@/lib/cn';
import { mediaUrl } from '@/lib/partner-api';
import { useI18n } from '@/locales';
import { useAuthStore } from '@/store/auth.store';
import { useToastStore } from '@/store/toast.store';
import { ReviewForm } from '../components/ReviewForm';
import { useUserReviews } from '../hooks/useUserReviews';
import { reviewApi } from '../services/review.api';
import type { Review, ReviewTargetType } from '../types/review.types';

function forOrder(
  items: Review[] | undefined,
  orderId: string | undefined,
  customerId: string | undefined,
  target: ReviewTargetType
) {
  return (
    items?.filter(
      (row) =>
        row.targetType === target &&
        String(row.orderId) === String(orderId) &&
        String(row.customerId) === String(customerId)
    ) || []
  );
}

export function CustomerReviewPage() {
  const { id } = useParams();
  const { t, te, locale } = useI18n();
  const me = useAuthStore((s) => s.user?.id);
  const { order, request, loading, error, reload } = useOrderDetail(id);
  const { data, loading: revLoading, error: revError, reload: reloadReviews } = useUserReviews(order?.contractorId);
  const push = useToastStore((s) => s.push);
  const [busyTarget, setBusyTarget] = useState<ReviewTargetType | null>(null);
  const [viewer, setViewer] = useState<{ slides: ViewerSlide[]; index: number } | null>(null);

  const materialStore =
    request?.store &&
      request.store.storeType === 'MATERIALS' &&
      String(request.store.contractorId) !== String(order?.contractorId)
      ? request.store
      : null;
  const storeOwnerId = materialStore?.contractorId || order?.contractorId;
  const sameOwner = !storeOwnerId || String(storeOwnerId) === String(order?.contractorId);
  const storeReviews = useUserReviews(sameOwner ? undefined : storeOwnerId, 'MATERIAL_STORE');

  const contractorMine = useMemo(
    () => forOrder(data?.items, id, me, 'CONTRACTOR'),
    [data, id, me]
  );
  const storeMine = useMemo(
    () => forOrder(sameOwner ? data?.items : storeReviews.data?.items, id, me, 'MATERIAL_STORE'),
    [data, storeReviews.data, sameOwner, id, me]
  );

  if (loading || revLoading || storeReviews.loading) return <DashboardSkeleton />;
  if (error || !order) return <ErrorState body={error || undefined} onRetry={reload} />;
  if (revError || storeReviews.error) {
    return (
      <ErrorState
        body={revError || storeReviews.error || undefined}
        onRetry={() => {
          reloadReviews();
          storeReviews.reload();
        }}
      />
    );
  }

  const completed = order.status === 'CUSTOMER_ACCEPTED';

  const submit = async (
    target: ReviewTargetType,
    targetUserId: string,
    payload: { rating: number; comment: string; images: string[] }
  ) => {
    if (busyTarget) return;
    setBusyTarget(target);
    try {
      await reviewApi.create({
        orderId: order.id,
        targetUserId,
        targetType: target,
        rating: payload.rating,
        comment: payload.comment,
        images: payload.images,
      });
      push({ kind: 'success', title: t('review.success') });
      reloadReviews();
      storeReviews.reload();
    } catch (err) {
      push({ kind: 'error', title: te(getApiErrorMessage(err)) });
    } finally {
      setBusyTarget(null);
    }
  };

  const openLightbox = (images: string[], clickedIdx: number) => {
    const slides: ViewerSlide[] = images.map((src, i) => ({
      src: mediaUrl(src),
      alt: `Review photo ${i + 1}`,
    }));
    setViewer({ slides, index: clickedIdx });
  };

  const contractorName: string =
    (order as Record<string, any>).contractorName ||
    (order as { contractor?: { name?: string } }).contractor?.name ||
    'Đội thợ';

  return (
    <PageTransition>
      <div className="mx-auto max-w-xl space-y-6">
        <BackButton fallback={`/customer/orders/${order.id}`} />

        {!completed ? (
          <div className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-xs text-sm text-slate-500 text-center space-y-2">
            <Star className="h-6 w-6 text-slate-300 mx-auto" />
            <p className="font-semibold text-navy-800">{t('review.locked')}</p>
          </div>
        ) : (
          <div className="space-y-6">
            {/* CONTRACTOR REVIEW CARD */}
            <div className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-xs space-y-6">
              {/* Order Info Header */}
              <div className="space-y-1.5">
                <div className="flex items-center gap-1.5 text-copper-600">
                  <Star className="h-4 w-4 fill-copper-600" />
                  <span className="text-xs font-semibold uppercase tracking-wider">
                    {t('review.eyebrow')}
                  </span>
                </div>
                <h1 className="text-xl sm:text-2xl font-bold text-navy-800">
                  {order.title}
                </h1>
                {order.orderCode ? (
                  <p className="font-mono text-xs text-slate-500">
                    <span className="font-semibold text-slate-700">{t('orders.orderCodeLabel')}</span>{' '}
                    <span className="font-mono text-copper-600 font-semibold">{order.orderCode}</span>
                  </p>
                ) : null}
                <p className="text-xs text-slate-600">
                  <span className="font-semibold text-navy-800">{t('orders.contractor')}:</span>{' '}
                  <span className="text-slate-700">{contractorName}</span>
                </p>
              </div>

              <div className="border-t border-slate-100" />

              {/* Form or Existing Review */}
              {contractorMine.length ? (
                <div className="space-y-4">
                  <div className="flex items-center gap-2 text-emerald-800 bg-emerald-50 border border-emerald-200 p-3 rounded-xl text-xs font-semibold">
                    <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                    <span>{t('review.existsContractor')}</span>
                  </div>

                  {contractorMine.map((rev) => (
                    <div key={rev.id} className="rounded-xl border border-slate-100 bg-slate-50/70 p-4 space-y-3">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-1">
                          {[1, 2, 3, 4, 5].map((s) => (
                            <Star
                              key={s}
                              className={cn(
                                'h-4 w-4',
                                s <= rev.rating
                                  ? 'fill-copper-500 text-copper-500'
                                  : 'fill-slate-100 text-slate-200'
                              )}
                            />
                          ))}
                        </div>
                        <span className="text-xs text-slate-400 font-medium">
                          {new Date(rev.createdAt).toLocaleDateString(locale === 'en' ? 'en-US' : 'vi-VN')}
                        </span>
                      </div>

                      <p className="text-sm text-slate-700 whitespace-pre-line leading-relaxed">
                        {rev.comment}
                      </p>

                      {rev.images && rev.images.length > 0 ? (
                        <div className="flex flex-wrap gap-2 pt-1">
                          {rev.images.map((src, imgIdx) => (
                            <button
                              key={imgIdx}
                              type="button"
                              onClick={() => openLightbox(rev.images, imgIdx)}
                              className="h-20 w-20 overflow-hidden rounded-xl border border-slate-200 bg-slate-100 hover:opacity-90 transition"
                            >
                              <img src={mediaUrl(src)} alt="" className="h-full w-full object-cover" />
                            </button>
                          ))}
                        </div>
                      ) : null}

                      {rev.contractorReply ? (
                        <div className="mt-2 rounded-lg bg-white border border-slate-200 p-3 text-xs space-y-1">
                          <span className="block font-semibold uppercase tracking-wider text-copper-600">
                            {t('review.providerReply')}
                          </span>
                          <p className="text-slate-700">{rev.contractorReply}</p>
                        </div>
                      ) : null}
                    </div>
                  ))}
                </div>
              ) : (
                <ReviewForm
                  busy={busyTarget === 'CONTRACTOR'}
                  onSubmit={(payload) => void submit('CONTRACTOR', order.contractorId || '', payload)}
                />
              )}
            </div>

            {/* MATERIAL STORE REVIEW CARD (IF APPLICABLE) */}
            {materialStore && storeOwnerId ? (
              <div className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-xs space-y-6">
                <div className="space-y-1">
                  <p className="text-xs font-semibold uppercase tracking-wider text-copper-600">
                    {t('review.storeTitle', { name: materialStore.name })}
                  </p>
                  <h2 className="text-lg font-bold text-navy-800">
                    {materialStore.name}
                  </h2>
                </div>

                <div className="border-t border-slate-100" />

                {storeMine.length ? (
                  <div className="space-y-4">
                    <div className="flex items-center gap-2 text-emerald-800 bg-emerald-50 border border-emerald-200 p-3 rounded-xl text-xs font-semibold">
                      <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                      <span>{t('review.existsStore')}</span>
                    </div>

                    {storeMine.map((rev) => (
                      <div key={rev.id} className="rounded-xl border border-slate-100 bg-slate-50/70 p-4 space-y-3">
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-1">
                            {[1, 2, 3, 4, 5].map((s) => (
                              <Star
                                key={s}
                                className={cn(
                                  'h-4 w-4',
                                  s <= rev.rating
                                    ? 'fill-copper-500 text-copper-500'
                                    : 'fill-slate-100 text-slate-200'
                                )}
                              />
                            ))}
                          </div>
                          <span className="text-xs text-slate-400 font-medium">
                            {new Date(rev.createdAt).toLocaleDateString(locale === 'en' ? 'en-US' : 'vi-VN')}
                          </span>
                        </div>

                        <p className="text-sm text-slate-700 whitespace-pre-line leading-relaxed">
                          {rev.comment}
                        </p>

                        {rev.images && rev.images.length > 0 ? (
                          <div className="flex flex-wrap gap-2 pt-1">
                            {rev.images.map((src, imgIdx) => (
                              <button
                                key={imgIdx}
                                type="button"
                                onClick={() => openLightbox(rev.images, imgIdx)}
                                className="h-20 w-20 overflow-hidden rounded-xl border border-slate-200 bg-slate-100 hover:opacity-90 transition"
                              >
                                <img src={mediaUrl(src)} alt="" className="h-full w-full object-cover" />
                              </button>
                            ))}
                          </div>
                        ) : null}

                        {rev.contractorReply ? (
                          <div className="mt-2 rounded-lg bg-white border border-slate-200 p-3 text-xs space-y-1">
                            <span className="block font-semibold uppercase tracking-wider text-copper-600">
                              {t('review.providerReply')}
                            </span>
                            <p className="text-slate-700">{rev.contractorReply}</p>
                          </div>
                        ) : null}
                      </div>
                    ))}
                  </div>
                ) : (
                  <ReviewForm
                    title={t('review.storeTitle', { name: materialStore.name })}
                    busy={busyTarget === 'MATERIAL_STORE'}
                    onSubmit={(payload) => void submit('MATERIAL_STORE', storeOwnerId, payload)}
                  />
                )}
              </div>
            ) : null}
          </div>
        )}

        {/* Fullscreen Lightbox */}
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
