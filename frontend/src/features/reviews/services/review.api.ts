import { api } from '@/lib/api';
import type { ApiResponse, PaginationMeta } from '@/types/user';
import type {
  CustomerReviewItem,
  CustomerReviewsCounts,
  CustomerReviewsQuery,
  Review,
  ReviewListPayload,
  ReviewTargetType,
} from '../types/review.types';

export const reviewApi = {
  mine: (params?: CustomerReviewsQuery) =>
    api.get<ApiResponse<CustomerReviewItem[]> & { pagination?: PaginationMeta; meta?: { counts?: CustomerReviewsCounts } }>('/reviews/mine', { params }),
  create: (body: { orderId?: string; materialRequirementId?: string; targetUserId?: string; targetType?: ReviewTargetType; rating: number; comment?: string; images?: string[] }) =>
    api.post<ApiResponse<Review>>('/reviews', body),
  uploadImage: (file: File) => {
    const form = new FormData();
    form.append('file', file);
    return api.post<ApiResponse<{ url: string }>>('/uploads/reviews', form, {
      headers: { 'Content-Type': 'multipart/form-data' },
      timeout: 30000,
    });
  },
  forUser: (
    userId: string,
    targetType?: ReviewTargetType,
    params?: { rating?: number; sort?: 'newest' | 'oldest'; page?: number; pageSize?: number; hasImages?: boolean; hasComments?: boolean }
  ) =>
    api.get<ApiResponse<ReviewListPayload>>(`/reviews/user/${userId}`, {
      params: { ...(targetType ? { targetType } : {}), ...params },
    }),
  contractorReviews: (params: { rating?: number; sort?: 'newest' | 'oldest'; page?: number; pageSize?: number }) =>
    api.get<ApiResponse<ReviewListPayload>>('/contractor/reviews', { params }),
  storeReviews: (params: { rating?: number; sort?: 'newest' | 'oldest'; page?: number; pageSize?: number }) =>
    api.get<ApiResponse<ReviewListPayload>>('/material-store/reviews', { params }),
  reply: (id: string, reply: string) => api.post<ApiResponse<Review>>(`/reviews/${id}/reply`, { reply }),
  report: (id: string, reason: string) => api.post<ApiResponse<{ reported: boolean }>>(`/reviews/${id}/report`, { reason }),
};
