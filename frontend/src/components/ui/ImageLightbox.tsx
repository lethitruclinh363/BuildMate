import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { ExternalLink, ImageOff, Loader2, X } from 'lucide-react';
import { useI18n } from '@/locales';

export interface ImageLightboxProps {
  src: string | null | undefined;
  alt?: string;
  isOpen: boolean;
  onClose: () => void;
}

export function ImageLightbox({ src, alt = '', isOpen, onClose }: ImageLightboxProps) {
  const { t } = useI18n();
  const [isLoading, setIsLoading] = useState(true);
  const [hasError, setHasError] = useState(false);

  // Reset loading & error state whenever a new image is opened
  useEffect(() => {
    if (isOpen && src) {
      setIsLoading(true);
      setHasError(false);
    }
  }, [isOpen, src]);

  // Listen for Escape key to close lightbox
  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  // Lock body scroll while lightbox is open
  useEffect(() => {
    if (!isOpen) return;

    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    return () => {
      document.body.style.overflow = originalOverflow;
    };
  }, [isOpen]);

  if (!isOpen || !src) return null;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={alt || t('chat.viewFullPhoto')}
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/85 backdrop-blur-md p-4 sm:p-6 md:p-8 select-none transition-opacity duration-200"
      onClick={onClose}
    >
      {/* Top Action Controls */}
      <div
        className="fixed top-4 right-4 sm:top-6 sm:right-6 z-[110] flex items-center gap-2.5"
        onClick={(e) => e.stopPropagation()}
      >
        <a
          href={src}
          target="_blank"
          rel="noopener noreferrer"
          className="flex h-10 w-10 items-center justify-center rounded-full bg-white/10 text-white/90 shadow-md backdrop-blur-md transition-colors hover:bg-white/20 hover:text-white focus:outline-none focus:ring-2 focus:ring-white/50 active:scale-95"
          title={t('chat.openInNewTab')}
          aria-label={t('chat.openInNewTab')}
        >
          <ExternalLink className="h-5 w-5" />
        </a>

        <button
          type="button"
          onClick={onClose}
          className="flex h-10 w-10 items-center justify-center rounded-full bg-white/10 text-white/90 shadow-md backdrop-blur-md transition-colors hover:bg-white/20 hover:text-white focus:outline-none focus:ring-2 focus:ring-white/50 active:scale-95"
          title={t('chat.closeLightbox')}
          aria-label={t('chat.closeLightbox')}
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {/* Main Image Stage */}
      <div
        className="relative flex max-h-[90vh] max-w-[90vw] items-center justify-center"
        onClick={(e) => e.stopPropagation()}
      >
        {isLoading && !hasError ? (
          <div className="flex min-h-[220px] min-w-[220px] flex-col items-center justify-center gap-3 rounded-2xl bg-white/5 text-white/80">
            <Loader2 className="h-8 w-8 animate-spin text-copper-400" />
            <span className="text-xs font-medium text-white/70">
              {t('common.loading', { defaultValue: 'Đang tải...' })}
            </span>
          </div>
        ) : null}

        {hasError ? (
          <div className="flex max-w-sm flex-col items-center justify-center gap-3 rounded-2xl border border-white/10 bg-white/10 p-8 text-center text-white backdrop-blur-md">
            <ImageOff className="h-12 w-12 text-rose-400" />
            <p className="text-sm font-medium">
              {t('chat.imageLoadFailed')}
            </p>
            <a
              href={src}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-2 text-xs font-semibold text-copper-400 underline hover:text-copper-300"
            >
              {t('chat.openInNewTab')}
            </a>
          </div>
        ) : (
          <img
            src={src}
            alt={alt}
            onLoad={() => setIsLoading(false)}
            onError={() => {
              setIsLoading(false);
              setHasError(true);
            }}
            className={`max-h-[90vh] max-w-[90vw] h-auto w-auto rounded-xl object-contain shadow-2xl transition-all duration-200 cursor-default select-none ${
              isLoading ? 'opacity-0 scale-95' : 'opacity-100 scale-100'
            }`}
          />
        )}
      </div>

      {/* Keyboard Shortcut Hint for Desktop */}
      <div className="pointer-events-none fixed bottom-4 left-1/2 hidden -translate-x-1/2 items-center gap-2 rounded-full border border-white/10 bg-white/10 px-3.5 py-1 text-[11px] text-white/75 backdrop-blur-md sm:flex">
        <span>{t('chat.escHint')}</span>
      </div>
    </div>,
    document.body
  );
}
