import type { PaginationMeta } from './api';

export type VerificationStatus = 'DRAFT' | 'SUBMITTED' | 'APPROVED' | 'REJECTED';
export type DocumentType = 'BUSINESS_LICENSE' | 'CERTIFICATE' | 'CCCD_FRONT' | 'CCCD_BACK' | 'ID_CARD' | 'STORE_IMAGE' | 'PORTFOLIO';
export type ComplaintStatus = 'OPEN' | 'PROCESSING' | 'RESOLVED' | 'REJECTED';
export type OrderStatus =
  | 'REQUEST_CREATED'
  | 'QUOTATION_SENT'
  | 'QUOTATION_ACCEPTED'
  | 'DEPOSIT_PAID'
  | 'STARTED'
  | 'IN_PROGRESS'
  | 'COMPLETED'
  | 'CUSTOMER_ACCEPTED'
  | 'CANCELLED';
export type PaymentStatus = 'UNPAID' | 'PENDING' | 'PAID' | 'FAILED' | 'REFUNDED';

export interface VerificationDocument {
  _id: string;
  type: DocumentType;
  url: string;
  originalName: string;
  mimeType: string;
  size: number;
  uploadedAt: string;
}

export interface PartnerUser {
  id: string;
  name: string;
  email: string;
  phone: string;
  avatar: string;
  status: string;
  role?: string;
}

export interface PartnerApplication {
  id: string;
  userId: string;
  businessName: string;
  representativeName?: string;
  taxCode: string;
  address: string;
  city: string;
  lat?: number | null;
  lng?: number | null;
  latitude?: number | null;
  longitude?: number | null;
  locationConfirmed?: boolean;
  locationConfirmedAt?: string | null;
  locationApprovedAt?: string | null;
  locationSource?: string | null;
  providerRefId?: string | null;
  location?: { type?: string; coordinates?: number[] } | null;
  description: string;
  yearsExperience: number;
  weeklyHours?: {
    configured: boolean;
    days: { weekday: number; closed: boolean; open: string | null; close: string | null }[];
  } | null;
  serviceAreas: string[];
  materialCategories?: {
    name: string;
    type?: 'SYSTEM' | 'CUSTOM';
    categoryId?: string | null;
    status?: 'APPROVED' | 'PENDING_APPROVAL' | 'REJECTED' | 'ACTIVE';
    createdAt?: string | null;
  }[];
  services?: {
    category: string;
    name: string;
    type?: 'SYSTEM' | 'CUSTOM';
    serviceId?: string | null;
    status?: 'APPROVED' | 'PENDING_APPROVAL' | 'REJECTED' | 'ACTIVE';
    completionStatus?: 'INCOMPLETE' | 'COMPLETED' | null;
  }[];
  portfolio?: {
    avatar: string;
    teamLogo: string;
    workshop: string;
    construction: string[];
    certificates: string[];
    projects?: {
      id: string;
      serviceId: string;
      serviceNameSnapshot: string;
      description: string;
      images: string[];
    }[];
  };
  verificationStatus: VerificationStatus;
  documents: VerificationDocument[];
  rejectionReason: string;
  submittedAt: string | null;
  reviewedAt: string | null;
  createdAt: string;
  updatedAt: string;
  user: PartnerUser | null;
  ekyc?: {
    referenceCode?: string;
    status?: string;
    retakeReason?: string;
    ocr?: {
      idNumber?: string;
      fullName?: string;
      dateOfBirth?: string;
      gender?: string;
      hometown?: string;
      passed?: boolean;
    };
    liveness?: { passed?: boolean };
    faceMatch?: {
      decision?: string;
      matched?: boolean;
      distance?: number | null;
      threshold?: number | null;
    } | null;
  } | null;
  activation?: {
    activationStatus: 'INACTIVE' | 'LIVE' | 'PAUSED';
    percent: number;
    verificationStatus: string;
    visible: boolean;
  } | null;
  publicProfile?: {
    displayName?: string;
    description?: string;
    phone?: string;
    city?: string;
    address?: string;
    openingHours?: string;
    weeklyHours?: {
      configured: boolean;
      days: { weekday: number; closed: boolean; open: string | null; close: string | null }[];
    } | null;
    serviceAreas?: string[];
    showroomNote?: string;
    deliveryNote?: string;
    profileType?: 'STORE' | 'CONTRACTOR';
    verified?: boolean;
  } | null;
  store?: AdminPartnerStore | null;
  materials?: AdminPartnerMaterial[];
}

export interface AdminPartnerStore {
  id: string;
  name: string;
  description?: string;
  phone?: string;
  address?: string;
  city?: string;
  storeType?: string;
  coverImage?: string;
  avatar?: string;
  logo?: string;
  gallery?: string[];
  crewPhotos?: string[];
  showroomNote?: string;
  deliveryNote?: string;
  deliveryEnabled?: boolean;
  serviceAreas?: string[];
  serviceRadiusKm?: number;
  openingHours?: string;
  weeklyHours?: {
    configured: boolean;
    days: { weekday: number; closed: boolean; open: string | null; close: string | null }[];
  } | null;
  status?: string;
  rating?: number;
  reviewCount?: number;
  materialRating?: number;
  materialReviewCount?: number;
  lat?: number | null;
  lng?: number | null;
}

export interface AdminPartnerMaterial {
  id: string;
  name: string;
  category: string;
  unit: string;
  price: number;
  image?: string;
  isActive?: boolean;
  saleState?: string;
}

export interface AdminStats {
  pending: number;
  approved: number;
  rejected: number;
  draft: number;
}

export interface AnalyticsSeriesPoint {
  key: string;
  label: string;
  created?: number;
  completed?: number;
  gmv?: number;
  payment?: number;
  commission?: number;
  earning?: number;
  customer?: number;
  contractor?: number;
}

export interface AnalyticsPayload {
  users: {
    total: number;
    customer: number;
    contractor: number;
    admin: number;
    storeOwner?: number;
    liveContractor?: number;
    liveStore?: number;
  };
  orders: {
    total: number;
    completed: number;
    cancelled: number;
    inProgress?: number;
    materialTotal?: number;
    materialCompleted?: number;
    byStatus?: Record<string, number>;
  };
  finance: {
    revenue: number;
    gmv?: number;
    paidCount: number;
    commission: number;
    contractorEarning: number;
    capturedDeposits?: number;
    materialGmv?: number;
    materialCompleted?: number;
    materialPlatformRevenue?: number;
    ledger?: {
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
    };
  };
  reviews: { total: number; average: number };
  complaints: { total: number; open: number; processing: number; resolved: number; rejected: number };
  series?: {
    days7: AnalyticsSeriesPoint[];
    days30: AnalyticsSeriesPoint[];
    months12: AnalyticsSeriesPoint[];
    deltas?: {
      users: number;
      contractors: number;
      orders: number;
      gmv: number;
      commission: number;
    };
  };
}

export interface AuditLog {
  id: string;
  actorId: string | null;
  actorRole: string;
  action: string;
  entityType: string;
  entityId: string;
  meta: Record<string, unknown>;
  ip: string;
  createdAt: string;
  actor: { id: string; name: string; email: string; role: string } | null;
}

export interface CommissionRule {
  id: string;
  name: string;
  percentage: number;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Complaint {
  id: string;
  orderId: string;
  createdBy: string;
  againstUser: string;
  reason: string;
  description: string;
  attachments: string[];
  status: ComplaintStatus;
  adminNote: string;
  adminId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface Order {
  id: string;
  orderCode: string;
  quotationId: string;
  requestId: string;
  customerId: string;
  contractorId: string;
  storeId: string | null;
  title: string;
  description: string;
  amount: number;
  status: OrderStatus;
  paymentStatus: PaymentStatus;
  cancelReason?: string;
  cancelledAt?: string | null;
  completedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export type MaterialOrderStatus =
  | 'PENDING_PAYMENT'
  | 'PENDING_CONFIRMATION'
  | 'DEPOSIT_PAID'
  | 'CONFIRMED'
  | 'PREPARING'
  | 'READY_FOR_DELIVERY'
  | 'DELIVERING'
  | 'DELIVERED'
  | 'CUSTOMER_RECEIVED'
  | 'COMPLETED'
  | 'CANCELLED';

export interface MaterialOrderItem {
  materialId: string;
  nameSnapshot: string;
  imageSnapshot: string;
  unitSnapshot: string;
  priceSnapshot: number;
  quantity: number;
  lineTotal: number;
}

export interface MaterialOrder {
  id: string;
  orderCode: string;
  customerId: string;
  storeId: string;
  storeOwnerId: string;
  items: MaterialOrderItem[];
  deliveryAddress: string;
  deliveryLocation: { type: string; coordinates: number[] } | null;
  distanceKm: number;
  materialSubtotal: number;
  shippingFee: number;
  totalAmount: number;
  depositRateSnapshot: number;
  depositAmount: number;
  platformFeeRateSnapshot: number;
  platformFeeAmount: number;
  storeDepositAmount: number;
  remainingAmount: number;
  paymentStatus: PaymentStatus;
  status: MaterialOrderStatus;
  statusHistory: Array<{
    status: string;
    actorId: string | null;
    actorRole: string;
    note: string;
    createdAt: string;
  }>;
  customerNote: string;
  remainingSettledOffline: boolean;
  remainingSettledAt: string | null;
  createdAt: string;
  updatedAt: string;
  customer?: { id: string; name: string };
  storeName?: string;
}

export interface AdminMaterialOrderPayload {
  items: MaterialOrder[];
  pagination: {
    total: number;
    page: number;
    limit: number;
    pages: number;
  };
  stats: {
    orderCount: number;
    processingCount: number;
    deliveringCount: number;
    completedCount: number;
    cancelledCount: number;
    orderValue: number;
    collectedAmount: number;
    uncollectedAmount: number;
  };
}

export interface Payment {
  id: string;
  orderId: string;
  customerId: string;
  contractorId: string;
  amount: number;
  type: string;
  status: PaymentStatus;
  provider: string;
  transactionCode: string | null;
  metadata: Record<string, unknown>;
  paidAt: string | null;
  refundedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface OrderPaymentsPayload {
  summary: {
    status: PaymentStatus;
    amount: number;
    paidAmount: number;
    remainingAmount: number;
    due?: number;
    escrowStatus?: string | null;
    payoutStatus?: string | null;
    payoutAmount?: number | null;
    releasedAmount?: number | null;
    releasedAt?: string | null;
    isPaidOut?: boolean;
    depositAmount?: number | null;
    platformFee?: number | null;
    contractorHold?: number | null;
  };
  items: Payment[];
}

export interface AdminMaterialOrderItem {
  id: string;
  itemId: string;
  name: string;
  specification?: string;
  quantity: number;
  availableQty: number;
  unit: string;
  unitPrice: number;
  lineTotal: number;
  note?: string;
}

export interface AdminMaterialOrderDetail {
  id: string;
  _id?: string;
  orderCode: string;
  requestCode: string;
  title: string;
  status: 'CONFIRMED' | 'DELIVERED' | 'COMPLETED' | 'CANCELLED' | string;
  customer: {
    id: string;
    name: string;
    phone?: string;
    email?: string;
  };
  store: {
    id: string;
    name: string;
    phone?: string;
    address?: string;
  };
  siteAddress?: string;
  quote?: {
    id: string;
    status: string;
    items: AdminMaterialOrderItem[];
    materialAmount: number;
    deliveryFee: number;
    totalAmount: number;
    distanceKm?: number | null;
    note?: string;
    createdAt?: string;
    acceptedAt?: string;
  } | null;
  completion: {
    confirmedAt?: string | null;
    storeCompletedAt?: string | null;
    storeConfirmMethod?: 'MANUAL' | 'SYSTEM_AUTO' | string | null;
    customerCompletedAt?: string | null;
    customerConfirmMethod?: 'MANUAL' | 'SYSTEM_AUTO' | string | null;
    completedAt?: string | null;
  };
  review?: {
    id: string;
    rating: number;
    comment: string;
    images: string[];
    customerName: string;
    createdAt: string;
  } | null;
  createdAt: string;
  updatedAt: string;
}

export interface AdminOrderListItem {
  id: string;
  _id?: string;
  orderCode: string;
  requestCode?: string;
  title: string;
  customerId: string;
  customerName?: string;
  customerPhone?: string;
  customerEmail?: string;
  contractorId?: string;
  contractorName?: string;
  storeId?: string;
  storeName?: string;
  storePhone?: string;
  siteAddress?: string;
  storeAddress?: string;
  amount: number;
  totalAmount?: number;
  materialAmount?: number;
  deliveryFee?: number;
  itemsCount?: number;
  status: string;
  paymentStatus?: string;
  confirmedAt?: string | null;
  storeCompletedAt?: string | null;
  storeConfirmMethod?: string | null;
  customerCompletedAt?: string | null;
  customerConfirmMethod?: string | null;
  completedAt?: string | null;
  createdAt: string;
  updatedAt?: string;
}

export interface AdminOrdersStatistics {
  total: number;
  completed: number;
  cancelled: number;
}

export interface AdminOrdersPayload {
  items: AdminOrderListItem[];
  pagination: PaginationMeta;
  statistics: AdminOrdersStatistics;
}

export interface OrderDetail extends Order {
  payment: Payment | null;
  finance?: any;
  connectionFee?: {
    rate: number;
    amount: number;
    recordedAmount: number;
    status: 'PENDING' | 'RECORDED' | 'REVERSED';
    recordedAt: string | null;
    commissionId: string | null;
  } | null;
  escrow?: {
    status?: string;
    payoutStatus?: string;
    payoutAmount?: number;
    releasedAmount?: number;
    releasedAt?: string;
    [key: string]: any;
  } | null;
  escrowActions?: {
    canPayout: boolean;
    payoutBlock: string | null;
    canRefund: boolean;
    refundBlock: string | null;
  } | null;
  pendingComplaint?: { id: string; status?: string; reason?: string } | null;
  payoutStatus?: string;
  isPaidOut?: boolean;
  assignments: [];
  isMaterialOrder?: boolean;
  storeName?: string;
  customerName?: string;
  contractorName?: string;
  deliveryAddress?: string;
  statusHistory?: Array<{ status: string; actorRole?: string; createdAt?: string; note?: string }>;
}

export interface Review {
  id: string;
  orderId: string;
  customerId: string;
  targetUserId: string;
  targetType: 'CONTRACTOR' | 'MATERIAL_STORE';
  rating: number;
  comment: string;
  images: string[];
  createdAt: string;
}

export interface AdminReviewSummary {
  total: number;
  average: number;
  contractor: {
    total: number;
    average: number;
    distribution: {
      counts: Record<number, number>;
      percentages: Record<number, number>;
    };
  };
  store: {
    total: number;
    average: number;
    distribution: {
      counts: Record<number, number>;
      percentages: Record<number, number>;
    };
  };
  distribution: {
    counts: Record<number, number>;
    percentages: Record<number, number>;
  };
}

export interface AdminPartnerRating {
  partnerId: string;
  legacyPartnerId?: string;
  partnerName: string;
  partnerType: 'CONTRACTOR' | 'MATERIAL_STORE';
  email: string;
  phone: string;
  avatar: string;
  averageRating: number;
  totalReviews: number;
  distribution: Record<number, number>;
  latestReviewAt: string | null;
}

export interface AdminReviewItem {
  id: string;
  legacyId?: string;
  targetType: 'CONTRACTOR' | 'MATERIAL_STORE';
  rating: number;
  comment: string;
  contractorReply?: string;
  repliedAt?: string | null;
  reportedAt?: string | null;
  reportReason?: string;
  createdAt: string;
  customer: {
    id: string;
    legacyId?: string;
    name: string;
    email: string;
    phone?: string;
    avatar?: string;
  };
  partner: {
    id: string;
    legacyId?: string;
    name: string;
    email: string;
    phone?: string;
    avatar?: string;
    businessName?: string;
    storeName?: string;
  };
  order: {
    id: string;
    legacyId?: string;
    orderCode: string;
    title: string;
    status: string;
    kind: 'SERVICE' | 'MATERIAL';
  } | null;
  media: Array<{
    id: string;
    url: string;
    sortOrder: number;
  }>;
}

export interface AdminReviewListResponse {
  items: AdminReviewItem[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export interface ReviewListPayload {
  average: number;
  count: number;
  items: Review[];
}

export interface CustomerAccount {
  id: string;
  name: string;
  fullName?: string;
  email: string;
  phone: string;
  avatar?: string;
  role: 'CUSTOMER';
  status: string;
  city: string;
  createdAt: string;
}

export interface CustomerDetail {
  user: CustomerAccount;
  orders: Order[];
  reviews: Review[];
  complaints: Complaint[];
}

export interface DirectoryUser {
  id: string;
  name: string;
  email: string;
  phone: string;
  avatar: string;
  role: string;
  status: string;
  source: 'verification' | 'complaint' | 'order';
}

export interface AdminUserAccount {
  id: string;
  numericId?: string;
  name: string;
  fullName: string;
  email: string;
  phone: string;
  phoneNumber?: string;
  role: 'CUSTOMER' | 'CONTRACTOR' | 'MATERIAL_STORE_OWNER' | 'ADMIN' | string;
  status: 'ACTIVE' | 'BLOCKED' | 'PENDING_EMAIL' | 'PENDING_APPROVAL' | 'REJECTED' | 'INACTIVE' | string;
  accountStatus: string;
  avatar: string;
  emailVerified: boolean;
  tokenVersion?: number;
  createdAt: string;
  updatedAt: string;
  partnerStatus?: {
    businessName?: string;
    verificationStatus?: string;
    isLive?: boolean;
    isActive?: boolean;
    city?: string;
  };
  storeStatus?: {
    storeName?: string;
    isActive?: boolean;
    storeType?: string;
    city?: string;
  };
}

export interface AdminUsersPayload {
  items: AdminUserAccount[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  stats: {
    total: number;
    active: number;
    blocked: number;
    pending: number;
  };
}

export interface AdminUserDetail {
  user: AdminUserAccount;
  partnerProfile?: any;
  store?: any;
  counts: {
    repairOrders: number;
    materialOrders: number;
    complaints: number;
  };
  auditHistory: Array<{
    id: string;
    action: string;
    entityType: string;
    entityId: string;
    meta: Record<string, any>;
    ip: string;
    createdAt: string;
    actor?: { id: string; name: string; email: string; role: string } | null;
  }>;
}
