import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell } from 'lucide-react';
import { notificationApi } from '@/features/chat/services/sprint4.api';
import { useSocket } from '@/providers/SocketProvider';
import { cn } from '@/lib/cn';
import { useI18n } from '@/locales';
import { notificationMessage, notificationTitle } from '@/features/notification/notificationLabel';
import {
  resolveNotificationSemantic,
  SEMANTIC_CONFIG,
} from '@/features/notification/notificationSemantic';
import { useAuthStore } from '@/store/auth.store';
import { roleHome } from '@/store/auth.store';

function inboxPath(role?: string | null) {
  if (!role) return '/login';
  const prefix = roleHome[role as keyof typeof roleHome]?.split('/')[1] || 'customer';
  return `/${prefix}/notifications`;
}

export function NotificationBell() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const role = useAuthStore((s) => s.user?.role);
  const userId = useAuthStore((s) => s.user?.id);
  const { notifications, unread, setNotifications } = useSocket();
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!userId) {
      setNotifications([], 0);
      return;
    }
    notificationApi
      .list()
      .then((res) => setNotifications(res.data.data.items, res.data.data.unread))
      .catch(() => undefined);
  }, [setNotifications, userId]);

  useEffect(() => {
    const onDoc = (e: MouseEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, []);

  return (
    <div className="relative shrink-0" ref={root}>
      <button
        type="button"
        className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-full hover:bg-navy-800/5 transition-colors"
        aria-label={t('notify.aria')}
        onClick={() => setOpen((v) => !v)}
      >
        <Bell className="h-5 w-5 text-navy-800" />
        {unread > 0 ? (
          <span className="absolute right-1 top-1 grid min-h-4 min-w-4 place-items-center rounded-full bg-copper-400 px-1 text-[10px] font-bold text-navy-900 pointer-events-none">
            {unread > 9 ? '9+' : unread}
          </span>
        ) : null}
      </button>
      {open ? (
        <div className="absolute right-0 z-50 mt-2 w-[min(92vw,22rem)] overflow-hidden rounded-2xl border border-navy-800/10 bg-white shadow-lift">
          <div className="flex items-center justify-between px-4 py-3">
            <p className="font-display text-navy-800">{t('notify.title')}</p>
            <button
              type="button"
              className="text-xs font-semibold text-copper-600"
              onClick={() => {
                void notificationApi.readAll().then(() =>
                  setNotifications(
                    notifications.map((n) => ({ ...n, isRead: true })),
                    0
                  )
                );
              }}
            >
              {t('notify.markAll')}
            </button>
          </div>
          <ul className="max-h-80 overflow-y-auto">
            {notifications.length === 0 ? (
              <li className="px-4 py-6 text-sm text-ink-400">{t('notify.empty')}</li>
            ) : (
              notifications.slice(0, 12).map((n) => {
                const semantic = resolveNotificationSemantic(n);
                const config = SEMANTIC_CONFIG[semantic];
                const Icon = config.icon;
                return (
                  <li key={n.id}>
                    <button
                      type="button"
                      className={cn(
                        'flex w-full items-start gap-3 px-4 py-3 text-left text-sm hover:bg-paper-100 transition-colors',
                        !n.isRead && 'bg-copper-50/40'
                      )}
                      onClick={() => {
                        const wasUnread = !n.isRead;
                        void notificationApi.read(n.id);
                        setNotifications(
                          notifications.map((item) => (item.id === n.id ? { ...item, isRead: true } : item)),
                          wasUnread ? Math.max(0, unread - 1) : unread
                        );
                        setOpen(false);
                        if (n.link) navigate(n.link);
                      }}
                    >
                      <div className={cn('relative mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border', config.badgeClass)}>
                        <Icon className={cn('h-3.5 w-3.5', config.iconClass)} />
                        {!n.isRead ? (
                          <span className={cn('absolute -top-0.5 -right-0.5 h-1.5 w-1.5 rounded-full ring-2 ring-white', config.dotClass)} />
                        ) : null}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="break-words font-semibold text-navy-800 leading-snug">{notificationTitle(t, n)}</p>
                        <p className="break-words text-xs text-ink-500 mt-0.5 line-clamp-2">{notificationMessage(t, n)}</p>
                      </div>
                    </button>
                  </li>
                );
              })
            )}
          </ul>
          <button
            type="button"
            className="w-full border-t border-navy-800/8 py-3 text-center text-sm font-semibold text-navy-800 hover:bg-paper-100"
            onClick={() => {
              setOpen(false);
              navigate(inboxPath(role));
            }}
          >
            {t('notify.viewAll')}
          </button>
        </div>
      ) : null}
    </div>
  );
}
