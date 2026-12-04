const prefetched = new Set<string>();

const adminRouteLoaders: Record<string, () => Promise<unknown>> = {
  '/dashboard': () => import('@/pages/dashboard/AdminDashboardPage'),
  '/users': () => import('@/pages/users/AdminUserManagementPage'),
  '/contractors': () => import('@/contractors/ContractorsPage'),
  '/material-stores': () => import('@/contractors/ContractorsPage'),
  '/partners/contractors': () => import('@/pages/verification/AdminVerificationPage'),
  '/partners/stores': () => import('@/pages/verification/AdminVerificationPage'),
  '/orders': () => import('@/orders/OrdersPage'),
  '/payments': () => import('@/payments/PaymentsPage'),
  '/escrow': () => import('@/finance/EscrowPage'),
  '/commissions': () => import('@/commissions/CommissionPage'),
  '/reviews': () => import('@/reviews/ReviewsPage'),
  '/complaints': () => import('@/complaints/ComplaintsPage'),
  '/audit': () => import('@/audit/AuditPage'),
  '/settings': () => import('@/settings/SettingsPage'),
};

export function prefetchAdminRoute(path: string) {
  const cleanPath = path.split('?')[0].split('#')[0];
  if (prefetched.has(cleanPath)) return;

  const loader = adminRouteLoaders[cleanPath];
  if (loader) {
    prefetched.add(cleanPath);
    void loader().catch(() => {
      prefetched.delete(cleanPath);
    });
  }
}

export function prefetchAdminCommonRoutes() {
  const schedule = typeof window !== 'undefined' && 'requestIdleCallback' in window
    ? (cb: () => void) => (window as unknown as { requestIdleCallback: (fn: () => void) => void }).requestIdleCallback(cb)
    : (cb: () => void) => setTimeout(cb, 300);

  schedule(() => {
    ['/dashboard', '/users', '/orders', '/contractors', '/payments', '/escrow', '/complaints'].forEach(
      prefetchAdminRoute
    );
  });
}
