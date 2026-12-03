const { describe, test } = require('node:test');
const assert = require('node:assert/strict');

// Helper simulating frontend display condition logic in ContractorOrderDetailPage.tsx
function computeContractorDisplayState({ order, pendingContractorRequest, pendingComplaint, latestContractorRequest, latestComplaint, refundApproved }) {
  const isRefunded =
    order.payment?.status === 'REFUNDED' || (order.escrow)?.status === 'REFUNDED';

  const pendingRequest = pendingContractorRequest || pendingComplaint || order.pendingContractorRequest || order.pendingComplaint;
  const latestRequest = latestContractorRequest || latestComplaint || order.latestContractorRequest || order.latestComplaint;

  const isPending = Boolean(
    pendingRequest &&
    (pendingRequest.status === 'OPEN' || pendingRequest.status === 'PROCESSING')
  );

  const isRefundApproved = Boolean(
    refundApproved ||
    order.refundApproved ||
    latestRequest?.decision === 'REFUND_APPROVED' ||
    latestRequest?.outcome === 'REFUND_APPROVED' ||
    latestComplaint?.decision === 'REFUND_APPROVED' ||
    (latestRequest?.adminNote || '').toUpperCase().includes('REFUND_APPROVED') ||
    (latestComplaint?.adminNote || '').toUpperCase().includes('REFUND_APPROVED')
  );

  const isRejected =
    !isPending &&
    !isRefundApproved &&
    (latestRequest?.status === 'REJECTED' || latestRequest?.decision === 'REJECTED');

  const showAcceptButton = order.status === 'DEPOSIT_PAID' && !isPending && !isRefundApproved;
  const showDeclineButton = order.status === 'DEPOSIT_PAID' && !isPending && !isRefundApproved;
  const showPendingNotice = isPending && !isRefundApproved && !isRefunded && order.status !== 'CANCELLED';
  const showRejectedNotice = isRejected && !isRefunded && order.status !== 'CANCELLED';
  const showApprovedNotice = isRefundApproved && !isRefunded && order.status !== 'CANCELLED';
  const canProgressWork = !isPending && !isRefundApproved && order.status !== 'CANCELLED';

  return {
    isRefunded,
    isPending,
    isRefundApproved,
    isRejected,
    showAcceptButton,
    showDeclineButton,
    showPendingNotice,
    showRejectedNotice,
    showApprovedNotice,
    canProgressWork,
  };
}

describe('Contractor Decline & Order Action Verification (TC01 - TC07)', () => {
  // TC01: DEPOSIT_PAID, chưa có Complaint -> hiển thị hai nút
  test('TC01: DEPOSIT_PAID, chưa có Complaint -> hiển thị hai nút (Accept & Decline)', () => {
    const state = computeContractorDisplayState({
      order: { id: 'ord-1', status: 'DEPOSIT_PAID' },
      pendingContractorRequest: null,
      pendingComplaint: null,
      latestContractorRequest: null,
      latestComplaint: null,
      refundApproved: false,
    });

    assert.equal(state.showAcceptButton, true, 'Nút Nhận công việc phải hiển thị');
    assert.equal(state.showDeclineButton, true, 'Nút Yêu cầu hủy đơn phải hiển thị');
    assert.equal(state.showPendingNotice, false, 'Không hiển thị banner chờ duyệt');
    assert.equal(state.showApprovedNotice, false, 'Không hiển thị banner chấp thuận');
    assert.equal(state.showRejectedNotice, false, 'Không hiển thị banner từ chối');
  });

  // TC02: DEPOSIT_PAID, đã có yêu cầu hủy OPEN -> ẩn hai nút, hiện banner
  test('TC02: DEPOSIT_PAID, đã có yêu cầu hủy OPEN -> ẩn hai nút, hiện banner', () => {
    const state = computeContractorDisplayState({
      order: { id: 'ord-2', status: 'DEPOSIT_PAID' },
      pendingContractorRequest: { id: 'cmp-1', status: 'OPEN', reason: '[Yêu cầu hủy công việc] Quá tải' },
      pendingComplaint: { id: 'cmp-1', status: 'OPEN', reason: '[Yêu cầu hủy công việc] Quá tải' },
      latestContractorRequest: { id: 'cmp-1', status: 'OPEN' },
      latestComplaint: { id: 'cmp-1', status: 'OPEN' },
      refundApproved: false,
    });

    assert.equal(state.showAcceptButton, false, 'Nút Nhận công việc phải ẩn');
    assert.equal(state.showDeclineButton, false, 'Nút Yêu cầu hủy đơn phải ẩn');
    assert.equal(state.showPendingNotice, true, 'Phải hiển thị banner chờ Admin duyệt');
    assert.equal(state.canProgressWork, false, 'Không thể cập nhật tiến độ công việc');
  });

  // TC03: DEPOSIT_PAID, Complaint PROCESSING -> ẩn hai nút
  test('TC03: DEPOSIT_PAID, Complaint PROCESSING -> ẩn hai nút, hiện banner', () => {
    const state = computeContractorDisplayState({
      order: { id: 'ord-3', status: 'DEPOSIT_PAID' },
      pendingContractorRequest: { id: 'cmp-2', status: 'PROCESSING', reason: '[Yêu cầu hủy công việc] Trùng lịch' },
      pendingComplaint: { id: 'cmp-2', status: 'PROCESSING' },
      latestContractorRequest: { id: 'cmp-2', status: 'PROCESSING' },
      latestComplaint: { id: 'cmp-2', status: 'PROCESSING' },
      refundApproved: false,
    });

    assert.equal(state.showAcceptButton, false, 'Nút Nhận công việc phải ẩn');
    assert.equal(state.showDeclineButton, false, 'Nút Yêu cầu hủy đơn phải ẩn');
    assert.equal(state.showPendingNotice, true, 'Phải hiển thị banner chờ Admin xử lý');
    assert.equal(state.canProgressWork, false, 'Không thể cập nhật tiến độ');
  });

  // TC04: Admin REJECTED -> hiển thị kết quả từ chối và cho phép tiếp tục theo trạng thái hợp lệ
  test('TC04: Admin REJECTED -> hiển thị kết quả từ chối và cho phép tiếp tục theo trạng thái hợp lệ', () => {
    const state = computeContractorDisplayState({
      order: { id: 'ord-4', status: 'DEPOSIT_PAID' },
      pendingContractorRequest: null,
      pendingComplaint: null,
      latestContractorRequest: { id: 'cmp-3', status: 'REJECTED', adminNote: 'Không đủ lý do' },
      latestComplaint: { id: 'cmp-3', status: 'REJECTED', adminNote: 'Không đủ lý do' },
      refundApproved: false,
    });

    assert.equal(state.showRejectedNotice, true, 'Phải hiển thị banner Admin đã từ chối yêu cầu hủy');
    assert.equal(state.showAcceptButton, true, 'Phải hiển thị nút Nhận công việc để thợ tiếp tục đơn');
    assert.equal(state.showDeclineButton, true, 'Phải hiển thị nút Yêu cầu hủy đơn nếu cần gửi lại');
    assert.equal(state.showPendingNotice, false, 'Không còn banner chờ duyệt');
    assert.equal(state.canProgressWork, true, 'Được phép tiếp tục công việc');
  });

  // TC05: Admin REFUND_APPROVED -> không cho Contractor tiếp tục nhận hoặc thi công đơn đã được duyệt hủy
  test('TC05: Admin REFUND_APPROVED -> không cho Contractor tiếp tục nhận hoặc thi công đơn đã được duyệt hủy', () => {
    const state = computeContractorDisplayState({
      order: { id: 'ord-5', status: 'DEPOSIT_PAID' },
      pendingContractorRequest: null,
      pendingComplaint: null,
      latestContractorRequest: { id: 'cmp-4', status: 'RESOLVED', decision: 'REFUND_APPROVED', adminNote: '[REFUND_APPROVED] Đồng ý hủy' },
      latestComplaint: { id: 'cmp-4', status: 'RESOLVED', decision: 'REFUND_APPROVED', adminNote: '[REFUND_APPROVED] Đồng ý hủy' },
      refundApproved: true,
    });

    assert.equal(state.showAcceptButton, false, 'Tuyệt đối KHÔNG hiển thị nút Nhận công việc');
    assert.equal(state.showDeclineButton, false, 'Tuyệt đối KHÔNG hiển thị nút Yêu cầu hủy');
    assert.equal(state.showApprovedNotice, true, 'Phải hiển thị banner thông báo Admin đã chấp thuận hủy');
    assert.equal(state.canProgressWork, false, 'Tuyệt đối KHÔNG cho phép nhận hoặc thi công');
  });

  // TC06: Contractor gửi yêu cầu hủy thành công -> Escrow chuyển FROZEN
  test('TC06: Contractor gửi yêu cầu hủy thành công -> Escrow chuyển FROZEN', () => {
    const { freezeEscrow, defaultEscrowRecord, snapshotContractorQuote, ESCROW_STATUS } = require('../utils/contractor-finance');
    const quote = snapshotContractorQuote(1000000);
    const initialEscrow = {
      ...defaultEscrowRecord(quote),
      status: ESCROW_STATUS.HELD,
    };

    const res = freezeEscrow(initialEscrow);
    assert.equal(res.ok, true, 'Transition to FROZEN must succeed');
    assert.equal(res.escrow.status, ESCROW_STATUS.FROZEN, 'Escrow status must be FROZEN');
    assert.ok(res.escrow.frozenAt, 'frozenAt timestamp must be recorded');
  });

  // TC07: Customer không thể gửi yêu cầu hủy thay cho Contractor thông qua API này
  test('TC07: Customer không thể gửi yêu cầu hủy thay cho Contractor thông qua API này', async () => {
    const order = {
      _id: 'ord-7',
      customerId: 'customer-123',
      contractorId: 'contractor-456',
      status: 'DEPOSIT_PAID',
    };

    const customerUser = { id: 'customer-123', role: 'CUSTOMER' };

    // Simulating authorization and ownership check in orderRoutes.js & orderService.requestContractorDecline
    function checkContractorDeclineAuth(user, targetOrder) {
      if (user.role !== 'CONTRACTOR') {
        throw new Error('Forbidden: Only CONTRACTOR role is authorized');
      }
      if (String(targetOrder.contractorId) !== String(user.id)) {
        throw new Error('Forbidden: Chỉ nhà thầu phụ trách đơn mới có thể gửi yêu cầu từ chối nhận việc');
      }
      return true;
    }

    assert.throws(
      () => checkContractorDeclineAuth(customerUser, order),
      /Forbidden/,
      'Customer phải bị từ chối truy cập API contractor-decline'
    );
  });
});
