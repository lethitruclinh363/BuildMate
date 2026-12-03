import type { Complaint, ComplaintStatus } from '../types/complaint.types';

export function formatAdminNote(adminNote?: string): string {
  if (!adminNote) return '';
  return adminNote
    .replace(/\[REFUND_APPROVED\]/gi, '')
    .replace(/\[REFUND_COMPLETED\]/gi, '')
    .replace(/\[REFUND_REJECTED\]/gi, '')
    .replace(/\[CONTRACTOR_DECLINE\]/gi, '')
    .replace(/\[CANCELLED\]/gi, '')
    .trim();
}

export function getComplaintTitle(complaint: Complaint, t?: (path: string, vars?: any) => string): string {
  const reason = (complaint.reason || '').trim();
  const lower = reason.toLowerCase();

  if (lower.includes('hủy') || lower.includes('cancel')) {
    return t ? t('complaint.cancelRequestTitle') : 'Yêu cầu hủy công việc';
  }
  if (lower.includes('sự cố') || lower.includes('issue')) {
    return t ? t('complaint.issueReportTitle') : 'Báo sự cố thi công';
  }
  if (lower.includes('hoàn cọc') || reason === 'PAYMENT' || lower.includes('thanh toán')) {
    return t ? t('complaint.refundRequestTitle') : 'Yêu cầu hoàn cọc';
  }
  if (reason === 'QUALITY' || lower.includes('chất lượng')) {
    return t ? t('complaint.qualityIssueTitle') : 'Vấn đề chất lượng thi công';
  }
  if (reason === 'DELAY' || lower.includes('tiến độ')) {
    return t ? t('complaint.delayIssueTitle') : 'Vấn đề tiến độ thi công';
  }
  if (reason === 'CONDUCT' || lower.includes('thái độ')) {
    return t ? t('complaint.conductIssueTitle') : 'Vấn đề thái độ phục vụ';
  }
  if (reason === 'SAFETY' || lower.includes('an toàn')) {
    return t ? t('complaint.safetyIssueTitle') : 'Vấn đề an toàn thi công';
  }

  // Remove square brackets, dashes, etc.
  const cleaned = reason.replace(/^\[.*?\]\s*/, '').replace(/^[-—–\s]+/, '').trim();
  if (cleaned && cleaned !== '-') {
    return cleaned;
  }

  return t ? t('complaint.supportRequestTitle') : 'Yêu cầu hỗ trợ';
}

export function getComplaintDescription(complaint: Complaint, t?: (path: string, vars?: any) => string): string {
  const desc = (complaint.description || '').trim();
  if (desc && desc !== '-') {
    return desc.replace(/^\[.*?\]\s*/, '').trim();
  }
  const reason = (complaint.reason || '').trim();
  const cleanedReason = reason.replace(/^\[.*?\]\s*/, '').trim();
  if (cleanedReason && cleanedReason !== '-') {
    return cleanedReason;
  }
  return t ? t('complaint.pendingSupportDesc') : 'Đang chờ xử lý từ bộ phận hỗ trợ khách hàng.';
}

export function getComplaintResolutionSummary(
  complaint: Complaint,
  t?: (path: string, vars?: any) => string,
  locale = 'vi'
): string {
  const cleanNote = formatAdminNote(complaint.adminNote);
  const isContractorRequest = complaint.senderType === 'CONTRACTOR' || (complaint.reason || '').toLowerCase().includes('hủy');
  const isRefunded = complaint.refundStatus === 'REFUNDED' || complaint.depositStatus === 'REFUNDED';
  const isRefundApproved = complaint.decision === 'REFUND_APPROVED' || (complaint.adminNote || '').toUpperCase().includes('REFUND_APPROVED');
  const amountStr = complaint.refundedAmount || complaint.depositAmount
    ? ` (${new Intl.NumberFormat(locale === 'en' ? 'en-US' : 'vi-VN').format(complaint.refundedAmount || complaint.depositAmount || 0)} đ)`
    : '';

  if (isContractorRequest) {
    if (complaint.status === 'OPEN') {
      return t ? t('complaint.contractorCancelSummaryOpen') : 'Đội thợ đã gửi yêu cầu hủy công việc. BuildMate đang xem xét yêu cầu.';
    }
    if (complaint.status === 'PROCESSING') {
      if (isRefundApproved && !isRefunded) {
        return t ? t('complaint.contractorCancelSummaryRefundApproved') : 'Yêu cầu hủy đã được chấp thuận. Khoản tiền cọc đang chờ xử lý hoàn lại.';
      }
      return t ? t('complaint.contractorCancelSummaryProcessing') : 'BuildMate đang trong quá trình xem xét yêu cầu hủy công việc.';
    }
    if (complaint.status === 'RESOLVED') {
      if (isRefunded) {
        return t ? t('complaint.contractorCancelSummaryRefunded', { amount: amountStr }) : `Yêu cầu hủy đã được giải quyết. Hệ thống đã ghi nhận hoàn cọc mô phỏng${amountStr}.`;
      }
      const base = t ? t('complaint.contractorCancelSummaryResolved') : 'Yêu cầu hủy đã được chấp thuận và hoàn tất xử lý.';
      return cleanNote ? `${base} ${cleanNote}` : base;
    }
    if (complaint.status === 'REJECTED') {
      const base = t ? t('complaint.contractorCancelSummaryRejected') : 'Yêu cầu hủy không được chấp thuận.';
      return cleanNote ? `${base} ${cleanNote}` : base;
    }
  } else {
    // Customer filed complaint
    if (complaint.status === 'OPEN') {
      return t ? t('complaint.customerComplaintSummaryOpen') : 'Đang chờ quản trị viên tiếp nhận xử lý.';
    }
    if (complaint.status === 'PROCESSING') {
      if (isRefundApproved && !isRefunded) {
        return t ? t('complaint.contractorCancelSummaryRefundApproved') : 'Yêu cầu đã được chấp thuận. Khoản tiền cọc đang chờ xử lý hoàn lại.';
      }
      return t ? t('complaint.customerComplaintSummaryProcessing') : 'Quản trị viên đang xem xét hồ sơ và phối hợp giải quyết khiếu nại.';
    }
    if (complaint.status === 'RESOLVED') {
      if (isRefunded) {
        return t ? t('complaint.contractorCancelSummaryRefunded', { amount: amountStr }) : `Yêu cầu đã được giải quyết. Hệ thống đã ghi nhận hoàn cọc mô phỏng${amountStr}.`;
      }
      const base = t ? t('complaint.customerComplaintSummaryResolved') : 'Khiếu nại đã được giải quyết.';
      return cleanNote ? `${base} ${cleanNote}` : base;
    }
    if (complaint.status === 'REJECTED') {
      const base = t ? t('complaint.customerComplaintSummaryRejected') : 'Khiếu nại không được chấp thuận.';
      return cleanNote ? `${base} ${cleanNote}` : base;
    }
  }

  return cleanNote || (t ? t('complaint.customerComplaintSummaryDefault') : 'Đang chờ cập nhật từ ban quản trị.');
}

export type StepperState = 'completed' | 'current' | 'pending' | 'success' | 'rejected';

export interface StepInfo {
  label: string;
  state: StepperState;
}

export function getComplaintStepper(
  status: ComplaintStatus,
  t?: (path: string, vars?: any) => string
): [StepInfo, StepInfo, StepInfo] {
  const lblReceived = t ? t('complaint.stepReceived') : 'Đã tiếp nhận';
  const lblProcessing = t ? t('complaint.stepProcessing') : 'Đang xử lý';
  const lblConclusion = t ? t('complaint.stepConclusion') : 'Kết luận';

  if (status === 'OPEN') {
    return [
      { label: lblReceived, state: 'completed' },
      { label: lblProcessing, state: 'pending' },
      { label: lblConclusion, state: 'pending' },
    ];
  }
  if (status === 'PROCESSING') {
    return [
      { label: lblReceived, state: 'completed' },
      { label: lblProcessing, state: 'current' },
      { label: lblConclusion, state: 'pending' },
    ];
  }
  if (status === 'RESOLVED') {
    return [
      { label: lblReceived, state: 'completed' },
      { label: lblProcessing, state: 'completed' },
      { label: lblConclusion, state: 'success' },
    ];
  }
  // REJECTED
  return [
    { label: lblReceived, state: 'completed' },
    { label: lblProcessing, state: 'completed' },
    { label: lblConclusion, state: 'rejected' },
  ];
}

export function formatVnd(amount?: number, locale = 'vi'): string {
  if (!amount && amount !== 0) return '—';
  return `${new Intl.NumberFormat(locale === 'en' ? 'en-US' : 'vi-VN').format(amount)} đ`;
}
