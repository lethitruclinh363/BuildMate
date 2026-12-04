import {
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Info,
  Clock,
  MessageSquare,
  Star,
  type LucideIcon,
} from 'lucide-react';

export type NotificationSemantic =
  | 'SUCCESS'
  | 'ERROR'
  | 'WARNING'
  | 'INFO'
  | 'PENDING'
  | 'NEW_MESSAGE'
  | 'NEW_REVIEW';

export interface SemanticConfig {
  icon: LucideIcon;
  iconClass: string;
  badgeClass: string;
  toastBorder: string;
  toastBg: string;
  titleClass: string;
  dotClass: string;
}

export const SEMANTIC_CONFIG: Record<NotificationSemantic, SemanticConfig> = {
  SUCCESS: {
    icon: CheckCircle2,
    iconClass: 'text-emerald-600',
    badgeClass: 'border-emerald-200 bg-emerald-50 text-emerald-600',
    toastBorder: 'border-emerald-200',
    toastBg: 'bg-white',
    titleClass: 'text-emerald-950',
    dotClass: 'bg-emerald-500',
  },
  ERROR: {
    icon: XCircle,
    iconClass: 'text-red-600',
    badgeClass: 'border-red-200 bg-red-50 text-red-600',
    toastBorder: 'border-red-200',
    toastBg: 'bg-white',
    titleClass: 'text-red-950',
    dotClass: 'bg-red-500',
  },
  WARNING: {
    icon: AlertTriangle,
    iconClass: 'text-amber-600',
    badgeClass: 'border-amber-300 bg-amber-50 text-amber-600',
    toastBorder: 'border-amber-300',
    toastBg: 'bg-white',
    titleClass: 'text-amber-950',
    dotClass: 'bg-amber-500',
  },
  INFO: {
    icon: Info,
    iconClass: 'text-blue-600',
    badgeClass: 'border-blue-200 bg-blue-50 text-blue-600',
    toastBorder: 'border-blue-200',
    toastBg: 'bg-white',
    titleClass: 'text-navy-800',
    dotClass: 'bg-blue-500',
  },
  PENDING: {
    icon: Clock,
    iconClass: 'text-slate-500',
    badgeClass: 'border-slate-200 bg-slate-50 text-slate-500',
    toastBorder: 'border-slate-200',
    toastBg: 'bg-white',
    titleClass: 'text-navy-800',
    dotClass: 'bg-slate-400',
  },
  NEW_MESSAGE: {
    icon: MessageSquare,
    iconClass: 'text-blue-600',
    badgeClass: 'border-blue-200 bg-blue-50 text-blue-600',
    toastBorder: 'border-blue-200',
    toastBg: 'bg-white',
    titleClass: 'text-navy-800',
    dotClass: 'bg-blue-500',
  },
  NEW_REVIEW: {
    icon: Star,
    iconClass: 'text-amber-500',
    badgeClass: 'border-amber-300 bg-amber-50 text-amber-500',
    toastBorder: 'border-amber-300',
    toastBg: 'bg-white',
    titleClass: 'text-navy-800',
    dotClass: 'bg-amber-400',
  },
};

/**
 * Resolves semantic category from explicit metadata, event type, or order status.
 * Never performs keyword/regex guessing on Vietnamese or English message text.
 */
export function resolveNotificationSemantic(item: {
  type?: string;
  meta?: Record<string, any>;
  semanticType?: string;
}): NotificationSemantic {
  if (!item) return 'INFO';

  const meta = item.meta || {};
  const explicit = (item.semanticType || meta.semanticType || '') as string;
  const upperExplicit = explicit.toUpperCase();
  if (upperExplicit in SEMANTIC_CONFIG) {
    return upperExplicit as NotificationSemantic;
  }

  const type = String(item.type || '').toUpperCase();
  const status = String(meta.status || '').toUpperCase();

  switch (type) {
    case 'PAYMENT_SUCCESS':
    case 'ORDER_COMPLETED':
    case 'CONTRACTOR_COMPLETED_JOB':
    case 'QUOTATION_ACCEPTED':
    case 'CONTRACTOR_ACCEPTED_JOB':
    case 'WELCOME':
      return 'SUCCESS';

    case 'PAYMENT_FAILED':
      return 'ERROR';

    case 'QUOTATION_REJECTED':
    case 'NEW_COMPLAINT':
    case 'COMPLAINT_UPDATED':
      return 'WARNING';

    case 'QUOTATION':
    case 'QUOTATION_MODIFY':
    case 'REQUEST':
      return 'PENDING';

    case 'NEW_REVIEW':
      return 'NEW_REVIEW';

    case 'MESSAGE':
      return 'NEW_MESSAGE';

    case 'PROGRESS_UPDATED':
    case 'CONTRACTOR_UPDATED_PROGRESS':
    case 'CONTRACTOR_STARTED_JOB':
      return 'INFO';

    case 'STATUS_UPDATE':
      if (status === 'COMPLETED' || status === 'CONFIRMED') {
        return 'SUCCESS';
      }
      if (status === 'DELIVERED' || status === 'QUOTED' || status === 'SENT' || status === 'PENDING') {
        return 'PENDING';
      }
      if (status === 'CANCELLED' || status === 'REJECTED') {
        return 'WARNING';
      }
      return 'INFO';

    default:
      if (status === 'COMPLETED' || status === 'CONFIRMED') {
        return 'SUCCESS';
      }
      if (status === 'CANCELLED' || status === 'REJECTED') {
        return 'WARNING';
      }
      return 'INFO';
  }
}
