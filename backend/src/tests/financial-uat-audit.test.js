const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../../.env') });

const { describe, test } = require('node:test');
const assert = require('node:assert/strict');

const { ORDER_STATUS, PAYMENT_STATUS } = require('../models/Order');
const { PAYMENT_TYPE } = require('../models/Payment');
const { REQUEST_STATUS } = require('../models/RepairRequest');
const { COMMISSION_STATUS } = require('../models/Commission');
const { COMPLAINT_STATUS } = require('../models/Complaint');
const { AUDIT_ACTION } = require('../models/AuditLog');
const { Order, Payment, Commission, Complaint } = require('../repositories/commerceAccess');
const { AuditLog } = require('../repositories/systemAccess');
const { RepairRequest, Quotation } = require('../repositories/conversationAccess');
const { prisma } = require('../config/prisma');
const orderService = require('../services/orderService');
const escrowService = require('../services/escrowService');
const commissionService = require('../services/commissionService');
const {
  snapshotContractorQuote,
  defaultEscrowRecord,
  applyDepositCaptured,
  recordDepositTerms,
  roundVnd,
  ESCROW_STATUS,
  CANCEL_CASE,
} = require('../utils/contractor-finance');

describe('Financial UAT & Reconciliation Audit: Admin Refund Decision Validation (TC01-TC12)', () => {
  const sampleCustomerId = '6abc5926eb205ec8fe564829';   // Customer (u8)
  const sampleContractorId = '6abc6f5deabc336b4169925c'; // Contractor (u9)
  const sampleAdmin = { id: '616d96b0e1e5d3eb27c45479', role: 'ADMIN' };
  const sampleCustomerUser = { id: sampleCustomerId, role: 'CUSTOMER' };

  async function createTestOrder({
    total = 2_000_000,
    status = ORDER_STATUS.DEPOSIT_PAID,
    termsAccepted = true,
  } = {}) {
    const stamp = Date.now() + Math.floor(Math.random() * 100000);
    const finance = snapshotContractorQuote(total);

    const request = await RepairRequest.create({
      customerId: sampleCustomerId,
      contractorId: sampleContractorId,
      category: 'Electrical',
      title: `UAT Repair ${stamp}`,
      description: 'Test repair request for UAT audit',
      address: '456 Tran Hung Dao, Can Tho',
      status: REQUEST_STATUS.ACCEPTED,
    });

    const quotation = await Quotation.create({
      requestId: request._id,
      customerId: sampleCustomerId,
      contractorId: sampleContractorId,
      totalCost: total,
      status: 'ACCEPTED',
      items: [],
    });

    const order = await Order.create({
      orderCode: `BM-UAT-${stamp}`,
      quotationId: quotation._id,
      requestId: request._id,
      customerId: sampleCustomerId,
      contractorId: sampleContractorId,
      title: request.title,
      description: request.description,
      amount: total,
      status,
      paymentStatus: status === ORDER_STATUS.DEPOSIT_PAID ? PAYMENT_STATUS.PAID : PAYMENT_STATUS.UNPAID,
    });

    const escrowRec = applyDepositCaptured(defaultEscrowRecord(finance)).escrow;
    const payment = await Payment.create({
      orderId: order._id,
      quotationId: quotation._id,
      customerId: sampleCustomerId,
      contractorId: sampleContractorId,
      amount: finance.depositAmount,
      type: PAYMENT_TYPE.DEPOSIT,
      status: status === ORDER_STATUS.DEPOSIT_PAID ? PAYMENT_STATUS.PAID : PAYMENT_STATUS.UNPAID,
      provider: 'mock',
      transactionCode: `BM-PAY-UAT-${stamp}`,
      metadata: {
        finance,
        escrow: escrowRec,
        termsAcceptance: termsAccepted ? recordDepositTerms({ userId: sampleCustomerId }) : undefined,
        mock: true,
        quotationId: String(quotation._id),
        requestId: String(request._id),
      },
    });

    await escrowService.ensureEscrowRow(payment);
    return { request, quotation, order, payment, finance };
  }

  async function cleanupOrder(fixture) {
    if (!fixture) return;
    const { order, payment, quotation, request } = fixture;
    if (order && order.pgId) {
      await prisma.complaints.deleteMany({ where: { service_order_id: order.pgId } }).catch(() => { });
    }
    if (payment && payment._id && payment.pgId) {
      try {
        await prisma.$executeRawUnsafe(`DELETE FROM escrow_cancellations WHERE escrow_id IN (SELECT id FROM service_order_escrows WHERE payment_id = ${payment.pgId})`);
      } catch { }
      try {
        await prisma.$executeRawUnsafe(`DELETE FROM escrow_ledger WHERE escrow_id IN (SELECT id FROM service_order_escrows WHERE payment_id = ${payment.pgId})`);
      } catch { }
      try {
        await prisma.$executeRawUnsafe(`DELETE FROM service_order_escrows WHERE payment_id = ${payment.pgId}`);
      } catch { }
      await prisma.commissions.deleteMany({ where: { payment_id: payment.pgId } }).catch(() => { });
      await prisma.payments.deleteMany({ where: { id: payment.pgId } }).catch(() => { });
    }
    if (order && order._id && order.pgId) {
      await prisma.service_orders.deleteMany({ where: { id: order.pgId } }).catch(() => { });
    }
    if (quotation && quotation._id && quotation.pgId) {
      await prisma.quotations.deleteMany({ where: { id: quotation.pgId } }).catch(() => { });
    }
    if (request && request._id && request.pgId) {
      await prisma.repair_requests.deleteMany({ where: { id: request.pgId } }).catch(() => { });
    }
  }

  test('TC01: Admin gửi reason chứa "quyết định hoàn tiền" (100 ký tự) nhưng không có khiếu nại -> 409', async () => {
    const fixture = await createTestOrder({ total: 2_000_000 });
    try {
      await orderService.cancelOrder(fixture.order._id, sampleCustomerUser, 'Khách hủy đơn có cọc');
      const live = await Payment.findById(fixture.payment._id);
      assert.equal(escrowService.financeOf(live).escrow.status, ESCROW_STATUS.CANCELLED_SETTLED);

      // Long reason (> 100 characters) containing "quyết định hoàn tiền" keyword
      const longReason = 'Quyết định hoàn tiền cho khách hàng do có thỏa thuận hành chính đặc biệt kéo dài trên một trăm ký tự này nhưng không có khiếu nại';
      assert.ok(longReason.length >= 100);

      await assert.rejects(
        () => escrowService.adminRefund(fixture.order._id, sampleAdmin, longReason, CANCEL_CASE.MUTUAL),
        (err) => {
          assert.equal(err.status, 409);
          assert.equal(err.code || err.details?.code, 'FORFEITURE_ADJUSTMENT_REQUIRED');
          return true;
        }
      );
    } finally {
      await cleanupOrder(fixture);
    }
  });

  test('TC02: Client gửi cancelCase = DISPUTE nhưng không có record hợp lệ trong DB -> 409', async () => {
    const fixture = await createTestOrder({ total: 2_000_000 });
    try {
      await orderService.cancelOrder(fixture.order._id, sampleCustomerUser, 'Khách hủy đơn có cọc');
      const live = await Payment.findById(fixture.payment._id);
      assert.equal(escrowService.financeOf(live).escrow.status, ESCROW_STATUS.CANCELLED_SETTLED);

      // Client passes cancelCase: DISPUTE without DB backing
      await assert.rejects(
        () => escrowService.adminRefund(
          fixture.order._id,
          sampleAdmin,
          'Admin can thiệp phân xử tranh chấp không có hồ sơ',
          CANCEL_CASE.DISPUTE
        ),
        (err) => {
          assert.equal(err.status, 409);
          assert.equal(err.code || err.details?.code, 'FORFEITURE_ADJUSTMENT_REQUIRED');
          return true;
        }
      );
    } finally {
      await cleanupOrder(fixture);
    }
  });

  test('TC03: Khiếu nại status OPEN -> từ chối 409, không tự động chuyển RESOLVED', async () => {
    const fixture = await createTestOrder({ total: 2_000_000 });
    try {
      await orderService.cancelOrder(fixture.order._id, sampleCustomerUser, 'Khách hủy đơn có cọc');

      // Create an OPEN complaint
      const complaint = await Complaint.create({
        orderId: fixture.order._id,
        createdBy: sampleCustomerId,
        againstUser: sampleContractorId,
        reason: 'Nhà thầu không liên lạc được',
        description: 'Khiếu nại đang chờ xử lý',
        status: COMPLAINT_STATUS.OPEN,
      });

      // Admin refund must be rejected
      await assert.rejects(
        () => escrowService.adminRefund(fixture.order._id, sampleAdmin, 'Admin hoàn tiền khi khiếu nại chưa xử lý'),
        (err) => {
          assert.equal(err.status, 409);
          assert.equal(err.code || err.details?.code, 'FORFEITURE_ADJUSTMENT_REQUIRED');
          return true;
        }
      );

      // Verify complaint is NOT auto-resolved; remains OPEN
      const liveComplaint = await Complaint.findById(complaint._id);
      assert.equal(liveComplaint.status, COMPLAINT_STATUS.OPEN, 'Complaint must remain OPEN and not auto-resolved');
    } finally {
      await cleanupOrder(fixture);
    }
  });

  test('TC04: Khiếu nại status PROCESSING -> từ chối 409', async () => {
    const fixture = await createTestOrder({ total: 2_000_000 });
    try {
      await orderService.cancelOrder(fixture.order._id, sampleCustomerUser, 'Khách hủy đơn có cọc');

      await Complaint.create({
        orderId: fixture.order._id,
        createdBy: sampleCustomerId,
        againstUser: sampleContractorId,
        reason: 'Khiếu nại đang điều tra',
        description: 'Đang trong quá trình xử lý',
        status: COMPLAINT_STATUS.PROCESSING,
      });

      await assert.rejects(
        () => escrowService.adminRefund(fixture.order._id, sampleAdmin, 'Admin hoàn cọc khi đang điều tra'),
        (err) => {
          assert.equal(err.status, 409);
          assert.equal(err.code || err.details?.code, 'FORFEITURE_ADJUSTMENT_REQUIRED');
          return true;
        }
      );
    } finally {
      await cleanupOrder(fixture);
    }
  });

  test('TC05: Khiếu nại status REJECTED -> từ chối 409', async () => {
    const fixture = await createTestOrder({ total: 2_000_000 });
    try {
      await orderService.cancelOrder(fixture.order._id, sampleCustomerUser, 'Khách hủy đơn có cọc');

      await Complaint.create({
        orderId: fixture.order._id,
        createdBy: sampleCustomerId,
        againstUser: sampleContractorId,
        reason: 'Khách khiếu nại vô căn cứ',
        description: 'Yêu cầu hoàn cọc sai quy định',
        status: COMPLAINT_STATUS.REJECTED,
        adminNote: 'Admin từ chối khiếu nại, không hoàn cọc',
      });

      await assert.rejects(
        () => escrowService.adminRefund(fixture.order._id, sampleAdmin, 'Thử hoàn cọc sau khi khiếu nại bị từ chối'),
        (err) => {
          assert.equal(err.status, 409);
          assert.equal(err.code || err.details?.code, 'FORFEITURE_ADJUSTMENT_REQUIRED');
          return true;
        }
      );
    } finally {
      await cleanupOrder(fixture);
    }
  });

  test('TC06: Khiếu nại status RESOLVED nhưng nội dung bác bỏ / không chấp thuận hoàn cọc -> từ chối 409', async () => {
    const fixture = await createTestOrder({ total: 2_000_000 });
    try {
      await orderService.cancelOrder(fixture.order._id, sampleCustomerUser, 'Khách hủy đơn có cọc');

      // RESOLVED but rejected refund
      await Complaint.create({
        orderId: fixture.order._id,
        createdBy: sampleCustomerId,
        againstUser: sampleContractorId,
        reason: 'Khách khiếu nại đòi hoàn tiền cọc',
        description: 'Hai bên giải trình',
        status: COMPLAINT_STATUS.RESOLVED,
        adminNote: 'Admin giải quyết khiếu nại: Bác bỏ yêu cầu hoàn cọc, giữ nguyên phân chia cọc theo chính sách',
      });

      await assert.rejects(
        () => escrowService.adminRefund(fixture.order._id, sampleAdmin, 'Hoàn cọc khi khiếu nại đã bác bỏ hoàn tiền'),
        (err) => {
          assert.equal(err.status, 409);
          assert.equal(err.code || err.details?.code, 'FORFEITURE_ADJUSTMENT_REQUIRED');
          return true;
        }
      );
    } finally {
      await cleanupOrder(fixture);
    }
  });

  test('TC07: Khiếu nại status RESOLVED có quyết định chấp thuận hoàn cọc ([REFUND_APPROVED]) -> hoàn cọc thành công', async () => {
    const fixture = await createTestOrder({ total: 2_000_000 });
    try {
      await orderService.cancelOrder(fixture.order._id, sampleCustomerUser, 'Khách hủy đơn sau cọc');

      // Create RESOLVED complaint with explicit [REFUND_APPROVED]
      await Complaint.create({
        orderId: fixture.order._id,
        createdBy: sampleCustomerId,
        againstUser: sampleContractorId,
        reason: 'Nhà thầu không đến thi công và bỏ rơi công trình',
        description: 'Xác minh nhà thầu vi phạm nghiêm trọng',
        status: COMPLAINT_STATUS.RESOLVED,
        adminNote: '[REFUND_APPROVED] Xác nhận lỗi hoàn toàn từ phía nhà thầu. Chấp thuận hoàn 100% cọc cho khách hàng.',
        adminId: sampleAdmin.id,
      });

      const res = await escrowService.adminRefund(
        fixture.order._id,
        sampleAdmin,
        'Hoàn cọc theo khiếu nại đã được phê duyệt'
      );

      assert.equal(res.mock, true);
      assert.equal(res.refundedAmount, 300_000); // 15% of 2,000,000

      const livePayment = await Payment.findById(fixture.payment._id);
      assert.equal(livePayment.status, PAYMENT_STATUS.REFUNDED);
      assert.ok(livePayment.refundedAt);
      const { escrow } = escrowService.financeOf(livePayment);
      assert.equal(escrow.status, ESCROW_STATUS.REFUNDED);
      assert.equal(escrow.forfeited, false, 'Forfeited flag must be cleared');
      assert.equal(escrow.refundedAmount, 300_000);
    } finally {
      await cleanupOrder(fixture);
    }
  });

  test('TC08: Hoàn cọc lần 2 trên cùng đơn -> 409 ALREADY_REFUNDED', async () => {
    const fixture = await createTestOrder({ total: 2_000_000 });
    try {
      await orderService.cancelOrder(fixture.order._id, sampleCustomerUser, 'Khách hủy đơn cần đối soát');

      await Complaint.create({
        orderId: fixture.order._id,
        createdBy: sampleCustomerId,
        againstUser: sampleContractorId,
        reason: 'Nhà thầu vi phạm hợp đồng',
        description: 'Nhà thầu không thi công',
        status: COMPLAINT_STATUS.RESOLVED,
        adminNote: '[REFUND_APPROVED] Phê duyệt hoàn cọc hợp lệ',
        adminId: sampleAdmin.id,
      });

      // 1. First refund succeeds
      await escrowService.adminRefund(fixture.order._id, sampleAdmin, 'Hoàn cọc lần 1');

      // 2. Second refund must fail with 409 ALREADY_REFUNDED
      await assert.rejects(
        () => escrowService.adminRefund(fixture.order._id, sampleAdmin, 'Hoàn cọc lần 2'),
        (err) => {
          assert.equal(err.status, 409);
          assert.equal(err.code || err.details?.code, 'ALREADY_REFUNDED');
          return true;
        }
      );
    } finally {
      await cleanupOrder(fixture);
    }
  });

  test('TC09: 2 request hoàn cọc đồng thời -> đúng 1 request thành công, 1 request 409 (row lock)', async () => {
    const fixture = await createTestOrder({ total: 4_000_000 });
    try {
      await orderService.cancelOrder(fixture.order._id, sampleCustomerUser, 'Khách hủy có tranh chấp');

      await Complaint.create({
        orderId: fixture.order._id,
        createdBy: sampleCustomerId,
        againstUser: sampleContractorId,
        reason: 'Tranh chấp hợp đồng',
        description: 'Tranh chấp đã hòa giải có phê duyệt hoàn cọc',
        status: COMPLAINT_STATUS.RESOLVED,
        adminNote: '[REFUND_APPROVED] Hòa giải thành công, chấp thuận hoàn cọc',
        adminId: sampleAdmin.id,
      });

      const results = await Promise.allSettled([
        escrowService.adminRefund(fixture.order._id, sampleAdmin, 'Concurrent refund A'),
        escrowService.adminRefund(fixture.order._id, sampleAdmin, 'Concurrent refund B'),
      ]);

      const fulfilled = results.filter((r) => r.status === 'fulfilled');
      const rejected = results.filter((r) => r.status === 'rejected');

      assert.equal(fulfilled.length, 1, 'Exactly one concurrent refund should succeed');
      assert.equal(rejected.length, 1, 'Exactly one concurrent refund should be rejected');
      assert.equal(rejected[0].reason.status, 409);
      assert.equal(rejected[0].reason.code || rejected[0].reason.details?.code, 'ALREADY_REFUNDED');

      const live = await Payment.findById(fixture.payment._id);
      assert.equal(live.status, PAYMENT_STATUS.REFUNDED);
    } finally {
      await cleanupOrder(fixture);
    }
  });

  test('TC10: Đơn CANCELLED_SETTLED sau khi hoàn cọc thì commission chuyển sang REVERSED, không bị trừ 2 lần', async () => {
    const fixture = await createTestOrder({ total: 10_000_000 });
    try {
      await orderService.cancelOrder(fixture.order._id, sampleCustomerUser, 'Khách hủy đơn sau cọc');

      // Before refund: Commission is POSTED
      const commBefore = await Commission.findOne({ paymentId: fixture.payment._id });
      assert.ok(commBefore);
      assert.equal(commBefore.status, COMMISSION_STATUS.POSTED);
      assert.equal(commBefore.platformAmount, 1_000_000); // 10%
      assert.equal(commBefore.contractorAmount, 500_000);  // 5%

      const earningsBefore = await commissionService.earningsForContractor(sampleContractorId);
      assert.ok(earningsBefore.netEarning >= 500_000);

      // Create approved complaint & refund
      await Complaint.create({
        orderId: fixture.order._id,
        createdBy: sampleCustomerId,
        againstUser: sampleContractorId,
        reason: 'Nhà thầu đơn phương hủy hợp đồng',
        description: 'Xác minh vi phạm',
        status: COMPLAINT_STATUS.RESOLVED,
        adminNote: '[REFUND_APPROVED] Vi phạm đã xác minh, duyệt hoàn tiền',
        adminId: sampleAdmin.id,
      });

      await escrowService.adminRefund(fixture.order._id, sampleAdmin, 'Hoàn cọc do vi phạm');

      // Commission is REVERSED
      const commAfter = await Commission.findOne({ paymentId: fixture.payment._id });
      assert.equal(commAfter.status, COMMISSION_STATUS.REVERSED);

      // Contractor earnings calculation
      const earningsAfter = await commissionService.earningsForContractor(sampleContractorId);
      assert.equal(earningsAfter.netEarning, earningsBefore.netEarning - 500_000, 'Net earning must decrease by exactly 500,000');
      assert.ok(earningsAfter.reversedEarning >= 500_000);

      // Calling again produces identical result (no double reversal)
      const earningsSecondCall = await commissionService.earningsForContractor(sampleContractorId);
      assert.equal(earningsSecondCall.netEarning, earningsAfter.netEarning, 'Net earning must remain consistent without double reduction');
    } finally {
      await cleanupOrder(fixture);
    }
  });

  test('TC11: Đơn FROZEN (chưa chấp thuận điều khoản) hoàn cọc với lý do điều hành hợp lệ -> thành công, ghi audit log', async () => {
    const fixture = await createTestOrder({ total: 5_000_000, termsAccepted: false });
    try {
      await orderService.cancelOrder(
        fixture.order._id,
        sampleCustomerUser,
        'Khách hủy đơn cũ chưa chấp thuận điều khoản'
      );

      const beforePayment = await Payment.findById(fixture.payment._id);
      const { escrow: beforeEscrow } = escrowService.financeOf(beforePayment);
      assert.equal(beforeEscrow.status, ESCROW_STATUS.FROZEN);

      // Short reason (< 4 chars) fails
      await assert.rejects(
        () => escrowService.adminRefund(fixture.order._id, sampleAdmin, 'abc'),
        (err) => {
          assert.equal(err.status, 400);
          assert.equal(err.code || err.details?.code, 'REASON_REQUIRED');
          return true;
        }
      );

      // Admin refunds frozen order with valid administrative reason (no complaint required)
      const res = await escrowService.adminRefund(
        fixture.order._id,
        sampleAdmin,
        'Xử lý hoàn trả khoản cọc đóng băng cho đơn cũ chưa chấp thuận điều khoản'
      );
      assert.equal(res.mock, true);
      assert.equal(res.refundedAmount, fixture.finance.depositAmount);

      const afterPayment = await Payment.findById(fixture.payment._id);
      assert.equal(afterPayment.status, PAYMENT_STATUS.REFUNDED);
      const { escrow: afterEscrow } = escrowService.financeOf(afterPayment);
      assert.equal(afterEscrow.status, ESCROW_STATUS.REFUNDED);

      // Verify AuditLog written
      const auditLogs = await AuditLog.find({
        entityId: String(fixture.payment._id),
        action: AUDIT_ACTION.PAYMENT_REFUNDED,
      });
      const auditLog = auditLogs[0];
      assert.ok(auditLog, 'Audit log must be recorded for admin refund');
      assert.equal(auditLog.meta?.mockRefund, true);
    } finally {
      await cleanupOrder(fixture);
    }
  });

  test('TC12: Hoàn cọc là mô phỏng nội bộ, không gọi API VNPAY thật, giữ nguyên lịch sử thanh toán ban đầu', async () => {
    const fixture = await createTestOrder({ total: 6_000_000 });
    try {
      const originalTxnCode = fixture.payment.transactionCode;
      const originalAmount = fixture.payment.amount;

      await orderService.cancelOrder(fixture.order._id, sampleCustomerUser, 'Khách hủy đơn kiểm tra mô phỏng');

      await Complaint.create({
        orderId: fixture.order._id,
        createdBy: sampleCustomerId,
        againstUser: sampleContractorId,
        reason: 'Khiếu nại kiểm tra hoàn tiền mô phỏng',
        description: 'Xác nhận hoàn cọc nội bộ',
        status: COMPLAINT_STATUS.RESOLVED,
        adminNote: '[REFUND_APPROVED] Phê duyệt hoàn cọc mô phỏng nội bộ',
        adminId: sampleAdmin.id,
      });

      const res = await escrowService.adminRefund(
        fixture.order._id,
        sampleAdmin,
        'Hoàn cọc mô phỏng nội bộ trong BuildMate'
      );

      assert.equal(res.mock, true);

      // Verify payment entity retains original capture transactionCode & provider
      const livePayment = await Payment.findById(fixture.payment._id);
      assert.equal(livePayment.provider, 'mock');
      assert.equal(livePayment.transactionCode, originalTxnCode, 'Original transactionCode must be preserved');
      assert.equal(livePayment.amount, originalAmount, 'Original payment amount must remain intact');
      assert.equal(livePayment.metadata?.mockRefund, true);
      assert.equal(livePayment.status, PAYMENT_STATUS.REFUNDED);
    } finally {
      await cleanupOrder(fixture);
    }
  });
});
