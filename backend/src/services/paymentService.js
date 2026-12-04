const crypto = require('crypto');
const { ORDER_STATUS, PAYMENT_STATUS } = require('../models/Order');
const { PAYMENT_TYPE } = require('../models/Payment');
const { QUOTATION_STATUS } = require('../models/Quotation');
const { Order, Payment, runInTransaction } = require('../repositories/commerceAccess');
const { Quotation, RepairRequest } = require('../repositories/conversationAccess');
const { findUsersByIds } = require('../repositories/partnerAccess');
const { ApiError } = require('../utils/ApiError');
const orderService = require('./orderService');
const { VnPayPaymentProvider } = require('../providers/VnPayPaymentProvider');
const { notify, NOTIFICATION_TYPE } = require('./notificationService');
const { writeAudit, AUDIT_ACTION } = require('./auditService');
const commissionService = require('./commissionService');
const escrowService = require('./escrowService');
const { orderStatusAfterDeposit } = require('../utils/order.rules');
const {
  recordDepositTerms,
  assertDepositTermsAccepted,
  DEPOSIT_TERMS_VERSION,
} = require('../utils/contractor-finance');
const { env } = require('../config/env');

const captureLocks = new Map();

async function withCaptureLock(paymentId, work) {
  const key = String(paymentId);
  const pending = captureLocks.get(key);
  if (pending) return pending;
  const next = Promise.resolve()
    .then(work)
    .finally(() => {
      captureLocks.delete(key);
    });
  captureLocks.set(key, next);
  return next;
}

function rollupStatus(payments) {
  if (!payments.length) return PAYMENT_STATUS.UNPAID;
  if (payments.every((row) => row.status === PAYMENT_STATUS.REFUNDED)) return PAYMENT_STATUS.REFUNDED;
  if (payments.some((row) => row.status === PAYMENT_STATUS.PAID) && payments.every((row) => row.status === PAYMENT_STATUS.PAID || row.status === PAYMENT_STATUS.REFUNDED)) {
    const paid = payments.filter((row) => row.status === PAYMENT_STATUS.PAID).reduce((sum, row) => sum + row.amount, 0);
    const due = payments.reduce((sum, row) => sum + row.amount, 0);
    if (paid >= due) return PAYMENT_STATUS.PAID;
  }
  if (payments.some((row) => row.status === PAYMENT_STATUS.PENDING)) return PAYMENT_STATUS.PENDING;
  if (payments.some((row) => row.status === PAYMENT_STATUS.FAILED) && !payments.some((row) => row.status === PAYMENT_STATUS.PAID)) {
    return PAYMENT_STATUS.FAILED;
  }
  if (payments.some((row) => row.status === PAYMENT_STATUS.PAID)) return PAYMENT_STATUS.UNPAID;
  return PAYMENT_STATUS.UNPAID;
}

async function syncOrderPaymentStatus(orderId, tx) {
  const rows = await Payment.listByOrder(orderId, tx);
  const order = await Order.findById(orderId);
  if (!order) return null;
  order.paymentStatus = rollupStatus(rows);
  await order.save(tx);
  return order;
}

async function assertPaymentAccess(payment, user, { customerOnly = false } = {}) {
  if (!user) throw new ApiError(401, 'Authentication required');
  if (user.role === 'ADMIN') return;
  if (customerOnly) {
    if (String(payment.customerId) !== String(user.id)) {
      throw new ApiError(403, 'You cannot checkout this payment');
    }
    return;
  }
  const uid = String(user.id);
  if (uid === String(payment.customerId) || uid === String(payment.contractorId)) return;
  throw new ApiError(403, 'You cannot view this payment');
}

async function checkout(paymentId, user, options = {}) {
  const opts = typeof options === 'string' ? { method: options, ...(arguments[3] || {}) } : (options || {});
  const { method = 'VNPAY', termsAccepted, termsVersion, ipAddr, returnUrl } = opts;
  const payment = await Payment.findById(paymentId);
  if (!payment) throw new ApiError(404, 'Payment not found');
  await assertPaymentAccess(payment, user, { customerOnly: true });

  const order = payment.orderId ? await Order.findById(payment.orderId) : null;
  if (payment.type !== PAYMENT_TYPE.DEPOSIT && !order) throw new ApiError(404, 'Order not found');
  if (order && order.status === ORDER_STATUS.CANCELLED) {
    throw new ApiError(409, 'Cancelled orders cannot be paid');
  }
  if (payment.type === PAYMENT_TYPE.FINAL_PAYMENT) {
    if (!order || ![ORDER_STATUS.COMPLETED, ORDER_STATUS.CUSTOMER_ACCEPTED].includes(order.status)) {
      throw new ApiError(409, 'Final payment is only allowed after the job is finished');
    }
  }

  if (payment.type === PAYMENT_TYPE.FULL_PAYMENT) {
    payment.amount = order.amount;
  }

  if (payment.status === PAYMENT_STATUS.PAID || payment.status === PAYMENT_STATUS.REFUNDED) {
    throw new ApiError(409, 'This payment is already closed');
  }

  const normalizedMethod = String(method || 'VNPAY').toUpperCase();
  if (normalizedMethod !== 'VNPAY') {
    throw new ApiError(400, 'Mock payment is disabled. Only VNPay Gateway is supported.', {
      code: 'PAYMENT_METHOD_UNSUPPORTED',
    });
  }
  const targetProvider = 'vnpay';

  if (payment.type === PAYMENT_TYPE.DEPOSIT) {
    const already = assertDepositTermsAccepted(payment.metadata);
    if (!already.ok) {
      if (termsAccepted !== true || (termsVersion && termsVersion !== DEPOSIT_TERMS_VERSION)) {
        throw new ApiError(409, 'Accept the deposit terms before paying', { code: 'TERMS_NOT_ACCEPTED' });
      }
      payment.metadata = {
        ...(payment.metadata || {}),
        termsAcceptance: recordDepositTerms({ userId: user.id }),
      };
    }
  }

  const previousAttempts = Array.isArray(payment.metadata?.attempts) ? [...payment.metadata.attempts] : [];
  const activeProvider = new VnPayPaymentProvider();
  // If payment already had a transaction code (retry after cancellation, failure, or legacy mock attempt), record previous attempt
  if (payment.transactionCode) {
    previousAttempts.push({
      transactionCode: payment.transactionCode,
      provider: payment.provider,
      status: payment.status,
      recordedAt: payment.metadata?.checkoutAt || payment.updatedAt || new Date().toISOString(),
    });
  }
  const attemptIndex = previousAttempts.length + 1;
  const paymentKey = payment._id ? String(payment._id).slice(-6) : 'DEP';
  const attemptTxnCode = `BM-VNP-${paymentKey}-${Date.now()}-${attemptIndex}`;

  const session = activeProvider.createCheckout(payment, {
    ipAddr,
    returnUrl,
    transactionCode: attemptTxnCode,
  });

  payment.status = PAYMENT_STATUS.PENDING;
  payment.provider = targetProvider;
  payment.transactionCode = session.transactionCode;

  const allTxnRefs = [
    ...previousAttempts.map((a) => a.transactionCode).filter(Boolean),
    session.transactionCode,
  ];

  payment.metadata = {
    ...(payment.metadata || {}),
    method: normalizedMethod,
    providerRef: session.providerRef,
    redirectUrl: session.redirectUrl || null,
    attempts: previousAttempts,
    allTxnRefs,
    checkoutAt: new Date().toISOString(),
    nonce: crypto.randomBytes(4).toString('hex'),
  };
  await runInTransaction(async (tx) => {
    await payment.save(tx);
    if (order) await syncOrderPaymentStatus(order._id, tx);
  });

  await writeAudit({
    actorId: user.id,
    actorRole: 'CUSTOMER',
    action: AUDIT_ACTION.PAYMENT_CREATED,
    entityType: 'Payment',
    entityId: payment._id,
    meta: {
      orderId: order ? String(order._id) : '',
      quotationId: String(payment.quotationId || ''),
      transactionCode: payment.transactionCode,
      provider: payment.provider,
    },
  });

  return { payment: payment.toPublic(), checkout: session };
}

async function markPaid(payment, actorId, actorRole = 'SYSTEM') {
  return withCaptureLock(payment._id, () => capturePaid(payment, actorId, actorRole));
}

async function ensureOrderForPaidDeposit(payment, actorId, tx) {
  if (payment.type !== PAYMENT_TYPE.DEPOSIT) return null;
  if (payment.orderId) {
    const existing = await Order.findById(payment.orderId);
    if (existing) return existing.toPublic();
  }
  const quotationId = payment.quotationId || payment.metadata?.quotationId;
  const quotation = quotationId ? await Quotation.findById(quotationId) : null;
  if (!quotation) throw new ApiError(409, 'Deposit is missing its quotation');
  const request = await RepairRequest.findById(quotation.requestId);
  const bundle = await orderService.createFromQuotation(quotation, request, actorId, tx, {
    attachPayment: payment,
    afterDeposit: true,
  });
  if (bundle._emit && !bundle.duplicated) bundle._emit();
  return bundle.order;
}

async function capturePaid(incoming, actorId, actorRole = 'SYSTEM') {
  const payment = (await Payment.findById(incoming._id)) || incoming;
  if (incoming.metadata) {
    payment.metadata = { ...(payment.metadata || {}), ...incoming.metadata };
  }
  if (payment.status === PAYMENT_STATUS.PAID) {
    if (payment.type === PAYMENT_TYPE.DEPOSIT) {
      const order = await ensureOrderForPaidDeposit(payment, actorId);
      return {
        payment: payment.toPublic(),
        order,
        commission: null,
        escrow: escrowService.financeOf(payment).escrow,
        duplicated: true,
      };
    }
    const commission = await commissionService.createForPaidPayment(payment, actorId);
    return { payment: payment.toPublic(), commission: commission ? commission.toPublic() : null, duplicated: true };
  }
  if (payment.status !== PAYMENT_STATUS.PENDING) {
    throw new ApiError(409, 'Payment must be PENDING before capture');
  }

  const captured = await runInTransaction(async (tx) => {
    payment.status = PAYMENT_STATUS.PAID;
    payment.paidAt = new Date();
    await payment.save(tx);
    let paidOrder = null;
    if (payment.type === PAYMENT_TYPE.DEPOSIT) {
      paidOrder = await ensureOrderForPaidDeposit(payment, actorId, tx);
      const orderDoc = payment.orderId ? await Order.findById(payment.orderId) : null;
      if (orderDoc) {
        const next = orderStatusAfterDeposit(orderDoc.status);
        orderDoc.paymentStatus = PAYMENT_STATUS.PAID;
        if (next !== orderDoc.status) orderDoc.status = next;
        await orderDoc.save(tx);
        paidOrder = orderDoc.toPublic();
      }
      await escrowService.markDepositHeld(payment, tx);
    } else {
      paidOrder = await syncOrderPaymentStatus(payment.orderId, tx);
    }
    let commission = null;
    if (payment.type !== PAYMENT_TYPE.DEPOSIT) {
      commission = await commissionService.createForPaidPayment(payment, actorId, tx);
    }
    await notify({
      userId: payment.contractorId,
      title: payment.type === PAYMENT_TYPE.DEPOSIT ? 'Deposit held in escrow' : 'Payment received',
      message: payment.type === PAYMENT_TYPE.DEPOSIT
        ? `${payment.amount.toLocaleString('vi-VN')}đ is held securely in BuildMate Escrow`
        : `${payment.amount.toLocaleString('vi-VN')}đ captured`,
      type: NOTIFICATION_TYPE.PAYMENT_SUCCESS,
      link: '/contractor/orders',
      meta: {
        paymentId: String(payment._id),
        orderId: String(payment.orderId || paidOrder?.id || ''),
        dedupeKey: `payment-success:${payment._id}`,
      },
    });
    await writeAudit({
      actorId,
      actorRole,
      action: AUDIT_ACTION.PAYMENT_PAID,
      entityType: 'Payment',
      entityId: payment._id,
      meta: { orderId: String(payment.orderId || ''), amount: payment.amount },
    });
    return { commission, order: paidOrder };
  });

  return {
    payment: payment.toPublic(),
    order: captured.order || null,
    commission: captured.commission && captured.commission.toPublic ? captured.commission.toPublic() : null,
    escrow: payment.type === PAYMENT_TYPE.DEPOSIT ? escrowService.financeOf(payment).escrow : null,
    duplicated: false,
  };
}

async function mockSuccess() {
  throw new ApiError(403, 'Mock payment is disabled. Please complete payment via VNPay.', {
    code: 'MOCK_PAYMENT_DISABLED',
  });
}

async function findPaymentByTxnRef(txnRef) {
  if (!txnRef) return { payment: null, isHistoricalAttempt: false };
  const direct = await Payment.findOne({ transactionCode: txnRef });
  if (direct) {
    return { payment: direct, isHistoricalAttempt: false };
  }

  const allVnpay = await Payment.find({ provider: 'vnpay' });
  for (const p of allVnpay) {
    const refs = p.metadata?.allTxnRefs || [];
    const atts = p.metadata?.attempts || [];
    if (refs.includes(txnRef) || atts.some((a) => a.transactionCode === txnRef)) {
      return { payment: p, isHistoricalAttempt: true };
    }
  }

  return { payment: null, isHistoricalAttempt: false };
}

async function handleVnPayIpn(vnpParams = {}) {
  try {
    const vnpay = new VnPayPaymentProvider();
    const parsed = vnpay.parseCallback(vnpParams);

    if (!parsed.isValidSignature) {
      return { RspCode: '97', Message: 'Invalid Checksum' };
    }

    if (env.vnpayTmnCode && parsed.tmnCode && parsed.tmnCode !== env.vnpayTmnCode) {
      return { RspCode: '97', Message: 'Invalid Checksum' };
    }

    if (!parsed.transactionCode) {
      return { RspCode: '01', Message: 'Order not found' };
    }

    const { payment, isHistoricalAttempt } = await findPaymentByTxnRef(parsed.transactionCode);
    if (!payment) {
      return { RspCode: '01', Message: 'Order not found' };
    }

    if (Math.round(payment.amount) !== parsed.amount) {
      return { RspCode: '04', Message: 'Invalid amount' };
    }

    if (payment.status === PAYMENT_STATUS.PAID) {
      return { RspCode: '02', Message: 'Order already confirmed' };
    }

    if (parsed.isSuccess) {
      const vnpAuditData = {
        vnpTransactionNo: parsed.vnpTransactionNo,
        bankCode: parsed.bankCode,
        bankTranNo: parsed.bankTranNo,
        cardType: parsed.cardType,
        payDate: parsed.payDate,
        responseCode: parsed.responseCode,
        transactionStatus: parsed.transactionStatus,
        tmnCode: parsed.tmnCode,
        amount: parsed.amount,
        txnRef: parsed.transactionCode,
        confirmedAt: new Date().toISOString(),
      };

      payment.metadata = {
        ...(payment.metadata || {}),
        vnpayResponse: parsed,
        vnpAuditData,
        paidMethod: 'VNPAY',
      };
      await payment.save();
      await markPaid(payment, 'SYSTEM', 'VNPAY');
      return { RspCode: '00', Message: 'Confirm Success' };
    }

    if (isHistoricalAttempt) {
      const attempts = Array.isArray(payment.metadata?.attempts) ? [...payment.metadata.attempts] : [];
      const match = attempts.find((a) => a.transactionCode === parsed.transactionCode);
      if (match) {
        match.status = 'FAILED';
        match.responseCode = parsed.responseCode;
        match.failedAt = new Date().toISOString();
      } else {
        attempts.push({
          transactionCode: parsed.transactionCode,
          status: 'FAILED',
          responseCode: parsed.responseCode,
          failedAt: new Date().toISOString(),
        });
      }
      payment.metadata = {
        ...(payment.metadata || {}),
        attempts,
      };
      await payment.save();
      return { RspCode: '00', Message: 'Confirm Success' };
    }

    payment.status = PAYMENT_STATUS.FAILED;
    payment.metadata = {
      ...(payment.metadata || {}),
      vnpayResponse: parsed,
      failReason: parsed.responseCode,
      failedAt: new Date().toISOString(),
    };
    await payment.save();
    return { RspCode: '00', Message: 'Confirm Success' };
  } catch {
    return { RspCode: '99', Message: 'Unknown error' };
  }
}

async function handleVnPayReturn(vnpParams = {}) {
  const vnpay = new VnPayPaymentProvider();
  const parsed = vnpay.parseCallback(vnpParams);

  if (!parsed.isValidSignature) {
    return {
      success: false,
      code: 'INVALID_SIGNATURE',
      message: 'Chữ ký phản hồi không hợp lệ',
    };
  }

  if (env.vnpayTmnCode && parsed.tmnCode && parsed.tmnCode !== env.vnpayTmnCode) {
    return {
      success: false,
      code: 'INVALID_SIGNATURE',
      message: 'Chữ ký phản hồi không hợp lệ',
    };
  }

  if (!parsed.transactionCode) {
    return {
      success: false,
      code: 'MISSING_TXN_REF',
      message: 'Thiếu mã tham chiếu giao dịch',
    };
  }

  const { payment } = await findPaymentByTxnRef(parsed.transactionCode);
  if (!payment) {
    return {
      success: false,
      code: 'PAYMENT_NOT_FOUND',
      message: 'Không tìm thấy thông tin thanh toán',
    };
  }

  if (parsed.amount > 0 && Math.round(payment.amount) !== parsed.amount) {
    return {
      success: false,
      code: 'INVALID_AMOUNT',
      message: 'Số tiền giao dịch không khớp',
    };
  }

  const isPaid = payment.status === PAYMENT_STATUS.PAID;
  if (parsed.isSuccess) {
    const fresh = await Payment.findById(payment._id);
    return {
      success: true,
      isPaid: fresh.status === PAYMENT_STATUS.PAID,
      isPendingIpn: fresh.status !== PAYMENT_STATUS.PAID,
      responseCode: parsed.responseCode,
      payment: fresh.toPublic(),
      orderId: fresh.orderId ? String(fresh.orderId) : null,
      quotationId: fresh.quotationId ? String(fresh.quotationId) : null,
      message: fresh.status === PAYMENT_STATUS.PAID
        ? 'Thanh toán cọc 15% qua VNPAY thành công'
        : 'Giao dịch VNPAY đã hoàn tất, đang chờ hệ thống ghi nhận (IPN)...',
    };
  }

  return {
    success: false,
    responseCode: parsed.responseCode,
    payment: payment.toPublic(),
    orderId: payment.orderId ? String(payment.orderId) : null,
    quotationId: payment.quotationId ? String(payment.quotationId) : null,
    message: 'Giao dịch VNPAY không thành công hoặc người dùng hủy',
  };
}

async function refund(paymentId, adminId, reason = '') {
  const payment = await Payment.findById(paymentId);
  if (!payment) throw new ApiError(404, 'Payment not found');
  if (payment.status !== PAYMENT_STATUS.PAID) {
    throw new ApiError(409, 'Only PAID payments can be refunded');
  }
  if (payment.type === PAYMENT_TYPE.DEPOSIT || payment.orderId) {
    if (payment.type !== PAYMENT_TYPE.DEPOSIT) {
      throw new ApiError(400, 'Chỉ có khoản cọc ký quỹ (DEPOSIT) của đơn thi công mới được hoàn qua quy trình ký quỹ');
    }
    const { CANCEL_CASE } = require('../utils/contractor-finance');
    const updated = await escrowService.refundDeposit(
      payment.orderId,
      adminId,
      reason || 'Admin mock refund',
      CANCEL_CASE.MUTUAL
    );
    return updated.toPublic ? updated.toPublic() : updated;
  }
  throw new ApiError(400, 'Chỉ các khoản thanh toán gắn với đơn thi công mới được hoàn qua hệ thống');

  await notify({
    userId: payment.customerId,
    title: 'Payment refunded',
    message: `${payment.amount.toLocaleString('vi-VN')}đ refunded`,
    type: NOTIFICATION_TYPE.PAYMENT_FAILED,
    meta: { paymentId: String(payment._id), orderId: String(payment.orderId) },
  });

  await writeAudit({
    actorId: adminId,
    actorRole: 'ADMIN',
    action: AUDIT_ACTION.PAYMENT_REFUNDED,
    entityType: 'Payment',
    entityId: payment._id,
    meta: { reason, orderId: String(payment.orderId) },
  });

  return payment.toPublic();
}

async function listForOrder(orderId, user) {
  const order = await Order.findById(orderId);
  if (!order) throw new ApiError(404, 'Order not found');
  const uid = String(user.id);
  const allowed =
    user.role === 'ADMIN' || uid === String(order.customerId) || uid === String(order.contractorId);
  if (!allowed) throw new ApiError(403, 'You cannot view these payments');

  const items = await Payment.find({ orderId: order._id }).sort({ createdAt: 1 });
  const paidAmount = items
    .filter((row) => row.status === PAYMENT_STATUS.PAID)
    .reduce((sum, row) => sum + row.amount, 0);
  const deposit = items.find((row) => row.type === PAYMENT_TYPE.DEPOSIT);
  const finance = deposit ? escrowService.financeOf(deposit).finance : null;
  const escrow = deposit ? escrowService.financeOf(deposit).escrow : null;
  const due = finance ? finance.depositAmount : items.reduce((sum, row) => sum + row.amount, 0);
  const isPaidOut = Boolean(
    (escrow && escrow.payoutStatus === 'PAID') ||
    (escrow && Number(escrow.payoutAmount || 0) > 0) ||
    (escrow && Number(escrow.releasedAmount || 0) > 0)
  );
  const payoutStatus = isPaidOut ? 'PAID' : (escrow ? (escrow.payoutStatus || 'NONE') : 'NONE');
  return {
    summary: {
      status: rollupStatus(items),
      amount: finance ? finance.totalAmount : order.amount,
      paidAmount,
      remainingAmount: finance ? finance.remainingAmount : Math.max(order.amount - paidAmount, 0),
      due,
      depositAmount: finance ? finance.depositAmount : null,
      platformFee: finance ? finance.platformFee : null,
      contractorHold: finance ? finance.contractorHold : null,
      escrowStatus: escrow ? escrow.status : null,
      payoutStatus,
      payoutAmount: escrow ? escrow.payoutAmount : null,
      releasedAmount: escrow ? escrow.releasedAmount : null,
      releasedAt: escrow ? escrow.releasedAt : null,
      isPaidOut,
      mock: true,
    },
    items: items.map((row) => row.toPublic()),
    job: {
      title: order.title,
      contractorName: '',
      referenceCode: order.orderCode || String(order._id),
      quotationId: String(order.quotationId || ''),
      requestId: String(order.requestId || ''),
      orderId: String(order._id),
    },
  };
}

function depositPayload(items, job, fallbackAmount = 0) {
  const paidAmount = items
    .filter((row) => row.status === PAYMENT_STATUS.PAID)
    .reduce((sum, row) => sum + row.amount, 0);
  const deposit = items.find((row) => row.type === PAYMENT_TYPE.DEPOSIT);
  const finance = deposit ? escrowService.financeOf(deposit).finance : null;
  const escrow = deposit ? escrowService.financeOf(deposit).escrow : null;
  const due = finance ? finance.depositAmount : items.reduce((sum, row) => sum + row.amount, 0);
  const isPaidOut = Boolean(
    (escrow && escrow.payoutStatus === 'PAID') ||
    (escrow && Number(escrow.payoutAmount || 0) > 0) ||
    (escrow && Number(escrow.releasedAmount || 0) > 0)
  );
  const payoutStatus = isPaidOut ? 'PAID' : (escrow ? (escrow.payoutStatus || 'NONE') : 'NONE');
  return {
    summary: {
      status: rollupStatus(items),
      amount: finance ? finance.totalAmount : fallbackAmount,
      paidAmount,
      remainingAmount: finance ? finance.remainingAmount : Math.max(fallbackAmount - paidAmount, 0),
      due,
      depositAmount: finance ? finance.depositAmount : null,
      platformFee: finance ? finance.platformFee : null,
      contractorHold: finance ? finance.contractorHold : null,
      escrowStatus: escrow ? escrow.status : null,
      payoutStatus,
      payoutAmount: escrow ? escrow.payoutAmount : null,
      releasedAmount: escrow ? escrow.releasedAmount : null,
      releasedAt: escrow ? escrow.releasedAt : null,
      isPaidOut,
      mock: true,
    },
    items: items.map((row) => row.toPublic()),
    job,
  };
}

async function listForQuotation(quotationId, user) {
  const quotation = await Quotation.findById(quotationId);
  if (!quotation) throw new ApiError(404, 'Quotation not found');
  const uid = String(user.id);
  const allowed =
    user.role === 'ADMIN' || uid === String(quotation.customerId) || uid === String(quotation.contractorId);
  if (!allowed) throw new ApiError(403, 'You cannot view this payment');
  if (quotation.status !== QUOTATION_STATUS.ACCEPTED) {
    const existingOrder = await Order.findOne({ quotationId: quotation._id });
    if (!existingOrder) throw new ApiError(409, 'This quotation is not accepted');
  }

  let payment = await orderService.findDepositPayment(quotation._id);
  if (!payment) {
    const bundle = await orderService.createDepositIntent(quotation, user.id);
    payment = bundle.payment ? await Payment.findById(bundle.payment.id) : null;
  }
  const order = await Order.findOne({ quotationId: quotation._id });
  const request = await RepairRequest.findById(quotation.requestId);
  const [contractor] = await findUsersByIds([quotation.contractorId]);
  const items = payment ? [payment] : [];
  return depositPayload(items, {
    title: request?.title || 'Construction order',
    contractorName: contractor?.name || contractor?.fullName || '',
    referenceCode: String(quotation._id),
    quotationId: String(quotation._id),
    requestId: String(quotation.requestId || ''),
    orderId: order ? String(order._id) : null,
  }, Number(quotation.totalCost) || 0);
}

module.exports = {
  checkout,
  mockSuccess,
  refund,
  listForOrder,
  listForQuotation,
  markPaid,
  syncOrderPaymentStatus,
  ensureOrderForPaidDeposit,
  handleVnPayIpn,
  handleVnPayReturn,
};
