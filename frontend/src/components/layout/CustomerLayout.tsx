import { Suspense, useEffect, useMemo } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { LogOut } from 'lucide-react';
import { Logo } from '@/components/brand/Logo';
import { LanguageSwitcher } from '@/components/common/LanguageSwitcher';
import { Avatar } from '@/components/ui/Avatar';
import { Dropdown } from '@/components/ui/Dropdown';
import { NotificationBell } from '@/features/notification/components/NotificationBell';
import { OrderRealtimeListener } from '@/features/orders/components/OrderRealtimeListener';
import { FinanceRealtimeListener } from '@/features/payments/components/FinanceRealtimeListener';
import { customerNav } from '@/components/layout/roleNav';
import { useAuth } from '@/context/AuthContext';
import { mediaUrl } from '@/lib/partner-api';
import { cn } from '@/lib/cn';
import { useI18n } from '@/locales';
import { PageContentSkeleton } from '@/components/feedback/PageContentSkeleton';
import { prefetchRoute, prefetchRoleRoutes } from '@/lib/routePrefetch';

const BOTTOM_PATHS = [
  '/customer/dashboard',
  '/customer/explore',
  '/customer/request/history',
  '/customer/orders',
  '/customer/profile',
];

/** Marketplace shell cho khách hàng: header trên desktop, thanh dưới trên mobile. */
export function CustomerLayout() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const { currentUser: user, logout } = useAuth();
  const items = useMemo(() => customerNav(t), [t]);
  const bottom = items.filter((item) => BOTTOM_PATHS.includes(item.to));
  const exploreView = pathname === '/customer/explore';

  useEffect(() => {
    prefetchRoleRoutes('CUSTOMER');
  }, []);

  if (!user) return null;

  return (
    <div className={cn('min-h-screen bg-[#F8FAFC]', exploreView && 'explore-customer flex min-h-dvh flex-col overflow-x-hidden')}>
      <header className="sticky top-0 z-40 border-b border-slate-200/80 bg-white/95 backdrop-blur-md shadow-xs">
        <div className="mx-auto flex h-16 w-full max-w-[1440px] items-center justify-between gap-2 px-4 sm:px-6">
          <div className="flex shrink-0 items-center">
            <Logo to="/customer/dashboard" />
          </div>

          <nav className="hidden min-w-0 flex-1 items-center justify-center gap-1 overflow-x-auto no-scrollbar px-2 py-1 md:flex xl:gap-1.5">
            {items
              .filter((item) => item.to !== '/customer/profile' && item.to !== '/customer/notifications')
              .map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  onMouseEnter={() => prefetchRoute(item.to)}
                  className={({ isActive }) =>
                    cn(
                      'shrink-0 whitespace-nowrap rounded-full px-3 py-1.5 text-xs transition-colors xl:px-3.5 xl:text-sm',
                      isActive
                        ? 'bg-navy-800 text-white font-semibold shadow-xs'
                        : 'text-slate-600 hover:bg-slate-100/80 hover:text-navy-800 font-medium'
                    )
                  }
                >
                  {item.label}
                </NavLink>
              ))}
          </nav>

          <div className="flex shrink-0 items-center gap-2">
            <LanguageSwitcher variant="light" placement="customer-header" className="hidden sm:inline-flex" />
            <NotificationBell />
            <Dropdown
              trigger={
                <button type="button" className="rounded-full ring-2 ring-transparent transition hover:ring-navy-800/10" aria-label={t('profile.menu')}>
                  <Avatar name={user.name} src={mediaUrl(user.avatar)} />
                </button>
              }
              items={[
                { label: t('nav.customer.profile'), onSelect: () => navigate('/customer/profile') },
                { label: t('nav.customer.reviews'), onSelect: () => navigate('/customer/reviews') },
                { label: t('nav.customer.complaints'), onSelect: () => navigate('/customer/complaints') },
                { label: t('nav.customer.alerts'), onSelect: () => navigate('/customer/notifications') },
                {
                  label: t('common.logout'),
                  danger: true,
                  onSelect: () => {
                    void logout().then(() => navigate('/login', { replace: true }));
                  },
                },
              ]}
            />
            <button
              type="button"
              className="hidden items-center gap-1 rounded-full p-2 text-sm text-slate-500 transition-colors hover:bg-slate-100 hover:text-navy-800 md:inline-flex"
              title={t('common.logout')}
              aria-label={t('common.logout')}
              onClick={() => void logout().then(() => navigate('/login', { replace: true }))}
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </header>

      <main
        className={
          exploreView
            ? 'w-full flex-1 overflow-x-hidden px-0 pt-0 pb-24 md:pb-8'
            : 'mx-auto w-full max-w-6xl px-4 py-6 sm:py-8 pb-24 md:pb-12'
        }
      >
        <OrderRealtimeListener />
        <FinanceRealtimeListener />
        <Suspense fallback={<PageContentSkeleton variant="customer" />}>
          <Outlet />
        </Suspense>
      </main>

      <nav className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-200/80 bg-white/95 backdrop-blur-md shadow-lift md:hidden">
        <ul className="grid grid-cols-5">
          {bottom.map((item) => (
            <li key={item.to}>
              <NavLink
                to={item.to}
                end={item.end}
                onMouseEnter={() => prefetchRoute(item.to)}
                onTouchStart={() => prefetchRoute(item.to)}
                className={({ isActive }) =>
                  cn(
                    'flex flex-col items-center gap-1 px-1 py-2 text-[10px] transition-colors',
                    isActive ? 'font-semibold text-navy-800' : 'font-medium text-slate-400 hover:text-slate-600'
                  )
                }
              >
                <item.icon className="h-5 w-5" />
                <span className="truncate">{item.label}</span>
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  );
}
