import { api } from '@/lib/api';
import type { ApiResponse, PaginationMeta } from '@/types/user';

export type PartnerCustomerMode = 'contractor' | 'store';

export type CustomerFilter = 'all' | 'new' | 'ongoing' | 'completed' | 'pending_request';
export type CustomerSort = 'latest' | 'oldest' | 'name_asc' | 'requests_desc';

export interface PartnerCustomerStats {
  totalCustomers: number;
  newCustomers: number;
  ongoingCustomers: number;
  completedCustomers: number;
}

export interface PartnerCustomerItem {
  id: string;
  fullName: string;
  avatar: string;
  email: string;
  phoneNumber: string;
  isNew: boolean;
  firstInteractionAt: string | null;
  lastInteractionAt: string | null;
  // Contractor fields
  repairRequestsCount?: number;
  pendingRequestsCount?: number;
  quotationsCount?: number;
  ongoingOrdersCount?: number;
  completedOrdersCount?: number;
  // Store fields
  materialRequestsCount?: number;
  confirmedTransactionsCount?: number;
  pendingQuoteRequestsCount?: number;
}

export interface PartnerCustomerListPayload {
  items: PartnerCustomerItem[];
  stats: PartnerCustomerStats;
  pagination: PaginationMeta;
}

export interface CustomerBasicDetail {
  id: string;
  fullName: string;
  avatar: string;
  email: string;
  phoneNumber: string;
  firstInteractionAt: string | null;
  lastInteractionAt: string | null;
}

export interface ContractorCustomerDetail {
  customer: CustomerBasicDetail;
  summary: {
    repairRequestsCount: number;
    pendingRequestsCount: number;
    quotationsCount: number;
    ongoingOrdersCount: number;
    completedOrdersCount: number;
  };
  repairRequests: Array<{
    id: string;
    code: string;
    title: string;
    serviceName: string;
    category: string;
    address: string;
    status: string;
    quotedAmount: number | null;
    createdAt: string | null;
  }>;
  orders: Array<{
    id: string;
    orderCode: string;
    title: string;
    serviceName: string;
    address: string;
    amount: number;
    status: string;
    paymentStatus: string;
    createdAt: string | null;
    completedAt: string | null;
  }>;
  payments: Array<{
    id: string;
    orderId: string;
    orderCode: string;
    amount: number;
    paymentType: string;
    status: string;
    paidAt: string | null;
    refundedAt: string | null;
    createdAt: string | null;
  }>;
}

export interface StoreCustomerDetail {
  customer: CustomerBasicDetail;
  summary: {
    materialRequestsCount: number;
    pendingQuoteCount: number;
    quotedCount: number;
    confirmedCount: number;
    completedCount: number;
  };
  materialRequests: Array<{
    id: string;
    code: string;
    title: string;
    itemsCount: number;
    sourceType: 'CONTRACTOR' | 'CUSTOMER';
    address: string;
    status: string;
    quoteTotal: number | null;
    quoteStatus: string | null;
    createdAt: string | null;
  }>;
  materialQuotes: Array<{
    id: string;
    listId: string;
    listCode: string;
    listTitle: string;
    itemsCount: number;
    deliveryFee: number;
    totalAmount: number;
    status: string;
    createdAt: string | null;
  }>;
}

function basePath(mode: PartnerCustomerMode) {
  return mode === 'contractor' ? '/contractor/customers' : '/material-store/customers';
}

export const partnerCustomersApi = {
  list: (
    mode: PartnerCustomerMode,
    params: {
      search?: string;
      filter?: CustomerFilter;
      sort?: CustomerSort;
      page?: number;
      limit?: number;
    }
  ) => api.get<ApiResponse<PartnerCustomerListPayload>>(basePath(mode), { params }),

  detail: <T = ContractorCustomerDetail | StoreCustomerDetail>(
    mode: PartnerCustomerMode,
    customerId: string
  ) => api.get<ApiResponse<T>>(`${basePath(mode)}/${customerId}`),
};
