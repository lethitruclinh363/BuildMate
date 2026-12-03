import { api } from '@/services/api';
import { cached, invalidateCache } from '@/lib/cache';
import type {
  AdminStats,
  AnalyticsPayload,
  AuditLog,
  CommissionRule,
  Complaint,
  ComplaintStatus,
  OrderDetail,
  OrderPaymentsPayload,
  CustomerAccount,
  AdminUserAccount,
  AdminUsersPayload,
  AdminUserDetail,
  CustomerDetail,
  PartnerApplication,
  ReviewListPayload,
  VerificationStatus,
  AdminReviewSummary,
  AdminPartnerRating,
  AdminReviewItem,
  AdminMaterialOrderDetail,
  AdminOrderListItem,
} from '@/types/admin';
import type { ApiResponse, User } from '@/types/api';

export interface ServiceSuggestion {
  id: string;
  requesterName: string;
  teamName: string;
  description: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'CONVERTED' | string;
  adminNote: string;
  createdAt: string;
}

export interface AdminCatalogService {
  id: string;
  name: string;
  category: string;
  description?: string;
  type?: string;
  status: string;
  proposerName?: string;
}

export interface AdminCatalogPayload {
  stats: { total: number; active: number; inactive: number; proposals: number };
  items: AdminCatalogService[];
  proposals: AdminCatalogService[];
}

export interface AdminMaterialCategory {
  id: string | null;
  name: string;
  labels?: { vi?: string; en?: string };
  group: string;
  type: 'SYSTEM' | 'CUSTOM';
  status: string;
  createdAt?: string | null;
  locked?: boolean;
  storeName?: string | null;
  ownerId?: string | null;
}

export interface AdminMaterialCatalog {
  system: AdminMaterialCategory[];
  custom: AdminMaterialCategory[];
}

export interface AdminCatalogWrite {
  name: string;
  category: string;
  description?: string;
  status?: 'ACTIVE' | 'INACTIVE';
  acknowledgeSimilar?: boolean;
}

export interface AdminFinanceLedger {
  acceptedQuoteTotal: number;
  capturedDeposit: number;
  heldAmount: number;
  disputedAmount: number;
  refundPendingAmount: number;
  refundedAmount: number;
  payoutPendingAmount: number;
  paidOutAmount: number;
  platformFeePosted: number;
  materialGmv: number;
  mock?: boolean;
  platformFeeCompleted?: number;
  platformFeeCancelled?: number;
  platformFeeTotal?: number;
  contractorHoldCompleted?: number;
  contractorHoldCancelled?: number;
  contractorHoldTotal?: number;
  forfeitedDeposit?: number;
  settledCompletedDeposit?: number;
  simulatedRefundTotal?: number;
  pendingConnectionFees?: number;
  connectionFeesRecordedCount?: number;
  connectionFeesPendingCount?: number;
  connectionFeesReversedCount?: number;
}

export interface AdminEscrowRow {
  orderId: string;
  orderCode: string | null;
  customerId: string;
  customerName?: string | null;
  customerEmail?: string | null;
  contractorId: string;
  contractorName?: string | null;
  contractorEmail?: string | null;
  workStatus: string | null;
  accepted: boolean;
  paymentId: string;
  paymentStatus: string;
  paymentType: string;
  quoteTotal: number;
  depositAmount: number;
  platformFee: number;
  connectionFeeAmount?: number;
  recordedPlatformFee?: number;
  connectionFeeStatus?: 'PENDING' | 'RECORDED' | 'REVERSED';
  connectionFeeRecordedAt?: string | null;
  contractorHold: number;
  remainingAmount: number;
  remainingSettled: boolean;
  escrowStatus: string;
  mockRefundStatus?: string;
  refundableAmount?: number;
  revenueSource?: 'COMPLETED' | 'CANCELLED' | 'PENDING';
  commissionStatus?: 'POSTED' | 'REVERSED' | 'UNSETTLED';
  commissionId?: string | null;
  settledAt?: string | null;
  payoutStatus: string;
  refundedAmount: number;
  releasedAmount: number;
  cancelledBy?: string | null;
  cancelledAt?: string | null;
  cancelCase?: string | null;
  cancelReason?: string | null;
  openComplaint: boolean;
  complaint?: {
    id: string;
    reason: string;
    status: string;
    adminNote?: string | null;
  } | null;
  mock: boolean;
  actions: { canPayout: boolean; canRefund: boolean; payoutBlock: string | null; refundBlock: string | null };
}

function unwrap<T>(payload: ApiResponse<T>): T {
  const data = payload.data;
  if (Array.isArray(data) && payload.pagination) {
    (data as any).pagination = payload.pagination;
  }
  return data;
}

function bustCache<T>(value: T): T {
  invalidateCache();
  return value;
}

export const adminApi = {
  stats: () => cached('admin-stats', 60_000, async () => unwrap((await api.get<ApiResponse<AdminStats>>('/admin/stats')).data)),

  analytics: () =>
    cached('admin-analytics', 60_000, async () => unwrap((await api.get<ApiResponse<AnalyticsPayload>>('/admin/analytics')).data)),


  listUsers: async (params?: { page?: number; limit?: number; role?: string; status?: string; keyword?: string }) =>
    unwrap((await api.get<ApiResponse<AdminUsersPayload>>('/admin/users', { params })).data),

  getUser: async (id: string) =>
    unwrap((await api.get<ApiResponse<AdminUserDetail>>(`/admin/users/${id}`)).data),

  lockUser: async (id: string, reason?: string) =>
    bustCache(unwrap((await api.post<ApiResponse<{ success: boolean; message: string; user: AdminUserAccount }>>(`/admin/users/${id}/lock`, { reason })).data)),

  unlockUser: async (id: string, reason?: string) =>
    bustCache(unwrap((await api.post<ApiResponse<{ success: boolean; message: string; user: AdminUserAccount }>>(`/admin/users/${id}/unlock`, { reason })).data)),

  listCustomers: () =>
    cached('admin-customers', 60_000, async () =>
      unwrap((await api.get<ApiResponse<CustomerAccount[]>>('/admin/customers')).data)
    ),

  getCustomer: async (id: string) => unwrap((await api.get<ApiResponse<CustomerDetail>>(`/admin/customers/${id}`)).data),

  listVerifications: (status?: VerificationStatus | '', params?: { page?: number; limit?: number }) => {
    const key = `admin-verifications:${status || 'all'}:${params?.page || 1}:${params?.limit || 20}`;
    return cached(key, 60_000, async () =>
      unwrap(
        (
          await api.get<ApiResponse<PartnerApplication[]>>('/admin/verifications', {
            params: {
              ...(status ? { status } : {}),
              ...(params?.page ? { page: params.page } : {}),
              ...(params?.limit ? { limit: params.limit } : {}),
            },
          })
        ).data
      )
    );
  },

  getVerification: async (id: string) =>
    unwrap((await api.get<ApiResponse<PartnerApplication>>(`/admin/verifications/${id}`)).data),

  approve: async (id: string) =>
    bustCache(unwrap((await api.post<ApiResponse<PartnerApplication>>(`/admin/verifications/${id}/approve`)).data)),

  reject: async (id: string, reason: string) =>
    bustCache(
      unwrap((await api.post<ApiResponse<PartnerApplication>>(`/admin/verifications/${id}/reject`, { reason })).data)
    ),

  retakeEkyc: async (id: string, reason: string) =>
    bustCache(
      unwrap((await api.post<ApiResponse<PartnerApplication['ekyc']>>(`/admin/verifications/${id}/ekyc/retake`, { reason })).data)
    ),

  ekycFile: async (id: string, kind: string) => {
    const response = await api.get<Blob>(`/admin/verifications/${id}/ekyc/files/${kind}`, { responseType: 'blob' });
    return URL.createObjectURL(response.data);
  },

  verificationFile: async (id: string, documentId: string) => {
    const response = await api.get<Blob>(`/admin/verifications/${id}/documents/${documentId}/file`, {
      responseType: 'blob',
    });
    return URL.createObjectURL(response.data);
  },

  reviewCatalogService: async (id: string, decision: 'approve' | 'reject') =>
    bustCache(unwrap((await api.post<ApiResponse<{ id: string; status: string }>>(`/admin/service-catalog/${id}/review`, { decision })).data)),

  listCatalog: async (params?: { q?: string; category?: string; status?: string }) =>
    unwrap((await api.get<ApiResponse<AdminCatalogPayload>>('/admin/service-catalog', { params })).data),

  createCatalog: async (body: AdminCatalogWrite) =>
    bustCache(unwrap((await api.post<ApiResponse<AdminCatalogService>>('/admin/service-catalog', body)).data)),

  updateCatalog: async (id: string, body: AdminCatalogWrite) =>
    bustCache(unwrap((await api.patch<ApiResponse<AdminCatalogService>>(`/admin/service-catalog/${id}`, body)).data)),

  setCatalogStatus: async (id: string, status: 'ACTIVE' | 'INACTIVE') =>
    bustCache(unwrap((await api.patch<ApiResponse<AdminCatalogService>>(`/admin/service-catalog/${id}/status`, { status })).data)),

  listServiceSuggestions: async () =>
    unwrap((await api.get<ApiResponse<ServiceSuggestion[]>>('/service-suggestions')).data),

  rejectServiceSuggestion: async (id: string, adminNote: string) =>
    unwrap((await api.post<ApiResponse<ServiceSuggestion>>(`/service-suggestions/${id}/reject`, { adminNote })).data),

  convertServiceSuggestion: async (id: string, body: AdminCatalogWrite) =>
    bustCache(unwrap((await api.post<ApiResponse<{ suggestion: ServiceSuggestion; service: AdminCatalogService }>>(`/service-suggestions/${id}/convert`, body)).data)),

  listMaterialCategories: async () => unwrap((await api.get<ApiResponse<AdminMaterialCatalog>>('/admin/material-categories')).data),

  createMaterialCategory: async (name: string) =>
    bustCache(unwrap((await api.post<ApiResponse<AdminMaterialCategory>>('/admin/material-categories', { name })).data)),

  updateMaterialCategory: async (id: string, name: string) =>
    bustCache(unwrap((await api.patch<ApiResponse<AdminMaterialCategory>>(`/admin/material-categories/${id}`, { name })).data)),

  reviewMaterialCategory: async (id: string, decision: 'approve' | 'reject', reason?: string) =>
    bustCache(unwrap((await api.post<ApiResponse<AdminMaterialCategory>>(`/admin/material-categories/${id}/review`, { decision, reason })).data)),

  auditLogs: (params?: { action?: string; limit?: number; page?: number }) =>
    cached(`admin-audit:${JSON.stringify(params || {})}`, 60_000, async () =>
      unwrap((await api.get<ApiResponse<AuditLog[]>>('/admin/audit-logs', { params })).data)
    ),

  getCommissionRule: async () =>
    unwrap((await api.get<ApiResponse<CommissionRule>>('/admin/settings/commission')).data),

  setCommissionRule: async (body: { percentage: number; name?: string }) =>
    bustCache(unwrap((await api.patch<ApiResponse<CommissionRule>>('/admin/settings/commission', body)).data)),

  listComplaints: (status?: ComplaintStatus | '', params?: { page?: number; limit?: number }) => {
    const key = `admin-complaints:${status || 'all'}:${params?.page || 1}:${params?.limit || 20}`;
    return cached(key, 60_000, async () =>
      unwrap(
        (
          await api.get<ApiResponse<Complaint[]>>('/admin/complaints', {
            params: {
              ...(status ? { status } : {}),
              ...(params?.page ? { page: params.page } : {}),
              ...(params?.limit ? { limit: params.limit } : {}),
            },
          })
        ).data
      )
    );
  },

  patchComplaint: async (id: string, body: { status: ComplaintStatus; adminNote?: string; decision?: string; outcome?: string }) =>
    bustCache(unwrap((await api.patch<ApiResponse<Complaint>>(`/admin/complaints/${id}`, body)).data)),

  refundPayment: async (id: string, reason?: string) =>
    bustCache(
      unwrap((await api.post<ApiResponse<{ id: string; status: string }>>(`/admin/payments/${id}/refund`, { reason })).data)
    ),

  financeSummary: async () => unwrap((await api.get<ApiResponse<AdminFinanceLedger>>('/admin/finance/summary')).data),

  listEscrows: async (params?: { page?: number; limit?: number; status?: string; feeStatus?: string }) =>
    unwrap((await api.get<ApiResponse<AdminEscrowRow[]>>('/admin/finance/escrow', { params })).data),

  settleEscrow: async (orderId: string) =>
    bustCache(unwrap((await api.post<ApiResponse<{ mock: boolean }>>(`/admin/orders/${orderId}/escrow/settle`)).data)),

  refundEscrow: async (orderId: string, reason?: string) =>
    bustCache(
      unwrap((await api.post<ApiResponse<{ mock: boolean }>>(`/admin/orders/${orderId}/escrow/refund`, { reason })).data)
    ),

  listRepairOrders: (params?: { page?: number; limit?: number; status?: string }) => {
    const key = `admin-repair-orders:${params?.page || 1}:${params?.limit || 20}:${params?.status || 'all'}`;
    return cached(key, 60_000, async () =>
      unwrap((await api.get<ApiResponse<OrderDetail[]>>('/admin/orders', { params })).data)
    );
  },

  listOrders: async (params?: {
    orderType?: 'REPAIR' | 'MATERIAL';
    status?: string;
    search?: string;
    fromDate?: string;
    toDate?: string;
    sort?: 'newest' | 'oldest';
    page?: number;
    limit?: number;
  }) => {
    const res = await api.get<ApiResponse<AdminOrderListItem[]>>('/admin/orders', { params });
    return {
      items: res.data.data || [],
      pagination: res.data.pagination || { page: 1, limit: params?.limit || 20, total: (res.data.data || []).length, totalPages: 1, hasNextPage: false, hasPreviousPage: false },
      statistics: (res.data as any).meta?.statistics || { total: (res.data.data || []).length, completed: 0, cancelled: 0 },
    };
  },

  getMaterialOrder: async (id: string) =>
    unwrap((await api.get<ApiResponse<AdminMaterialOrderDetail>>(`/admin/material-orders/${id}`)).data),

  getOrder: async (id: string) => unwrap((await api.get<ApiResponse<OrderDetail>>(`/orders/${id}`)).data),

  getOrderPayments: async (orderId: string) =>
    unwrap((await api.get<ApiResponse<OrderPaymentsPayload>>(`/payments/order/${orderId}`)).data),

  getReviewsForUser: async (userId: string, targetType?: 'CONTRACTOR' | 'MATERIAL_STORE') =>
    unwrap(
      (
        await api.get<ApiResponse<ReviewListPayload>>(`/reviews/user/${userId}`, {
          params: targetType ? { targetType } : undefined,
        })
      ).data
    ),

  getReviewSummary: async () =>
    unwrap((await api.get<ApiResponse<AdminReviewSummary>>('/admin/reviews/summary')).data),

  getPartnerRatings: async (params?: { targetType?: string; search?: string }) =>
    unwrap((await api.get<ApiResponse<AdminPartnerRating[]>>('/admin/reviews/partners', { params })).data),

  listReviews: async (params?: {
    page?: number;
    limit?: number;
    targetType?: string;
    rating?: number | string;
    partnerId?: string;
    search?: string;
    sort?: string;
  }) => {
    const res = await api.get<ApiResponse<AdminReviewItem[]>>('/admin/reviews', { params });
    return {
      items: res.data.data || [],
      pagination: res.data.pagination || { page: 1, limit: 10, total: 0, totalPages: 1 },
    };
  },

  getReviewDetail: async (id: string) =>
    unwrap((await api.get<ApiResponse<AdminReviewItem>>(`/admin/reviews/${id}`)).data),

  getProfile: async () => unwrap((await api.get<ApiResponse<User>>('/admin/auth/me')).data),

  health: () =>
    cached('admin-health', 30_000, async () =>
      unwrap((await api.get<ApiResponse<{ service: string; time: string }>>('/health')).data)
    ),

  listNotifications: () =>
    cached('admin-notifications', 30_000, async () =>
      unwrap(
        (
          await api.get<
            ApiResponse<{
              items: Array<{
                id: string;
                title: string;
                message: string;
                type: string;
                isRead: boolean;
                createdAt: string;
                link?: string;
              }>;
              unread: number;
            }>
          >('/notifications')
        ).data
      )
    ),

  markNotificationsRead: async () =>
    bustCache(unwrap((await api.patch<ApiResponse<{ unread: number }>>('/notifications/read-all')).data)),

  markNotificationRead: async (id: string) => {
    const data = unwrap((await api.patch<ApiResponse<unknown>>(`/notifications/${id}/read`)).data);
    invalidateCache('admin-notifications');
    return data;
  },

  logout: async () => {
    await api.post('/admin/auth/logout');
  },
};
