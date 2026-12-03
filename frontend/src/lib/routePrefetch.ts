/**
 * Route prefetch registry.
 * Preloads route JavaScript chunks on idle or on navigation hover
 * so that subsequent route transitions resolve instantly without triggering Suspense.
 */

const prefetched = new Set<string>();

const routeLoaders: Record<string, () => Promise<unknown>> = {
  // Customer Routes
  '/customer/explore': () => import('@/pages/customer/ExplorePage'),
  '/customer/request/create': () => import('@/pages/customer/CreateRepairRequestPage'),
  '/customer/request/history': () => import('@/pages/customer/RequestHistoryPage'),
  '/customer/chat': () => import('@/pages/chat/ChatPage'),
  '/customer/orders': () => import('@/pages/customer/CustomerOrdersPage'),
  '/customer/reviews': () => import('@/features/reviews/pages/CustomerReviewsPage'),
  '/customer/complaints': () => import('@/features/complaints/pages/CustomerComplaintsPage'),
  '/customer/notifications': () => import('@/pages/notifications/NotificationsPage'),
  '/customer/profile': () => import('@/pages/profile/ProfilePage'),
  '/customer/material-lists': () => import('@/pages/customer/CustomerMaterialListsPage'),

  // Contractor Routes
  '/contractor/requests': () => import('@/pages/contractor/ContractorRequestsPage'),
  '/contractor/orders': () => import('@/pages/contractor/ContractorOrdersPage'),
  '/contractor/earnings': () => import('@/features/analytics/pages/ContractorEarningsPage'),
  '/contractor/chat': () => import('@/pages/chat/ChatPage'),
  '/contractor/services': () => import('@/pages/contractor/ContractorServicesPage'),
  '/contractor/verification': () => import('@/pages/contractor/ContractorVerificationPage'),
  '/contractor/reviews': () => import('@/features/reviews/pages/ContractorReviewsPage'),
  '/contractor/notifications': () => import('@/pages/notifications/NotificationsPage'),
  '/contractor/profile/edit': () => import('@/pages/contractor/ContractorPublicProfilePage'),

  // Material Store Routes
  '/store/material-requests': () => import('@/pages/store/StoreMaterialRequestsPage'),
  '/store/products': () => import('@/pages/store/StoreMaterialsPage'),
  '/store/materials': () => import('@/pages/store/StoreCategoriesPage'),
  '/store/chat': () => import('@/pages/chat/ChatPage'),
  '/store/verification': () => import('@/pages/store/StoreVerificationPage'),
  '/store/reviews': () => import('@/pages/store/StoreReviewsPage'),
  '/store/notifications': () => import('@/pages/notifications/NotificationsPage'),
  '/store/profile': () => import('@/pages/profile/ProfilePage'),
};

export function prefetchRoute(path: string) {
  const cleanPath = path.split('?')[0].split('#')[0];
  if (prefetched.has(cleanPath)) return;

  const loader = routeLoaders[cleanPath];
  if (loader) {
    prefetched.add(cleanPath);
    void loader().catch(() => {
      prefetched.delete(cleanPath);
    });
  }
}

/**
 * Preloads common routes for a role during browser idle time.
 */
export function prefetchRoleRoutes(role?: string | null) {
  if (!role) return;

  const schedule = typeof window !== 'undefined' && 'requestIdleCallback' in window
    ? (cb: () => void) => (window as unknown as { requestIdleCallback: (fn: () => void) => void }).requestIdleCallback(cb)
    : (cb: () => void) => setTimeout(cb, 300);

  schedule(() => {
    if (role === 'CUSTOMER') {
      ['/customer/explore', '/customer/orders', '/customer/request/history', '/customer/chat', '/customer/profile'].forEach(
        prefetchRoute
      );
    } else if (role === 'CONTRACTOR') {
      [
        '/contractor/requests',
        '/contractor/orders',
        '/contractor/earnings',
        '/contractor/chat',
        '/contractor/services',
        '/contractor/profile/edit',
      ].forEach(prefetchRoute);
    } else if (role === 'MATERIAL_STORE_OWNER' || role === 'STORE') {
      ['/store/material-requests', '/store/products', '/store/chat', '/store/materials'].forEach(prefetchRoute);
    }
  });
}
