import { useEffect, useState } from 'react';
import { Star, User } from 'lucide-react';
import { ImageViewer, type ViewerSlide } from '@/components/media/ProfileMedia';
import { cn } from '@/lib/cn';
import { mediaUrl } from '@/lib/partner-api';
import { useI18n } from '@/locales';
import { reviewApi } from '../services/review.api';
import type { Review, ReviewListPayload, ReviewTargetType } from '../types/review.types';

type FilterType = 'all' | 5 | 4 | 3 | 2 | 1 | 'has_images' | 'has_comments';

const PAGE_SIZE = 10;

function formatReviewDate(dateStr?: string) {
  if (!dateStr) return '';
  const date = new Date(dateStr);
  if (isNaN(date.getTime())) return dateStr;
  const day = String(date.getDate()).padStart(2, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const year = date.getFullYear();
  return `${day}/${month}/${year}`;
}

export function PublicReviewList({
  targetUserId,
  targetType,
}: {
  targetUserId: string;
  targetType: ReviewTargetType;
}) {
  const { t } = useI18n();
  const [filter, setFilter] = useState<FilterType>('all');
  const [page, setPage] = useState(1);
  const [payload, setPayload] = useState<ReviewListPayload | null>(null);
  const [viewer, setViewer] = useState<{ slides: ViewerSlide[]; index: number } | null>(null);

  useEffect(() => {
    if (!targetUserId) return;
    let active = true;

    const ratingParam = typeof filter === 'number' ? filter : undefined;
    const hasImagesParam = filter === 'has_images' ? true : undefined;
    const hasCommentsParam = filter === 'has_comments' ? true : undefined;

    reviewApi
      .forUser(targetUserId, targetType, {
        rating: ratingParam,
        hasImages: hasImagesParam,
        hasComments: hasCommentsParam,
        sort: 'newest',
        page,
        pageSize: PAGE_SIZE,
      })
      .then((res) => {
        if (active) setPayload(res.data.data);
      })
      .catch(() => {
        if (active) {
          setPayload({
            average: 0,
            count: 0,
            distribution: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 },
            items: [],
            total: 0,
            page: 1,
            pageSize: PAGE_SIZE,
          });
        }
      });

    return () => {
      active = false;
    };
  }, [targetUserId, targetType, filter, page]);

  const count = payload?.count ?? 0;
  const average = payload?.average ?? 0;
  const distribution = payload?.distribution || {};
  const items: Review[] = payload?.items || [];
  const total = payload?.total ?? items.length;
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));

  function openLightbox(images: string[], clickedIdx: number) {
    const slides: ViewerSlide[] = images.map((src, i) => ({
      src: mediaUrl(src),
      alt: `${t('public.customer')} photo ${i + 1}`,
    }));
    setViewer({ slides, index: clickedIdx });
  }

  return (
    <section className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-xs sm:p-7">
      {/* Title */}
      <h2 className="text-xl font-bold tracking-tight text-navy-800 sm:text-2xl">
        {t('public.reviewsTitle')}
      </h2>

      {/* Top Rating Breakdown Section */}
      <div className="mt-6 grid grid-cols-1 gap-6 sm:grid-cols-[180px_1fr] sm:items-center">
        {/* Left: Score & Stars */}
        <div>
          <div className="flex items-baseline gap-2">
            <span className="text-4xl font-extrabold text-copper-600 sm:text-5xl">
              {average ? average.toFixed(1).replace('.', ',') : '0,0'}
            </span>
            <span className="text-lg font-medium text-slate-400 sm:text-xl">/ 5</span>
          </div>

          <div className="mt-2.5 flex items-center gap-1">
            {[1, 2, 3, 4, 5].map((starNum) => (
              <Star
                key={starNum}
                className={cn(
                  'h-4 w-4',
                  starNum <= Math.round(average)
                    ? 'fill-copper-500 text-copper-500'
                    : 'fill-slate-100 text-slate-200'
                )}
              />
            ))}
          </div>

          <p className="mt-2.5 text-xs font-medium text-slate-500 sm:text-sm">
            {t('public.reviewTotal', { n: count })}
          </p>
        </div>

        {/* Right: Distribution Bars */}
        <div className="space-y-2">
          {[5, 4, 3, 2, 1].map((starNum) => {
            const amount = Number(distribution[starNum] || 0);
            const percentage = count > 0 && amount > 0
              ? Math.min(100, Math.round((amount / count) * 100))
              : 0;
            return (
              <div key={starNum} className="flex items-center gap-3 text-xs sm:text-sm">
                <span className="w-8 shrink-0 font-semibold text-slate-700 flex items-center gap-1">
                  {starNum} <Star className="h-3 w-3 fill-copper-500 text-copper-500 shrink-0" />
                </span>
                <div className="h-2 sm:h-2.5 flex-1 rounded-full bg-slate-100 overflow-hidden">
                  {percentage > 0 ? (
                    <div
                      className="h-full rounded-full bg-copper-500 transition-all duration-300"
                      style={{ width: `${percentage}%` }}
                    />
                  ) : null}
                </div>
                <span className="w-6 shrink-0 text-right text-slate-500 font-medium">{amount}</span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Filter Pills */}
      <div className="mt-6 flex flex-wrap items-center gap-2 sm:gap-2.5">
        <FilterPill
          active={filter === 'all'}
          onClick={() => {
            setFilter('all');
            setPage(1);
          }}
        >
          {t('public.allStars')}
        </FilterPill>

        {[5, 4, 3, 2, 1].map((num) => (
          <FilterPill
            key={num}
            active={filter === num}
            onClick={() => {
              setFilter(num as 5 | 4 | 3 | 2 | 1);
              setPage(1);
            }}
          >
            {t('public.stars', { n: num })}
          </FilterPill>
        ))}

        <FilterPill
          active={filter === 'has_images'}
          onClick={() => {
            setFilter('has_images');
            setPage(1);
          }}
        >
          {t('public.withImages')}
        </FilterPill>

        <FilterPill
          active={filter === 'has_comments'}
          onClick={() => {
            setFilter('has_comments');
            setPage(1);
          }}
        >
          {t('public.withComments')}
        </FilterPill>
      </div>

      {/* Divider */}
      <div className="my-6 border-t border-slate-100" />

      {/* Reviews List */}
      {items.length > 0 ? (
        <div className="divide-y divide-slate-100">
          {items.map((row) => (
            <article key={row.id} className="py-5 first:pt-0 last:pb-0 space-y-2.5">
              {/* User row */}
              <div className="flex items-center gap-2.5">
                {row.customerAvatar ? (
                  <img
                    src={mediaUrl(row.customerAvatar)}
                    alt=""
                    className="h-8 w-8 rounded-full object-cover ring-1 ring-slate-200"
                  />
                ) : (
                  <div className="h-8 w-8 rounded-full bg-slate-100 flex items-center justify-center text-slate-500">
                    <User className="h-4 w-4" strokeWidth={1.75} />
                  </div>
                )}
                <span className="font-bold text-navy-800 text-sm sm:text-base">
                  {row.customerName || t('public.customer')}
                </span>
              </div>

              {/* Stars & Date */}
              <div className="flex items-center gap-2">
                <div className="flex items-center gap-0.5">
                  {[1, 2, 3, 4, 5].map((s) => (
                    <Star
                      key={s}
                      className={cn(
                        'h-4 w-4',
                        s <= row.rating
                          ? 'fill-copper-500 text-copper-500'
                          : 'fill-slate-100 text-slate-200'
                      )}
                    />
                  ))}
                </div>
                <span className="text-xs text-slate-400 font-medium">
                  {formatReviewDate(row.createdAt)}
                </span>
              </div>

              {/* Comment text */}
              {row.comment ? (
                <p className="text-sm text-slate-700 whitespace-pre-line leading-relaxed font-normal">
                  {row.comment}
                </p>
              ) : null}

              {/* Attached image thumbnails */}
              {row.images && row.images.length > 0 ? (
                <div className="flex flex-wrap gap-2.5 pt-1">
                  {row.images.map((src, imgIdx) => {
                    const resolved = mediaUrl(src);
                    return (
                      <button
                        key={imgIdx}
                        type="button"
                        onClick={() => openLightbox(row.images, imgIdx)}
                        className="group relative h-20 w-20 sm:h-24 sm:w-24 overflow-hidden rounded-xl border border-slate-200 bg-slate-50 shadow-2xs transition hover:opacity-95 focus:outline-none focus:ring-2 focus:ring-copper-500"
                      >
                        <img
                          src={resolved}
                          alt=""
                          className="h-full w-full object-cover transition duration-150 group-hover:scale-105"
                          loading="lazy"
                        />
                      </button>
                    );
                  })}
                </div>
              ) : null}

              {/* Provider Reply */}
              {row.contractorReply ? (
                <div className="mt-3 rounded-xl border border-slate-200 bg-slate-50/80 p-3.5 text-xs text-slate-700 space-y-1">
                  <span className="block font-semibold uppercase tracking-wider text-copper-600">
                    {t('review.providerReply')}
                  </span>
                  <p className="text-slate-800">{row.contractorReply}</p>
                </div>
              ) : null}
            </article>
          ))}
        </div>
      ) : (
        <div className="py-10 text-center space-y-2">
          <Star className="h-8 w-8 text-slate-300 mx-auto" strokeWidth={1.5} />
          <p className="text-sm font-medium text-slate-500">
            {count === 0 ? t('public.noReviews') : t('public.noFilteredReviews')}
          </p>
        </div>
      )}

      {/* Pagination */}
      {pageCount > 1 ? (
        <div className="mt-6 flex items-center justify-between border-t border-slate-100 pt-4 text-xs sm:text-sm">
          <button
            type="button"
            className="font-medium text-slate-600 hover:text-navy-800 disabled:opacity-40 transition"
            disabled={page <= 1}
            onClick={() => setPage((current) => Math.max(1, current - 1))}
          >
            {t('review.prev')}
          </button>
          <span className="text-slate-500 font-medium">{page} / {pageCount}</span>
          <button
            type="button"
            className="font-medium text-slate-600 hover:text-navy-800 disabled:opacity-40 transition"
            disabled={page >= pageCount}
            onClick={() => setPage((current) => current + 1)}
          >
            {t('review.next')}
          </button>
        </div>
      ) : null}

      {/* Image Lightbox Viewer */}
      <ImageViewer
        slides={viewer?.slides || []}
        index={viewer ? viewer.index : null}
        onClose={() => setViewer(null)}
        onChange={(next) => setViewer((cur) => (cur ? { ...cur, index: next } : cur))}
      />
    </section>
  );
}

function FilterPill({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'rounded-full px-4 py-1.5 text-xs sm:text-sm font-medium transition-all duration-150',
        active
          ? 'bg-navy-800 text-white font-semibold shadow-xs border border-navy-800'
          : 'bg-slate-100 text-slate-700 hover:bg-slate-200 hover:text-navy-800 border border-transparent'
      )}
    >
      {children}
    </button>
  );
}
