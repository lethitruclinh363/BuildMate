const crypto = require('crypto');
const querystring = require('querystring');
const { env } = require('../config/env');
const { ApiError } = require('../utils/ApiError');

function sortObject(obj) {
  const sorted = {};
  const str = [];
  for (const key in obj) {
    if (Object.prototype.hasOwnProperty.call(obj, key)) {
      str.push(encodeURIComponent(key));
    }
  }
  str.sort();
  for (let i = 0; i < str.length; i++) {
    const k = str[i];
    sorted[k] = encodeURIComponent(obj[k]).replace(/%20/g, '+');
  }
  return sorted;
}

function formatVnPayDate(date = new Date()) {
  const d = new Date(date.getTime() + (7 * 60 + date.getTimezoneOffset()) * 60000);
  const pad = (n) => String(n).padStart(2, '0');
  return (
    d.getFullYear() +
    pad(d.getMonth() + 1) +
    pad(d.getDate()) +
    pad(d.getHours()) +
    pad(d.getMinutes()) +
    pad(d.getSeconds())
  );
}

const VNPAY_MIN_AMOUNT_VND = 5000;

class VnPayPaymentProvider {
  constructor(options = {}) {
    this.tmnCode = options.tmnCode || env.vnpayTmnCode;
    this.hashSecret = options.hashSecret || env.vnpayHashSecret;
    this.paymentUrl = options.paymentUrl || env.vnpayPaymentUrl || 'https://sandbox.vnpayment.vn/paymentv2/vpcpay.html';
    this.returnUrl = options.returnUrl || env.vnpayReturnUrl || 'http://localhost:5173/customer/payment/vnpay-return';
  }

  createCheckout(payment, options = {}) {
    const rawAmount = Number(payment.amount || 0);
    if (!Number.isFinite(rawAmount) || rawAmount < VNPAY_MIN_AMOUNT_VND) {
      throw new ApiError(400, 'Payment amount must be at least 5,000 VND for VNPAY', {
        code: 'VNPAY_AMOUNT_TOO_LOW',
        minAmount: VNPAY_MIN_AMOUNT_VND,
      });
    }

    const tmnCode = options.tmnCode || this.tmnCode;
    const secretKey = options.hashSecret || this.hashSecret;
    const vnpUrl = options.paymentUrl || this.paymentUrl;
    let returnUrl = this.returnUrl;
    if (options.returnUrl) {
      try {
        const parsed = new URL(options.returnUrl);
        const expected = new URL(this.returnUrl);
        // Only accept if same origin and expected return pathname to prevent Open Redirect
        if (parsed.origin === expected.origin && parsed.pathname === expected.pathname) {
          returnUrl = options.returnUrl;
        }
      } catch {
        returnUrl = this.returnUrl;
      }
    }

    if (!tmnCode || !secretKey) {
      throw new ApiError(500, 'VNPAY configuration is missing merchant credentials');
    }

    const txnRef = options.transactionCode || payment.transactionCode || `BM-VNP-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;
    const amount = Math.round(rawAmount * 100);
    const createDate = formatVnPayDate(options.date || new Date());
    const orderInfo = (options.orderInfo || `Thanh toan tien coc sua chua ${txnRef}`).slice(0, 255);

    const vnpParams = {
      vnp_Version: '2.1.0',
      vnp_Command: 'pay',
      vnp_TmnCode: tmnCode,
      vnp_Amount: amount,
      vnp_CreateDate: createDate,
      vnp_CurrCode: 'VND',
      vnp_IpAddr: options.ipAddr || '127.0.0.1',
      vnp_Locale: options.locale || 'vn',
      vnp_OrderInfo: orderInfo,
      vnp_OrderType: 'other',
      vnp_ReturnUrl: returnUrl,
      vnp_TxnRef: txnRef,
    };

    const sorted = sortObject(vnpParams);
    const signData = Object.keys(sorted).map((k) => `${k}=${sorted[k]}`).join('&');
    const hmac = crypto.createHmac('sha512', secretKey);
    const signed = hmac.update(Buffer.from(signData, 'utf-8')).digest('hex');

    const redirectUrl = `${vnpUrl}?${signData}&vnp_SecureHash=${signed}`;

    return {
      provider: 'vnpay',
      providerRef: txnRef,
      transactionCode: txnRef,
      redirectUrl,
    };
  }

  verifySignature(vnpParams = {}, secretKey = this.hashSecret) {
    const secureHash = vnpParams.vnp_SecureHash || vnpParams.vnp_securehash;
    if (!secureHash || !secretKey) return false;

    const copy = { ...vnpParams };
    delete copy.vnp_SecureHash;
    delete copy.vnp_SecureHashType;
    delete copy.vnp_securehash;
    delete copy.vnp_securehashtype;

    const sorted = sortObject(copy);
    const signData = Object.keys(sorted).map((k) => `${k}=${sorted[k]}`).join('&');
    const hmac = crypto.createHmac('sha512', secretKey);
    const signed = hmac.update(Buffer.from(signData, 'utf-8')).digest('hex');

    try {
      const a = Buffer.from(String(secureHash).toLowerCase(), 'utf-8');
      const b = Buffer.from(String(signed).toLowerCase(), 'utf-8');
      if (a.length !== b.length) return false;
      return crypto.timingSafeEqual(a, b);
    } catch {
      return false;
    }
  }

  parseCallback(vnpParams = {}, secretKey = this.hashSecret) {
    const isValidSignature = this.verifySignature(vnpParams, secretKey);
    const responseCode = String(vnpParams.vnp_ResponseCode || '');
    const transactionStatus = String(vnpParams.vnp_TransactionStatus || responseCode);
    const isSuccess = isValidSignature && responseCode === '00' && transactionStatus === '00';
    const amount = Number(vnpParams.vnp_Amount) ? Math.round(Number(vnpParams.vnp_Amount) / 100) : 0;

    return {
      isValidSignature,
      isSuccess,
      transactionCode: vnpParams.vnp_TxnRef || null,
      amount,
      responseCode,
      transactionStatus,
      bankCode: vnpParams.vnp_BankCode || null,
      bankTranNo: vnpParams.vnp_BankTranNo || null,
      cardType: vnpParams.vnp_CardType || null,
      payDate: vnpParams.vnp_PayDate || null,
      tmnCode: vnpParams.vnp_TmnCode || null,
      vnpTransactionNo: vnpParams.vnp_TransactionNo || null,
    };
  }
}

module.exports = { VnPayPaymentProvider, sortObject, formatVnPayDate, VNPAY_MIN_AMOUNT_VND };
