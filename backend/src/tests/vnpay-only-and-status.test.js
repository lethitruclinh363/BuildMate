const { describe, it, afterEach, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const paymentService = require('../services/paymentService');
const { VnPayPaymentProvider, sortObject } = require('../providers/VnPayPaymentProvider');
const { Order, Payment, runInTransaction } = require('../repositories/commerceAccess');
const commerceAccess = require('../repositories/commerceAccess');
const escrowStore = require('../repositories/escrowStore');
const { RepairRequest, Quotation } = require('../repositories/conversationAccess');
const { snapshotContractorQuote, roundVnd } = require('../utils/contractor-finance');
const { startTestServer, api } = require('./helpers/http');
const { signToken } = require('../services/authService');
const { AuditLog, Policy, Notification } = require('../repositories/systemAccess');
const { prisma } = require('../config/prisma');
const partnerAccess = require('../repositories/partnerAccess');
const { env } = require('../config/env');

const repoRoot = path.join(__dirname, '../../..');
const feSrc = path.join(repoRoot, 'frontend/src');
const adSrc = path.join(repoRoot, 'admin/src');

describe('Remove Mock Payment & Standardize Status Displays', () => {
  const restoreFns = [];
  afterEach(() => {
    while (restoreFns.length) restoreFns.pop()();
  });
  after(async () => {
    await prisma.$disconnect().catch(() => {});
  });

  function stub(obj, key, fn) {
    const orig = obj[key];
    obj[key] = fn;
    restoreFns.push(() => { obj[key] = orig; });
  }

  it('TC01-TC02: PaymentPage and payment.api only expose VNPay and remove Mock Payment completely', () => {
    const payPage = fs.readFileSync(path.join(feSrc, 'features/payments/pages/PaymentPage.tsx'), 'utf8');
    const payApi = fs.readFileSync(path.join(feSrc, 'features/payments/services/payment.api.ts'), 'utf8');
    const summaryCard = fs.readFileSync(path.join(feSrc, 'features/payments/components/PaymentSummaryCard.tsx'), 'utf8');
    const vnpReturn = fs.readFileSync(path.join(feSrc, 'features/payments/pages/VnPayReturnPage.tsx'), 'utf8');

    assert.doesNotMatch(payPage, /type="radio"|MOCK|mockSuccess|mockPayment|Mock Payment/i);
    assert.match(payPage, /paymentApi\.checkout\([^)]*'VNPAY'/);
    assert.match(payPage, /pay\.vnpayCta/);
    assert.doesNotMatch(payApi, /mockSuccess|method\s*=\s*'MOCK'/);
    assert.match(summaryCard, /labeled\(t,\s*'escrowStatus'/);
    assert.doesNotMatch(summaryCard, /\{summary\.escrowStatus/);
    assert.doesNotMatch(vnpReturn, /DEPOSIT_PAID/);
  });

  it('TC03-TC09, TC19: HTTP API blocks mock checkout & mock-success, verifies VNPay signatures/amounts/idempotency, preserves 15/10/5/85 split', async () => {
    const custUser = { _id: 'cust-vnp-1', id: 'cust-vnp-1', role: 'CUSTOMER', name: 'Customer A', status: 'ACTIVE', tokenVersion: 0 };
    const contrUser = { _id: 'contr-vnp-1', id: 'contr-vnp-1', role: 'CONTRACTOR', name: 'Contractor B', status: 'ACTIVE', tokenVersion: 0 };

    const payStore = new Map();
    const orderStore = new Map();
    const snap520 = snapshotContractorQuote(520_000);
    assert.equal(snap520.depositAmount, 78_000);
    assert.equal(snap520.platformFee, 52_000);
    assert.equal(snap520.contractorHold, 26_000);
    assert.equal(snap520.remainingAmount, 442_000);

    const makePayment = (id, overrides = {}) => ({
      _id: id,
      id,
      quotationId: 'quote-520',
      orderId: null,
      customerId: custUser._id,
      contractorId: contrUser._id,
      amount: 78_000,
      type: 'DEPOSIT',
      status: 'UNPAID',
      provider: 'mock', // also verifies TC19 legacy mock retry migration!
      transactionCode: null,
      metadata: {
        quotationId: 'quote-520',
        termsAcceptance: { accepted: true, version: 'CONTRACTOR_DEPOSIT_TERMS_V2_DRAFT' },
        finance: snap520,
      },
      async save() {
        payStore.set(this._id, this);
        return this;
      },
      toPublic() {
        return { ...this, id: this._id };
      },
      ...overrides,
    });

    payStore.set('pay-1', makePayment('pay-1'));
    payStore.set('pay-fail', makePayment('pay-fail'));

    const origEnv = { tmn: env.vnpayTmnCode, secret: env.vnpayHashSecret };
    env.vnpayTmnCode = 'TESTTMN1';
    env.vnpayHashSecret = 'TEST_VNPAY_SECRET_KEY_1234567890';
    restoreFns.push(() => {
      env.vnpayTmnCode = origEnv.tmn;
      env.vnpayHashSecret = origEnv.secret;
    });

    stub(Payment, 'findById', async (id) => payStore.get(String(id)) || null);
    stub(Payment, 'findOne', async (q = {}) => {
      for (const p of payStore.values()) {
        if (q.transactionCode && p.transactionCode === q.transactionCode) return p;
      }
      return null;
    });
    stub(Payment, 'find', async () => [...payStore.values()]);
    stub(Payment, 'listByOrder', async (oid) => [...payStore.values()].filter((p) => String(p.orderId) === String(oid)));
    stub(Order, 'findById', async (id) => orderStore.get(String(id)) || null);
    stub(Order, 'findOne', async () => null);
    stub(Order, 'create', async (doc) => {
      const ord = {
        ...doc,
        _id: 'ord-created-1',
        id: 'ord-created-1',
        save: async function () { orderStore.set(this._id, this); return this; },
        toPublic() { return { ...this, id: this._id }; },
      };
      orderStore.set(ord._id, ord);
      return ord;
    });
    stub(Quotation, 'findById', async () => ({
      _id: 'quote-520',
      requestId: 'req-520',
      customerId: custUser._id,
      contractorId: contrUser._id,
      totalCost: 520_000,
      status: 'ACCEPTED',
    }));
    stub(RepairRequest, 'findById', async () => ({
      _id: 'req-520',
      title: 'Sua ong nuoc',
      address: 'Can Tho',
      status: 'ACCEPTED',
      save: async () => {},
    }));
    stub(AuditLog, 'create', async () => ({ toPublic: () => ({ id: 'audit-1' }) }));
    stub(Notification, 'create', async () => ({ _id: 'notif-1', id: 'notif-1', toPublic: () => ({ id: 'notif-1' }) }));
    stub(Policy, 'findOne', async () => ({ _id: 'pol-1', status: 'ACTIVE', type: 'TERMS_OF_SERVICE' }));
    stub(Policy, 'create', async (d) => d);
    stub(prisma, '$transaction', async (fn) => fn(prisma));
    stub(commerceAccess, 'runInTransaction', async (fn) => fn(null));
    stub(escrowStore, 'tablesReady', async () => false);
    stub(escrowStore, 'lockByPayment', async () => {});
    stub(escrowStore, 'insertEscrowRow', async () => {});
    stub(escrowStore, 'compareAndSetMetadata', async () => true);
    stub(escrowStore, 'insertLedger', async () => {});
    stub(partnerAccess, 'findUsersByIds', async () => [custUser, contrUser]);

    const { userRepository } = require('../repositories/userRepository');
    stub(userRepository, 'findById', async (id) => (id === custUser._id ? custUser : contrUser));
    stub(userRepository, 'findByIdForAuth', async (id) => (id === custUser._id ? custUser : contrUser));

    const { server, origin, close } = await startTestServer();
    restoreFns.push(() => {
      try { server.closeAllConnections?.(); } catch {}
      return close();
    });
    const custToken = signToken(custUser);

    // TC03a: mock-success blocked with 403 unconditionally
    const mockTry = await api(origin, {
      method: 'POST',
      path: '/api/payments/pay-1/mock-success',
      token: custToken,
    });
    assert.equal(mockTry.status, 403);
    assert.equal(payStore.get('pay-1').status, 'UNPAID');

    // TC03b: checkout with method: 'MOCK' rejected at validator (422)
    const mockCheckout = await api(origin, {
      method: 'POST',
      path: '/api/payments/pay-1/checkout',
      token: custToken,
      body: { method: 'MOCK', termsAccepted: true },
    });
    assert.equal(mockCheckout.status, 422);
    assert.equal(payStore.get('pay-1').status, 'UNPAID');

    // TC04 + TC19: checkout with VNPAY succeeds & migrates stale 'mock' provider
    const vnpCheckout = await api(origin, {
      method: 'POST',
      path: '/api/payments/pay-1/checkout',
      token: custToken,
      body: { method: 'VNPAY', termsAccepted: true },
    });
    assert.equal(vnpCheckout.status, 200);
    assert.equal(vnpCheckout.json.data.checkout.provider, 'vnpay');
    assert.ok(vnpCheckout.json.data.checkout.redirectUrl.startsWith('https://sandbox.vnpayment.vn/paymentv2/vpcpay.html?'));
    const txn1 = vnpCheckout.json.data.payment.transactionCode;
    assert.equal(payStore.get('pay-1').status, 'PENDING');

    const signVnp = (params) => {
      const sorted = sortObject(params);
      const data = Object.keys(sorted).map((k) => `${k}=${sorted[k]}`).join('&');
      return crypto.createHmac('sha512', env.vnpayHashSecret).update(Buffer.from(data, 'utf-8')).digest('hex');
    };

    // TC07a: tampered signature rejected (RspCode: '97')
    const badSig = await api(origin, {
      method: 'POST',
      path: '/api/payments/vnpay/ipn',
      body: {
        vnp_TmnCode: env.vnpayTmnCode,
        vnp_TxnRef: txn1,
        vnp_Amount: '7800000',
        vnp_ResponseCode: '00',
        vnp_TransactionStatus: '00',
        vnp_SecureHash: 'tampered',
      },
    });
    assert.equal(badSig.json.RspCode, '97');
    assert.equal(payStore.get('pay-1').status, 'PENDING');

    // TC07b: wrong amount rejected (RspCode: '04')
    const wrongAmtParams = {
      vnp_TmnCode: env.vnpayTmnCode,
      vnp_TxnRef: txn1,
      vnp_Amount: '1000000',
      vnp_ResponseCode: '00',
      vnp_TransactionStatus: '00',
    };
    const wrongAmt = await api(origin, {
      method: 'POST',
      path: '/api/payments/vnpay/ipn',
      body: { ...wrongAmtParams, vnp_SecureHash: signVnp(wrongAmtParams) },
    });
    assert.equal(wrongAmt.json.RspCode, '04');
    assert.equal(payStore.get('pay-1').status, 'PENDING');

    // TC04 + TC08: valid IPN confirms PAID + duplicate IPN returns '02'
    const validParams = {
      vnp_TmnCode: env.vnpayTmnCode,
      vnp_TxnRef: txn1,
      vnp_Amount: '7800000',
      vnp_ResponseCode: '00',
      vnp_TransactionStatus: '00',
      vnp_BankCode: 'NCB',
      vnp_TransactionNo: '14999999',
    };
    const ipnOk = await api(origin, {
      method: 'POST',
      path: '/api/payments/vnpay/ipn',
      body: { ...validParams, vnp_SecureHash: signVnp(validParams) },
    });
    assert.equal(ipnOk.json.RspCode, '00');
    assert.equal(payStore.get('pay-1').status, 'PAID');

    const ipnDup = await api(origin, {
      method: 'POST',
      path: '/api/payments/vnpay/ipn',
      body: { ...validParams, vnp_SecureHash: signVnp(validParams) },
    });
    assert.equal(ipnDup.json.RspCode, '02');

    // TC05-TC06: failed / customer cancelled VNPay transaction does not mark PAID
    const failCheckout = await api(origin, {
      method: 'POST',
      path: '/api/payments/pay-fail/checkout',
      token: custToken,
      body: { method: 'VNPAY', termsAccepted: true },
    });
    const txnFail = failCheckout.json.data.payment.transactionCode;
    const cancelParams = {
      vnp_TmnCode: env.vnpayTmnCode,
      vnp_TxnRef: txnFail,
      vnp_Amount: '7800000',
      vnp_ResponseCode: '24',
      vnp_TransactionStatus: '02',
    };
    await api(origin, {
      method: 'POST',
      path: '/api/payments/vnpay/ipn',
      body: { ...cancelParams, vnp_SecureHash: signVnp(cancelParams) },
    });
    assert.equal(payStore.get('pay-fail').status, 'FAILED');
  });

  it('TC13-TC16: Standardized bilingual VI/EN statuses match exact Section 4 mapping with zero raw enums', () => {
    const feCommonEn = JSON.parse(fs.readFileSync(path.join(feSrc, 'locales/en/common.json'), 'utf8'));
    const feCommonVi = JSON.parse(fs.readFileSync(path.join(feSrc, 'locales/vi/common.json'), 'utf8'));
    const feOrdersEn = JSON.parse(fs.readFileSync(path.join(feSrc, 'locales/en/orders.json'), 'utf8'));
    const feOrdersVi = JSON.parse(fs.readFileSync(path.join(feSrc, 'locales/vi/orders.json'), 'utf8'));
    const feFinEn = JSON.parse(fs.readFileSync(path.join(feSrc, 'locales/en/finance.json'), 'utf8'));
    const feFinVi = JSON.parse(fs.readFileSync(path.join(feSrc, 'locales/vi/finance.json'), 'utf8'));
    const adEn = JSON.parse(fs.readFileSync(path.join(adSrc, 'locales/en.json'), 'utf8'));
    const adVi = JSON.parse(fs.readFileSync(path.join(adSrc, 'locales/vi.json'), 'utf8'));

    const expected = [
      ['NOT_FUNDED', 'Not funded', 'Chưa ký quỹ', feFinEn.escrowStatus, feFinVi.escrowStatus, adEn.escrowStatus, adVi.escrowStatus],
      ['UNPAID', 'Unpaid', 'Chưa thanh toán', feFinEn.paymentStatus, feFinVi.paymentStatus, adEn.paymentStatus, adVi.paymentStatus],
      ['PAID', 'Paid', 'Đã thanh toán', feFinEn.paymentStatus, feFinVi.paymentStatus, adEn.paymentStatus, adVi.paymentStatus],
      ['DEPOSIT_PAID', 'Deposit paid', 'Đã đặt cọc', feOrdersEn.status, feOrdersVi.status, adEn.orderStatus, adVi.orderStatus],
      ['PENDING', 'Pending', 'Đang chờ xử lý', feFinEn.paymentStatus, feFinVi.paymentStatus, adEn.paymentStatus, adVi.paymentStatus],
      ['PROCESSING', 'Processing', 'Đang xử lý', feFinEn.complaintStatus, feFinVi.complaintStatus, adEn.complaintStatus, adVi.complaintStatus],
      ['IN_PROGRESS', 'In progress', 'Đang thực hiện', feOrdersEn.status, feOrdersVi.status, adEn.orderStatus, adVi.orderStatus],
      ['QUOTATION_ACCEPTED', 'Quotation accepted', 'Đã chấp nhận báo giá', feOrdersEn.status, feOrdersVi.status, adEn.orderStatus, adVi.orderStatus],
      ['CUSTOMER_ACCEPTED', 'Accepted by customer', 'Khách hàng đã nghiệm thu', feOrdersEn.status, feOrdersVi.status, adEn.orderStatus, adVi.orderStatus],
      ['COMPLETED', 'Completed', 'Hoàn thành', feOrdersEn.status, feOrdersVi.status, adEn.orderStatus, adVi.orderStatus],
      ['CANCELLED', 'Cancelled', 'Đã hủy', feOrdersEn.status, feOrdersVi.status, adEn.orderStatus, adVi.orderStatus],
      ['REFUNDED', 'Refunded', 'Đã hoàn tiền', feFinEn.paymentStatus, feFinVi.paymentStatus, adEn.paymentStatus, adVi.paymentStatus],
      ['FAILED', 'Failed', 'Thất bại', feFinEn.paymentStatus, feFinVi.paymentStatus, adEn.paymentStatus, adVi.paymentStatus],
      ['APPROVED', 'Approved', 'Đã phê duyệt', feCommonEn.verificationStatus, feCommonVi.verificationStatus, adEn.verificationStatus, adVi.verificationStatus],
      ['REJECTED', 'Rejected', 'Đã từ chối', feCommonEn.verificationStatus, feCommonVi.verificationStatus, adEn.verificationStatus, adVi.verificationStatus],
      ['DRAFT', 'Draft', 'Bản nháp', feCommonEn.verificationStatus, feCommonVi.verificationStatus, adEn.verificationStatus, adVi.verificationStatus],
      ['SENT', 'Sent', 'Đã gửi', feCommonEn.status, feCommonVi.status, feCommonEn.status, feCommonVi.status],
      ['CONFIRMED', 'Confirmed', 'Đã xác nhận', feCommonEn.status, feCommonVi.status, feOrdersEn.materialOrder.status, feOrdersVi.materialOrder.status],
      ['DELIVERED', 'Delivered', 'Đã giao hàng', feCommonEn.status, feCommonVi.status, feOrdersEn.materialOrder.status, feOrdersVi.materialOrder.status],
      ['RELEASED', 'Released', 'Đã giải ngân', feFinEn.escrowStatus, feFinVi.escrowStatus, adEn.escrowStatus, adVi.escrowStatus],
      ['NOT_STARTED', 'Not started', 'Chưa bắt đầu', feCommonEn.verificationStatus, feCommonVi.verificationStatus, adEn.ekycStatus, adVi.ekycStatus],
      ['INCOMPLETE', 'Incomplete', 'Chưa hoàn tất', feCommonEn.verificationStatus, feCommonVi.verificationStatus, adEn.verificationStatus, adVi.verificationStatus],
    ];

    for (const [code, enText, viText, fEnMap, fViMap, aEnMap, aViMap] of expected) {
      assert.equal(fEnMap[code], enText, `FE EN ${code}`);
      assert.equal(fViMap[code], viText, `FE VI ${code}`);
      assert.equal(aEnMap[code], enText, `Admin EN ${code}`);
      assert.equal(aViMap[code], viText, `Admin VI ${code}`);
      assert.doesNotMatch(enText, /_/);
      assert.doesNotMatch(viText, /_/);
    }

    // Verify key Admin status files do not render raw verificationStatus / complaint.status / action enums
    const contractorsPage = fs.readFileSync(path.join(adSrc, 'contractors/ContractorsPage.tsx'), 'utf8');
    const partnerDetail = fs.readFileSync(path.join(adSrc, 'partners/PartnerDetailPage.tsx'), 'utf8');
    const verifyPage = fs.readFileSync(path.join(adSrc, 'pages/verification/AdminVerificationPage.tsx'), 'utf8');
    const ekycPanel = fs.readFileSync(path.join(adSrc, 'pages/verification/EkycReviewPanel.tsx'), 'utf8');
    const escrowPage = fs.readFileSync(path.join(adSrc, 'finance/EscrowPage.tsx'), 'utf8');
    const auditPage = fs.readFileSync(path.join(adSrc, 'audit/AuditPage.tsx'), 'utf8');

    assert.match(contractorsPage, /verificationStatusLabel/);
    assert.match(partnerDetail, /verificationStatusLabel/);
    assert.match(verifyPage, /verificationStatusLabel/);
    assert.match(ekycPanel, /ekycStatusLabel/);
    assert.match(escrowPage, /complaintStatusLabel/);
    assert.match(auditPage, /auditActionLabel/);
  });
});
