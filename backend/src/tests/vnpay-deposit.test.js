const { test, describe, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
const querystring = require('querystring');
const {
  VnPayPaymentProvider,
  sortObject,
  formatVnPayDate,
  VNPAY_MIN_AMOUNT_VND,
} = require('../providers/VnPayPaymentProvider');
const { MockPaymentProvider } = require('../providers/MockPaymentProvider');
const paymentService = require('../services/paymentService');
const { Payment } = require('../repositories/commerceAccess');
const { prisma } = require('../config/prisma');
const { PAYMENT_STATUS } = require('../models/Order');
const { PAYMENT_TYPE } = require('../models/Payment');
const { DEPOSIT_RATE } = require('../utils/contractor-finance');

const TEST_SECRET = 'TEST_VNPAY_HASH_SECRET_KEY_FOR_TESTS_12345';
const TEST_TMN = 'TESTTMN0';

describe('VNPAY Sandbox Deposit Payment - Unit & Provider Tests', () => {
  let provider;

  beforeEach(() => {
    provider = new VnPayPaymentProvider({
      tmnCode: TEST_TMN,
      hashSecret: TEST_SECRET,
      paymentUrl: 'https://sandbox.vnpayment.vn/paymentv2/vpcpay.html',
      returnUrl: 'http://localhost:5173/customer/payment/vnpay-return',
    });
  });

  test('TC01: VnPayPaymentProvider generates valid signed URL with 15% deposit amount formatted in VND x 100', () => {
    const totalQuote = 2000000; // 2,000,000 VND
    const depositAmount = Math.round(totalQuote * DEPOSIT_RATE); // 300,000 VND
    assert.equal(depositAmount, 300000);

    const payment = {
      amount: depositAmount,
      transactionCode: 'BM-TEST-DEP-001',
    };

    const session = provider.createCheckout(payment, {
      ipAddr: '192.168.1.100',
      orderInfo: 'Thanh toan tien coc sua chua BM-TEST-DEP-001',
    });

    assert.equal(session.provider, 'vnpay');
    assert.equal(session.providerRef, 'BM-TEST-DEP-001');
    assert.ok(session.redirectUrl.startsWith('https://sandbox.vnpayment.vn/paymentv2/vpcpay.html?'));

    const url = new URL(session.redirectUrl);
    const params = Object.fromEntries(url.searchParams.entries());

    assert.equal(params.vnp_TmnCode, TEST_TMN);
    assert.equal(params.vnp_Amount, '30000000'); // 300,000 x 100
    assert.equal(params.vnp_Command, 'pay');
    assert.equal(params.vnp_CurrCode, 'VND');
    assert.equal(params.vnp_TxnRef, 'BM-TEST-DEP-001');
    assert.ok(params.vnp_SecureHash);

    // Verify hash
    const isValid = provider.verifySignature(params, TEST_SECRET);
    assert.equal(isValid, true, 'VNPAY signature must be valid');
  });

  test('TC02: VnPayPaymentProvider validates exact 5,000 VND minimum transaction threshold', () => {
    // 1. 4,999 VND is rejected
    assert.throws(() => {
      provider.createCheckout({ amount: 4999, transactionCode: 'BM-TINY-4999' });
    }, /at least 5,000 VND/);

    // 2. 5,000 VND is accepted (5,000 x 100 = 500,000 in vnp_Amount)
    const session5000 = provider.createCheckout({ amount: 5000, transactionCode: 'BM-TINY-5000' });
    assert.ok(session5000.redirectUrl.includes('vnp_Amount=500000'));

    // 3. 5,001 VND is accepted (5,001 x 100 = 500,100 in vnp_Amount)
    const session5001 = provider.createCheckout({ amount: 5001, transactionCode: 'BM-TINY-5001' });
    assert.ok(session5001.redirectUrl.includes('vnp_Amount=500100'));
  });

  test('TC03: VnPayPaymentProvider verifySignature rejects tampered parameters or wrong secret', () => {
    const payment = { amount: 150000, transactionCode: 'BM-TAMPER-001' };
    const session = provider.createCheckout(payment);
    const url = new URL(session.redirectUrl);
    const params = Object.fromEntries(url.searchParams.entries());

    // 1. Valid signature with correct secret
    assert.equal(provider.verifySignature(params, TEST_SECRET), true);

    // 2. Tampered amount
    const tampered = { ...params, vnp_Amount: '99999999' };
    assert.equal(provider.verifySignature(tampered, TEST_SECRET), false);

    // 3. Wrong secret key
    assert.equal(provider.verifySignature(params, 'WRONG_SECRET_KEY'), false);
  });

  test('TC04: parseCallback parses success and failure correctly', () => {
    const successParams = {
      vnp_TxnRef: 'BM-TXN-SUCCESS',
      vnp_Amount: '15000000',
      vnp_ResponseCode: '00',
      vnp_TransactionStatus: '00',
      vnp_BankCode: 'NCB',
      vnp_TransactionNo: '14589234',
    };
    const sortedSuccess = sortObject(successParams);
    const signDataSuccess = Object.keys(sortedSuccess).map((k) => `${k}=${sortedSuccess[k]}`).join('&');
    const signedSuccess = crypto.createHmac('sha512', TEST_SECRET).update(Buffer.from(signDataSuccess, 'utf-8')).digest('hex');

    const parsedSuccess = provider.parseCallback({ ...successParams, vnp_SecureHash: signedSuccess });
    assert.equal(parsedSuccess.isValidSignature, true);
    assert.equal(parsedSuccess.isSuccess, true);
    assert.equal(parsedSuccess.amount, 150000);
    assert.equal(parsedSuccess.transactionCode, 'BM-TXN-SUCCESS');
    assert.equal(parsedSuccess.vnpTransactionNo, '14589234');

    const failParams = {
      vnp_TxnRef: 'BM-TXN-FAILED',
      vnp_Amount: '15000000',
      vnp_ResponseCode: '24', // Customer cancelled
      vnp_TransactionStatus: '02',
    };
    const sortedFail = sortObject(failParams);
    const signDataFail = Object.keys(sortedFail).map((k) => `${k}=${sortedFail[k]}`).join('&');
    const signedFail = crypto.createHmac('sha512', TEST_SECRET).update(Buffer.from(signDataFail, 'utf-8')).digest('hex');

    const parsedFail = provider.parseCallback({ ...failParams, vnp_SecureHash: signedFail });
    assert.equal(parsedFail.isValidSignature, true);
    assert.equal(parsedFail.isSuccess, false);
    assert.equal(parsedFail.responseCode, '24');
  });

  test('TC05: MockPaymentProvider continues to function independently for tests', () => {
    const mock = new MockPaymentProvider();
    const payment = { amount: 150000, transactionCode: 'BM-MOCK-001' };
    const session = mock.createCheckout(payment);

    assert.equal(session.provider, 'mock');
    assert.equal(session.transactionCode, 'BM-MOCK-001');
    assert.equal(session.redirectUrl, null);

    const parsed = mock.parseCallback({ success: true, providerRef: session.providerRef });
    assert.equal(parsed.success, true);
  });
});

describe('VNPAY Deposit Security, Idempotency & Lifecycle - Service Level', () => {
  const sampleQuotationId = '2ca8f733680b9529b65849c2';
  const sampleCustomerId = '31bad945ef69f8cabeed6e8a';
  const sampleContractorId = '88309c2a60465ea64e690423';

  beforeEach(async () => {
    await prisma.payments.deleteMany({
      where: {
        OR: [
          { quotation_id: 2n },
          { transaction_code: { startsWith: 'BM-VNP-' } },
          { transaction_code: { startsWith: 'BM-TEST-' } },
        ],
      },
    });
  });

  afterEach(async () => {
    await prisma.payments.deleteMany({
      where: {
        OR: [
          { quotation_id: 2n },
          { transaction_code: { startsWith: 'BM-VNP-' } },
          { transaction_code: { startsWith: 'BM-TEST-' } },
        ],
      },
    });
  });

  test('TC06: mockSuccess rejects payments created with provider vnpay', async () => {
    const payment = await Payment.create({
      quotationId: sampleQuotationId,
      customerId: sampleCustomerId,
      contractorId: sampleContractorId,
      amount: 150000,
      type: PAYMENT_TYPE.DEPOSIT,
      status: PAYMENT_STATUS.PENDING,
      provider: 'vnpay',
      transactionCode: 'BM-VNP-REJECT-MOCK',
      metadata: { method: 'VNPAY', finance: { depositAmount: 150000 } },
    });

    try {
      await assert.rejects(
        async () => {
          await paymentService.mockSuccess(payment._id, { id: sampleCustomerId, role: 'CUSTOMER' });
        },
        /Mock success is not allowed for VNPAY payments/
      );
    } finally {
      if (payment.pgId) {
        await prisma.payments.deleteMany({ where: { id: payment.pgId } });
      }
    }
  });

  test('TC07: handleVnPayIpn returns RspCode 97 on invalid checksum', async () => {
    const rsp = await paymentService.handleVnPayIpn({
      vnp_TxnRef: 'BM-DOESNT-MATTER',
      vnp_SecureHash: 'INVALID_SIGNATURE_HASH',
    });
    assert.equal(rsp.RspCode, '97');
    assert.equal(rsp.Message, 'Invalid Checksum');
  });

  test('TC08: handleVnPayIpn returns RspCode 01 if transaction reference does not exist', async () => {
    const rawParams = {
      vnp_TmnCode: process.env.VNPAY_TMN_CODE || 'BUILDMATE_SANDBOX_TMN',
      vnp_Amount: '15000000',
      vnp_TxnRef: 'NON_EXISTENT_TXN_REF_9999999',
      vnp_ResponseCode: '00',
    };
    const sorted = sortObject(rawParams);
    const signData = Object.keys(sorted).map((k) => `${k}=${sorted[k]}`).join('&');
    const secret = process.env.VNPAY_HASH_SECRET || 'BUILDMATE_SANDBOX_HASH_SECRET_KEY_2026';
    const signed = crypto.createHmac('sha512', secret).update(Buffer.from(signData, 'utf-8')).digest('hex');

    const rsp = await paymentService.handleVnPayIpn({ ...rawParams, vnp_SecureHash: signed });
    assert.equal(rsp.RspCode, '01');
    assert.equal(rsp.Message, 'Order not found');
  });

  test('TC09: handleVnPayIpn returns RspCode 04 if amount does not match payment', async () => {
    const txnCode = `BM-TEST-AMT-${Date.now()}`;
    const payment = await Payment.create({
      quotationId: sampleQuotationId,
      customerId: sampleCustomerId,
      contractorId: sampleContractorId,
      amount: 150000, // 150,000 VND
      type: PAYMENT_TYPE.DEPOSIT,
      status: PAYMENT_STATUS.PENDING,
      provider: 'vnpay',
      transactionCode: txnCode,
      metadata: { method: 'VNPAY', finance: { depositAmount: 150000 } },
    });

    try {
      const rawParams = {
        vnp_TmnCode: process.env.VNPAY_TMN_CODE || 'BUILDMATE_SANDBOX_TMN',
        vnp_Amount: '20000000', // 200,000 VND (Mismatched!)
        vnp_TxnRef: txnCode,
        vnp_ResponseCode: '00',
      };
      const sorted = sortObject(rawParams);
      const signData = Object.keys(sorted).map((k) => `${k}=${sorted[k]}`).join('&');
      const secret = process.env.VNPAY_HASH_SECRET || 'BUILDMATE_SANDBOX_HASH_SECRET_KEY_2026';
      const signed = crypto.createHmac('sha512', secret).update(Buffer.from(signData, 'utf-8')).digest('hex');

      const rsp = await paymentService.handleVnPayIpn({ ...rawParams, vnp_SecureHash: signed });
      assert.equal(rsp.RspCode, '04');
      assert.equal(rsp.Message, 'Invalid amount');
    } finally {
      if (payment.pgId) {
        await prisma.payments.deleteMany({ where: { id: payment.pgId } });
      }
    }
  });

  test('TC10: handleVnPayIpn returns RspCode 02 if payment is already PAID (Idempotency)', async () => {
    const txnCode = `BM-TEST-IDEM-${Date.now()}`;
    const payment = await Payment.create({
      quotationId: sampleQuotationId,
      customerId: sampleCustomerId,
      contractorId: sampleContractorId,
      amount: 150000,
      type: PAYMENT_TYPE.DEPOSIT,
      status: PAYMENT_STATUS.PAID, // Already PAID!
      provider: 'vnpay',
      transactionCode: txnCode,
      metadata: { method: 'VNPAY', finance: { depositAmount: 150000 } },
    });

    try {
      const rawParams = {
        vnp_TmnCode: process.env.VNPAY_TMN_CODE || 'BUILDMATE_SANDBOX_TMN',
        vnp_Amount: '15000000',
        vnp_TxnRef: txnCode,
        vnp_ResponseCode: '00',
        vnp_TransactionStatus: '00',
      };
      const sorted = sortObject(rawParams);
      const signData = Object.keys(sorted).map((k) => `${k}=${sorted[k]}`).join('&');
      const secret = process.env.VNPAY_HASH_SECRET || 'BUILDMATE_SANDBOX_HASH_SECRET_KEY_2026';
      const signed = crypto.createHmac('sha512', secret).update(Buffer.from(signData, 'utf-8')).digest('hex');

      const rsp = await paymentService.handleVnPayIpn({ ...rawParams, vnp_SecureHash: signed });
      assert.equal(rsp.RspCode, '02');
      assert.equal(rsp.Message, 'Order already confirmed');
    } finally {
      if (payment.pgId) {
        await prisma.payments.deleteMany({ where: { id: payment.pgId } });
      }
    }
  });

  test('TC11: createCheckout prevents Open Redirect when malicious returnUrl is supplied', () => {
    const p = new VnPayPaymentProvider({
      tmnCode: TEST_TMN,
      hashSecret: TEST_SECRET,
      returnUrl: 'http://localhost:5173/customer/payment/vnpay-return',
    });
    const session = p.createCheckout(
      { amount: 300000, transactionCode: 'BM-SEC-001' },
      { returnUrl: 'https://attacker.com/malicious-redirect' }
    );
    assert.ok(session.redirectUrl.includes(encodeURIComponent('http://localhost:5173/customer/payment/vnpay-return')));
    assert.ok(!session.redirectUrl.includes('attacker.com'));
  });

  test('TC12: checkout rejects switching provider of a PENDING payment', async () => {
    const txnCode = `BM-PENDING-LOCK-${Date.now()}`;
    const payment = await Payment.create({
      quotationId: sampleQuotationId,
      customerId: sampleCustomerId,
      contractorId: sampleContractorId,
      amount: 150000,
      type: PAYMENT_TYPE.DEPOSIT,
      status: PAYMENT_STATUS.PENDING,
      provider: 'vnpay',
      transactionCode: txnCode,
      metadata: { method: 'VNPAY', finance: { depositAmount: 150000 } },
    });

    try {
      await assert.rejects(
        async () => {
          await paymentService.checkout(payment._id, { id: sampleCustomerId, role: 'CUSTOMER' }, 'MOCK');
        },
        /Cannot change payment provider for a pending transaction/
      );
    } finally {
      if (payment.pgId) {
        await prisma.payments.deleteMany({ where: { id: payment.pgId } });
      }
    }
  });

  test('TC13: Customer cancellation on VNPAY (code 24) marks payment FAILED and does not create Repair Order', async () => {
    const txnCode = `BM-FAIL-CANCEL-${Date.now()}`;
    const payment = await Payment.create({
      quotationId: sampleQuotationId,
      customerId: sampleCustomerId,
      contractorId: sampleContractorId,
      amount: 150000,
      type: PAYMENT_TYPE.DEPOSIT,
      status: PAYMENT_STATUS.PENDING,
      provider: 'vnpay',
      transactionCode: txnCode,
      metadata: { method: 'VNPAY', finance: { depositAmount: 150000 } },
    });

    try {
      const rawParams = {
        vnp_TmnCode: process.env.VNPAY_TMN_CODE || 'BUILDMATE_SANDBOX_TMN',
        vnp_Amount: '15000000',
        vnp_TxnRef: txnCode,
        vnp_ResponseCode: '24', // Cancelled by customer
        vnp_TransactionStatus: '02',
      };
      const sorted = sortObject(rawParams);
      const signData = Object.keys(sorted).map((k) => `${k}=${sorted[k]}`).join('&');
      const secret = process.env.VNPAY_HASH_SECRET || 'BUILDMATE_SANDBOX_HASH_SECRET_KEY_2026';
      const signed = crypto.createHmac('sha512', secret).update(Buffer.from(signData, 'utf-8')).digest('hex');

      const rsp = await paymentService.handleVnPayIpn({ ...rawParams, vnp_SecureHash: signed });
      assert.equal(rsp.RspCode, '00');

      const updated = await Payment.findById(payment._id);
      assert.equal(updated.status, PAYMENT_STATUS.FAILED);
      assert.ok(!updated.orderId); // No repair order created!
    } finally {
      if (payment.pgId) {
        await prisma.payments.deleteMany({ where: { id: payment.pgId } });
      }
    }
  });

  test('TC14: Return URL with valid signature does NOT mark payment PAID if IPN has not arrived', async () => {
    const txnCode = `BM-RETURN-PENDING-${Date.now()}`;
    const payment = await Payment.create({
      quotationId: sampleQuotationId,
      customerId: sampleCustomerId,
      contractorId: sampleContractorId,
      amount: 150000,
      type: PAYMENT_TYPE.DEPOSIT,
      status: PAYMENT_STATUS.PENDING,
      provider: 'vnpay',
      transactionCode: txnCode,
      metadata: { method: 'VNPAY', finance: { depositAmount: 150000 } },
    });

    try {
      const rawParams = {
        vnp_TmnCode: process.env.VNPAY_TMN_CODE || 'BUILDMATE_SANDBOX_TMN',
        vnp_Amount: '15000000',
        vnp_TxnRef: txnCode,
        vnp_ResponseCode: '00',
        vnp_TransactionStatus: '00',
      };
      const sorted = sortObject(rawParams);
      const signData = Object.keys(sorted).map((k) => `${k}=${sorted[k]}`).join('&');
      const secret = process.env.VNPAY_HASH_SECRET || 'BUILDMATE_SANDBOX_HASH_SECRET_KEY_2026';
      const signed = crypto.createHmac('sha512', secret).update(Buffer.from(signData, 'utf-8')).digest('hex');

      // Call Return URL handler
      const res = await paymentService.handleVnPayReturn({ ...rawParams, vnp_SecureHash: signed });
      assert.equal(res.success, true);
      assert.equal(res.isPaid, false); // NOT marked PAID by return URL!
      assert.equal(res.isPendingIpn, true);

      // Verify DB record is still PENDING
      const inDb = await Payment.findById(payment._id);
      assert.equal(inDb.status, PAYMENT_STATUS.PENDING);
    } finally {
      if (payment.pgId) {
        await prisma.payments.deleteMany({ where: { id: payment.pgId } });
      }
    }
  });

  test('TC15: Successful IPN capture sets Escrow HELD and does NOT post commission before final settlement', async () => {
    const txnCode = `BM-SUCCESS-ESCROW-${Date.now()}`;
    const quoteId = 'ded7b9c861f10b55f7c82f41'; // Quotation 210n has no prior order
    const custId = '6abc5926eb205ec8fe564829';
    const contrId = '6abc6f5deabc336b4169925c';

    const payment = await Payment.create({
      quotationId: quoteId,
      customerId: custId,
      contractorId: contrId,
      amount: 150000,
      type: PAYMENT_TYPE.DEPOSIT,
      status: PAYMENT_STATUS.PENDING,
      provider: 'vnpay',
      transactionCode: txnCode,
      metadata: {
        method: 'VNPAY',
        quotationId: quoteId,
        finance: {
          totalCost: 1000000,
          depositAmount: 150000,
          platformFee: 100000,
          contractorHold: 50000,
          remainingAmount: 850000,
        },
      },
    });

    try {
      const rawParams = {
        vnp_TmnCode: process.env.VNPAY_TMN_CODE || 'BUILDMATE_SANDBOX_TMN',
        vnp_Amount: '15000000',
        vnp_TxnRef: txnCode,
        vnp_ResponseCode: '00',
        vnp_TransactionStatus: '00',
      };
      const sorted = sortObject(rawParams);
      const signData = Object.keys(sorted).map((k) => `${k}=${sorted[k]}`).join('&');
      const secret = process.env.VNPAY_HASH_SECRET || 'BUILDMATE_SANDBOX_HASH_SECRET_KEY_2026';
      const signed = crypto.createHmac('sha512', secret).update(Buffer.from(signData, 'utf-8')).digest('hex');

      const rsp = await paymentService.handleVnPayIpn({ ...rawParams, vnp_SecureHash: signed });
      assert.equal(rsp.RspCode, '00');

      const updated = await Payment.findById(payment._id);
      assert.equal(updated.status, PAYMENT_STATUS.PAID);
      assert.ok(updated.orderId); // Order created!

      // Commission is NOT posted for deposits!
      const comms = await prisma.commissions.findMany({ where: { payment_id: payment.pgId } });
      assert.equal(comms.length, 0);

      // Clean up newly created order
      if (updated.orderId) {
        await prisma.service_orders.deleteMany({ where: { quotation_id: 210n } });
      }
    } finally {
      if (payment.pgId) {
        await prisma.payments.deleteMany({ where: { id: payment.pgId } });
      }
    }
  });

  test('TC16: Customer cancels first attempt (code 24), retries, and succeeds with unique txnRef on attempt 2', async () => {
    const quoteId = 'ded7b9c861f10b55f7c82f41';
    const custId = '6abc5926eb205ec8fe564829';
    const contrId = '6abc6f5deabc336b4169925c';

    // Initial deposit payment created
    const payment = await Payment.create({
      quotationId: quoteId,
      customerId: custId,
      contractorId: contrId,
      amount: 150000,
      type: PAYMENT_TYPE.DEPOSIT,
      status: PAYMENT_STATUS.UNPAID,
      provider: 'mock',
      metadata: { method: 'VNPAY', quotationId: quoteId, termsAccepted: true },
    });

    try {
      // 1. Attempt 1 checkout
      const check1 = await paymentService.checkout(
        payment._id,
        { id: custId, role: 'CUSTOMER' },
        'VNPAY',
        { termsAccepted: true, termsVersion: 'CONTRACTOR_DEPOSIT_TERMS_V2_DRAFT' }
      );
      const txnRef1 = check1.checkout.transactionCode;
      assert.ok(txnRef1.startsWith('BM-VNP-'));

      // 2. Customer cancels on VNPAY -> IPN receives code 24
      const secret = process.env.VNPAY_HASH_SECRET || 'BUILDMATE_SANDBOX_HASH_SECRET_KEY_2026';
      const raw1 = {
        vnp_TmnCode: process.env.VNPAY_TMN_CODE || 'BUILDMATE_SANDBOX_TMN',
        vnp_Amount: '15000000',
        vnp_TxnRef: txnRef1,
        vnp_ResponseCode: '24',
        vnp_TransactionStatus: '02',
      };
      const signData1 = Object.keys(sortObject(raw1)).map((k) => `${k}=${sortObject(raw1)[k]}`).join('&');
      const hash1 = crypto.createHmac('sha512', secret).update(Buffer.from(signData1, 'utf-8')).digest('hex');
      const ipn1 = await paymentService.handleVnPayIpn({ ...raw1, vnp_SecureHash: hash1 });
      assert.equal(ipn1.RspCode, '00');

      const afterFail = await Payment.findById(payment._id);
      assert.equal(afterFail.status, PAYMENT_STATUS.FAILED);
      assert.ok(!afterFail.orderId);

      // 3. Customer RETRIES: checkout attempt 2
      const check2 = await paymentService.checkout(
        payment._id,
        { id: custId, role: 'CUSTOMER' },
        'VNPAY',
        { termsAccepted: true, termsVersion: 'CONTRACTOR_DEPOSIT_TERMS_V2_DRAFT' }
      );
      const txnRef2 = check2.checkout.transactionCode;

      // Unique transaction code check
      assert.notEqual(txnRef1, txnRef2, 'Each retry must produce a brand new unique transactionCode');
      assert.equal(check2.payment.status, PAYMENT_STATUS.PENDING);

      // History preserved
      const freshAfterRetry = await Payment.findById(payment._id);
      assert.ok(freshAfterRetry.metadata.attempts.some((a) => a.transactionCode === txnRef1));

      // 4. IPN for Attempt 2 arrives with code 00
      const raw2 = {
        vnp_TmnCode: process.env.VNPAY_TMN_CODE || 'BUILDMATE_SANDBOX_TMN',
        vnp_Amount: '15000000',
        vnp_TxnRef: txnRef2,
        vnp_ResponseCode: '00',
        vnp_TransactionStatus: '00',
        vnp_TransactionNo: '14589230',
        vnp_BankCode: 'NCB',
      };
      const signData2 = Object.keys(sortObject(raw2)).map((k) => `${k}=${sortObject(raw2)[k]}`).join('&');
      const hash2 = crypto.createHmac('sha512', secret).update(Buffer.from(signData2, 'utf-8')).digest('hex');
      const ipn2 = await paymentService.handleVnPayIpn({ ...raw2, vnp_SecureHash: hash2 });
      assert.equal(ipn2.RspCode, '00');

      const finalPayment = await Payment.findById(payment._id);
      assert.equal(finalPayment.status, PAYMENT_STATUS.PAID);
      assert.ok(finalPayment.orderId);

      if (finalPayment.orderId) {
        await prisma.service_orders.deleteMany({ where: { quotation_id: 210n } });
      }
    } finally {
      if (payment.pgId) {
        await prisma.payments.deleteMany({ where: { id: payment.pgId } });
      }
    }
  });

  test('TC17: Late IPN for attempt 1 (failed) does not corrupt or overwrite active attempt 2 (PENDING)', async () => {
    const quoteId = 'ded7b9c861f10b55f7c82f41';
    const custId = '6abc5926eb205ec8fe564829';
    const contrId = '6abc6f5deabc336b4169925c';

    const payment = await Payment.create({
      quotationId: quoteId,
      customerId: custId,
      contractorId: contrId,
      amount: 150000,
      type: PAYMENT_TYPE.DEPOSIT,
      status: PAYMENT_STATUS.UNPAID,
      provider: 'mock',
      metadata: { method: 'VNPAY', quotationId: quoteId, termsAccepted: true },
    });

    try {
      // 1. Attempt 1 checkout
      const check1 = await paymentService.checkout(
        payment._id,
        { id: custId, role: 'CUSTOMER' },
        'VNPAY',
        { termsAccepted: true, termsVersion: 'CONTRACTOR_DEPOSIT_TERMS_V2_DRAFT' }
      );
      const txnRef1 = check1.checkout.transactionCode;

      // 2. Customer retries immediately without waiting -> Attempt 2 checkout
      const check2 = await paymentService.checkout(
        payment._id,
        { id: custId, role: 'CUSTOMER' },
        'VNPAY',
        { termsAccepted: true, termsVersion: 'CONTRACTOR_DEPOSIT_TERMS_V2_DRAFT' }
      );
      const txnRef2 = check2.checkout.transactionCode;
      assert.notEqual(txnRef1, txnRef2);

      // Verify payment is currently PENDING on txnRef2
      const active = await Payment.findById(payment._id);
      assert.equal(active.status, PAYMENT_STATUS.PENDING);
      assert.equal(active.transactionCode, txnRef2);

      // 3. Late IPN for attempt 1 (failed code 24) arrives NOW
      const secret = process.env.VNPAY_HASH_SECRET || 'BUILDMATE_SANDBOX_HASH_SECRET_KEY_2026';
      const raw1 = {
        vnp_TmnCode: process.env.VNPAY_TMN_CODE || 'BUILDMATE_SANDBOX_TMN',
        vnp_Amount: '15000000',
        vnp_TxnRef: txnRef1,
        vnp_ResponseCode: '24',
        vnp_TransactionStatus: '02',
      };
      const signData1 = Object.keys(sortObject(raw1)).map((k) => `${k}=${sortObject(raw1)[k]}`).join('&');
      const hash1 = crypto.createHmac('sha512', secret).update(Buffer.from(signData1, 'utf-8')).digest('hex');
      const ipnLate = await paymentService.handleVnPayIpn({ ...raw1, vnp_SecureHash: hash1 });
      assert.equal(ipnLate.RspCode, '00');

      // CRITICAL: Payment status MUST REMAIN PENDING, active txnRef MUST REMAIN txnRef2
      const afterLateIpn = await Payment.findById(payment._id);
      assert.equal(afterLateIpn.status, PAYMENT_STATUS.PENDING, 'Late IPN for old attempt must not mark active payment FAILED');
      assert.equal(afterLateIpn.transactionCode, txnRef2);

      // 4. IPN for Attempt 2 arrives with code 00
      const raw2 = {
        vnp_TmnCode: process.env.VNPAY_TMN_CODE || 'BUILDMATE_SANDBOX_TMN',
        vnp_Amount: '15000000',
        vnp_TxnRef: txnRef2,
        vnp_ResponseCode: '00',
        vnp_TransactionStatus: '00',
        vnp_TransactionNo: '14589299',
      };
      const signData2 = Object.keys(sortObject(raw2)).map((k) => `${k}=${sortObject(raw2)[k]}`).join('&');
      const hash2 = crypto.createHmac('sha512', secret).update(Buffer.from(signData2, 'utf-8')).digest('hex');
      const ipn2 = await paymentService.handleVnPayIpn({ ...raw2, vnp_SecureHash: hash2 });
      assert.equal(ipn2.RspCode, '00');

      const finalPayment = await Payment.findById(payment._id);
      assert.equal(finalPayment.status, PAYMENT_STATUS.PAID);
      assert.ok(finalPayment.orderId);

      if (finalPayment.orderId) {
        await prisma.service_orders.deleteMany({ where: { quotation_id: 210n } });
      }
    } finally {
      if (payment.pgId) {
        await prisma.payments.deleteMany({ where: { id: payment.pgId } });
      }
    }
  });

  test('TC18: Successful IPN stores complete VNPAY audit metadata (TransactionNo, BankCode, PayDate)', async () => {
    const txnCode = `BM-AUDIT-META-${Date.now()}`;
    const quoteId = 'ded7b9c861f10b55f7c82f41';
    const custId = '6abc5926eb205ec8fe564829';
    const contrId = '6abc6f5deabc336b4169925c';

    const payment = await Payment.create({
      quotationId: quoteId,
      customerId: custId,
      contractorId: contrId,
      amount: 150000,
      type: PAYMENT_TYPE.DEPOSIT,
      status: PAYMENT_STATUS.PENDING,
      provider: 'vnpay',
      transactionCode: txnCode,
      metadata: { method: 'VNPAY', quotationId: quoteId },
    });

    try {
      const secret = process.env.VNPAY_HASH_SECRET || 'BUILDMATE_SANDBOX_HASH_SECRET_KEY_2026';
      const raw = {
        vnp_TmnCode: process.env.VNPAY_TMN_CODE || 'BUILDMATE_SANDBOX_TMN',
        vnp_Amount: '15000000',
        vnp_TxnRef: txnCode,
        vnp_ResponseCode: '00',
        vnp_TransactionStatus: '00',
        vnp_TransactionNo: '9988776655',
        vnp_BankCode: 'NCB',
        vnp_BankTranNo: 'VNP14890',
        vnp_CardType: 'ATM',
        vnp_PayDate: '20261122230000',
      };
      const signData = Object.keys(sortObject(raw)).map((k) => `${k}=${sortObject(raw)[k]}`).join('&');
      const hash = crypto.createHmac('sha512', secret).update(Buffer.from(signData, 'utf-8')).digest('hex');

      const rsp = await paymentService.handleVnPayIpn({ ...raw, vnp_SecureHash: hash });
      assert.equal(rsp.RspCode, '00');

      const inDb = await Payment.findById(payment._id);
      const audit = inDb.metadata.vnpAuditData;
      assert.ok(audit, 'vnpAuditData must be saved in metadata');
      assert.equal(audit.vnpTransactionNo, '9988776655');
      assert.equal(audit.bankCode, 'NCB');
      assert.equal(audit.bankTranNo, 'VNP14890');
      assert.equal(audit.cardType, 'ATM');
      assert.equal(audit.payDate, '20261122230000');

      if (inDb.orderId) {
        await prisma.service_orders.deleteMany({ where: { quotation_id: 210n } });
      }
    } finally {
      if (payment.pgId) {
        await prisma.payments.deleteMany({ where: { id: payment.pgId } });
      }
    }
  });

  test('TC19: IPN only returns 02 for already confirmed PAID transactions, never for unpaid/failed', async () => {
    const txnCode = `BM-CONFIRMED-02-${Date.now()}`;
    const payment = await Payment.create({
      quotationId: sampleQuotationId,
      customerId: sampleCustomerId,
      contractorId: sampleContractorId,
      amount: 150000,
      type: PAYMENT_TYPE.DEPOSIT,
      status: PAYMENT_STATUS.PENDING,
      provider: 'vnpay',
      transactionCode: txnCode,
      metadata: { method: 'VNPAY', quotationId: sampleQuotationId },
    });

    try {
      const secret = process.env.VNPAY_HASH_SECRET || 'BUILDMATE_SANDBOX_HASH_SECRET_KEY_2026';

      // 1. Wrong amount does NOT return 02 (returns 04)
      const rawWrongAmount = {
        vnp_TmnCode: process.env.VNPAY_TMN_CODE || 'BUILDMATE_SANDBOX_TMN',
        vnp_Amount: '9999900',
        vnp_TxnRef: txnCode,
        vnp_ResponseCode: '00',
        vnp_TransactionStatus: '00',
      };
      const signWrong = Object.keys(sortObject(rawWrongAmount)).map((k) => `${k}=${sortObject(rawWrongAmount)[k]}`).join('&');
      const hashWrong = crypto.createHmac('sha512', secret).update(Buffer.from(signWrong, 'utf-8')).digest('hex');
      const rspWrong = await paymentService.handleVnPayIpn({ ...rawWrongAmount, vnp_SecureHash: hashWrong });
      assert.equal(rspWrong.RspCode, '04', 'Invalid amount must return 04, not 02');

      // 2. Mark payment as PAID directly in DB
      payment.status = PAYMENT_STATUS.PAID;
      await payment.save();

      // 3. Now that it is PAID, calling IPN MUST return 02 (Order already confirmed)
      const rawValid = {
        vnp_TmnCode: process.env.VNPAY_TMN_CODE || 'BUILDMATE_SANDBOX_TMN',
        vnp_Amount: '15000000',
        vnp_TxnRef: txnCode,
        vnp_ResponseCode: '00',
        vnp_TransactionStatus: '00',
      };
      const signValid = Object.keys(sortObject(rawValid)).map((k) => `${k}=${sortObject(rawValid)[k]}`).join('&');
      const hashValid = crypto.createHmac('sha512', secret).update(Buffer.from(signValid, 'utf-8')).digest('hex');
      const rspConfirmed = await paymentService.handleVnPayIpn({ ...rawValid, vnp_SecureHash: hashValid });
      assert.equal(rspConfirmed.RspCode, '02', 'Already confirmed payment must return RspCode 02');
    } finally {
      if (payment.pgId) {
        await prisma.payments.deleteMany({ where: { id: payment.pgId } });
      }
    }
  });

  test('TC20: Unexpected system exceptions in IPN handler return RspCode 99', async () => {
    // Malformed object that causes internal error during processing
    const malformedParams = {
      vnp_TxnRef: { toString: () => { throw new Error('Simulated internal breakdown'); } },
      vnp_SecureHash: 'anything',
    };
    const rsp = await paymentService.handleVnPayIpn(malformedParams);
    assert.equal(rsp.RspCode, '99', 'System exception must return RspCode 99');
    assert.equal(rsp.Message, 'Unknown error');
  });
});
