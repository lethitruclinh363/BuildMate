import { AnimatePresence, motion } from 'framer-motion';
import { X } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { cn } from '@/lib/cn';
import { useToastStore, type ToastKind } from '@/store/toast.store';
import {
  SEMANTIC_CONFIG,
  type NotificationSemantic,
} from '@/features/notification/notificationSemantic';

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
  const navigate = useNavigate();
  const items = useToastStore((s) => s.items);
  const dismiss = useToastStore((s) => s.dismiss);

  return (
    <div className="pointer-events-none fixed right-4 top-4 z-[80] flex w-[min(92vw,360px)] flex-col gap-2">
      <AnimatePresence>
        {items.map((item) => {
          const semantic = getSemanticFromKind(item.kind, item.semanticType);
          const config = SEMANTIC_CONFIG[semantic];
          const Icon = config.icon;

          return (
            <motion.div
              key={item.id}
              initial={{ opacity: 0, y: -12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -12 }}
              className={cn(
                'pointer-events-auto flex items-start gap-3 rounded-xl border bg-white p-4 shadow-sm',
                config.toastBorder,
                item.prominent && semantic === 'ERROR' && 'border-white bg-white shadow-lg ring-1 ring-white'
              )}
              role={semantic === 'ERROR' ? 'alert' : 'status'}
              aria-live={semantic === 'ERROR' ? 'assertive' : 'polite'}
            >
              <Icon
                className={cn(
                  'mt-0.5 h-5 w-5 shrink-0',
                  config.iconClass,
                  item.prominent && semantic === 'ERROR' && 'h-6 w-6 text-red-700'
                )}
              />
              <div className="min-w-0 flex-1">
                <button
                  type="button"
                  disabled={!item.link}
                  className={cn('w-full text-left', item.link && 'cursor-pointer')}
                  onClick={() => {
                    if (!item.link?.startsWith('/') || item.link.startsWith('//')) return;
                    dismiss(item.id);
                    navigate(item.link);
                  }}
                >
                  <p
                    className={cn(
                      'text-sm font-semibold text-navy-800',
                      item.prominent && semantic === 'ERROR' && 'text-red-900'
                    )}
                  >
                    {item.title}
                  </p>
                  {item.body ? (
                    <p
                      className={cn(
                        'mt-1 text-xs text-ink-400',
                        item.prominent && semantic === 'ERROR' && 'text-sm font-medium text-red-800'
                      )}
                    >
                      {item.body}
                    </p>
                  ) : null}
                </button>
              </div>
              <button
                type="button"
                aria-label="Dismiss notification"
                className="text-ink-400 hover:text-navy-800"
                onClick={() => dismiss(item.id)}
              >
                <X className="h-4 w-4" />
              </button>
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
}
