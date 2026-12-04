import { X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useToastStore, type ToastKind } from '@/stores/toast.store';
import { cn } from '@/lib/utils';
import {
  SEMANTIC_CONFIG,
  type NotificationSemantic,
} from '@/features/notifications/notificationSemantic';

function getSemanticFromKind(kind: ToastKind, explicitSemantic?: NotificationSemantic): NotificationSemantic {
  if (explicitSemantic && SEMANTIC_CONFIG[explicitSemantic]) {
    return explicitSemantic;
  }
  const upper = String(kind || '').toUpperCase();
  if (upper in SEMANTIC_CONFIG) {
    return upper as NotificationSemantic;
  }
  if (upper === 'MESSAGE') return 'NEW_MESSAGE';
  if (upper === 'REVIEW') return 'NEW_REVIEW';
  return 'INFO';
}

export function ToastViewport() {
  const { t } = useTranslation();
  const items = useToastStore((s) => s.items);
  const dismiss = useToastStore((s) => s.dismiss);

  return (
    <div className="pointer-events-none fixed right-4 top-4 z-50 flex w-[min(92vw,360px)] flex-col gap-2">
      {items.map((item) => {
        const semantic = getSemanticFromKind(item.kind, item.semanticType);
        const config = SEMANTIC_CONFIG[semantic];
        const Icon = config.icon;

        return (
          <div
            key={item.id}
            className={cn(
              'pointer-events-auto flex items-start gap-3 rounded-xl border bg-white p-4 text-left shadow-sm',
              config.toastBorder
            )}
          >
            <Icon className={cn('mt-0.5 h-5 w-5 shrink-0', config.iconClass)} />
            <p className="min-w-0 flex-1 text-sm font-semibold leading-5 text-navy-800">
              {item.title}
            </p>
            <button
              type="button"
              className="text-ink-400 hover:text-navy-800"
              onClick={() => dismiss(item.id)}
              aria-label={t('common.close')}
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
