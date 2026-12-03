import { useState } from 'react';
import { ImageViewer, type ViewerSlide } from '@/components/media/ProfileMedia';
import { itemListClass, ListRow } from '@/components/ui/surfaces';
import { mediaUrl } from '@/lib/partner-api';
import { useI18n } from '@/locales';
import { StarRating } from './StarRating';
import type { Review, ReviewTargetType } from '../types/review.types';

const VISIBLE_TARGETS = new Set<ReviewTargetType>(['CONTRACTOR', 'MATERIAL_STORE']);

export function ReviewList({ items }: { items: Review[] }) {
  const { locale, t } = useI18n();
  const [viewer, setViewer] = useState<{ slides: ViewerSlide[]; index: number } | null>(null);
  const tag = locale === 'en' ? 'en-US' : 'vi-VN';
  const visible = items.filter((row) => VISIBLE_TARGETS.has(row.targetType));

  const openLightbox = (images: string[], clickedIdx: number) => {
    const slides: ViewerSlide[] = images.map((src, i) => ({
      src: mediaUrl(src),
      alt: `Review photo ${i + 1}`,
    }));
    setViewer({ slides, index: clickedIdx });
  };

  return (
    <>
      <div className={itemListClass}>
        {visible.map((row) => (
          <ListRow key={row.id}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-copper-600">
                  {t(`review.target.${row.targetType}`)}
                </p>
                <StarRating value={row.rating} readOnly />
              </div>
              <p className="text-xs text-ink-400">{new Date(row.createdAt).toLocaleDateString(tag)}</p>
            </div>
            {row.comment ? <p className="mt-3 text-sm leading-6 text-ink-600">{row.comment}</p> : null}
            {row.images && row.images.length > 0 ? (
              <div className="mt-3 flex flex-wrap gap-2">
                {row.images.map((src, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => openLightbox(row.images, idx)}
                    className="h-16 w-16 overflow-hidden rounded-lg border border-slate-200 hover:opacity-90 transition"
                  >
                    <img src={mediaUrl(src)} alt="" className="h-full w-full object-cover" />
                  </button>
                ))}
              </div>
            ) : null}
            {row.contractorReply ? (
              <div className="mt-3 rounded-xl bg-slate-50 border border-slate-200/80 p-3 text-xs space-y-1">
                <span className="block font-semibold uppercase tracking-wider text-copper-600">
                  {t('review.providerReply')}
                </span>
                <p className="text-slate-700">{row.contractorReply}</p>
              </div>
            ) : null}
          </ListRow>
        ))}
      </div>

      <ImageViewer
        slides={viewer?.slides || []}
        index={viewer ? viewer.index : null}
        onClose={() => setViewer(null)}
        onChange={(next) => setViewer((cur) => (cur ? { ...cur, index: next } : cur))}
      />
    </>
  );
}
