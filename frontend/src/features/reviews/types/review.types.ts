export type ReviewTargetType = 'CONTRACTOR' | 'MATERIAL_STORE';

export interface Review {
  id: string;
  orderId?: string;
  materialOrderId?: string;
  materialRequirementId?: string;
  customerId: string;
  targetUserId: string;
  targetType: ReviewTargetType;
  rating: number;
  comment: string;
  images: string[];
  createdAt: string;
  customerName?: string;
  customerAvatar?: string;
  jobTitle?: string;
  orderCode?: string;
  orderStatus?: string;
  contractorReply?: string;
  repliedAt?: string | null;
  reported?: boolean;
}

export interface ReviewListPayload {
  average: number;
  count: number;
  distribution?: Record<string, number>;
  items: Review[];
  total?: number;
  page?: number;
  pageSize?: number;
}

export interface CustomerReviewItem {
  id: string;
  itemType: 'UNREVIEWED' | 'REVIEWED';
  orderId: string;
  materialRequirementId?: string;
  orderCode: string;
  title: string;
  targetUserId: string;
  targetType: ReviewTargetType;
  targetName: string;
  targetAvatar?: string;
  rating?: number;
  comment?: string;
  images?: string[];
  contractorReply?: string;
  repliedAt?: string | null;
  date: string;
  createdAt: string;
}

export interface CustomerReviewsQuery {
  status?: 'all' | 'unreviewed' | 'reviewed';
  search?: string;
  targetType?: string;
  sort?: 'newest' | 'oldest';
  page?: number;
  limit?: number;
}

export interface CustomerReviewsCounts {
  unreviewed: number;
  reviewed: number;
  total: number;
}
