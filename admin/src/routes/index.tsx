import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { GuestOnly, ProtectedRoute, RoleGuard } from '@/auth/ProtectedRoute';
import { AdminLayout } from '@/layouts/AdminLayout';
import { Spinner } from '@/components/Spinner';

const AdminLoginPage = lazy(() => import('@/pages/login/AdminLoginPage').then((m) => ({ default: m.AdminLoginPage })));
const AdminDashboardPage = lazy(() => import('@/pages/dashboard/AdminDashboardPage').then((m) => ({ default: m.AdminDashboardPage })));
const AdminUserManagementPage = lazy(() => import('@/pages/users/AdminUserManagementPage').then((m) => ({ default: m.AdminUserManagementPage })));
const UserDetailPage = lazy(() => import('@/users/UserDetailPage').then((m) => ({ default: m.UserDetailPage })));
const ContractorsPage = lazy(() => import('@/contractors/ContractorsPage').then((m) => ({ default: m.ContractorsPage })));
const MaterialStoresPage = lazy(() => import('@/contractors/ContractorsPage').then((m) => ({ default: m.MaterialStoresPage })));
const ContractorProfilePage = lazy(() => import('@/partners/PartnerDetailPage').then((m) => ({ default: m.ContractorProfilePage })));
const StoreProfilePage = lazy(() => import('@/partners/PartnerDetailPage').then((m) => ({ default: m.StoreProfilePage })));
const AdminVerificationPage = lazy(() => import('@/pages/verification/AdminVerificationPage').then((m) => ({ default: m.AdminVerificationPage })));
const OrdersPage = lazy(() => import('@/orders/OrdersPage').then((m) => ({ default: m.OrdersPage })));
const OrderDetailPage = lazy(() => import('@/orders/OrderDetailPage').then((m) => ({ default: m.OrderDetailPage })));
const PaymentsPage = lazy(() => import('@/payments/PaymentsPage').then((m) => ({ default: m.PaymentsPage })));
const EscrowPage = lazy(() => import('@/finance/EscrowPage').then((m) => ({ default: m.EscrowPage })));
const CommissionPage = lazy(() => import('@/commissions/CommissionPage').then((m) => ({ default: m.CommissionPage })));
const ReviewsPage = lazy(() => import('@/reviews/ReviewsPage').then((m) => ({ default: m.ReviewsPage })));
const ComplaintsPage = lazy(() => import('@/complaints/ComplaintsPage').then((m) => ({ default: m.ComplaintsPage })));
const ComplaintDetailPage = lazy(() => import('@/complaints/ComplaintDetailPage').then((m) => ({ default: m.ComplaintDetailPage })));
const AuditPage = lazy(() => import('@/audit/AuditPage').then((m) => ({ default: m.AuditPage })));
const SettingsPage = lazy(() => import('@/settings/SettingsPage').then((m) => ({ default: m.SettingsPage })));
const PolicyListPage = lazy(() => import('@/policies/PolicyListPage').then((m) => ({ default: m.PolicyListPage })));
const PolicyFormPage = lazy(() => import('@/policies/PolicyFormPage').then((m) => ({ default: m.PolicyFormPage })));
const PolicyDetailPage = lazy(() => import('@/policies/PolicyDetailPage').then((m) => ({ default: m.PolicyDetailPage })));
const PolicyHistoryPage = lazy(() => import('@/policies/PolicyHistoryPage').then((m) => ({ default: m.PolicyHistoryPage })));
const ForbiddenPage = lazy(() => import('@/components/ForbiddenPage').then((m) => ({ default: m.ForbiddenPage })));
const NotFoundPage = lazy(() => import('@/components/NotFoundPage').then((m) => ({ default: m.NotFoundPage })));
const ServiceCatalogPage = lazy(() => import('@/pages/catalog/ServiceCatalogPage').then((m) => ({ default: m.ServiceCatalogPage })));
const AdminNotificationsPage = lazy(() => import('@/pages/notifications/AdminNotificationsPage').then((m) => ({ default: m.AdminNotificationsPage })));

export function AppRouter() {
  return (
    <Suspense fallback={<div className="flex h-64 items-center justify-center"><Spinner /></div>}>
      <Routes>
        <Route element={<GuestOnly />}>
          <Route path="/login" element={<AdminLoginPage />} />
        </Route>

        <Route element={<ProtectedRoute />}>
          <Route element={<RoleGuard />}>
            <Route element={<AdminLayout />}>
              <Route path="/" element={<Navigate to="/dashboard" replace />} />
              <Route path="/dashboard" element={<AdminDashboardPage />} />
              <Route path="/users" element={<AdminUserManagementPage />} />
              <Route path="/users/:id" element={<UserDetailPage />} />
              <Route path="/contractors" element={<ContractorsPage />} />
              <Route path="/contractors/:id/profile" element={<ContractorProfilePage />} />
              <Route path="/material-stores" element={<MaterialStoresPage />} />
              <Route path="/material-stores/:id/profile" element={<StoreProfilePage />} />
              <Route path="/stores/:id/profile" element={<StoreProfilePage />} />
              <Route path="/partners/contractors" element={<AdminVerificationPage actor="CONTRACTOR" />} />
              <Route path="/partners/stores" element={<AdminVerificationPage actor="MATERIAL_STORE_OWNER" />} />
              <Route path="/verification" element={<Navigate to="/partners/contractors" replace />} />
              <Route path="/verifications" element={<Navigate to="/partners/contractors" replace />} />
              <Route path="/orders" element={<OrdersPage />} />
              <Route path="/material-orders" element={<Navigate to="/orders" replace />} />
              <Route path="/material-orders/:id" element={<Navigate to="/orders" replace />} />
              <Route path="/services" element={<ServiceCatalogPage />} />
              <Route path="/orders/:id" element={<OrderDetailPage />} />
              <Route path="/payments" element={<PaymentsPage />} />
              <Route path="/escrow" element={<EscrowPage />} />
              <Route path="/commission" element={<CommissionPage />} />
              <Route path="/reviews" element={<ReviewsPage />} />
              <Route path="/complaints" element={<ComplaintsPage />} />
              <Route path="/complaints/:id" element={<ComplaintDetailPage />} />
              <Route path="/analytics" element={<Navigate to="/dashboard" replace />} />
              <Route path="/audit" element={<AuditPage />} />
              <Route path="/settings" element={<SettingsPage />} />
              <Route path="/notifications" element={<AdminNotificationsPage />} />
              <Route path="/policies" element={<PolicyListPage />} />
              <Route path="/policies/new" element={<PolicyFormPage mode="create" />} />
              <Route path="/policies/:id/edit" element={<PolicyFormPage mode="edit" />} />
              <Route path="/policies/:id/history" element={<PolicyHistoryPage />} />
              <Route path="/policies/:id" element={<PolicyDetailPage />} />
            </Route>
          </Route>
        </Route>

        <Route path="/403" element={<ForbiddenPage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </Suspense>
  );
}
