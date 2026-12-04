import { api } from '@/lib/api';
import type { ApiResponse } from '@/types/user';
import type { Complaint, ComplaintCounts, ComplaintQueryParams } from '../types/complaint.types';

export const complaintApi = {
  create: (body: { orderId: string; againstUser: string; reason: string; description: string }) =>
    api.post<ApiResponse<Complaint>>('/complaints', body),
  mine: (params?: ComplaintQueryParams) =>
    api.get<ApiResponse<Complaint[]> & { meta?: { counts?: ComplaintCounts } }>('/complaints/my', { params }),
  getById: (id: string) =>
    api.get<ApiResponse<Complaint>>(`/complaints/${id}`),
};
