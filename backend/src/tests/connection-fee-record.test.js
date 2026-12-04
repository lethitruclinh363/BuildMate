const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const { snapshotContractorQuote, defaultEscrowRecord, applyDepositCaptured, ESCROW_STATUS, CANCEL_CASE } = require('../utils/contractor-finance');
const { Order, Payment, Commission, Complaint } = require('../repositories/commerceAccess');
const { AuditLog, Policy } = require('../repositories/systemAccess');
const { userRepository } = require('../repositories/userRepository');
const { prisma } = require('../config/prisma');
const partnerAccess = require('../repositories/partnerAccess');
const escrowStore = require('../repositories/escrowStore');
const { signToken } = require('../services/authService');
const { startTestServer, api } = require('./helpers/http');

describe('Record Platform 10% Connection Fee (3.2.50 QA 1-11)', () => {
  it('verifies VI/EN parity for Escrow Management 10% Connection Fee and Order Detail keys', () => {
    const adminDir = path.join(__dirname, '../../../admin/src');
    const vi = JSON.parse(fs.readFileSync(path.join(adminDir, 'locales/vi.json'), 'utf8'));
    const en = JSON.parse(fs.readFileSync(path.join(adminDir, 'locales/en.json'), 'utf8'));

    const requiredEscrowKeys = [
      'feeTotalStat',
      'platformRevenueHint',
      'contractorHoldStat',
      'capturedDepositStat',
      'pendingConnectionFeesStat',
      'paidOutAmountStat',
      'tabConnectionFees',
      'feeStatusRecorded',
      'feeStatusPending',
      'feeStatusReversed',
      'colFeeOrderCode',
      'colFeeCustomer',
      'colFeeContractor',
      'colFeeOrderTotal',
      'colFeeDeposit15',
      'colFeeConnection10',
      'colFeePayout5',
      'colFeeStatus',
      'colFeeRecordedDate',
      'colFeeViewDetails',
      'viewDetails',
      'notRecordedYet',
      'emptyConnectionFees',
    ];
    for (const k of requiredEscrowKeys) {
      assert.ok(vi.escrow[k], `Missing vi.escrow.${k}`);
      assert.ok(en.escrow[k], `Missing en.escrow.${k}`);
    }
    assert.ok(vi.adminOrders.financeBreakdownTitle);
    assert.ok(en.adminOrders.financeBreakdownTitle);
    assert.ok(vi.adminOrders.directPayment85);
    assert.ok(en.adminOrders.directPayment85);
  });

  it('validates all connection fee lifecycle cases (unpaid, pending, 520k=52k, 315k=31.5k, anti-duplicate, reversed, consistency)', async () => {
    const orig = {
      orderFind: Order.find,
      orderFindById: Order.findById,
      paymentFind: Payment.find,
      paymentFindOne: Payment.findOne,
      paymentFindById: Payment.findById,
      commissionFind: Commission.find,
      commissionFindOne: Commission.findOne,
      commissionCreate: Commission.create,
      complaintFind: Complaint.find,
      prismaTransaction: prisma.$transaction,
      contractorFindMany: prisma.contractor_profiles.findMany,
      lockByPayment: escrowStore.lockByPayment,
      persistTransition: escrowStore.persistTransition,
      tablesReady: escrowStore.tablesReady,
      insertPayout: escrowStore.insertPayout,
      auditCreate: AuditLog.create,
      policyCount: Policy.countDocuments,
      findByIdForAuth: userRepository.findByIdForAuth,
      findUsersByIds: partnerAccess.findUsersByIds,
    };

    const clone = (v) => JSON.parse(JSON.stringify(v));
    const adminId = '64f100000000000000000001';
    const customerId = '64f100000000000000000002';
    const contractorId = '64f100000000000000000003';

    const ordersList = [];
    const paymentsList = [];
    const commissionsList = [];
    const complaintsList = [];

    function addOrderFixture({ orderId, orderCode, total, paymentStatus, escrowStatus, remainingSettled }) {
      const snap = snapshotContractorQuote(total);
      let escrow = defaultEscrowRecord(snap);
      if (paymentStatus === 'PAID') {
        escrow = applyDepositCaptured(escrow).escrow;
      }
      if (escrowStatus) escrow.status = escrowStatus;
      if (remainingSettled) {
        escrow.remainingSettled = true;
        escrow.remainingSettledKind = 'CUSTOMER_CONFIRMED';
        escrow.remainingSettledAt = new Date().toISOString();
      }
      const orderDoc = {
        _id: orderId,
        id: orderId,
        orderCode,
        title: `Repair ${orderCode}`,
        customerId,
        contractorId,
        amount: total,
        status: remainingSettled ? 'CUSTOMER_ACCEPTED' : (paymentStatus === 'PAID' ? 'DEPOSIT_PAID' : 'QUOTATION_ACCEPTED'),
        paymentStatus,
        createdAt: new Date(),
        toPublic() {
          return {
            id: this._id,
            orderCode: this.orderCode,
            title: this.title,
            customerId: this.customerId,
            contractorId: this.contractorId,
            amount: this.amount,
            status: this.status,
            paymentStatus: this.paymentStatus,
            createdAt: this.createdAt,
          };
        },
        async save() {
          return this;
        },
      };
      const paymentDoc = {
        _id: `${orderId}-pay`,
        pgId: paymentsList.length + 1000,
        orderId,
        customerId,
        contractorId,
        type: 'DEPOSIT',
        status: paymentStatus,
        amount: snap.depositAmount,
        metadata: { finance: snap, escrow },
        createdAt: new Date(),
        toPublic() {
          return {
            id: this._id,
            orderId: this.orderId,
            amount: this.amount,
            type: this.type,
            status: this.status,
            metadata: clone(this.metadata),
          };
        },
      };
      ordersList.push(orderDoc);
      paymentsList.push(paymentDoc);
      return { orderDoc, paymentDoc };
    }

    // Case 1: Unpaid order (no deposit)
    addOrderFixture({ orderId: 'ord-unpaid', orderCode: 'BM-CF-UNPAID', total: 400_000, paymentStatus: 'UNPAID', escrowStatus: ESCROW_STATUS.NOT_FUNDED, remainingSettled: false });
    // Case 2: Deposited but not ready for settlement (PENDING)
    addOrderFixture({ orderId: 'ord-held', orderCode: 'BM-CF-HELD', total: 200_000, paymentStatus: 'PAID', escrowStatus: ESCROW_STATUS.HELD, remainingSettled: false });
    // Case 3: 520,000 VND ready to settle
    addOrderFixture({ orderId: 'ord-520', orderCode: 'BM-CF-520', total: 520_000, paymentStatus: 'PAID', escrowStatus: ESCROW_STATUS.RELEASE_PENDING, remainingSettled: true });
    // Case 4: 315,000 VND ready to settle
    addOrderFixture({ orderId: 'ord-315', orderCode: 'BM-CF-315', total: 315_000, paymentStatus: 'PAID', escrowStatus: ESCROW_STATUS.RELEASE_PENDING, remainingSettled: true });
    // Case 5: Reversed / refunded order
    const refunded = addOrderFixture({ orderId: 'ord-ref', orderCode: 'BM-CF-REF', total: 600_000, paymentStatus: 'REFUNDED', escrowStatus: ESCROW_STATUS.REFUNDED, remainingSettled: false });
    refunded.paymentDoc.metadata.escrow.refundedAmount = 90_000;
    commissionsList.push({
      _id: 'comm-rev',
      paymentId: refunded.paymentDoc._id,
      orderId: refunded.orderDoc._id,
      contractorId,
      rateSnapshot: 10,
      platformAmount: 60_000,
      contractorAmount: 30_000,
      status: 'REVERSED',
      createdAt: new Date(),
      updatedAt: new Date(),
      toPublic() {
        return { ...this };
      },
    });

    let server;
    try {
      Policy.countDocuments = async () => 1;
      userRepository.findByIdForAuth = async (id) => (
        String(id) === adminId ? { id: adminId, _id: adminId, role: 'ADMIN', accountStatus: 'ACTIVE', tokenVersion: 0 } : null
      );
      partnerAccess.findUsersByIds = async () => [
        { _id: customerId, name: 'Nguyen Customer', email: 'c@test.local' },
        { _id: contractorId, name: 'Tran Contractor', email: 't@test.local' },
      ];
      prisma.contractor_profiles.findMany = async () => [
        { business_name: 'Doi Tho Test', users_contractor_profiles_user_idTousers: { legacy_mongo_id: contractorId } },
      ];
      Order.find = async () => ordersList.slice();
      Order.findById = async (id) => ordersList.find((o) => String(o._id) === String(id)) || null;
      Payment.find = (q = {}) => {
        const res = paymentsList.filter((p) => !q.type || p.type === q.type);
        res.sort = () => res.slice().reverse();
        return res;
      };
      Payment.findOne = async (q) => paymentsList.find((p) => (!q.orderId || p.orderId === q.orderId) && (!q.type || p.type === q.type)) || null;
      Payment.findById = async (id) => paymentsList.find((p) => String(p._id) === String(id)) || null;
      Complaint.find = (q = {}) => {
        const res = q.orderId?.$in
          ? complaintsList.filter((c) => q.orderId.$in.includes(c.orderId))
          : complaintsList.filter((c) => !q.orderId || c.orderId === q.orderId);
        res.sort = () => res.slice().reverse();
        return res;
      };
      Commission.find = async () => commissionsList.slice();
      Commission.findOne = async (q) => commissionsList.find((c) => String(c.paymentId) === String(q.paymentId)) || null;
      Commission.create = async (payload, tx) => {
        const doc = {
          _id: `comm-${commissionsList.length + 1}`,
          ...payload,
          createdAt: new Date(),
          toPublic() {
            return { ...this };
          },
        };
        if (tx && tx._commissions) tx._commissions.push(doc);
        else commissionsList.push(doc);
        return doc;
      };
      prisma.$transaction = async (fn) => {
        const snapMeta = clone(paymentsList.map((p) => p.metadata));
        const tx = { _commissions: commissionsList.slice() };
        try {
          const out = await fn(tx);
          commissionsList.length = 0;
          commissionsList.push(...tx._commissions);
          return out;
        } catch (err) {
          paymentsList.forEach((p, idx) => { p.metadata = snapMeta[idx]; });
          throw err;
        }
      };
      escrowStore.lockByPayment = async () => {};
      escrowStore.tablesReady = async () => false;
      escrowStore.insertPayout = async () => ({ created: false });
      escrowStore.persistTransition = async (payment, fromStatus, finance, nextEscrow) => {
        if ((payment.metadata?.escrow?.status || 'NOT_FUNDED') !== fromStatus) return { ok: false, code: 'ESCROW_CAS_FAILED' };
        payment.metadata = { ...payment.metadata, finance: clone(finance), escrow: clone(nextEscrow) };
        return { ok: true };
      };
      AuditLog.create = async (e) => ({ toPublic: () => e });

      // Ensure adminFinanceService picks up mocked partnerAccess.findUsersByIds by passing through require cache
      server = await startTestServer();
      const adminToken = signToken({ _id: adminId, role: 'ADMIN', email: 'admin@test.local', tokenVersion: 0 });

      // Before settlement: 0 platform revenue, pending fees = 20k (held) + 52k (520) + 31.5k (315) = 103,500
      // (Unpaid 400k and Reversed 600k must NOT be included!)
      const summaryBefore = await api(server.origin, { path: '/api/admin/finance/summary', token: adminToken });
      assert.equal(summaryBefore.status, 200);
      assert.equal(summaryBefore.json.data.platformFeeTotal, 0);
      assert.equal(summaryBefore.json.data.pendingConnectionFees, 103_500);
      assert.equal(summaryBefore.json.data.connectionFeesPendingCount, 3);
      assert.equal(summaryBefore.json.data.connectionFeesReversedCount, 1);

      // Settle 520,000 VND -> records 52,000 connection fee & 26,000 payout
      const s520 = await api(server.origin, { method: 'POST', path: '/api/admin/orders/ord-520/escrow/settle', token: adminToken });
      assert.equal(s520.status, 200);
      // Duplicate settle blocked (409), no double revenue
      const dup520 = await api(server.origin, { method: 'POST', path: '/api/admin/orders/ord-520/escrow/settle', token: adminToken });
      assert.equal(dup520.status, 409);

      // Settle 315,000 VND -> records 31,500 connection fee & 15,750 payout
      const s315 = await api(server.origin, { method: 'POST', path: '/api/admin/orders/ord-315/escrow/settle', token: adminToken });
      assert.equal(s315.status, 200);

      // Summary after settlements:
      // Platform Revenue (10%) = 52,000 + 31,500 = 83,500
      // Contractor Payout (5%) = 26,000 + 15,750 = 41,750
      // Pending Connection Fees = 20,000 (ord-held only!)
      const summaryAfter = await api(server.origin, { path: '/api/admin/finance/summary', token: adminToken });
      assert.equal(summaryAfter.status, 200);
      assert.equal(summaryAfter.json.data.platformFeeTotal, 83_500);
      assert.equal(summaryAfter.json.data.contractorHoldTotal, 41_750);
      assert.equal(summaryAfter.json.data.pendingConnectionFees, 20_000);
      assert.equal(summaryAfter.json.data.connectionFeesRecordedCount, 2);
      assert.equal(summaryAfter.json.data.connectionFeesPendingCount, 1);
      assert.equal(summaryAfter.json.data.connectionFeesReversedCount, 1);

      // Tab CONNECTION_FEES + filter RECORDED returns 2 rows (ord-520, ord-315) with pagination total = 2
      const feeRowsRes = await api(server.origin, {
        path: '/api/admin/finance/escrow?page=1&limit=20&status=CONNECTION_FEES&feeStatus=RECORDED',
        token: adminToken,
      });
      assert.equal(feeRowsRes.status, 200);
      assert.equal(feeRowsRes.json.pagination.total, 2);
      const r520 = feeRowsRes.json.data.find((r) => r.orderCode === 'BM-CF-520');
      const r315 = feeRowsRes.json.data.find((r) => r.orderCode === 'BM-CF-315');
      assert.equal(r520.recordedPlatformFee, 52_000);
      assert.equal(r520.contractorHold, 26_000);
      assert.equal(r520.connectionFeeStatus, 'RECORDED');
      assert.ok(r520.connectionFeeRecordedAt);
      assert.equal(r315.recordedPlatformFee, 31_500);
      assert.equal(r315.contractorHold, 15_750);
      assert.equal(r315.connectionFeeStatus, 'RECORDED');

      // Consistency with Order Detail GET /api/orders/:id
      const detail520 = await api(server.origin, { path: '/api/orders/ord-520', token: adminToken });
      assert.equal(detail520.status, 200);
      assert.equal(detail520.json.data.connectionFee.status, 'RECORDED');
      assert.equal(detail520.json.data.connectionFee.recordedAmount, 52_000);
      assert.equal(detail520.json.data.finance.contractorHold, 26_000);
      assert.equal(detail520.json.data.finance.remainingAmount, 442_000);
      assert.ok(detail520.json.data.connectionFee.recordedAt);

      const detailHeld = await api(server.origin, { path: '/api/orders/ord-held', token: adminToken });
      assert.equal(detailHeld.status, 200);
      assert.equal(detailHeld.json.data.connectionFee.status, 'PENDING');
      assert.equal(detailHeld.json.data.connectionFee.recordedAmount, 0);
      assert.equal(detailHeld.json.data.connectionFee.amount, 20_000);
    } finally {
      if (server) await server.close();
      Order.find = orig.orderFind;
      Order.findById = orig.orderFindById;
      Payment.find = orig.paymentFind;
      Payment.findOne = orig.paymentFindOne;
      Payment.findById = orig.paymentFindById;
      Commission.find = orig.commissionFind;
      Commission.findOne = orig.commissionFindOne;
      Commission.create = orig.commissionCreate;
      Complaint.find = orig.complaintFind;
      prisma.$transaction = orig.prismaTransaction;
      prisma.contractor_profiles.findMany = orig.contractorFindMany;
      escrowStore.lockByPayment = orig.lockByPayment;
      escrowStore.persistTransition = orig.persistTransition;
      escrowStore.tablesReady = orig.tablesReady;
      escrowStore.insertPayout = orig.insertPayout;
      AuditLog.create = orig.auditCreate;
      Policy.countDocuments = orig.policyCount;
      userRepository.findByIdForAuth = orig.findByIdForAuth;
      partnerAccess.findUsersByIds = orig.findUsersByIds;
    }
  });
});
