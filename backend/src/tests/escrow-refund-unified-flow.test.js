const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../../.env') });

const { describe, test } = require('node:test');
const assert = require('node:assert/strict');

const { ORDER_STATUS, PAYMENT_STATUS } = require('../models/Order');
const { PAYMENT_TYPE } = require('../models/Payment');
const { REQUEST_STATUS } = require('../models/RepairRequest');
const { COMMISSION_STATUS } = require('../models/Commission');
const { COMPLAINT_STATUS } = require('../models/Complaint');
const { Order, Payment, Commission, Complaint } = require('../repositories/commerceAccess');
const { RepairRequest, Quotation } = require('../repositories/conversationAccess');
const { prisma } = require('../config/prisma');
const orderService = require('../services/orderService');
const escrowService = require('../services/escrowService');
const complaintService = require('../services/complaintService');
const paymentService = require('../services/paymentService');
const commissionService = require('../services/commissionService');
const {
  snapshotContractorQuote,
  defaultEscrowRecord,
  applyDepositCaptured,
  freezeEscrow,
  recordDepositTerms,
  roundVnd,
  ESCROW_STATUS,
  CANCEL_CASE,
} = require('../utils/contractor-finance');

describe('Unified Escrow, Refund & Complaint Flow (TC01 - TC15)', () => {
  const sampleCustomerId = '6abc5926eb205ec8fe564829';   // Customer (u8)
  const sampleContractorId = '6abc6f5deabc336b4169925c'; // Contractor (u9)
  const sampleAdmin = { id: '6a888ecfc98733899aeb8293', role: 'ADMIN' };
  const sampleContractorUser = { id: sampleContractorId, role: 'CONTRACTOR' };

  async function createFixture({
    total = 5_000_000,
    status = ORDER_STATUS.DEPOSIT_PAID,
    termsAccepted = true,
  } = {}) {
    const stamp = Date.now() + Math.floor(Math.random() * 100000);
    const finance = snapshotContractorQuote(total);

    const request = await RepairRequest.create({
      customerId: sampleCustomerId,
      contractorId: sampleContractorId,
      category: 'Plumbing',
      title: `Unified Flow Repair ${stamp}`,
      description: 'Test repair request for unified refund flow',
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
      orderCode: `BM-UNI-${stamp}`,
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
      transactionCode: `BM-PAY-UNI-${stamp}`,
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

  async function cleanupFixture(f) {
    if (!f) return;
    try {
      if (f.order) {
        await Complaint.deleteMany({ orderId: f.order._id });
        await Commission.deleteMany({ orderId: f.order._id });
        await Payment.deleteMany({ orderId: f.order._id });
        await Order.findByIdAndDelete(f.order._id);
      }
      if (f.quotation) await Quotation.findByIdAndDelete(f.quotation._id);
      if (f.request) await RepairRequest.findByIdAndDelete(f.request._id);
    } catch {}
  }

  test('TC01: Refund deposit without approved complaint or decision -> Fails (409 REFUND_NOT_APPROVED)', async () => {
    const f = await createFixture();
    try {
      await assert.rejects(
        () => escrowService.refundDeposit(f.order._id, sampleAdmin.id, 'Direct refund attempt'),
        (err) => {
          assert.strictEqual(err.status, 409);
          assert.strictEqual(err.code, 'REFUND_NOT_APPROVED');
          return true;
        }
      );
    } finally {
      await cleanupFixture(f);
    }
  });

  test('TC02: Refund deposit when complaint is OPEN -> Fails (409 REFUND_NOT_APPROVED)', async () => {
    const f = await createFixture();
    try {
      // Contractor submits decline / cancellation request -> Creates OPEN complaint & freezes escrow
      await orderService.requestContractorDecline(f.order._id, sampleContractorUser, {
        reason: 'Quá tải lịch thi công',
        description: 'Không thể nhận công việc trong tuần này',
      });

      const updatedPayment = await Payment.findById(f.payment._id);
      assert.strictEqual(updatedPayment.metadata.escrow.status, ESCROW_STATUS.FROZEN);

      await assert.rejects(
        () => escrowService.refundDeposit(f.order._id, sampleAdmin.id, 'Refund before approval'),
        (err) => {
          assert.strictEqual(err.status, 409);
          assert.strictEqual(err.code, 'REFUND_NOT_APPROVED');
          return true;
        }
      );
    } finally {
      await cleanupFixture(f);
    }
  });

  test('TC03: Refund deposit when complaint is PROCESSING without decision -> Fails (409 REFUND_NOT_APPROVED)', async () => {
    const f = await createFixture();
    try {
      const complaint = await orderService.requestContractorDecline(f.order._id, sampleContractorUser, {
        reason: 'Lý do kỹ thuật',
        description: 'Hiện trường không đủ an toàn',
      });

      // Admin moves complaint to PROCESSING without approval decision
      await complaintService.adminUpdate(complaint.id, sampleAdmin.id, {
        status: COMPLAINT_STATUS.PROCESSING,
        adminNote: 'Admin đang xem xét hồ sơ kỹ thuật',
      });

      await assert.rejects(
        () => escrowService.refundDeposit(f.order._id, sampleAdmin.id, 'Refund without approval decision'),
        (err) => {
          assert.strictEqual(err.status, 409);
          assert.strictEqual(err.code, 'REFUND_NOT_APPROVED');
          return true;
        }
      );
    } finally {
      await cleanupFixture(f);
    }
  });

  test('TC04: Refund deposit when complaint has REFUND_APPROVED decision -> Succeeds and marks complaint RESOLVED', async () => {
    const f = await createFixture();
    try {
      const complaint = await orderService.requestContractorDecline(f.order._id, sampleContractorUser, {
        reason: 'Quá tải lịch thi công',
        description: 'Đội thợ bận công trình lớn khác',
      });

      // Admin approves cancellation request: complaint stays PROCESSING with decision REFUND_APPROVED
      await complaintService.adminUpdate(complaint.id, sampleAdmin.id, {
        status: COMPLAINT_STATUS.PROCESSING,
        decision: 'REFUND_APPROVED',
        adminNote: '[REFUND_APPROVED] Chấp thuận yêu cầu hủy công việc',
      });

      const midComplaint = await Complaint.findById(complaint.id);
      assert.strictEqual(midComplaint.status, COMPLAINT_STATUS.PROCESSING);
      assert.strictEqual(midComplaint.decision, 'REFUND_APPROVED');

      // Now refund can be processed via escrowService
      const refunded = await escrowService.refundDeposit(
        f.order._id,
        sampleAdmin.id,
        'Admin hoàn cọc mô phỏng 100%'
      );

      assert.strictEqual(refunded.status, PAYMENT_STATUS.REFUNDED);
      assert.strictEqual(refunded.metadata.escrow.status, ESCROW_STATUS.REFUNDED);
      assert.strictEqual(refunded.metadata.escrow.refundedAmount, f.finance.depositAmount);

      // Verify complaint is now RESOLVED after refund completion
      const resolvedComplaint = await Complaint.findById(complaint.id);
      assert.strictEqual(resolvedComplaint.status, COMPLAINT_STATUS.RESOLVED);
    } finally {
      await cleanupFixture(f);
    }
  });

  test('TC05: Refund deposit when complaint was REJECTED -> Fails (409 COMPLAINT_REJECTED)', async () => {
    const f = await createFixture();
    try {
      const complaint = await orderService.requestContractorDecline(f.order._id, sampleContractorUser, {
        reason: 'Lý do cá nhân',
        description: 'Muốn nghỉ đột xuất',
      });

      // Admin rejects cancellation request
      await complaintService.adminUpdate(complaint.id, sampleAdmin.id, {
        status: COMPLAINT_STATUS.REJECTED,
        decision: 'REJECTED',
        adminNote: 'Từ chối yêu cầu hủy vì vi phạm hợp đồng',
      });

      await assert.rejects(
        () => escrowService.refundDeposit(f.order._id, sampleAdmin.id, 'Refund rejected complaint'),
        (err) => {
          assert.strictEqual(err.status, 409);
          assert.strictEqual(err.code, 'COMPLAINT_REJECTED');
          return true;
        }
      );
    } finally {
      await cleanupFixture(f);
    }
  });

  test('TC06: Successful refund updates Payment, Escrow, Order, and Commission', async () => {
    const f = await createFixture();
    try {
      // Create initial commission
      await Commission.create({
        paymentId: f.payment._id,
        orderId: f.order._id,
        contractorId: f.order.contractorId,
        rateSnapshot: 10,
        platformAmount: f.finance.platformFee,
        contractorAmount: f.finance.contractorHold,
        status: COMMISSION_STATUS.POSTED,
      });

      const complaint = await orderService.requestContractorDecline(f.order._id, sampleContractorUser, {
        reason: 'Quá tải lịch thi công',
      });

      await complaintService.adminUpdate(complaint.id, sampleAdmin.id, {
        status: COMPLAINT_STATUS.RESOLVED,
        decision: 'REFUND_APPROVED',
        adminNote: '[REFUND_APPROVED] Chấp thuận yêu cầu',
      });

      await escrowService.refundDeposit(f.order._id, sampleAdmin.id, 'Hoàn cọc đầy đủ');

      const updatedPayment = await Payment.findById(f.payment._id);
      const updatedOrder = await Order.findById(f.order._id);
      const updatedCommission = await Commission.findOne({ paymentId: f.payment._id });
      const updatedComplaint = await Complaint.findById(complaint.id);

      assert.strictEqual(updatedPayment.status, PAYMENT_STATUS.REFUNDED);
      assert.strictEqual(updatedPayment.metadata.escrow.status, ESCROW_STATUS.REFUNDED);
      assert.strictEqual(updatedOrder.status, ORDER_STATUS.CANCELLED);
      assert.strictEqual(updatedCommission.status, COMMISSION_STATUS.REVERSED);
      assert.strictEqual(updatedComplaint.status, COMPLAINT_STATUS.RESOLVED);
    } finally {
      await cleanupFixture(f);
    }
  });

  test('TC07: Transaction rollback on failure preserves Payment PAID and Escrow FROZEN', async () => {
    const f = await createFixture();
    try {
      const complaint = await orderService.requestContractorDecline(f.order._id, sampleContractorUser, {
        reason: 'Quá tải lịch thi công',
      });

      await complaintService.adminUpdate(complaint.id, sampleAdmin.id, {
        status: COMPLAINT_STATUS.RESOLVED,
        decision: 'REFUND_APPROVED',
        adminNote: '[REFUND_APPROVED] Phê duyệt',
      });

      // Verify that invalid refund amount (> deposit) fails before mutating state
      await assert.rejects(
        () => escrowService.refundDeposit(f.order._id, sampleAdmin.id, 'Invalid amount', CANCEL_CASE.CONTRACTOR_CANCEL, 999_999_999),
        (err) => {
          assert.strictEqual(err.status, 400);
          return true;
        }
      );

      const paymentAfter = await Payment.findById(f.payment._id);
      assert.strictEqual(paymentAfter.status, PAYMENT_STATUS.PAID);
      assert.strictEqual(paymentAfter.metadata.escrow.status, ESCROW_STATUS.FROZEN);
    } finally {
      await cleanupFixture(f);
    }
  });

  test('TC08: Concurrency protection via row locks — exactly 1 succeeds', async () => {
    const f = await createFixture();
    try {
      const complaint = await orderService.requestContractorDecline(f.order._id, sampleContractorUser, {
        reason: 'Quá tải lịch thi công',
      });

      await complaintService.adminUpdate(complaint.id, sampleAdmin.id, {
        status: COMPLAINT_STATUS.RESOLVED,
        decision: 'REFUND_APPROVED',
        adminNote: '[REFUND_APPROVED] Chấp thuận',
      });

      const p1 = escrowService.refundDeposit(f.order._id, sampleAdmin.id, 'Concurrent 1');
      const p2 = escrowService.refundDeposit(f.order._id, sampleAdmin.id, 'Concurrent 2');

      const results = await Promise.allSettled([p1, p2]);
      const fulfilled = results.filter((r) => r.status === 'fulfilled');
      const rejected = results.filter((r) => r.status === 'rejected');

      assert.strictEqual(fulfilled.length, 1);
      assert.strictEqual(rejected.length, 1);
      assert.strictEqual(rejected[0].reason.status, 409);
    } finally {
      await cleanupFixture(f);
    }
  });

  test('TC09: Second refund attempt throws 409 ALREADY_REFUNDED', async () => {
    const f = await createFixture();
    try {
      const complaint = await orderService.requestContractorDecline(f.order._id, sampleContractorUser, {
        reason: 'Quá tải lịch thi công',
      });

      await complaintService.adminUpdate(complaint.id, sampleAdmin.id, {
        status: COMPLAINT_STATUS.RESOLVED,
        decision: 'REFUND_APPROVED',
        adminNote: '[REFUND_APPROVED] Approved',
      });

      await escrowService.refundDeposit(f.order._id, sampleAdmin.id, 'Lần 1');

      await assert.rejects(
        () => escrowService.refundDeposit(f.order._id, sampleAdmin.id, 'Lần 2'),
        (err) => {
          assert.strictEqual(err.status, 409);
          assert.strictEqual(err.code, 'ALREADY_REFUNDED');
          return true;
        }
      );
    } finally {
      await cleanupFixture(f);
    }
  });

  test('TC10: Calling paymentService.refund cannot bypass complaint approval', async () => {
    const f = await createFixture();
    try {
      // Attempting to refund deposit payment without prior approved complaint must fail
      await assert.rejects(
        () => paymentService.refund(f.payment._id, sampleAdmin.id, 'Bypass attempt via payments'),
        (err) => {
          assert.strictEqual(err.status, 409);
          assert.strictEqual(err.code, 'REFUND_NOT_APPROVED');
          return true;
        }
      );
    } finally {
      await cleanupFixture(f);
    }
  });

  test('TC11: Completed/Released order cannot be refunded', async () => {
    const f = await createFixture({ status: ORDER_STATUS.DEPOSIT_PAID });
    try {
      // Mark order as COMPLETED
      f.order.status = ORDER_STATUS.COMPLETED;
      await f.order.save();

      await assert.rejects(
        () => escrowService.refundDeposit(f.order._id, sampleAdmin.id, 'Refund completed order'),
        (err) => {
          assert.strictEqual(err.status, 409);
          assert.strictEqual(err.code, 'ORDER_ALREADY_COMPLETED');
          return true;
        }
      );
    } finally {
      await cleanupFixture(f);
    }
  });

  test('TC12: Commission reversed exactly once', async () => {
    const f = await createFixture();
    try {
      const comm = await Commission.create({
        paymentId: f.payment._id,
        orderId: f.order._id,
        contractorId: f.order.contractorId,
        rateSnapshot: 10,
        platformAmount: f.finance.platformFee,
        contractorAmount: f.finance.contractorHold,
        status: COMMISSION_STATUS.POSTED,
      });

      const complaint = await orderService.requestContractorDecline(f.order._id, sampleContractorUser, {
        reason: 'Quá tải lịch thi công',
      });

      await complaintService.adminUpdate(complaint.id, sampleAdmin.id, {
        status: COMPLAINT_STATUS.PROCESSING,
        decision: 'REFUND_APPROVED',
        adminNote: '[REFUND_APPROVED] Phê duyệt hoàn',
      });

      await escrowService.refundDeposit(f.order._id, sampleAdmin.id, 'Hoàn cọc');

      // Calling reverseForPayment again is idempotent
      await commissionService.reverseForPayment(f.payment._id);
      const after = await Commission.findById(comm._id);
      assert.strictEqual(after.status, COMMISSION_STATUS.REVERSED);
    } finally {
      await cleanupFixture(f);
    }
  });

  test('TC13: Non-deposit payment cannot trigger deposit escrow refund', async () => {
    const f = await createFixture();
    try {
      // Change payment type from DEPOSIT to FINAL_PAYMENT, leaving order with no deposit escrow
      f.payment.type = PAYMENT_TYPE.FINAL_PAYMENT;
      await f.payment.save();

      await assert.rejects(
        () => escrowService.refundDeposit(f.order._id, sampleAdmin.id, 'Test non-deposit'),
        (err) => {
          assert.strictEqual(err.status, 404);
          assert.strictEqual(err.code, 'PAYMENT_NOT_FOUND');
          return true;
        }
      );
    } finally {
      await cleanupFixture(f);
    }
  });

  test('TC14: Complaint approved (REFUND_APPROVED) preserves Escrow FROZEN until /escrow executes refund', async () => {
    const f = await createFixture();
    try {
      const complaint = await orderService.requestContractorDecline(f.order._id, sampleContractorUser, {
        reason: 'Quá tải lịch thi công',
      });

      await complaintService.adminUpdate(complaint.id, sampleAdmin.id, {
        status: COMPLAINT_STATUS.PROCESSING,
        decision: 'REFUND_APPROVED',
        adminNote: '[REFUND_APPROVED] Chấp thuận hủy',
      });

      // Before refund execution in /escrow:
      const p = await Payment.findById(f.payment._id);
      const o = await Order.findById(f.order._id);
      const c = await Complaint.findById(complaint.id);

      assert.strictEqual(p.status, PAYMENT_STATUS.PAID);
      assert.strictEqual(p.metadata.escrow.status, ESCROW_STATUS.FROZEN);
      assert.strictEqual(o.status, ORDER_STATUS.DEPOSIT_PAID);
      assert.strictEqual(c.status, COMPLAINT_STATUS.PROCESSING);
      assert.strictEqual(c.decision, 'REFUND_APPROVED');
    } finally {
      await cleanupFixture(f);
    }
  });

  test('TC15: Rejecting complaint unfreezes escrow to HELD and preserves order active', async () => {
    const f = await createFixture();
    try {
      const complaint = await orderService.requestContractorDecline(f.order._id, sampleContractorUser, {
        reason: 'Lý do kỹ thuật',
        description: 'Đội thợ muốn từ chối',
      });

      const pFrozen = await Payment.findById(f.payment._id);
      assert.strictEqual(pFrozen.metadata.escrow.status, ESCROW_STATUS.FROZEN);

      // Admin rejects complaint
      await complaintService.adminUpdate(complaint.id, sampleAdmin.id, {
        status: COMPLAINT_STATUS.REJECTED,
        decision: 'REJECTED',
        adminNote: 'Từ chối yêu cầu hủy của đội thợ',
      });

      const pUnfrozen = await Payment.findById(f.payment._id);
      const o = await Order.findById(f.order._id);

      assert.strictEqual(pUnfrozen.metadata.escrow.status, ESCROW_STATUS.HELD);
      assert.strictEqual(pUnfrozen.status, PAYMENT_STATUS.PAID);
      assert.strictEqual(o.status, ORDER_STATUS.DEPOSIT_PAID);
    } finally {
      await cleanupFixture(f);
    }
  });

  test('TC16: Multi-complaint: rejecting 1 complaint keeps Escrow FROZEN if second is open; unfreezes when all closed', async () => {
    const f = await createFixture();
    try {
      // Complaint 1 by contractor
      const c1 = await orderService.requestContractorDecline(f.order._id, sampleContractorUser, {
        reason: 'Quá tải lịch',
      });

      // Complaint 2 by customer
      const c2 = await Complaint.create({
        orderId: f.order._id,
        createdBy: sampleCustomerId,
        againstUser: sampleContractorId,
        reason: 'Chậm trễ liên lạc',
        description: 'Khách hàng khiếu nại không liên hệ được đội thợ',
        status: COMPLAINT_STATUS.OPEN,
      });

      const pFrozen = await Payment.findById(f.payment._id);
      assert.strictEqual(pFrozen.metadata.escrow.status, ESCROW_STATUS.FROZEN);

      // Admin rejects c1
      await complaintService.adminUpdate(c1.id, sampleAdmin.id, {
        status: COMPLAINT_STATUS.REJECTED,
        decision: 'REJECTED',
        adminNote: 'Từ chối c1',
      });

      // Escrow MUST remain FROZEN because c2 is still OPEN
      const pStillFrozen = await Payment.findById(f.payment._id);
      assert.strictEqual(pStillFrozen.metadata.escrow.status, ESCROW_STATUS.FROZEN);

      // Admin rejects c2
      await complaintService.adminUpdate(c2._id, sampleAdmin.id, {
        status: COMPLAINT_STATUS.REJECTED,
        decision: 'REJECTED',
        adminNote: 'Từ chối c2',
      });

      // Now with no open complaints, escrow unfreezes to HELD
      const pUnfrozen = await Payment.findById(f.payment._id);
      assert.strictEqual(pUnfrozen.metadata.escrow.status, ESCROW_STATUS.HELD);
    } finally {
      await cleanupFixture(f);
    }
  });

  test('TC17: Real PostgreSQL row locking during refundDeposit prevents concurrency anomaly', async () => {
    const f = await createFixture();
    try {
      const complaint = await orderService.requestContractorDecline(f.order._id, sampleContractorUser, {
        reason: 'Quá tải lịch thi công',
      });

      await complaintService.adminUpdate(complaint.id, sampleAdmin.id, {
        status: COMPLAINT_STATUS.PROCESSING,
        decision: 'REFUND_APPROVED',
        adminNote: '[REFUND_APPROVED] Đồng ý hoàn cọc',
      });

      // Verify that pgId is present and locked via SELECT ... FOR UPDATE
      assert.ok(f.order.pgId, 'Order must have a valid PostgreSQL ID');
      const refundPromise1 = escrowService.refundDeposit(f.order._id, sampleAdmin.id, 'Parallel refund 1');
      const refundPromise2 = escrowService.refundDeposit(f.order._id, sampleAdmin.id, 'Parallel refund 2');

      const results = await Promise.allSettled([refundPromise1, refundPromise2]);
      const fulfilled = results.filter((r) => r.status === 'fulfilled');
      const rejected = results.filter((r) => r.status === 'rejected');

      assert.strictEqual(fulfilled.length, 1, 'Exactly one concurrent refund must succeed');
      assert.strictEqual(rejected.length, 1, 'The other concurrent refund must be rejected');
      assert.strictEqual(rejected[0].reason.status, 409, 'Rejection must be HTTP 409 conflict');
    } finally {
      await cleanupFixture(f);
    }
  });

  test('TC18: Two complaints on one order: only approved Complaint A is RESOLVED on refund; Complaint B remains OPEN and untouched', async () => {
    const f = await createFixture();
    try {
      // Complaint A: contractor cancellation request
      const cA = await orderService.requestContractorDecline(f.order._id, sampleContractorUser, {
        reason: 'Quá tải công việc',
        description: 'Đội thợ không sắp xếp được lịch thi công',
      });

      // Complaint B: customer complaint about service attitude
      const cB = await Complaint.create({
        orderId: f.order._id,
        createdBy: sampleCustomerId,
        againstUser: sampleContractorId,
        reason: 'Phản ánh thái độ giao tiếp',
        description: 'Khách hàng phản ánh thợ trao đổi thiếu lịch sự',
        status: COMPLAINT_STATUS.OPEN,
        adminNote: 'Admin đang ghi nhận ý kiến khách hàng',
      });

      // Admin approves Complaint A for refund
      await complaintService.adminUpdate(cA.id, sampleAdmin.id, {
        status: COMPLAINT_STATUS.PROCESSING,
        decision: 'REFUND_APPROVED',
        adminNote: '[REFUND_APPROVED] Chấp thuận yêu cầu hủy của nhà thầu',
      });

      // Admin executes refundDeposit
      const refundResult = await escrowService.refundDeposit(
        f.order._id,
        sampleAdmin.id,
        'Hoàn cọc sau khi duyệt hủy'
      );

      assert.strictEqual(refundResult.status, PAYMENT_STATUS.REFUNDED);
      assert.strictEqual(refundResult.metadata.escrow.status, ESCROW_STATUS.REFUNDED);

      // Verify Complaint A is RESOLVED
      const reloadedCA = await Complaint.findById(cA.id);
      assert.strictEqual(reloadedCA.status, COMPLAINT_STATUS.RESOLVED);
      assert.strictEqual(reloadedCA.decision, 'REFUND_APPROVED');
      assert.ok(reloadedCA.adminNote.includes('[REFUND_COMPLETED]'));

      // Verify Complaint B remains strictly OPEN with original adminNote preserved
      const reloadedCB = await Complaint.findById(cB._id);
      assert.strictEqual(reloadedCB.status, COMPLAINT_STATUS.OPEN, 'Complaint B must NOT be auto-resolved');
      assert.strictEqual(reloadedCB.adminNote, 'Admin đang ghi nhận ý kiến khách hàng', 'Complaint B adminNote must NOT be overwritten');
      assert.notStrictEqual(reloadedCB.decision, 'REFUND_APPROVED', 'Complaint B must NOT inherit REFUND_APPROVED decision');
    } finally {
      await cleanupFixture(f);
    }
  });

  test('TC19: Legacy refund API (paymentService.refund) cannot bypass approval and strictly routes to escrowService', async () => {
    const f = await createFixture();
    try {
      // 1. Without approved complaint -> paymentService.refund fails with 409
      await assert.rejects(
        () => paymentService.refund(f.payment._id, sampleAdmin.id, 'Bypass attempt'),
        (err) => {
          assert.strictEqual(err.status, 409);
          assert.strictEqual(err.code, 'REFUND_NOT_APPROVED');
          return true;
        }
      );

      // 2. Non-deposit payment attached to order -> paymentService.refund rejects with 400
      f.payment.type = PAYMENT_TYPE.FINAL_PAYMENT;
      await f.payment.save();
      await assert.rejects(
        () => paymentService.refund(f.payment._id, sampleAdmin.id, 'Non-deposit test'),
        (err) => {
          assert.strictEqual(err.status, 400);
          return true;
        }
      );

      // Revert type back to DEPOSIT
      f.payment.type = PAYMENT_TYPE.DEPOSIT;
      await f.payment.save();

      // 3. Create and approve complaint
      const complaint = await orderService.requestContractorDecline(f.order._id, sampleContractorUser, {
        reason: 'Lý do chính đáng',
      });
      await complaintService.adminUpdate(complaint.id, sampleAdmin.id, {
        status: COMPLAINT_STATUS.PROCESSING,
        decision: 'REFUND_APPROVED',
        adminNote: '[REFUND_APPROVED] Duyệt qua legacy flow test',
      });

      // 4. Calling paymentService.refund now succeeds because complaint is approved
      const refunded = await paymentService.refund(f.payment._id, sampleAdmin.id, 'Legacy route refund');
      assert.strictEqual(refunded.status, PAYMENT_STATUS.REFUNDED);

      // 5. Calling paymentService.refund a second time -> Fails with 409 ALREADY_REFUNDED
      await assert.rejects(
        () => paymentService.refund(f.payment._id, sampleAdmin.id, 'Second attempt'),
        (err) => {
          assert.strictEqual(err.status, 409);
          return true;
        }
      );
    } finally {
      await cleanupFixture(f);
    }
  });

  test('TC20: Unfreeze concurrency & administrative hold safety check', async () => {
    const f = await createFixture();
    try {
      const complaint = await orderService.requestContractorDecline(f.order._id, sampleContractorUser, {
        reason: 'Quá tải lịch thi công',
        description: 'Đội thợ bận công trình lớn khác nên xin hủy đơn',
      });

      const pFrozen = await Payment.findById(f.payment._id);
      assert.strictEqual(pFrozen.metadata.escrow.status, ESCROW_STATUS.FROZEN);

      // Set administrative hold on the order
      f.order.description = 'ADMIN_FREEZE_INVESTIGATION';
      await f.order.save();

      // Admin rejects complaint
      await complaintService.adminUpdate(complaint.id, sampleAdmin.id, {
        status: COMPLAINT_STATUS.REJECTED,
        decision: 'REJECTED',
        adminNote: 'Từ chối yêu cầu hủy',
      });

      // Escrow MUST remain FROZEN due to administrative hold on order
      const pStillFrozen = await Payment.findById(f.payment._id);
      assert.strictEqual(pStillFrozen.metadata.escrow.status, ESCROW_STATUS.FROZEN);

      // Clear administrative hold and trigger unfreeze
      f.order.description = 'Test repair request for unified refund flow';
      await f.order.save();
      await escrowService.unfreezeOnComplaintRejected(f.order._id, sampleAdmin.id, 'Hold removed');

      // Now escrow unfreezes to HELD
      const pUnfrozen = await Payment.findById(f.payment._id);
      assert.strictEqual(pUnfrozen.metadata.escrow.status, ESCROW_STATUS.HELD);
    } finally {
      await cleanupFixture(f);
    }
  });
});
