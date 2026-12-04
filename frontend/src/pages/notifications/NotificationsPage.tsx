import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell } from 'lucide-react';
import { PageHeader } from '@/components/dashboard/PageHeader';
import { PageTransition } from '@/components/motion/PageTransition';
import { QueryState } from '@/components/feedback/QueryState';
import { Button } from '@/components/ui/Button';
import { notificationApi } from '@/features/chat/services/sprint4.api';
import { useI18n } from '@/locales';
import { notificationMessage, notificationTitle } from '@/features/notification/notificationLabel';
import {
  resolveNotificationSemantic,
  SEMANTIC_CONFIG,
} from '@/features/notification/notificationSemantic';
import { useSocket } from '@/providers/SocketProvider';
import { cn } from '@/lib/cn';
import { getApiErrorMessage } from '@/lib/api';
import { Pagination } from '@/components/ui/Pagination';
import type { AppNotification } from '@/types/sprint4';

export function NotificationsPage() {
  const { t, te } = useI18n();
  const navigate = useNavigate();
  const { setNotifications } = useSocket();
  const [items, setItems] = useState<AppNotification[]>([]);
  const [unread, setUnread] = useState(0);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(20);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = (nextPage = page, nextLimit = limit) => {
    setLoading(true);
    setError(null);
    notificationApi
      .list(nextPage, nextLimit)
      .then((res) => {
        const data = res.data.data;
        setItems(data.items);
        setUnread(data.unread);
        const meta = res.data.pagination;
        const totalCount = meta?.total ?? data.total ?? data.items.length;
        setTotal(totalCount);
        setTotalPages(meta?.totalPages ?? Math.max(1, Math.ceil(totalCount / nextLimit)));
        setPage(data.page || nextPage);
        if (nextPage === 1) setNotifications(data.items, data.unread);
      })
      .catch((err) => setError(te(getApiErrorMessage(err))))
      .finally(() => {
        setLoading(false);
      });
  };

  useEffect(() => {
    load(page, limit);
  }, [page, limit]);

  return (
    <PageTransition>
      <PageHeader
        eyebrow={t('notify.pageEyebrow')}
        title={t('notify.pageTitle')}
        description={t('notify.pageDesc')}
        actions={
          unread > 0 ? (
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                void notificationApi.readAll().then(() => {
                  setItems((prev) => prev.map((n) => ({ ...n, isRead: true })));
                  setUnread(0);
                  setNotifications(
                    items.map((n) => ({ ...n, isRead: true })),
                    0
                  );
                });
              }}
            >
              {t('notify.markAll')}
            </Button>
          ) : null
        }
      />
      <QueryState
        loading={loading}
        error={error}
        empty={items.length === 0}
        emptyTitle={t('notify.empty')}
        emptyBody={t('notify.pageDesc')}
        emptyIcon={<Bell className="h-5 w-5" />}
        onRetry={() => load(1)}
      >
        <ul className="divide-y divide-navy-800/8 overflow-hidden rounded-[22px] border border-navy-800/8 bg-white">
          {items.map((n) => (
            <li key={n.id}>
              {(() => {
                const semantic = resolveNotificationSemantic(n);
                const config = SEMANTIC_CONFIG[semantic];
                const Icon = config.icon;
                return (
                  <button
                    type="button"
                    className={cn('flex w-full items-start gap-3.5 px-5 py-4 text-left hover:bg-paper-100 transition-colors', !n.isRead && 'bg-copper-50/40')}
                    onClick={() => {
                      const wasUnread = !n.isRead;
                      void notificationApi.read(n.id);
                      setItems((prev) => prev.map((item) => (item.id === n.id ? { ...item, isRead: true } : item)));
                      if (wasUnread) setUnread((count) => Math.max(0, count - 1));
                      if (n.link) navigate(n.link);
                    }}
                  >
                    <div className={cn('relative mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border', config.badgeClass)}>
                      <Icon className={cn('h-4 w-4', config.iconClass)} />
                      {!n.isRead ? (
                        <span className={cn('absolute -top-0.5 -right-0.5 h-2 w-2 rounded-full ring-2 ring-white', config.dotClass)} />
                      ) : null}
                    </div>
                    <span className="min-w-0 flex-1">
                      <span className="block break-words font-semibold text-navy-800">{notificationTitle(t, n)}</span>
                      <span className="mt-1 block break-words text-sm text-ink-500">{notificationMessage(t, n)}</span>
                      <span className="mt-1 block text-xs text-ink-400">{new Date(n.createdAt).toLocaleString()}</span>
                    </span>
                  </button>
                );
              })()}
            </li>
          ))}
        </ul>
        {total > limit || totalPages > 1 ? (
          <Pagination
            page={page}
            totalPages={totalPages}
            total={total}
            limit={limit}
            onPageChange={(p) => setPage(p)}
            onLimitChange={(l) => {
              setLimit(l);
              setPage(1);
            }}
          />
        ) : null}
      </QueryState>
    </PageTransition>
  );
}
