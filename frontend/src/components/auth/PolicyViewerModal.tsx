import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { useI18n } from '@/locales';
import type { ApiResponse } from '@/types/user';

export type PolicyKind = 'TERMS_OF_SERVICE' | 'PRIVACY_POLICY';

export interface PolicyDoc {
  id: string;
  title: string;
  content: string;
  version: string;
  type: string;
}

interface PolicyViewerModalProps {
  open: PolicyKind | null;
  onClose: () => void;
}

/** Displays the active Terms of Service or Privacy Policy fetched from the public policy API. */
export function PolicyViewerModal({ open, onClose }: PolicyViewerModalProps) {
  const { t, locale } = useI18n();
  const [doc, setDoc] = useState<PolicyDoc | null>(null);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setDoc(null);
    setFailed(false);
    setLoading(true);

    api
      .get<ApiResponse<PolicyDoc>>('/policies/active', {
        params: { type: open, language: locale },
        silent: true,
      })
      .then(({ data }) => {
        if (!cancelled) setDoc(data.data);
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [open, locale]);

  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, onClose]);

  if (!open) return null;

  const fallbackTitle = open === 'TERMS_OF_SERVICE' ? t('auth.termsLink') : t('auth.privacyLink');

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-navy-950/60 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="policy-viewer-modal-title"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[85vh] w-full max-w-2xl flex-col overflow-hidden rounded-[24px] bg-white shadow-2xl">
        <div className="flex items-start justify-between gap-4 border-b border-navy-800/10 px-6 py-4">
          <div className="min-w-0">
            <h2 id="policy-viewer-modal-title" className="font-display text-xl text-navy-800">
              {doc?.title || fallbackTitle}
            </h2>
            {doc?.version ? (
              <p className="mt-1 text-xs text-ink-400">
                {t('auth.policyVersion', { version: doc.version })}
              </p>
            ) : null}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('common.close')}
            className="shrink-0 rounded-lg px-2.5 py-1 text-sm font-semibold text-navy-800 transition-colors hover:bg-navy-800/5"
          >
            {t('common.close')}
          </button>
        </div>

        <div className="overflow-y-auto px-6 py-5 text-sm leading-relaxed text-navy-800 [&_h2]:mt-4 [&_h2]:font-semibold [&_h3]:mt-3 [&_h3]:font-semibold [&_li+li]:mt-1 [&_p+p]:mt-3 [&_ul]:mt-2 [&_ul]:list-disc [&_ul]:pl-5">
          {loading ? <p>{t('common.loading')}</p> : null}
          {failed ? <p className="text-red-700">{t('auth.policyLoadFail')}</p> : null}
          {!loading && !failed && !doc ? <p>{t('auth.policyEmpty')}</p> : null}
          {doc ? <div dangerouslySetInnerHTML={{ __html: doc.content }} /> : null}
        </div>
      </div>
    </div>
  );
}
