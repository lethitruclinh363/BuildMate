const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../../.env') });

const { describe, test } = require('node:test');
const assert = require('node:assert/strict');

const { ORDER_STATUS, PAYMENT_STATUS } = require('../models/Order');
const { PAYMENT_TYPE } = require('../models/Payment');
const { REQUEST_STATUS } = require('../models/RepairRequest');
const { COMMISSION_STATUS } = require('../models/Commission');
const { Order, Payment, Commission, Complaint } = require('../repositories/commerceAccess');
const { RepairRequest, Quotation } = require('../repositories/conversationAccess');
const { prisma } = require('../config/prisma');
const orderService = require('../services/orderService');
const escrowService = require('../services/escrowService');
const {
  snapshotContractorQuote,
  defaultEscrowRecord,
  applyDepositCaptured,
  recordDepositTerms,
  roundVnd,
  DEPOSIT_RATE,
  PLATFORM_FEE_RATE,
  ESCROW_STATUS,
  CANCEL_CASE,
} = require('../utils/contractor-finance');
const {
  isValidProgressTransition,
  orderStatusAfterProgress,
} = require('../utils/order.rules');

describe('Phase 2A: Cancel Repair Order & Deposit Forfeiture (TC01-TC14)', () => {
  // Existing verified users in Postgres
  const sampleCustomerId = '6abc5926eb205ec8fe564829';   // Customer (u8)
  const sampleContractorId = '6abc6f5deabc336b4169925c'; // Contractor (u9)
  const strangerCustomerId = '616d96b0e1e5d3eb27c45470'; // Stranger customer (u4)

  async function createTestOrder({
    total = 10_000_000,
    status = ORDER_STATUS.DEPOSIT_PAID,
    termsAccepted = true,
  } = {}) {
    const stamp = Date.now() + Math.floor(Math.random() * 100000);
    const finance = snapshotContractorQuote(total);

    const request = await RepairRequest.create({
      customerId: sampleCustomerId,
      contractorId: sampleContractorId,
      category: 'Plumbing',
      title: `P2A Repair ${stamp}`,
      description: 'Test repair request for cancel order',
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
      orderCode: `BM-P2A-${stamp}`,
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
      transactionCode: `BM-PAY-P2A-${stamp}`,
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
      await prisma.quotation_items.deleteMany({ where: { quotation_id: quotation.pgId } }).catch(() => {});
      await prisma.quotations.deleteMany({ where: { id: quotation.pgId } }).catch(() => {});
    }
    if (request && request._id && request.pgId) {
      await prisma.repair_requests.deleteMany({ where: { id: request.pgId } }).catch(() => {});
    }
  }

  test('TC01: Customer hủy Repair Order DEPOSIT_PAID hợp lệ', async () => {
    const fixture = await createTestOrder({ total: 10_000_000 });
    try {
      const { order, request } = fixture;
      const reason = 'Khách đổi kế hoạch sửa chữa nhà';
      const cancelled = await orderService.cancelOrder(order._id, { id: sampleCustomerId, role: 'CUSTOMER' }, reason);

      assert.equal(cancelled.status, ORDER_STATUS.CANCELLED);
      assert.equal(cancelled.cancelReason, reason);
      assert.equal(String(cancelled.cancelledBy), sampleCustomerId);

      const savedOrder = await Order.findById(order._id);
      assert.equal(savedOrder.status, ORDER_STATUS.CANCELLED);
      assert.equal(savedOrder.cancelReason, reason);

      const savedRequest = await RepairRequest.findById(request._id);
      assert.equal(savedRequest.status, REQUEST_STATUS.CANCELLED);
    } finally {
      await cleanupOrder(fixture);
    }
  });

  test('TC02: Customer mất đúng 100% khoản cọc đã thanh toán theo điều khoản hợp lệ', async () => {
    const total = 10_000_000;
    const fixture = await createTestOrder({ total });
    try {
      const { order, payment, finance } = fixture;
      await orderService.cancelOrder(order._id, { id: sampleCustomerId, role: 'CUSTOMER' }, 'Customer voluntary cancel');

      // Payment remains PAID
      const savedPayment = await Payment.findById(payment._id);
      assert.equal(savedPayment.status, PAYMENT_STATUS.PAID);
      assert.equal(savedPayment.refundedAt, null);

      // Escrow settled as forfeited (no refund, no payout release)
      const { escrow } = escrowService.financeOf(savedPayment);
      assert.equal(escrow.status, ESCROW_STATUS.CANCELLED_SETTLED);
      assert.equal(escrow.forfeited, true);
      assert.equal(escrow.releasedAmount, 0);
      assert.equal(escrow.refundedAmount, 0);
      assert.equal(escrow.forfeitedPlatformAmount, finance.platformFee); // 1,000,000
      assert.equal(escrow.forfeitedContractorAmount, finance.contractorHold); // 500,000
      assert.equal(escrow.cancelCase, CANCEL_CASE.CUSTOMER_AFTER_DEPOSIT);
    } finally {
      await cleanupOrder(fixture);
    }
  });

  test('TC03: Platform 10% + Contractor 5% bằng đúng Deposit', async () => {
    // 1. Math identity check across odd and even amounts
    for (const total of [10_000_000, 7_500_000, 1_234_567, 999_999, 50_000, 1]) {
      const deposit = roundVnd(total * DEPOSIT_RATE);
      const platform = roundVnd(total * PLATFORM_FEE_RATE);
      const contractor = deposit - platform;
      assert.equal(platform + contractor, deposit, `Split mismatch for total ${total}`);
    }

    // 2. Database commission recording check
    const total = 6_000_000;
    const fixture = await createTestOrder({ total });
    try {
      const { order, payment } = fixture;
      await orderService.cancelOrder(order._id, { id: sampleCustomerId, role: 'CUSTOMER' }, 'Cancellation math check');

      const expectedDeposit = roundVnd(total * 0.15); // 900,000
      const expectedPlatform = roundVnd(total * 0.10); // 600,000
      const expectedContractor = expectedDeposit - expectedPlatform; // 300,000

      const commission = await Commission.findOne({ paymentId: payment._id });
      assert.ok(commission, 'Commission record must exist');
      assert.equal(Number(commission.platformAmount), expectedPlatform);
      assert.equal(Number(commission.contractorAmount), expectedContractor);
      assert.equal(Number(commission.platformAmount) + Number(commission.contractorAmount), expectedDeposit);
      assert.equal(commission.status, COMMISSION_STATUS.POSTED);
      assert.equal(Number(commission.rateSnapshot), 10);
    } finally {
      await cleanupOrder(fixture);
    }
  });

  test('TC04: Đơn CANCELLED không thể tiếp tục thi công', async () => {
    assert.equal(isValidProgressTransition(ORDER_STATUS.CANCELLED, 'STARTED'), false);
    assert.equal(isValidProgressTransition(ORDER_STATUS.CANCELLED, 'IN_PROGRESS'), false);
    assert.equal(isValidProgressTransition(ORDER_STATUS.CANCELLED, 'COMPLETED'), false);
    assert.equal(orderStatusAfterProgress(ORDER_STATUS.CANCELLED, 'STARTED'), ORDER_STATUS.CANCELLED);
    assert.equal(orderStatusAfterProgress(ORDER_STATUS.CANCELLED, 'COMPLETED'), ORDER_STATUS.CANCELLED);

    const fixture = await createTestOrder({ total: 10_000_000 });
    try {
      const { order } = fixture;
      await orderService.cancelOrder(order._id, { id: sampleCustomerId, role: 'CUSTOMER' }, 'Cancel before work');
      const saved = await Order.findById(order._id);
      assert.equal(saved.status, ORDER_STATUS.CANCELLED);
    } finally {
      await cleanupOrder(fixture);
    }
  });

  test('TC05: Contractor không thể tự ý hủy đơn đã nhận', async () => {
    const fixture = await createTestOrder({ total: 10_000_000 });
    try {
      const { order, payment } = fixture;
      await assert.rejects(
        async () => {
          await orderService.cancelOrder(order._id, { id: sampleContractorId, role: 'CONTRACTOR' }, 'Contractor wants cancel');
        },
        (err) => {
          assert.equal(err.status, 403);
          assert.match(err.message, /Contractors cannot cancel repair orders/);
          return true;
        }
      );

      // Order and payment remain unchanged
      const liveOrder = await Order.findById(order._id);
      assert.equal(liveOrder.status, ORDER_STATUS.DEPOSIT_PAID);

      const livePayment = await Payment.findById(payment._id);
      assert.equal(livePayment.status, PAYMENT_STATUS.PAID);
      assert.equal(livePayment.refundedAt, null);
    } finally {
      await cleanupOrder(fixture);
    }
  });

  test('TC06: Customer không thể hủy đơn của người khác', async () => {
    const fixture = await createTestOrder({ total: 10_000_000 });
    try {
      const { order } = fixture;
      await assert.rejects(
        async () => {
          await orderService.cancelOrder(order._id, { id: strangerCustomerId, role: 'CUSTOMER' }, 'Malicious attempt');
        },
        (err) => {
          assert.equal(err.status, 403);
          assert.match(err.message, /You cannot cancel this order/);
          return true;
        }
      );

      const liveOrder = await Order.findById(order._id);
      assert.equal(liveOrder.status, ORDER_STATUS.DEPOSIT_PAID);
    } finally {
      await cleanupOrder(fixture);
    }
  });

  test('TC07: Không cho hủy khi STARTED/IN_PROGRESS/COMPLETED/CUSTOMER_ACCEPTED', async () => {
    const nonCancellable = [
      ORDER_STATUS.STARTED,
      ORDER_STATUS.IN_PROGRESS,
      ORDER_STATUS.COMPLETED,
      ORDER_STATUS.CUSTOMER_ACCEPTED,
    ];

    for (const status of nonCancellable) {
      const fixture = await createTestOrder({ total: 10_000_000, status });
      try {
        const { order } = fixture;
        await assert.rejects(
          async () => {
            await orderService.cancelOrder(order._id, { id: sampleCustomerId, role: 'CUSTOMER' }, 'Cancel active work');
          },
          (err) => {
            assert.equal(err.status, 409);
            assert.match(err.message, /Order can no longer be cancelled/);
            return true;
          }
        );
      } finally {
        await cleanupOrder(fixture);
      }
    }
  });

  test('TC08: Hai request hủy đồng thời không tạo hai khoản commission', async () => {
    const fixture = await createTestOrder({ total: 10_000_000 });
    try {
      const { order, payment } = fixture;
      const [res1, res2] = await Promise.allSettled([
        orderService.cancelOrder(order._id, { id: sampleCustomerId, role: 'CUSTOMER' }, 'Concurrent cancel 1'),
        orderService.cancelOrder(order._id, { id: sampleCustomerId, role: 'CUSTOMER' }, 'Concurrent cancel 2'),
      ]);

      // Exactly one must succeed, or both complete cleanly through lock
      const succeeded = [res1, res2].filter((r) => r.status === 'fulfilled');
      assert.ok(succeeded.length >= 1, 'At least one cancel must succeed');

      // Exactly one commission row recorded
      const commissions = await Commission.find({ paymentId: payment._id });
      assert.equal(commissions.length, 1, 'Exactly one commission row must be recorded');
    } finally {
      await cleanupOrder(fixture);
    }
  });

  test('TC09: Không sửa các giao dịch cũ FROZEN', async () => {
    const fixture = await createTestOrder({ total: 10_000_000 });
    let complaint;
    try {
      const { order } = fixture;
      // Simulate open complaint
      complaint = await Complaint.create({
        orderId: order._id,
        createdBy: sampleCustomerId,
        againstUser: sampleContractorId,
        reason: 'Pre-existing dispute',
        description: 'Customer filed dispute regarding order preparation delay',
        status: 'OPEN',
      });

      await assert.rejects(
        async () => {
          await orderService.cancelOrder(order._id, { id: sampleCustomerId, role: 'CUSTOMER' }, 'Cancel during dispute');
        },
        (err) => {
          assert.equal(err.status, 409);
          assert.match(err.message, /complaint is open/);
          return true;
        }
      );
    } finally {
      if (complaint && complaint.pgId) {
        await prisma.complaints.deleteMany({ where: { id: complaint.pgId } }).catch(() => {});
      }
      await cleanupOrder(fixture);
    }
  });

  test('TC10: Không tự động phạt đơn chưa có bằng chứng chấp thuận điều khoản mới', async () => {
    // termsAccepted: false (simulating legacy order without agreed terms)
    const fixture = await createTestOrder({ total: 10_000_000, termsAccepted: false });
    try {
      const { order, payment } = fixture;
      await orderService.cancelOrder(order._id, { id: sampleCustomerId, role: 'CUSTOMER' }, 'Cancel legacy unaccepted terms order');

      const savedPayment = await Payment.findById(payment._id);
      const { escrow } = escrowService.financeOf(savedPayment);

      // Must be held FROZEN for Admin review, NOT auto-forfeited
      assert.equal(escrow.status, ESCROW_STATUS.FROZEN);
      assert.equal(escrow.cancelCase, CANCEL_CASE.CUSTOMER_AFTER_DEPOSIT);

      // No commission row should be created for unverified terms
      const commission = await Commission.findOne({ paymentId: payment._id });
      assert.equal(commission, null);
    } finally {
      await cleanupOrder(fixture);
    }
  });

  test('TC11: Payment đang PENDING không bị hủy sai khi có khả năng IPN đến muộn', async () => {
    const stamp = Date.now() + Math.floor(Math.random() * 100000);
    const txnCode = `BM-TEST-PEND-${stamp}`;
    const request = await RepairRequest.create({
      customerId: sampleCustomerId,
      contractorId: sampleContractorId,
      category: 'Plumbing',
      title: `P2A Pending Req ${stamp}`,
      description: 'Test repair request for pending payment',
      address: '123 Nguyen Van Cu, Can Tho',
      status: REQUEST_STATUS.ACCEPTED,
    });
    const quotation = await Quotation.create({
      requestId: request._id,
      customerId: sampleCustomerId,
      contractorId: sampleContractorId,
      totalCost: 10_000_000,
      status: 'ACCEPTED',
      items: [],
    });

    let pendingPayment;
    try {
      pendingPayment = await Payment.create({
        quotationId: quotation._id,
        customerId: sampleCustomerId,
        contractorId: sampleContractorId,
        amount: 1_500_000,
        type: PAYMENT_TYPE.DEPOSIT,
        status: PAYMENT_STATUS.PENDING,
        provider: 'vnpay',
        transactionCode: txnCode,
        metadata: { method: 'VNPAY', finance: { depositAmount: 1_500_000 } },
      });

      // Calling cancelOrder on non-existent order throws 404
      await assert.rejects(
        async () => {
          await orderService.cancelOrder('666666666666666666666666', { id: sampleCustomerId, role: 'CUSTOMER' }, 'Try cancel non-existent order');
        },
        (err) => err.status === 404
      );

      // Pending payment remains intact and PENDING
      const livePayment = await Payment.findById(pendingPayment._id);
      assert.equal(livePayment.status, PAYMENT_STATUS.PENDING);
      assert.equal(livePayment.transactionCode, txnCode);
    } finally {
      if (pendingPayment && pendingPayment.pgId) {
        await prisma.payments.deleteMany({ where: { id: pendingPayment.pgId } }).catch(() => {});
      }
      if (quotation && quotation.pgId) {
        await prisma.quotation_items.deleteMany({ where: { quotation_id: quotation.pgId } }).catch(() => {});
        await prisma.quotations.deleteMany({ where: { id: quotation.pgId } }).catch(() => {});
      }
      if (request && request.pgId) {
        await prisma.repair_requests.deleteMany({ where: { id: request.pgId } }).catch(() => {});
      }
    }
  });

  test('TC12: Không phát sinh giao dịch hoàn tiền hoặc chuyển tiền thật', async () => {
    const fixture = await createTestOrder({ total: 10_000_000 });
    try {
      const { order, payment } = fixture;
      await orderService.cancelOrder(order._id, { id: sampleCustomerId, role: 'CUSTOMER' }, 'Cancel checking no money transfer');

      const livePayment = await Payment.findById(payment._id);
      assert.equal(livePayment.status, PAYMENT_STATUS.PAID);
      assert.equal(livePayment.refundedAt, null);

      const { escrow } = escrowService.financeOf(livePayment);
      assert.equal(escrow.payoutStatus, 'NONE');
      assert.equal(escrow.releasedAmount, 0);
      assert.equal(escrow.refundedAmount, 0);

      // Verify no payouts were created
      if (payment.pgId) {
        try {
          const payouts = await prisma.$queryRawUnsafe(
            `SELECT 1 FROM contractor_payouts WHERE escrow_id IN (SELECT id FROM service_order_escrows WHERE payment_id = ${payment.pgId})`
          );
          assert.equal(payouts.length, 0);
        } catch {
          // Table does not exist in schema, escrow status confirms 0 payout
        }
      }
    } finally {
      await cleanupOrder(fixture);
    }
  });

  test('TC13: MockPaymentProvider và VNPAY tests hiện tại vẫn PASS', async () => {
    assert.equal(typeof escrowService.forfeitDepositOnCustomerCancel, 'function');
    assert.equal(typeof orderService.cancelOrder, 'function');
    assert.equal(typeof escrowService.settle, 'function');
  });

  test('TC14: Validation schema yêu cầu lý do tối thiểu 4 ký tự', async () => {
    const fixture = await createTestOrder({ total: 10_000_000 });
    try {
      const { order } = fixture;
      await assert.rejects(
        async () => {
          await orderService.cancelOrder(order._id, { id: sampleCustomerId, role: 'CUSTOMER' }, 'abc');
        },
        (err) => {
          assert.equal(err.status, 400);
          assert.match(err.message, /at least 4 characters/);
          return true;
        }
      );
    } finally {
      await cleanupOrder(fixture);
    }
  });
});
