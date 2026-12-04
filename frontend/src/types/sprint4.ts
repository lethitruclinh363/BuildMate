export const REPAIR_CATEGORIES = [
  { value: 'PLUMBING', label: 'Ống nước' },
  { value: 'ELECTRIC', label: 'Điện' },
  { value: 'PAINTING', label: 'Sơn nhà' },
  { value: 'WATERPROOF', label: 'Chống thấm' },
  { value: 'TILE', label: 'Ốp lát' },
] as const;

export type RepairCategory = (typeof REPAIR_CATEGORIES)[number]['value'];
export type RequestStatus = 'PENDING' | 'ACCEPTED' | 'REJECTED' | 'COMPLETED' | 'CANCELLED';

export function canCreateQuotation(status?: RequestStatus | null) {
  return status === 'ACCEPTED';
}
export type MessageType = 'TEXT' | 'IMAGE' | 'VIDEO' | 'QUOTATION' | 'LOCATION';
export type QuotationStatus =
  | 'DRAFT'
  | 'SENT'
  | 'ACCEPTED'
  | 'REJECTED'
  | 'MODIFICATION_REQUEST';
export type QuoteItemType = 'MATERIAL' | 'LABOR';

export interface RepairRequest {
  id: string;
  code?: string;
  requestCode?: string;
  customerId: string;
  contractorId: string;
  storeId: string | null;
  category: RepairCategory | string;
  serviceName?: string;
  catalogServiceId?: string;
  title: string;
  description: string;
  preferredTimeUnit?: 'HOUR' | 'DAY' | null;
  preferredTimeValue?: number | null;
  images: string[];
  videos: string[];
  address: string;
  location: { type: 'Point'; coordinates: [number, number] };
  place?: { lat: number; lng: number; address?: string; label?: string } | null;
  locationConfirmed?: boolean;
  locationSource?: string;
  status: RequestStatus;
  roomId?: string | null;
  customer?: { id: string; name: string; avatar: string; phone: string } | null;
  contractor?: { id: string; name: string; avatar: string; phone: string } | null;
  store?: {
    id: string;
    name: string;
    address: string;
    contractorId?: string;
    storeType?: 'SERVICES' | 'MATERIALS' | 'BOTH';
  } | null;
  createdAt: string;
  updatedAt: string;
}

export interface QuotationItem {
  type: QuoteItemType;
  name: string;
  quantity: number;
  unit?: string;
  price: number;
  catalogId?: string | null;
}

export interface QuotationMaterialLine {
  name: string;
  specification?: string;
  unit?: string;
  quantity: number;
  notes?: string;
}

export interface Quotation {
  id: string;
  requestId: string;
  customerId: string;
  contractorId: string;
  roomId: string | null;
  items: QuotationItem[];
  materialList?: QuotationMaterialLine[];
  materialCost: number;
  laborCost: number;
  transportCost: number;
  totalCost: number;
  estimatedDays: number;
  note: string;
  modificationNote: string;
  status: QuotationStatus;
  materialListUnlocked?: boolean;
  orderId?: string | null;
  order?: { id?: string; _id?: string; orderCode?: string; status?: string; paymentStatus?: string } | null;
  depositPayment?: { id?: string; _id?: string; status?: string; amount?: number } | null;
  depositPaid?: boolean;
  createdAt: string;
}

export interface QuotationAcceptBundle extends Quotation {
  quotation?: Quotation;
  order?: { id?: string; _id?: string; paymentStatus?: string; status?: string } | null;
  payment?: { id?: string; status?: string } | null;
}

export interface ChatMessage {
  id: string;
  roomId: string;
  senderId: string;
  type: MessageType;
  content: string;
  location?: { lat: number; lng: number; address: string; label: string } | null;
  quotationId: string | null;
  quotation?: Quotation | null;
  read: boolean;
  createdAt: string;
}

export interface ChatRoom {
  id: string;
  customerId: string;
  contractorId: string;
  requestId: string;
  storeId?: string;
  roomKind?: 'CUSTOMER_CONTRACTOR' | 'CUSTOMER_MATERIAL_STORE';
  storeName?: string;
  storeAvatar?: string;
  lastMessage: string;
  lastMessageAt: string;
  otherUser?: { id: string; name: string; avatar: string; verified?: boolean } | null;
  customer?: { id: string; name: string; avatar: string; phone: string; verified?: boolean } | null;
  contractor?: { id: string; name: string; avatar: string; phone: string; verified?: boolean } | null;
  request?: RepairRequest | null;
  otherOnline?: boolean;
  customerOnline?: boolean;
  contractorOnline?: boolean;
}

export interface AppNotification {
  id: string;
  userId: string;
  title: string;
  message: string;
  type: string;
  isRead: boolean;
  link: string;
  meta?: Record<string, any>;
  semanticType?: string;
  createdAt: string;
}

export function repairCreatePath(contractorId: string, storeId?: string | null) {
  const q = new URLSearchParams({ contractorId });
  if (storeId) q.set('storeId', storeId);
  return `/customer/request/create?${q.toString()}`;
}

export function withAuthRedirect(path: string, role?: string | null) {
  if (!role) return `/login?next=${encodeURIComponent(path)}`;
  return path;
}
