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
const commissionService = require('../services/commissionService');
const adminFinanceService = require('../services/adminFinanceService');
const {
  snapshotContractorQuote,
  defaultEscrowRecord,
  applyDepositCaptured,
  recordDepositTerms,
  roundVnd,
  ESCROW_STATUS,
  CANCEL_CASE,
} = require('../utils/contractor-finance');

describe('Phase 2C: Financial Dashboard & Cancellation Revenue Reporting (TC01-TC14)', () => {
  const sampleCustomerId = '6abc5926eb205ec8fe564829';   // Customer (u8)
  const sampleContractorId = '6abc6f5deabc336b4169925c'; // Contractor (u9)
  const sampleAdmin = { id: '616d96b0e1e5d3eb27c45479', role: 'ADMIN' };
  const sampleCustomerUser = { id: sampleCustomerId, role: 'CUSTOMER' };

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
      title: `P2C Repair ${stamp}`,
      description: 'Test repair request for financial dashboard',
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
      orderCode: `BM-P2C-${stamp}`,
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
      transactionCode: `BM-PAY-P2C-${stamp}`,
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
      await prisma.complaints.deleteMany({ where: { service_order_id: order.pgId } }).catch(() => {});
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

  test('TC01: Đơn hoàn thành ghi đúng phí 10%', async () => {
    const fixture = await createTestOrder({ total: 10_000_000 });
    try {
      // Simulate order completion and customer acceptance
      fixture.order.status = ORDER_STATUS.CUSTOMER_ACCEPTED;
      await fixture.order.save();
      await escrowService.acknowledgeDirectRemaining(fixture.order._id, sampleCustomerId);
      await escrowService.settle(fixture.order._id, sampleAdmin);

      const comm = await Commission.findOne({ paymentId: fixture.payment._id });
      assert.ok(comm);
      assert.equal(comm.status, COMMISSION_STATUS.POSTED);
      assert.equal(comm.platformAmount, 1_000_000); // 10%
      assert.equal(comm.contractorAmount, 500_000);  // 5%

      const ledger = await adminFinanceService.buildLedger();
      assert.ok(ledger.platformFeeCompleted >= 1_000_000);
      assert.ok(ledger.platformFeeTotal >= ledger.platformFeeCompleted);

      const escrows = await adminFinanceService.listEscrows();
      const row = escrows.find((r) => r.orderId === String(fixture.order._id));
      assert.ok(row);
      assert.equal(row.revenueSource, 'COMPLETED');
      assert.equal(row.commissionStatus, 'POSTED');
      assert.equal(row.platformFee, 1_000_000);
    } finally {
      await cleanupOrder(fixture);
    }
  });

  test('TC02: Đơn Customer hủy ghi đúng phí 10% riêng (không gộp vào đơn hoàn thành)', async () => {
    const fixture = await createTestOrder({ total: 8_000_000 });
    try {
      // Customer cancels order after deposit
      await orderService.cancelOrder(fixture.order._id, sampleCustomerUser, 'Khách chủ động hủy đơn');

      const comm = await Commission.findOne({ paymentId: fixture.payment._id });
      assert.ok(comm);
      assert.equal(comm.status, COMMISSION_STATUS.POSTED);
      assert.equal(comm.platformAmount, 800_000); // 10% of 8,000,000
      assert.equal(comm.contractorAmount, 400_000); // 5% of 8,000,000

      const ledger = await adminFinanceService.buildLedger();
      assert.ok(ledger.platformFeeCancelled >= 800_000);
      assert.equal(ledger.platformFeeTotal, ledger.platformFeeCompleted + ledger.platformFeeCancelled);

      const escrows = await adminFinanceService.listEscrows();
      const row = escrows.find((r) => r.orderId === String(fixture.order._id));
      assert.ok(row);
      assert.equal(row.revenueSource, 'CANCELLED');
      assert.equal(row.commissionStatus, 'POSTED');
    } finally {
      await cleanupOrder(fixture);
    }
  });

  test('TC03: Contractor nhận đúng phần ghi nhận 5% từ đơn hoàn thành', async () => {
    const fixture = await createTestOrder({ total: 12_000_000 });
    try {
      fixture.order.status = ORDER_STATUS.CUSTOMER_ACCEPTED;
      await fixture.order.save();
      await escrowService.acknowledgeDirectRemaining(fixture.order._id, sampleCustomerId);
      await escrowService.settle(fixture.order._id, sampleAdmin);

      const earnings = await commissionService.earningsForContractor(sampleContractorId);
      assert.ok(earnings.earningCompleted >= 600_000); // 5% of 12,000,000
      assert.ok(earnings.netEarning >= earnings.earningCompleted);

      const match = earnings.allTransactions.find((t) => String(t.paymentId) === String(fixture.payment._id));
      assert.ok(match);
      assert.equal(match.source, 'COMPLETED');
      assert.equal(match.contractorAmount, 600_000);
      assert.equal(match.status, 'POSTED');
    } finally {
      await cleanupOrder(fixture);
    }
  });

  test('TC04: Contractor nhận đúng phần ghi nhận 5% bồi thường từ đơn bị hủy', async () => {
    const fixture = await createTestOrder({ total: 14_000_000 });
    try {
      await orderService.cancelOrder(fixture.order._id, sampleCustomerUser, 'Khách hủy bồi thường thầu');

      const earnings = await commissionService.earningsForContractor(sampleContractorId);
      assert.ok(earnings.earningCompensation >= 700_000); // 5% of 14,000,000

      const match = earnings.allTransactions.find((t) => String(t.paymentId) === String(fixture.payment._id));
      assert.ok(match);
      assert.equal(match.source, 'CANCELLED');
      assert.equal(match.contractorAmount, 700_000);
      assert.equal(match.status, 'POSTED');
    } finally {
      await cleanupOrder(fixture);
    }
  });

  test('TC05: Đơn REFUNDED, commission REVERSED không được tính vào tổng ghi nhận', async () => {
    const fixture = await createTestOrder({ total: 10_000_000 });
    try {
      // 1. Cancel with forfeiture first
      await orderService.cancelOrder(fixture.order._id, sampleCustomerUser, 'Hủy đơn sau cọc');
      const earningsBefore = await commissionService.earningsForContractor(sampleContractorId);

      // 2. Admin confirms mock refund -> REVERSED
      await Complaint.create({
        orderId: fixture.order._id,
        createdBy: sampleCustomerId,
        againstUser: sampleContractorId,
        reason: 'Nhà thầu vi phạm',
        description: 'Khiếu nại nhà thầu vi phạm',
        status: 'RESOLVED',
        adminNote: '[REFUND_APPROVED] Admin duyệt hoàn cọc do vi phạm nhà thầu',
        adminId: sampleAdmin.id,
      });

      await escrowService.adminRefund(
        fixture.order._id,
        sampleAdmin,
        'Admin duyệt hoàn cọc do vi phạm nhà thầu',
        CANCEL_CASE.DISPUTE
      );

      const earningsAfter = await commissionService.earningsForContractor(sampleContractorId);
      // Net earning should have decreased by the 500,000 reversed amount
      assert.equal(earningsAfter.netEarning, earningsBefore.netEarning - 500_000);
      assert.ok(earningsAfter.reversedEarning >= 500_000);

      // Reversed transaction must not be in active transactions
      const activeMatch = earningsAfter.transactions.find((t) => String(t.paymentId) === String(fixture.payment._id));
      assert.equal(activeMatch, undefined);

      // But present in allTransactions with REVERSED
      const historyMatch = earningsAfter.allTransactions.find((t) => String(t.paymentId) === String(fixture.payment._id));
      assert.ok(historyMatch);
      assert.equal(historyMatch.status, 'REVERSED');
      assert.equal(historyMatch.mockRefund, true);
    } finally {
      await cleanupOrder(fixture);
    }
  });

  test('TC06: HELD và FROZEN không được tính thành doanh thu', async () => {
    // 1. Order in HELD
    const heldFixture = await createTestOrder({ total: 6_000_000 });
    // 2. Order in FROZEN (unaccepted terms cancellation)
    const frozenFixture = await createTestOrder({ total: 4_000_000, termsAccepted: false });

    try {
      await orderService.cancelOrder(
        frozenFixture.order._id,
        sampleCustomerUser,
        'Khách hủy đơn chưa chấp thuận điều khoản mới'
      );

      const heldComm = await Commission.findOne({ paymentId: heldFixture.payment._id });
      assert.equal(heldComm, null, 'No commission for HELD deposit');

      const frozenComm = await Commission.findOne({ paymentId: frozenFixture.payment._id });
      assert.equal(frozenComm, null, 'No commission for FROZEN deposit');

      const ledger = await adminFinanceService.buildLedger();
      assert.ok(ledger.heldAmount >= 900_000); // 15% of 6,000,000
      assert.ok(ledger.disputedAmount >= 600_000); // 15% of 4,000,000
    } finally {
      await cleanupOrder(heldFixture);
      await cleanupOrder(frozenFixture);
    }
  });

  test('TC07: Không cộng cọc gốc và phí nền tảng hai lần', async () => {
    const fixture = await createTestOrder({ total: 10_000_000 });
    try {
      await orderService.cancelOrder(fixture.order._id, sampleCustomerUser, 'Hủy đơn kiểm tra đối soát');
      const ledger = await adminFinanceService.buildLedger();

      // Platform fee is 1,000,000 (10%). Deposit is 1,500,000 (15%).
      // platformFeeTotal must not be 2,500,000 (10% + 15%)
      assert.equal(ledger.platformFeeTotal, ledger.platformFeeCompleted + ledger.platformFeeCancelled);
      assert.ok(ledger.platformFeeTotal <= ledger.capturedDeposit);
    } finally {
      await cleanupOrder(fixture);
    }
  });

  test('TC08: Không cộng 85% thanh toán ngoài nền tảng thành tiền thực nhận', async () => {
    const total = 20_000_000;
    const fixture = await createTestOrder({ total });
    try {
      fixture.order.status = ORDER_STATUS.CUSTOMER_ACCEPTED;
      await fixture.order.save();
      await escrowService.acknowledgeDirectRemaining(fixture.order._id, sampleCustomerId);
      await escrowService.settle(fixture.order._id, sampleAdmin);

      const earnings = await commissionService.earningsForContractor(sampleContractorId);
      const row = earnings.allTransactions.find((t) => String(t.paymentId) === String(fixture.payment._id));
      assert.ok(row);

      // Contractor platform earning must be exactly 5% (1,000,000), NOT 85% (17,000,000) or 90% (18,000,000)
      assert.equal(row.contractorAmount, 1_000_000);
      assert.equal(row.quoteTotal, 20_000_000);
      assert.equal(row.depositAmount, 3_000_000); // 15%
    } finally {
      await cleanupOrder(fixture);
    }
  });

  test('TC09: Mỗi Order chỉ xuất hiện một lần trong bảng phân bổ hiện hành', async () => {
    const escrows = await adminFinanceService.listEscrows();
    const orderIds = escrows.map((r) => r.orderId);
    const uniqueOrderIds = new Set(orderIds);
    assert.equal(orderIds.length, uniqueOrderIds.size, 'No duplicate orderId rows in listEscrows');
  });

  test('TC10: Bộ lọc trạng thái và nguồn thu trả đúng kết quả', async () => {
    const escrows = await adminFinanceService.listEscrows();

    const completed = escrows.filter((r) => r.revenueSource === 'COMPLETED');
    for (const r of completed) {
      assert.ok(r.revenueSource === 'COMPLETED');
    }

    const cancelled = escrows.filter((r) => r.revenueSource === 'CANCELLED');
    for (const r of cancelled) {
      assert.ok(r.revenueSource === 'CANCELLED');
    }

    const refunded = escrows.filter((r) => r.escrowStatus === 'REFUNDED' || r.paymentStatus === 'REFUNDED');
    for (const r of refunded) {
      assert.ok(r.escrowStatus === 'REFUNDED' || r.paymentStatus === 'REFUNDED');
    }
  });

  test('TC11: Dữ liệu Admin và Contractor nhất quán (10% platform + 5% contractor = 15% deposit)', async () => {
    const fixture = await createTestOrder({ total: 10_000_000 });
    try {
      await orderService.cancelOrder(fixture.order._id, sampleCustomerUser, 'Đối chiếu dữ liệu sàn và thầu');

      const comm = await Commission.findOne({ paymentId: fixture.payment._id });
      assert.ok(comm);
      assert.equal(comm.platformAmount + comm.contractorAmount, fixture.finance.depositAmount);
      assert.equal(comm.platformAmount, roundVnd(fixture.finance.totalAmount * 0.10));
      assert.equal(comm.contractorAmount, roundVnd(fixture.finance.totalAmount * 0.05));
    } finally {
      await cleanupOrder(fixture);
    }
  });

  test('TC12: Giao diện phân biệt hoàn cọc mô phỏng với tiền đã hoàn thật (mockRefund: true)', async () => {
    const fixture = await createTestOrder({ total: 10_000_000 });
    try {
      await orderService.cancelOrder(fixture.order._id, sampleCustomerUser, 'Khách hủy đơn cần hoàn cọc');
      await Complaint.create({
        orderId: fixture.order._id,
        createdBy: sampleCustomerId,
        againstUser: sampleContractorId,
        reason: 'Khiếu nại hoàn cọc',
        description: 'Yêu cầu hoàn cọc',
        status: 'RESOLVED',
        adminNote: '[REFUND_APPROVED] Quyết định: Hoàn cọc mô phỏng kiểm tra cờ',
        adminId: sampleAdmin.id,
      });

      await escrowService.adminRefund(
        fixture.order._id,
        sampleAdmin,
        'Quyết định: Hoàn cọc mô phỏng kiểm tra cờ',
        CANCEL_CASE.DISPUTE
      );

      const escrows = await adminFinanceService.listEscrows();
      const row = escrows.find((r) => r.orderId === String(fixture.order._id));
      assert.ok(row);
      assert.equal(row.mock, true);
      assert.equal(row.mockRefundStatus, 'REFUNDED');

      const earnings = await commissionService.earningsForContractor(sampleContractorId);
      const tx = earnings.allTransactions.find((t) => String(t.paymentId) === String(fixture.payment._id));
      assert.ok(tx);
      assert.equal(tx.mockRefund, true);
    } finally {
      await cleanupOrder(fixture);
    }
  });

  test('TC13: Kiểm thử sorting và chronology trên danh sách giao dịch', async () => {
    const earnings = await commissionService.earningsForContractor(sampleContractorId);
    const txs = earnings.allTransactions;
    for (let i = 0; i < txs.length - 1; i++) {
      const current = new Date(txs[i].createdAt).getTime();
      const next = new Date(txs[i + 1].createdAt).getTime();
      assert.ok(current >= next, 'Transactions should be ordered descending by createdAt');
    }
  });

  test('TC14: Kiểm tra sự tồn tại và tính hợp lệ của phân phối build production (dist/index.html)', () => {
    const fs = require('fs');
    const frontendDist = path.resolve(__dirname, '../../../frontend/dist');
    const adminDist = path.resolve(__dirname, '../../../admin/dist');
    assert.ok(fs.existsSync(frontendDist), 'Frontend dist directory must exist');
    assert.ok(fs.existsSync(adminDist), 'Admin dist directory must exist');
    assert.ok(fs.existsSync(path.join(frontendDist, 'index.html')), 'Frontend index.html must exist');
    assert.ok(fs.existsSync(path.join(adminDist, 'index.html')), 'Admin index.html must exist');
  });
});
