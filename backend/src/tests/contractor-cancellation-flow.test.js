const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../../.env') });

const { describe, test, before, after } = require('node:test');
const assert = require('node:assert/strict');

const { ORDER_STATUS, PAYMENT_STATUS } = require('../models/Order');
const { PAYMENT_TYPE } = require('../models/Payment');
const { REQUEST_STATUS } = require('../models/RepairRequest');
const { COMPLAINT_STATUS } = require('../models/Complaint');
const { Order, Payment, Commission, Complaint } = require('../repositories/commerceAccess');
const { RepairRequest, Quotation } = require('../repositories/conversationAccess');
const { prisma } = require('../config/prisma');
const orderService = require('../services/orderService');
const escrowService = require('../services/escrowService');
const complaintService = require('../services/complaintService');
const {
  snapshotContractorQuote,
  defaultEscrowRecord,
  applyDepositCaptured,
  recordDepositTerms,
  ESCROW_STATUS,
  CANCEL_CASE,
} = require('../utils/contractor-finance');

describe('Contractor Decline & Cancellation Request Flow (10/10 Test Cases)', () => {
  const sampleCustomerId = '6abc5926eb205ec8fe564829';   // Customer (u8)
  const sampleContractorId = '6abc6f5deabc336b4169925c'; // Contractor (u9)
  const strangerCustomerId = '616d96b0e1e5d3eb27c45470'; // Stranger customer (u4)
  const adminUser = { id: '6a888ecfc98733899aeb8293', role: 'ADMIN' };
  const contractorUser = { id: sampleContractorId, role: 'CONTRACTOR' };
  const customerUser = { id: sampleCustomerId, role: 'CUSTOMER' };

  async function createTestOrder({
    total = 10_000_000,
    status = ORDER_STATUS.DEPOSIT_PAID,
  } = {}) {
    const stamp = Date.now() + Math.floor(Math.random() * 100000);
    const finance = snapshotContractorQuote(total);

    const request = await RepairRequest.create({
      customerId: sampleCustomerId,
      contractorId: sampleContractorId,
      category: 'Plumbing',
      title: `Contractor Flow Test ${stamp}`,
      description: 'Test repair request for contractor decline/issue flow',
      address: '123 Nguyen Van Cu, Can Tho',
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
      orderCode: `BM-DECLINE-${stamp}`,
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
      transactionCode: `BM-PAY-DEC-${stamp}`,
      metadata: {
        finance,
        escrow: escrowRec,
        termsAcceptance: recordDepositTerms({ userId: sampleCustomerId }),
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
      await prisma.complaints.deleteMany({ where: { service_order_id: order.pgId } }).catch(() => {});
    }
    if (payment && payment._id && payment.pgId) {
      try {
        await prisma.$executeRawUnsafe(`DELETE FROM escrow_cancellations WHERE escrow_id IN (SELECT id FROM service_order_escrows WHERE payment_id = ${payment.pgId})`);
      } catch {}
      try {
        await prisma.$executeRawUnsafe(`DELETE FROM escrow_ledger WHERE escrow_id IN (SELECT id FROM service_order_escrows WHERE payment_id = ${payment.pgId})`);
      } catch {}
      try {
        await prisma.$executeRawUnsafe(`DELETE FROM service_order_escrows WHERE payment_id = ${payment.pgId}`);
      } catch {}
      await prisma.commissions.deleteMany({ where: { payment_id: payment.pgId } }).catch(() => {});
      await prisma.payments.deleteMany({ where: { id: payment.pgId } }).catch(() => {});
    }
    if (order && order._id && order.pgId) {
      await prisma.service_orders.deleteMany({ where: { id: order.pgId } }).catch(() => {});
    }
    if (quotation && quotation._id && quotation.pgId) {
      await prisma.quotations.deleteMany({ where: { id: quotation.pgId } }).catch(() => {});
    }
    if (request && request._id && request.pgId) {
      await prisma.repair_requests.deleteMany({ where: { id: request.pgId } }).catch(() => {});
    }
  }

  test('TC01: Contractor chưa nhận việc gửi yêu cầu từ chối -> thành công, tạo Complaint, không tự động hoàn cọc', async () => {
    const fixture = await createTestOrder({ status: ORDER_STATUS.DEPOSIT_PAID });
    try {
      const result = await orderService.requestContractorDecline(fixture.order._id, contractorUser, {
        reason: 'Bận lịch thi công khác không thể sắp xếp thợ',
        description: 'Đội thợ đang kẹt công trình lớn tại Cái Răng, xin phép từ chối đơn này để Admin xử lý cho khách.',
      });

      assert.ok(result.id);
      assert.equal(result.status, COMPLAINT_STATUS.OPEN);
      assert.ok(result.reason.includes('Yêu cầu hủy công việc') || result.reason.includes('Từ chối nhận việc'));

      // Check order status NOT cancelled
      const freshOrder = await Order.findById(fixture.order._id);
      assert.equal(freshOrder.status, ORDER_STATUS.DEPOSIT_PAID);

      // Check payment NOT refunded
      const freshPayment = await Payment.findById(fixture.payment._id);
      assert.equal(freshPayment.status, PAYMENT_STATUS.PAID);

      // Check getOrder returns pendingComplaint
      const detail = await orderService.getOrder(fixture.order._id, contractorUser);
      assert.ok(detail.pendingComplaint);
      assert.equal(detail.pendingComplaint.status, 'OPEN');
    } finally {
      await cleanupOrder(fixture);
    }
  });

  test('TC02: Contractor đã nhận việc và báo sự cố thi công -> thành công, tạo Complaint', async () => {
    const fixture = await createTestOrder({ status: ORDER_STATUS.STARTED });
    try {
      const result = await orderService.requestContractorIssue(fixture.order._id, contractorUser, {
        reason: 'Sự cố sập trần thạch cao bất ngờ',
        description: 'Hiện trường phát hiện kết cấu dầm yếu có nguy cơ sập, không đảm bảo an toàn thi công theo cam kết ban đầu.',
        attachments: ['https://example.com/suco1.jpg'],
      });

      assert.ok(result.id);
      assert.equal(result.status, COMPLAINT_STATUS.OPEN);
      assert.ok(result.reason.includes('Báo sự cố thi công'));

      // Check order status NOT cancelled
      const freshOrder = await Order.findById(fixture.order._id);
      assert.equal(freshOrder.status, ORDER_STATUS.STARTED);
    } finally {
      await cleanupOrder(fixture);
    }
  });

  test('TC03: Contractor gọi API hủy đơn trực tiếp -> Bị từ chối (403 Forbidden)', async () => {
    const fixture = await createTestOrder({ status: ORDER_STATUS.DEPOSIT_PAID });
    try {
      await assert.rejects(
        async () => {
          await orderService.cancelOrder(fixture.order._id, contractorUser, 'Contractor tu y huy');
        },
        (err) => {
          assert.equal(err.statusCode, 403);
          assert.ok(err.message.includes('Contractors cannot cancel repair orders'));
          return true;
        }
      );
    } finally {
      await cleanupOrder(fixture);
    }
  });

  test('TC04: Yêu cầu đang chờ Admin -> Tiền cọc giữ nguyên trong Escrow, không được hoàn cọc', async () => {
    const fixture = await createTestOrder({ status: ORDER_STATUS.DEPOSIT_PAID });
    try {
      await orderService.requestContractorDecline(fixture.order._id, contractorUser, {
        reason: 'Trở ngại di chuyển xa',
      });

      const freshPayment = await Payment.findById(fixture.payment._id);
      const { escrow } = escrowService.financeOf(freshPayment);

      // Escrow must NOT be refunded
      assert.notEqual(escrow.status, ESCROW_STATUS.REFUNDED);
      assert.equal(freshPayment.status, PAYMENT_STATUS.PAID);
    } finally {
      await cleanupOrder(fixture);
    }
  });

  test('TC05: Admin chấp thuận yêu cầu lỗi Contractor -> Hoàn 100% tiền cọc, Order chuyển CANCELLED, Escrow REFUNDED', async () => {
    const fixture = await createTestOrder({ status: ORDER_STATUS.DEPOSIT_PAID });
    try {
      // 1. Contractor declines
      const complaintRes = await orderService.requestContractorDecline(fixture.order._id, contractorUser, {
        reason: 'Không bố trí được thợ',
      });

      // 2. Admin approves complaint decision
      await complaintService.adminUpdate(complaintRes.id, adminUser.id, {
        status: COMPLAINT_STATUS.RESOLVED,
        decision: 'REFUND_APPROVED',
        adminNote: '[REFUND_APPROVED] Admin xác nhận lỗi từ phía nhà thầu, chấp thuận hoàn cọc',
      });

      // 3. Admin executes refund in Escrow
      const refundRes = await escrowService.adminRefund(
        fixture.order._id,
        adminUser,
        'Admin xác nhận lỗi từ phía nhà thầu không nhận việc, hoàn 100% cọc cho khách hàng',
        CANCEL_CASE.CONTRACTOR_CANCEL
      );

      assert.equal(refundRes.mock, true);
      assert.equal(refundRes.refundedAmount, fixture.finance.depositAmount);

      // 3. Check Order CANCELLED
      const freshOrder = await Order.findById(fixture.order._id);
      assert.equal(freshOrder.status, ORDER_STATUS.CANCELLED);

      // 4. Check Payment REFUNDED
      const freshPayment = await Payment.findById(fixture.payment._id);
      assert.equal(freshPayment.status, PAYMENT_STATUS.REFUNDED);

      // 5. Check Complaint RESOLVED
      const freshComplaint = await Complaint.findById(complaintRes.id);
      assert.equal(freshComplaint.status, COMPLAINT_STATUS.RESOLVED);
      assert.ok(freshComplaint.adminNote.includes('REFUND_APPROVED'));
    } finally {
      await cleanupOrder(fixture);
    }
  });

  test('TC06: Admin từ chối yêu cầu của Contractor -> Không hoàn cọc, Complaint REJECTED, Order giữ nguyên', async () => {
    const fixture = await createTestOrder({ status: ORDER_STATUS.DEPOSIT_PAID });
    try {
      const complaintRes = await orderService.requestContractorDecline(fixture.order._id, contractorUser, {
        reason: 'Lý do không chính đáng',
      });

      // Admin rejects
      await complaintService.adminUpdate(complaintRes.id, adminUser.id, {
        status: COMPLAINT_STATUS.PROCESSING,
        adminNote: 'Đang xem xét lý do của nhà thầu',
      });

      await complaintService.adminUpdate(complaintRes.id, adminUser.id, {
        status: COMPLAINT_STATUS.REJECTED,
        adminNote: 'Admin từ chối yêu cầu hủy của nhà thầu vì hợp đồng đã cam kết',
      });

      // Order must remain DEPOSIT_PAID
      const freshOrder = await Order.findById(fixture.order._id);
      assert.equal(freshOrder.status, ORDER_STATUS.DEPOSIT_PAID);

      // Payment still PAID (not refunded)
      const freshPayment = await Payment.findById(fixture.payment._id);
      assert.equal(freshPayment.status, PAYMENT_STATUS.PAID);
      const { escrow } = escrowService.financeOf(freshPayment);
      assert.notEqual(escrow.status, ESCROW_STATUS.REFUNDED);
    } finally {
      await cleanupOrder(fixture);
    }
  });

  test('TC07: Contractor gửi yêu cầu trùng lặp khi yêu cầu trước đang chờ xử lý -> Bị từ chối (409 Conflict)', async () => {
    const fixture = await createTestOrder({ status: ORDER_STATUS.DEPOSIT_PAID });
    try {
      // First request succeeds
      await orderService.requestContractorDecline(fixture.order._id, contractorUser, {
        reason: 'Không thể nhận việc lần 1',
      });

      // Second duplicate request must be rejected with 409
      await assert.rejects(
        async () => {
          await orderService.requestContractorDecline(fixture.order._id, contractorUser, {
            reason: 'Gửi tiếp yêu cầu lần 2',
          });
        },
        (err) => {
          assert.equal(err.statusCode, 409);
          assert.equal(err.code, 'COMPLAINT_ALREADY_PENDING');
          return true;
        }
      );
    } finally {
      await cleanupOrder(fixture);
    }
  });

  test('TC08: Hoàn cọc lần thứ hai trên cùng một đơn -> Bị chặn (409 ALREADY_REFUNDED)', async () => {
    const fixture = await createTestOrder({ status: ORDER_STATUS.DEPOSIT_PAID });
    try {
      const complaintRes = await orderService.requestContractorDecline(fixture.order._id, contractorUser, {
        reason: 'Lỗi nhà thầu',
      });

      await complaintService.adminUpdate(complaintRes.id, adminUser.id, {
        status: COMPLAINT_STATUS.RESOLVED,
        decision: 'REFUND_APPROVED',
        adminNote: '[REFUND_APPROVED] Chấp thuận',
      });

      // First refund
      await escrowService.adminRefund(
        fixture.order._id,
        adminUser,
        'Hoàn cọc lần 1',
        CANCEL_CASE.CONTRACTOR_CANCEL
      );

      // Second refund attempt
      await assert.rejects(
        async () => {
          await escrowService.adminRefund(
            fixture.order._id,
            adminUser,
            'Hoàn cọc lần 2',
            CANCEL_CASE.CONTRACTOR_CANCEL
          );
        },
        (err) => {
          assert.equal(err.statusCode, 409);
          assert.equal(err.code, 'ALREADY_REFUNDED');
          return true;
        }
      );
    } finally {
      await cleanupOrder(fixture);
    }
  });

  test('TC09: Customer tự ý gọi API Admin refund -> Bị từ chối (403 Forbidden)', async () => {
    const fixture = await createTestOrder({ status: ORDER_STATUS.DEPOSIT_PAID });
    try {
      await assert.rejects(
        async () => {
          await escrowService.adminRefund(
            fixture.order._id,
            customerUser, // Customer role
            'Customer tries to call admin refund',
            CANCEL_CASE.CONTRACTOR_CANCEL
          );
        },
        (err) => {
          assert.equal(err.statusCode, 403);
          return true;
        }
      );
    } finally {
      await cleanupOrder(fixture);
    }
  });

  test('TC10: Đơn đã hoàn tất hoặc đã hoàn cọc -> Không được gửi yêu cầu hủy mới', async () => {
    const fixture = await createTestOrder({ status: ORDER_STATUS.COMPLETED });
    try {
      await assert.rejects(
        async () => {
          await orderService.requestContractorDecline(fixture.order._id, contractorUser, {
            reason: 'Đơn đã xong nhưng vẫn muốn từ chối',
          });
        },
        (err) => {
          assert.equal(err.statusCode, 409);
          return true;
        }
      );

      await assert.rejects(
        async () => {
          await orderService.requestContractorIssue(fixture.order._id, contractorUser, {
            reason: 'Đơn đã xong nhưng vẫn muốn báo sự cố',
            description: 'Mô tả sự cố cho đơn đã hoàn thành',
          });
        },
        (err) => {
          assert.equal(err.statusCode, 409);
          return true;
        }
      );
    } finally {
      await cleanupOrder(fixture);
    }
  });
});
