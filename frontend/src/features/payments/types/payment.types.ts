import type { PaginationMeta } from '@/types/user';

export type PaymentStatus = 'UNPAID' | 'PENDING' | 'PAID' | 'FAILED' | 'REFUNDED';
export type PaymentType = 'FULL_PAYMENT' | 'DEPOSIT' | 'FINAL_PAYMENT';

export interface Payment {
  id: string;
  orderId: string;
  customerId: string;
  contractorId: string;
  amount: number;
  type: PaymentType;
  status: PaymentStatus;
  provider: string;
  transactionCode: string | null;
  metadata: Record<string, unknown>;
  paidAt: string | null;
  refundedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PaymentSummary {
  status: PaymentStatus;
  amount: number;
  paidAmount: number;
  remainingAmount: number;
  due?: number;
  depositAmount?: number | null;
  platformFee?: number | null;
  contractorHold?: number | null;
  escrowStatus?: string | null;
  mock?: boolean;
}

export interface PaymentJobInfo {
  title: string;
  contractorName?: string;
  referenceCode: string;
  quotationId: string;
  requestId?: string;
  orderId?: string | null;
}

export interface OrderPaymentsPayload {
  summary: PaymentSummary;
  items: Payment[];
  job?: PaymentJobInfo;
}

export interface CheckoutResult {
  payment: Payment;
  order?: { id?: string; _id?: string; paymentStatus?: string; status?: string } | null;
  checkout?: {
    provider?: string;
    providerRef?: string;
    transactionCode?: string;
    redirectUrl?: string | null;
  };
  commission?: CommissionPublic | null;
  duplicated?: boolean;
}

export interface VnPayReturnResult {
  success: boolean;
  isPaid?: boolean;
  isPendingIpn?: boolean;
  responseCode?: string;
  code?: string;
  message?: string;
  payment?: Payment | null;
  orderId?: string | null;
  quotationId?: string | null;
}

export interface CommissionPublic {
  id: string;
  paymentId: string;
  orderId: string;
  contractorId: string;
  rateSnapshot: number;
  platformAmount: number;
  contractorAmount: number;
  status: 'POSTED' | 'REVERSED';
  createdAt: string;
  source?: 'COMPLETED' | 'CANCELLED';
  orderCode?: string | null;
  orderTitle?: string | null;
  quoteTotal?: number;
  depositAmount?: number;
  expectedContractorAmount?: number;
  actualPaidAmount?: number;
  payoutAdjustment?: number;
  payoutStatus?: 'PAID' | 'PENDING' | 'NONE';
  mockRefund?: boolean;
}

export interface EarningsPayload {
  totalRevenue: number;
  totalCommission: number;
  netEarning: number;
  expectedNetEarning?: number;
  earningCompleted?: number;
  earningCompensation?: number;
  reversedEarning?: number;
  unpaidEarning?: number;
  paidOutEarning?: number;
  completedJobsCount?: number;
  monthlyBreakdown?: Array<{ label: string; value: number }>;
  transactions: CommissionPublic[];
  allTransactions?: CommissionPublic[];
  items?: CommissionPublic[];
  pagination?: PaginationMeta;
}
