export type ComplaintStatus = 'OPEN' | 'PROCESSING' | 'RESOLVED' | 'REJECTED';

export interface ComplaintCounts {
  open: number;
  processing: number;
  resolved: number;
  rejected: number;
  total: number;
}

export interface ComplaintQueryParams {
  page?: number;
  limit?: number;
  status?: string;
  type?: string;
  search?: string;
  sort?: string;
}

export interface Complaint {
  id: string;
  pgId?: number;
  code?: string;
  orderId: string;
  orderCode?: string;
  orderTitle?: string;
  orderStatus?: string;
  contractorName?: string;
  contractorId?: string;
  customerName?: string;
  customerId?: string;
  createdByName?: string;
  createdByRole?: string;
  againstUserName?: string;
  againstUserRole?: string;
  createdBy: string;
  againstUser: string;
  reason: string;
  description: string;
  attachments: string[];
  status: ComplaintStatus;
  adminNote: string;
  adminId: string | null;
  decision?: string | null;
  outcome?: string | null;
  depositAmount?: number;
  depositStatus?: string;
  refundStatus?: string | null;
  refundedAmount?: number;
  refundDate?: string | null;
  isMyRequest?: boolean;
  senderType?: 'CUSTOMER' | 'CONTRACTOR';
  complaintType?: string;
  createdAt: string;
  updatedAt: string;
}
