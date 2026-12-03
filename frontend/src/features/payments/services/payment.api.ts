import { api } from '@/lib/api';
import type { ApiResponse } from '@/types/user';
import type { CheckoutResult, EarningsPayload, OrderPaymentsPayload, VnPayReturnResult } from '../types/payment.types';

export const paymentApi = {
  byOrder: (orderId: string) => api.get<ApiResponse<OrderPaymentsPayload>>(`/payments/order/${orderId}`),
  byQuotation: (quotationId: string) =>
    api.get<ApiResponse<OrderPaymentsPayload>>(`/payments/quotation/${quotationId}`),
  checkout: (id: string, method = 'VNPAY', extra: { termsAccepted?: boolean; termsVersion?: string; returnUrl?: string } = {}) =>
    api.post<ApiResponse<CheckoutResult>>(`/payments/${id}/checkout`, { method, ...extra }),
  vnpayReturn: (search: string) => {
    const qs = search.startsWith('?') ? search.slice(1) : search;
    return api.get<ApiResponse<VnPayReturnResult>>(`/payments/vnpay/return?${qs}`);
  },
};

export const earningsApi = {
  mine: (params?: { page?: number; limit?: number }) =>
    api.get<ApiResponse<EarningsPayload>>('/contractor/earnings', { params }),
};
