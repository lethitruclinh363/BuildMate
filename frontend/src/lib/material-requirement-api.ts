import { api } from '@/lib/api';
import type { PaginationMeta } from '@/types/user';

export type MaterialRequirementItem = {
  id: string;
  name: string;
  specification?: string;
  unit?: string;
  quantity: number;
  notes?: string;
};

export type MaterialQuoteLine = {
  id: string;
  itemId: string;
  name: string;
  quantity: number;
  unit: string;
  unitPrice: number;
  availableQty: number;
  note?: string;
};

export type MaterialQuote = {
  id: string;
  storeId: string;
  status: string;
  deliveryFee: number;
  distanceKm?: number | null;
  note?: string;
  items: MaterialQuoteLine[];
  acceptedAt?: string;
  createdAt?: string;
  updatedAt?: string;
};

export type DeliveryEstimate = {
  isConfigured: boolean;
  deliveryEnabled: boolean;
  distanceKm: number | null;
  distanceMethod: 'ROAD' | 'AIR' | null;
  distanceLabel: string;
  serviceRadiusKm: number;
  freeDeliveryRadiusKm: number;
  baseDeliveryFee: number;
  deliveryFeePerKm: number;
  deliveryFee: number;
  isDeliverable: boolean;
  reason?: string;
  deliveryNote?: string;
};

export type MaterialRequirementList = {
  id: string;
  requestId: string;
  contractorId: string;
  contractorName?: string;
  customerId?: string;
  customerName?: string;
  orderId?: string;
  orderCode?: string;
  orderStatus?: string;
  roomId?: string;
  chatSynced?: boolean;
  siteAddress?: string;
  siteLat?: number | null;
  siteLng?: number | null;
  requestTitle?: string;
  storeId?: string;
  storeName?: string;
  storeLat?: number | null;
  storeLng?: number | null;
  storeAddress?: string;
  storeDeliveryEnabled?: boolean | null;
  storeServiceRadiusKm?: number | null;
  storeFreeDeliveryRadiusKm?: number | null;
  storeBaseDeliveryFee?: number | null;
  storeDeliveryFeePerKm?: number | null;
  storeDeliveryNote?: string;
  deliveryEstimate?: DeliveryEstimate | null;
  status: string;
  rejectReason?: string;
  rejectedBy?: 'STORE' | 'CUSTOMER' | string | null;
  rejectedAt?: string;
  confirmedAt?: string;
  storeCompletedAt?: string | null;
  storeConfirmMethod?: string | null;
  customerCompletedAt?: string | null;
  customerConfirmMethod?: string | null;
  completedAt?: string | null;
  hasReviewed?: boolean;
  review?: any;
  note?: string;
  title?: string;
  parentListId?: string;
  kind?: 'SOURCE' | 'SAVED' | 'REQUEST';
  requestCode?: string;
  items: MaterialRequirementItem[];
  quotes: MaterialQuote[];
  createdAt?: string;
  updatedAt?: string;
};

export const MRL_NEXT_FULFILLMENT: Record<string, 'PREPARING' | 'DELIVERING' | 'DELIVERED'> = {
  CONFIRMED: 'PREPARING',
  PREPARING: 'DELIVERING',
  DELIVERING: 'DELIVERED',
};

export function isMrlFulfillment(status?: string) {
  return Boolean(status && (MRL_NEXT_FULFILLMENT[status] || status === 'DELIVERED'));
}

export function quoteLineAmount(line: Pick<MaterialQuoteLine, 'quantity' | 'unitPrice' | 'availableQty'>) {
  const qty = Number(line.availableQty != null ? line.availableQty : line.quantity) || 0;
  return qty * Number(line.unitPrice || 0);
}

export function quoteTotalOf(quote: Pick<MaterialQuote, 'items' | 'deliveryFee'>) {
  const lines = (quote.items || []).reduce((sum, line) => sum + quoteLineAmount(line), 0);
  return lines + Number(quote.deliveryFee || 0);
}

export type EligibleStore = {
  storeId: string;
  name: string;
  city?: string;
  sampleMaterial?: string;
  samplePrice?: number;
  matchedItemIds: string[];
};

export type CatalogMatch = {
  materialId: string;
  name: string;
  unit: string;
  price: number;
  stock: number;
  storeId: string;
  storeName: string;
  city?: string;
  image?: string;
};

export interface MaterialRequirementQueryParams {
  repairRequestId?: string;
  page?: number;
  limit?: number;
  status?: string;
  search?: string;
  storeId?: string;
  sort?: string;
}

export type MaterialRequirementStoreOption = {
  id: string;
  name: string;
};

export type MaterialRequirementMinePayload =
  | MaterialRequirementList[]
  | { items: MaterialRequirementList[]; stores?: MaterialRequirementStoreOption[] };

export function normalizeMaterialRequirementLists(
  raw: MaterialRequirementMinePayload | null | undefined
): MaterialRequirementList[] {
  if (!raw) return [];
  if (Array.isArray(raw)) return raw;
  if ('items' in raw && Array.isArray(raw.items)) return raw.items;
  return [];
}

type Envelope<T> = {
  data: T;
  message?: string;
  pagination?: PaginationMeta;
  meta?: { stores?: MaterialRequirementStoreOption[] };
};

export const materialRequirementApi = {
  create: (body: { requestId: string; note?: string; items?: Partial<MaterialRequirementItem>[] }) =>
    api.post<Envelope<MaterialRequirementList>>('/material-requirements', body),
  createDirect: (body: {
    storeId: string;
    title?: string;
    note?: string;
    items: Array<{ name: string; specification?: string; unit?: string; quantity: number; notes?: string }>;
  }) => api.post<Envelope<MaterialRequirementList>>('/material-requirements/direct', body),
  mine: <T = MaterialRequirementList[]>(params?: MaterialRequirementQueryParams) =>
    api.get<Envelope<T>>('/material-requirements', {
      silent: true,
      params,
    }),
  get: (id: string) => api.get<Envelope<MaterialRequirementList>>(`/material-requirements/${id}`, { silent: true }),
  addItem: (id: string, body: Partial<MaterialRequirementItem>) =>
    api.post<Envelope<MaterialRequirementList>>(`/material-requirements/${id}/items`, body),
  updateItem: (id: string, itemId: string, body: Partial<MaterialRequirementItem>) =>
    api.patch<Envelope<MaterialRequirementList>>(`/material-requirements/${id}/items/${itemId}`, body),
  removeItem: (id: string, itemId: string) =>
    api.delete<Envelope<MaterialRequirementList>>(`/material-requirements/${id}/items/${itemId}`),
  save: (id: string) => api.post<Envelope<MaterialRequirementList>>(`/material-requirements/${id}/save`, {}),
  updateSaved: (id: string, body: { title?: string; note?: string }) =>
    api.patch<Envelope<MaterialRequirementList>>(`/material-requirements/${id}`, body),
  send: (id: string, storeId: string) =>
    api.post<Envelope<MaterialRequirementList>>(`/material-requirements/${id}/send`, { storeId }),
  sendToCustomer: (id: string) =>
    api.post<Envelope<MaterialRequirementList>>(`/material-requirements/${id}/send-to-customer`, {}),
  cancel: (id: string) => api.post<Envelope<MaterialRequirementList>>(`/material-requirements/${id}/cancel`, {}),
  catalog: (id: string) =>
    api.get<Envelope<CatalogMatch[]>>(`/material-requirements/${id}/catalog-matches`, { silent: true }),
  eligibleStores: (id: string) =>
    api.get<Envelope<EligibleStore[]>>(`/material-requirements/${id}/eligible-stores`, { silent: true }),
  quote: (id: string, body: { items: Array<{ itemId: string; unitPrice: number; availableQty: number; note?: string }>; deliveryFee?: number; distanceKm?: number; note?: string }) =>
    api.post<Envelope<MaterialRequirementList>>(`/material-requirements/${id}/quotes`, body),
  confirm: (id: string) => api.post<Envelope<MaterialRequirementList>>(`/material-requirements/${id}/confirm`, {}),
  storeComplete: (id: string) =>
    api.post<Envelope<MaterialRequirementList>>(`/material-requirements/${id}/store-complete`, {}),
  customerComplete: (id: string) =>
    api.post<Envelope<MaterialRequirementList>>(`/material-requirements/${id}/customer-complete`, {}),
  reject: (id: string, body?: { reason?: string }) =>
    api.post<Envelope<MaterialRequirementList>>(`/material-requirements/${id}/reject`, body || {}),
  fulfill: (id: string, status: 'PREPARING' | 'DELIVERING' | 'DELIVERED') =>
    api.patch<Envelope<MaterialRequirementList>>(`/material-requirements/${id}/fulfillment`, { status }),
};
