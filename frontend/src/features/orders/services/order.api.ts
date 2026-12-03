import { api } from '@/lib/api';
import type { ApiResponse } from '@/types/user';
import type {
  Order,
  OrderDetail,
  ProgressStatus,
  ProgressSubmitResult,
  ProgressUpdate,
} from '../types/order.types';

export interface OrderQueryParams {
  page?: number;
  limit?: number;
  status?: string;
  search?: string;
  timeRange?: string;
  sort?: string;
}

export const orderApi = {
  customer: (params?: OrderQueryParams) =>
    api.get<ApiResponse<Order[]>>('/orders/customer', { params }),
  contractor: (params?: OrderQueryParams) =>
    api.get<ApiResponse<Order[]>>('/orders/contractor', { params }),
  get: (id: string) => api.get<ApiResponse<OrderDetail>>(`/orders/${id}`),
  progress: (id: string) => api.get<ApiResponse<ProgressUpdate[]>>(`/orders/${id}/progress`),
  complete: (id: string) => api.post<ApiResponse<{ order: Order }>>(`/orders/${id}/complete`),
  settleEscrow: (id: string) => api.post<ApiResponse<{ order: Order }>>(`/orders/${id}/settle-escrow`),
  cancel: (id: string, reason?: string) =>
    api.post<ApiResponse<Order>>(`/orders/${id}/cancel`, { reason }),
  contractorDecline: (id: string, body: { reason: string; description?: string }) =>
    api.post<ApiResponse<{ complaint: any; order: Order }>>(`/orders/${id}/contractor-decline`, body),
  contractorIssue: (id: string, body: { reason: string; description: string; attachments?: string[] }) =>
    api.post<ApiResponse<{ complaint: any; order: Order }>>(`/orders/${id}/contractor-issue`, body),
  addProgress: (id: string, body: { status: ProgressStatus; description: string; images?: File[] }) => {
    const form = new FormData();
    form.append('status', body.status);
    form.append('description', body.description);
    (body.images || []).forEach((file) => form.append('images', file));
    return api.post<ApiResponse<ProgressSubmitResult>>(`/orders/${id}/progress`, form, { timeout: 60000 });
  },
};
