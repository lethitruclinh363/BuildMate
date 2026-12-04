const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const {
  snapshotContractorQuote,
  defaultEscrowRecord,
  applyDepositCaptured,
  releaseEscrow,
  ESCROW_STATUS,
  PAYOUT_STATUS,
} = require('../utils/contractor-finance');
const escrowService = require('../services/escrowService');
const commissionService = require('../services/commissionService');
const { Order, Payment, Commission, Complaint } = require('../repositories/commerceAccess');
const escrowStore = require('../repositories/escrowStore');
const { AuditLog, Policy } = require('../repositories/systemAccess');
const { userRepository } = require('../repositories/userRepository');
const { prisma } = require('../config/prisma');
const { signToken } = require('../services/authService');
const { startTestServer, api } = require('./helpers/http');

describe('Admin Order Detail Payout Button Disable & Idempotency', () => {
  const adminSrc = path.join(__dirname, '../../../admin/src');

  it('1. OrderDetailPage contains isPaidOut check and disables payout button', () => {
    const pagePath = path.join(adminSrc, 'orders/OrderDetailPage.tsx');
    assert.ok(fs.existsSync(pagePath), 'OrderDetailPage.tsx must exist');
    const content = fs.readFileSync(pagePath, 'utf8');

    assert.ok(content.includes('isPaidOut'), 'Must compute isPaidOut condition');
    assert.ok(content.includes('alreadyPaidOut'), 'Must reference alreadyPaidOut translation key');
    assert.ok(content.includes('disabled={busy || isPaidOut}'), 'Button must be disabled when isPaidOut');
    assert.ok(content.includes('cursor-not-allowed'), 'Button must show cursor-not-allowed when isPaidOut');
    assert.ok(content.includes('if (isPaidOut) return'), 'Click handler must guard against modal opening when isPaidOut');
  });

  it('2. Localization files contain alreadyPaidOut translation', () => {
    const vi = JSON.parse(fs.readFileSync(path.join(adminSrc, 'locales/vi.json'), 'utf8'));
    const en = JSON.parse(fs.readFileSync(path.join(adminSrc, 'locales/en.json'), 'utf8'));

    assert.equal(vi.escrow.alreadyPaidOut, 'Đã giải ngân');
    assert.equal(en.escrow.alreadyPaidOut, 'Paid out');
  });

  it('3. escrowService.settle protects against duplicate payouts (Idempotency)', async () => {
    // Check that escrowService source code has guards against double payout
    const escrowSrc = fs.readFileSync(path.join(__dirname, '../services/escrowService.js'), 'utf8');
    assert.ok(escrowSrc.includes('PAYOUT_ALREADY_PAID'), 'Must throw PAYOUT_ALREADY_PAID error');
    assert.ok(escrowSrc.includes('checkEscrow.payoutStatus === PAYOUT_STATUS.PAID'), 'Must check payoutStatus before transaction');
    assert.ok(escrowSrc.includes('escrow.payoutStatus === PAYOUT_STATUS.PAID'), 'Must check payoutStatus inside transaction');
  });

  it('4. Payment summary and order detail reflect PAID payout status correctly', () => {
    const snap = snapshotContractorQuote(520_000);
    const initialEscrow = defaultEscrowRecord(snap);
    const held = applyDepositCaptured(initialEscrow);
    assert.equal(held.ok, true);

    const released = releaseEscrow(held.escrow);
    assert.equal(released.ok, true);
    assert.equal(released.escrow.status, ESCROW_STATUS.RELEASED);
    assert.equal(released.escrow.payoutStatus, PAYOUT_STATUS.PAID);
    assert.equal(released.escrow.payoutAmount, 26_000);

    const paymentDoc = {
      amount: 78_000,
      metadata: {
        finance: snap,
        escrow: released.escrow,
      },
    };

    const { escrow } = escrowService.financeOf(paymentDoc);
    assert.equal(escrow.payoutStatus, 'PAID');
    assert.equal(escrow.contractorHoldAmount, 26_000);
  });

  it('5. Executes real HTTP POST /api/admin/orders/:id/escrow/settle for 315,000 VND & 520,000 VND, prevents duplicate payout (409), and syncs contractor earnings', async () => {
    const orig = {
      orderFindById: Order.findById,
      orderCountDocuments: Order.countDocuments,
      paymentFindOne: Payment.findOne,
      paymentFindById: Payment.findById,
      commissionFindOne: Commission.findOne,
      commissionFind: Commission.find,
      commissionCreate: Commission.create,
      complaintFind: Complaint.find,
      prismaTransaction: prisma.$transaction,
      lockByPayment: escrowStore.lockByPayment,
      persistTransition: escrowStore.persistTransition,
      tablesReady: escrowStore.tablesReady,
      insertPayout: escrowStore.insertPayout,
      auditCreate: AuditLog.create,
      policyCount: Policy.countDocuments,
      findByIdForAuth: userRepository.findByIdForAuth,
    };

    const clone = (obj) => JSON.parse(JSON.stringify(obj));
    const adminId = '64f000000000000000000001';
    const customerId = '64f000000000000000000002';
    const contractorId = '64f000000000000000000003';

    function makeFixture(orderId, orderCode, totalAmount) {
      const snap = snapshotContractorQuote(totalAmount);
      const held = applyDepositCaptured(defaultEscrowRecord(snap)).escrow;
      held.remainingSettled = true;
      held.remainingSettledKind = 'CUSTOMER_CONFIRMED';
      held.remainingSettledAt = new Date().toISOString();
      held.status = ESCROW_STATUS.RELEASE_PENDING;

      const orderDoc = {
        _id: orderId,
        id: orderId,
        orderCode,
        title: `Test order ${orderCode}`,
        customerId,
        contractorId,
        amount: totalAmount,
        status: 'CUSTOMER_ACCEPTED',
        paymentStatus: 'PAID',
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
          };
        },
      };

      const paymentDoc = {
        _id: `${orderId}-pay`,
        pgId: orderId === 'ord-315' ? 990315 : 990520,
        orderId,
        customerId,
        contractorId,
        type: 'DEPOSIT',
        status: 'PAID',
        amount: snap.depositAmount,
        metadata: { finance: snap, escrow: held },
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

      return { orderDoc, paymentDoc };
    }

    const ordersMap = new Map();
    const paymentsList = [];
    const commissionsList = [];

    const f315 = makeFixture('ord-315', 'BM-TEST-315', 315_000);
    const f520 = makeFixture('ord-520', 'BM-TEST-520', 520_000);
    // Simulate historical stale 2,363 hold on 315k order before settle
    f315.paymentDoc.metadata.finance.contractorHold = 2_363;
    f315.paymentDoc.metadata.escrow.contractorHoldAmount = 2_363;
    ordersMap.set(f315.orderDoc._id, f315.orderDoc);
    ordersMap.set(f520.orderDoc._id, f520.orderDoc);
    paymentsList.push(f315.paymentDoc, f520.paymentDoc);

    let server;
    try {
      Policy.countDocuments = async () => 1;
      userRepository.findByIdForAuth = async (id) => {
        if (String(id) === adminId) return { id: adminId, _id: adminId, role: 'ADMIN', accountStatus: 'ACTIVE', tokenVersion: 0 };
        if (String(id) === contractorId) return { id: contractorId, _id: contractorId, role: 'CONTRACTOR', accountStatus: 'ACTIVE', tokenVersion: 0 };
        return null;
      };
      Order.findById = async (id) => ordersMap.get(String(id)) || null;
      Order.countDocuments = async () => 2;
      Payment.findOne = async (q) => paymentsList.find((p) => (!q.orderId || p.orderId === q.orderId) && (!q.type || p.type === q.type)) || null;
      Payment.findById = async (id) => paymentsList.find((p) => String(p._id) === String(id)) || null;
      Complaint.find = async () => [];
      Commission.findOne = async (q) => commissionsList.find((c) => String(c.paymentId) === String(q.paymentId)) || null;
      Commission.find = () => ({
        sort: async () => commissionsList.slice(),
      });
      Commission.create = async (payload, tx) => {
        const doc = {
          _id: `comm-${commissionsList.length + 1}`,
          ...payload,
          createdAt: new Date().toISOString(),
          toPublic() {
            return { ...this };
          },
        };
        const targetList = tx ? tx._commissions : commissionsList;
        targetList.push(doc);
        return doc;
      };
      prisma.$transaction = async (fn) => {
        const snapshotPayments = clone(paymentsList.map((p) => p.metadata));
        const tx = { _commissions: clone(commissionsList) };
        try {
          const res = await fn(tx);
          commissionsList.length = 0;
          commissionsList.push(...tx._commissions.map((c) => ({ ...c, toPublic: () => ({ ...c }) })));
          return res;
        } catch (err) {
          paymentsList.forEach((p, idx) => { p.metadata = snapshotPayments[idx]; });
          throw err;
        }
      };
      escrowStore.lockByPayment = async () => {};
      escrowStore.tablesReady = async () => false;
      escrowStore.insertPayout = async () => ({ created: false });
      escrowStore.persistTransition = async (payment, fromStatus, finance, nextEscrow) => {
        if ((payment.metadata?.escrow?.status || 'NOT_FUNDED') !== fromStatus) {
          return { ok: false, code: 'ESCROW_CAS_FAILED' };
        }
        payment.metadata = { ...payment.metadata, finance: clone(finance), escrow: clone(nextEscrow) };
        return { ok: true };
      };
      AuditLog.create = async (entry) => ({ toPublic: () => entry });

      server = await startTestServer();
      const adminToken = signToken({ _id: adminId, role: 'ADMIN', email: 'admin@test.local', tokenVersion: 0 });
      const contractorToken = signToken({ _id: contractorId, role: 'CONTRACTOR', email: 'cont@test.local', tokenVersion: 0 });

      // 1. Settle 315,000 VND order -> 15,750 VND payout (200 OK, not 500)
      const res315 = await api(server.origin, {
        method: 'POST',
        path: '/api/admin/orders/ord-315/escrow/settle',
        token: adminToken,
      });
      assert.equal(res315.status, 200, JSON.stringify(res315.json));
      assert.equal(res315.json.data.payoutStatus, 'PAID');
      assert.equal(res315.json.data.isPaidOut, true);
      assert.equal(f315.paymentDoc.metadata.escrow.status, 'RELEASED');
      assert.equal(f315.paymentDoc.metadata.escrow.payoutAmount, 15_750);
      assert.equal(f315.paymentDoc.metadata.escrow.releasedAmount, 15_750);

      // 2. Second settle attempt blocked with 409 PAYOUT_ALREADY_PAID
      const dup315 = await api(server.origin, {
        method: 'POST',
        path: '/api/admin/orders/ord-315/escrow/settle',
        token: adminToken,
      });
      assert.equal(dup315.status, 409);
      assert.equal(dup315.json.code, 'PAYOUT_ALREADY_PAID');

      // 3. Settle 520,000 VND order -> 26,000 VND payout
      const res520 = await api(server.origin, {
        method: 'POST',
        path: '/api/admin/orders/ord-520/escrow/settle',
        token: adminToken,
      });
      assert.equal(res520.status, 200, JSON.stringify(res520.json));
      assert.equal(f520.paymentDoc.metadata.escrow.payoutAmount, 26_000);

      // 4. Verify contractor earnings endpoint syncs 15,750 + 26,000 = 41,750
      const earnRes = await api(server.origin, {
        method: 'GET',
        path: '/api/contractor/earnings',
        token: contractorToken,
      });
      assert.equal(earnRes.status, 200);
      assert.equal(earnRes.json.data.paidOutEarning, 41_750);
      assert.equal(earnRes.json.data.netEarning, 41_750);
      assert.equal(earnRes.json.data.unpaidEarning, 0);
      assert.equal(earnRes.json.data.completedJobsCount, 2);
      assert.equal(earnRes.json.data.items.every((item) => item.payoutStatus === 'PAID'), true);

      // 5. Verify rollback atomicity if Commission.create throws mid-transaction
      const fFail = makeFixture('ord-fail', 'BM-TEST-FAIL', 400_000);
      ordersMap.set(fFail.orderDoc._id, fFail.orderDoc);
      paymentsList.push(fFail.paymentDoc);
      Commission.create = async () => {
        throw new Error('Simulated DB commission insert failure');
      };
      const failRes = await api(server.origin, {
        method: 'POST',
        path: '/api/admin/orders/ord-fail/escrow/settle',
        token: adminToken,
      });
      assert.equal(failRes.status, 500);
      assert.equal(fFail.paymentDoc.metadata.escrow.status, ESCROW_STATUS.RELEASE_PENDING);
      assert.equal(fFail.paymentDoc.metadata.escrow.payoutStatus, PAYOUT_STATUS.NONE);
      assert.equal(fFail.paymentDoc.metadata.escrow.releasedAmount, 0);
    } finally {
      if (server) await server.close();
      Order.findById = orig.orderFindById;
      Order.countDocuments = orig.orderCountDocuments;
      Payment.findOne = orig.paymentFindOne;
      Payment.findById = orig.paymentFindById;
      Commission.findOne = orig.commissionFindOne;
      Commission.find = orig.commissionFind;
      Commission.create = orig.commissionCreate;
      Complaint.find = orig.complaintFind;
      escrowStore.lockByPayment = orig.lockByPayment;
      escrowStore.persistTransition = orig.persistTransition;
      escrowStore.tablesReady = orig.tablesReady;
      escrowStore.insertPayout = orig.insertPayout;
      AuditLog.create = orig.auditCreate;
      Policy.countDocuments = orig.policyCount;
      userRepository.findByIdForAuth = orig.findByIdForAuth;
      prisma.$transaction = orig.prismaTransaction;
    }
  });
});
