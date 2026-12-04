const { Order, Payment, Commission, Complaint, runInTransaction } = require('../repositories/commerceAccess');
const escrowStore = require('../repositories/escrowStore');
const { COMMISSION_STATUS } = require('../models/Commission');
const { COMPLAINT_STATUS } = require('../models/Complaint');
const { PAYMENT_TYPE } = require('../models/Payment');
const { PAYMENT_STATUS, ORDER_STATUS } = require('../models/Order');
const { ApiError } = require('../utils/ApiError');
const { notify, NOTIFICATION_TYPE } = require('./notificationService');
const {
  applyDepositCaptured,
  freezeEscrow,
  unfreezeEscrow,
  canReleaseEscrow,
  releaseEscrow,
  refundEscrow,
  cancelWithoutFunding,
  holdCustomerCancel,
  settleCustomerCancelForfeiture,
  assertDepositTermsAccepted,
  roundVnd,
  DEPOSIT_RATE,
  PLATFORM_FEE_RATE,
  CONTRACTOR_HOLD_RATE,
  markReleasePending,
  markRefundPending,
  ESCROW_STATUS,
  PAYOUT_STATUS,
  CANCEL_CASE,
  LEDGER_TYPE,
  REMAINING_SETTLED_KIND,
  snapshotContractorQuote,
  defaultEscrowRecord,
} = require('../utils/contractor-finance');
const { writeAudit, AUDIT_ACTION } = require('./auditService');

function financeOf(payment) {
  const meta = payment.metadata || {};
  let finance = meta.finance;
  if (!finance) {
    // payment.amount is the 15% deposit when metadata.finance is missing
    const depositAmount = roundVnd(payment.amount);
    const totalAmount = roundVnd(depositAmount / DEPOSIT_RATE);
    finance = snapshotContractorQuote(totalAmount);
  } else {
    // Standard 15/10/5 allocation on totalAmount: contractorHold = depositAmount - platformFee (~5% of order total)
    const totalAmount = roundVnd(
      finance.totalAmount
      || ((Number(finance.depositAmount || payment.amount || 0)) / DEPOSIT_RATE)
    );
    const depositAmount = roundVnd(totalAmount * DEPOSIT_RATE);
    const platformFee = roundVnd(totalAmount * PLATFORM_FEE_RATE);
    const contractorHold = depositAmount - platformFee;
    const remainingAmount = totalAmount - depositAmount;
    finance = {
      ...finance,
      totalAmount,
      depositAmount,
      platformFee,
      contractorHold,
      remainingAmount,
      contractorTotalEarning: remainingAmount + contractorHold,
    };
  }
  let escrow = meta.escrow || defaultEscrowRecord(finance);
  if (escrow && escrow.contractorHoldAmount !== undefined) {
    if (escrow.status !== ESCROW_STATUS.RELEASED) {
      escrow = {
        ...escrow,
        contractorHoldAmount: roundVnd(finance.contractorHold),
      };
    }
  }
  return { finance, escrow, meta };
}

function isComplaintApprovedForRefund(c) {
  if (!c || (c.status !== COMPLAINT_STATUS.RESOLVED && c.status !== COMPLAINT_STATUS.PROCESSING)) return false;
  if (c.decision === 'REFUND_REJECTED' || c.outcome === 'REFUND_REJECTED' || c.decision === 'REJECTED') return false;
  if (c.decision === 'REFUND_APPROVED' || c.outcome === 'REFUND_APPROVED') return true;

  const note = String(c.adminNote || '').trim();
  if (!note) return false;

  const upper = note.toUpperCase();
  if (
    upper.includes('TỪ CHỐI') ||
    upper.includes('KHÔNG HOÀN') ||
    upper.includes('BÁC BỎ') ||
    upper.includes('KHÔNG CHẤP THUẬN') ||
    upper.includes('REJECTED') ||
    upper.includes('[REFUND_REJECTED]')
  ) {
    return false;
  }

  // JSON format check: {"decision":"REFUND_APPROVED"} or {"refundApproved":true}
  if (note.startsWith('{') && note.endsWith('}')) {
    try {
      const parsed = JSON.parse(note);
      if (parsed.decision === 'REFUND_APPROVED' || parsed.outcome === 'REFUND_APPROVED' || parsed.refundApproved === true) {
        return true;
      }
    } catch {}
  }

  // Structured tags check: explicit refund approval decision
  return (
    upper.includes('[REFUND_APPROVED]') ||
    upper.includes('DECISION:REFUND_APPROVED') ||
    upper.includes('DECISION: REFUND_APPROVED') ||
    upper.includes('OUTCOME:REFUND_APPROVED') ||
    upper.includes('OUTCOME: REFUND_APPROVED') ||
    upper.includes('REFUND_APPROVED') ||
    upper.includes('[CHẤP THUẬN HOÀN CỌC]') ||
    upper.includes('QUYẾT ĐỊNH: CHẤP THUẬN HOÀN CỌC') ||
    upper.includes('PHÊ DUYỆT HOÀN CỌC')
  );
}

async function hasOpenComplaint(orderId) {
  const rows = await Complaint.find({ orderId });
  return (rows || []).some((row) => row.status === 'OPEN' || row.status === 'PROCESSING');
}

function requireAdmin(user) {
  if (!user || user.role !== 'ADMIN') {
    throw new ApiError(403, 'Only an admin can settle or refund contractor escrow');
  }
}

async function applyChange(payment, fromStatus, nextEscrow, extra) {
  const { finance } = financeOf(payment);
  const saved = await escrowStore.persistTransition(payment, fromStatus, finance, nextEscrow, extra);
  if (!saved.ok) throw new ApiError(409, 'Escrow was updated concurrently', { code: saved.code });
  return nextEscrow;
}

async function ensureEscrowRow(payment, tx) {
  const { finance, escrow } = financeOf(payment);
  await escrowStore.insertEscrowRow(payment, finance, escrow, tx);
}

async function markDepositHeld(payment, tx) {
  const { finance, escrow } = financeOf(payment);
  await ensureEscrowRow(payment, tx);
  const next = applyDepositCaptured(escrow);
  if (!next.ok) throw new ApiError(409, 'Escrow cannot be funded', { code: next.code });
  if (next.duplicated) return next.escrow;
  await applyChange(payment, escrow.status, next.escrow, {
    ledger: {
      type: LEDGER_TYPE.HOLD,
      amount: finance.depositAmount,
      key: `hold:${payment.pgId || payment._id}`,
      note: 'Mock deposit captured and held',
    },
  });
  return next.escrow;
}

async function freezeIfComplaint(orderId) {
  const payment = await Payment.findOne({ orderId, type: PAYMENT_TYPE.DEPOSIT });
  if (!payment) return null;
  const open = await hasOpenComplaint(orderId);
  if (!open) return financeOf(payment).escrow;
  const { escrow, finance } = financeOf(payment);
  const next = freezeEscrow(escrow);
  if (!next.ok) return escrow;
  await applyChange(payment, escrow.status, next.escrow, {
    ledger: {
      type: LEDGER_TYPE.FREEZE,
      amount: 0,
      key: `freeze:${payment.pgId || payment._id}:${escrow.version || 0}`,
      note: 'Complaint opened',
    },
  });
  return next.escrow;
}

async function unfreezeOnComplaintRejected(orderId, adminId, note = '') {
  const order = await Order.findById(orderId);
  if (!order) return null;
  const payment = await Payment.findOne({ orderId: order._id, type: PAYMENT_TYPE.DEPOSIT });
  if (!payment) return null;

  return runInTransaction(async (tx) => {
    // 1. PostgreSQL row lock on service_orders and payments for concurrency safety
    if (order.pgId) {
      const { db } = require('../repositories/pgContext');
      await (tx && tx.$queryRawUnsafe ? tx : db()).$queryRawUnsafe(
        `SELECT id FROM service_orders WHERE id = $1::bigint FOR UPDATE`,
        String(order.pgId)
      );
    }
    await escrowStore.lockByPayment(payment, tx);

    // 2. Re-fetch live payment and complaints within transaction lock
    const livePayment = await Payment.findById(payment._id);
    if (!livePayment) return null;
    const { escrow } = financeOf(livePayment);

    // Must be strictly FROZEN. Cannot unfreeze if RELEASED, REFUNDED, or already HELD
    if (escrow.status !== ESCROW_STATUS.FROZEN) return escrow;

    // 3. Verify order status and administrative holds
    const liveOrder = await Order.findById(order._id);
    if (liveOrder) {
      if (liveOrder.status === ORDER_STATUS.CANCELLED || liveOrder.status === ORDER_STATUS.COMPLETED) {
        return escrow;
      }
      const holdNote = `${liveOrder.description || ''} ${liveOrder.cancelReason || ''}`.toUpperCase();
      if (holdNote.includes('FREEZE') || holdNote.includes('ĐÓNG BĂNG') || livePayment.metadata?.holdEscrow) {
        return escrow;
      }
    }

    // 4. Check all complaints for this order within transaction lock
    const complaints = await Complaint.find({ orderId: order._id });
    const hasRemainingOpenComplaint = (complaints || []).some(
      (c) => c.status === COMPLAINT_STATUS.OPEN || c.status === COMPLAINT_STATUS.PROCESSING
    );
    if (hasRemainingOpenComplaint) {
      return escrow; // Keep FROZEN because another complaint is pending
    }

    // 5. Safe transition: FROZEN -> HELD
    const next = unfreezeEscrow(escrow);
    if (!next.ok) return escrow;

    await applyChange(livePayment, escrow.status, next.escrow, {
      ledger: {
        type: LEDGER_TYPE.HOLD,
        amount: 0,
        key: `unfreeze:${livePayment.pgId || livePayment._id}:${next.escrow.version || 0}`,
        note: note || 'Complaint rejected; deposit unfreezed back to HELD',
      },
    });

    return next.escrow;
  });
}

async function acknowledgeDirectRemaining(orderId, customerId) {
  const order = await Order.findById(orderId);
  if (!order) throw new ApiError(404, 'Order not found');
  if (String(order.customerId) !== String(customerId)) {
    throw new ApiError(403, 'Only the customer can complete this order');
  }
  const payment = await Payment.findOne({ orderId: order._id, type: PAYMENT_TYPE.DEPOSIT });
  if (!payment) return { order, payment: null, skipped: true };
  const { escrow } = financeOf(payment);
  const uid = String(customerId);
  if (escrow.remainingSettled) {
    return { order, payment, escrow, duplicated: true };
  }
  const fromStatus = escrow.status;
  const settledAt = new Date().toISOString();
  let next = escrow;
  if (
    escrow.status === ESCROW_STATUS.HELD
    && order.status === 'CUSTOMER_ACCEPTED'
    && !(await hasOpenComplaint(order._id))
  ) {
    const pending = markReleasePending(escrow);
    if (pending.ok) next = pending.escrow;
  }
  next.remainingSettled = true;
  next.remainingSettledAt = settledAt;
  next.remainingSettledBy = uid;
  next.remainingSettledKind = REMAINING_SETTLED_KIND.CUSTOMER_CONFIRMED;
  await applyChange(payment, fromStatus, next, {
    ledger: {
      type: LEDGER_TYPE.RELEASE_PENDING,
      amount: 0,
      key: `remaining:${payment.pgId || payment._id}`,
      note: 'Direct 85% remaining confirmed (off platform)',
    },
  });
  return { order, payment, escrow: next };
}

async function maybeMarkReleasePending(orderId) {
  const order = await Order.findById(orderId);
  const payment = await Payment.findOne({ orderId, type: PAYMENT_TYPE.DEPOSIT });
  if (!order || !payment) return null;
  const { escrow } = financeOf(payment);
  if (await hasOpenComplaint(order._id)) {
    return freezeIfComplaint(order._id);
  }
  if (order.status !== 'CUSTOMER_ACCEPTED' || !escrow.remainingSettled) return escrow;
  if (escrow.status !== ESCROW_STATUS.HELD) return escrow;
  const pending = markReleasePending(escrow);
  if (!pending.ok) return escrow;
  pending.escrow.remainingSettled = true;
  pending.escrow.remainingSettledAt = escrow.remainingSettledAt;
  pending.escrow.remainingSettledBy = escrow.remainingSettledBy;
  pending.escrow.remainingSettledKind = escrow.remainingSettledKind;
  await applyChange(payment, escrow.status, pending.escrow, {
    ledger: {
      type: LEDGER_TYPE.RELEASE_PENDING,
      amount: 0,
      key: `release-pending:${payment.pgId || payment._id}`,
      note: 'Eligible for mock payout pending admin settlement',
    },
  });
  return pending.escrow;
}

async function settle(orderId, user) {
  requireAdmin(user);
  const order = await Order.findById(orderId);
  if (!order) throw new ApiError(404, 'Order not found');
  const payment = await Payment.findOne({ orderId: order._id, type: PAYMENT_TYPE.DEPOSIT });
  if (!payment) throw new ApiError(409, 'This order has no deposit escrow');
  if (payment.status !== PAYMENT_STATUS.PAID) {
    throw new ApiError(409, 'Deposit must be paid before payout');
  }
  const { escrow: checkEscrow } = financeOf(payment);
  if (
    checkEscrow.payoutStatus === PAYOUT_STATUS.PAID ||
    checkEscrow.status === ESCROW_STATUS.RELEASED ||
    Number(checkEscrow.payoutAmount || 0) > 0 ||
    Number(checkEscrow.releasedAmount || 0) > 0
  ) {
    throw new ApiError(409, 'Khoản tiền 5% đã được giải ngân cho đội thợ trước đó (Đã giải ngân)', {
      code: 'PAYOUT_ALREADY_PAID',
    });
  }
  if (await hasOpenComplaint(order._id)) {
    await freezeIfComplaint(order._id);
    throw new ApiError(409, 'Escrow is frozen while a complaint is open');
  }

  return runInTransaction(async (tx) => {
    await escrowStore.lockByPayment(payment, tx);
    if (await hasOpenComplaint(order._id)) {
      throw new ApiError(409, 'Escrow is frozen while a complaint is open');
    }
    const live = await Payment.findById(payment._id);
    const { finance, escrow } = financeOf(live);
    if (
      escrow.payoutStatus === PAYOUT_STATUS.PAID ||
      escrow.status === ESCROW_STATUS.RELEASED ||
      Number(escrow.payoutAmount || 0) > 0 ||
      Number(escrow.releasedAmount || 0) > 0
    ) {
      throw new ApiError(409, 'Khoản tiền 5% đã được giải ngân cho đội thợ trước đó (Đã giải ngân)', {
        code: 'PAYOUT_ALREADY_PAID',
      });
    }
    const existingCommission = await Commission.findOne({ paymentId: live._id });
    if (existingCommission && existingCommission.status === COMMISSION_STATUS.POSTED) {
      throw new ApiError(409, 'Khoản tiền 5% đã được giải ngân cho đội thợ trước đó (Đã giải ngân)', {
        code: 'PAYOUT_ALREADY_PAID',
      });
    }
    const gate = canReleaseEscrow({
      escrow,
      customerAccepted: order.status === 'CUSTOMER_ACCEPTED',
      remainingSettled: Boolean(escrow.remainingSettled),
      openComplaint: false,
      depositPaid: live.status === PAYMENT_STATUS.PAID,
    });
    if (!gate.ok) {
      if (gate.code === 'ALREADY_RELEASED' || gate.code === 'PAYOUT_ALREADY_PAID') {
        throw new ApiError(409, 'Khoản tiền 5% đã được giải ngân cho đội thợ trước đó (Đã giải ngân)', {
          code: 'PAYOUT_ALREADY_PAID',
        });
      }
      const gateMessages = {
        DEPOSIT_NOT_PAID: 'Deposit (15%) has not been paid yet',
        ESCROW_FROZEN_BY_COMPLAINT: 'Escrow is frozen while a complaint is open',
        CUSTOMER_ACCEPTANCE_REQUIRED: 'Customer must accept job completion before 5% contractor payout',
        REMAINING_SETTLEMENT_REQUIRED: 'Customer must confirm the remaining 85% direct payment before payout',
        ESCROW_CLOSED: 'Order was cancelled or deposit was already refunded',
        ESCROW_FROZEN: 'Escrow is frozen and cannot be released',
        REFUND_IN_FLIGHT: 'A deposit refund request is already in progress',
      };
      throw new ApiError(409, gateMessages[gate.code] || 'Escrow is not ready to release', { code: gate.code });
    }

    let current = escrow;
    if (current.status === ESCROW_STATUS.HELD || current.status === ESCROW_STATUS.FROZEN) {
      const pending = markReleasePending(current);
      if (!pending.ok) throw new ApiError(409, 'Payout refused', { code: pending.code });
      pending.escrow.remainingSettled = current.remainingSettled;
      pending.escrow.remainingSettledAt = current.remainingSettledAt;
      pending.escrow.remainingSettledBy = current.remainingSettledBy;
      pending.escrow.remainingSettledKind = current.remainingSettledKind;
      await applyChange(live, current.status, pending.escrow, {
        ledger: {
          type: LEDGER_TYPE.RELEASE_PENDING,
          amount: 0,
          key: `release-pending:${live.pgId || live._id}`,
          note: 'Admin mock payout authorized',
        },
      });
      current = pending.escrow;
    }

    const released = releaseEscrow(current);
    if (!released.ok) throw new ApiError(409, 'Payout refused', { code: released.code });
    await applyChange(live, current.status, released.escrow, {
      ledger: {
        type: LEDGER_TYPE.PAYOUT,
        amount: finance.contractorHold,
        key: `payout:${live.pgId || live._id}`,
        note: 'Mock contractor hold 5% of order total released',
      },
    });
    const payoutAmount = released.escrow.payoutAmount || finance.contractorHold;
    if (payoutAmount > 0) {
      const payout = await escrowStore.insertPayout(
        live,
        released.escrow,
        `MOCK-PAYOUT-${live.pgId || live._id}`,
        tx
      );
      if ((await escrowStore.tablesReady(tx)) && !payout.created) {
        throw new ApiError(409, 'Payout already recorded', { code: 'PAYOUT_ALREADY_PAID' });
      }
    }
    const existing = await Commission.findOne({ paymentId: live._id });
    if (!existing) {
      await Commission.create({
        paymentId: live._id,
        orderId: order._id,
        contractorId: order.contractorId,
        rateSnapshot: finance.platformFeeRate * 100,
        platformAmount: finance.platformFee,
        contractorAmount: finance.contractorHold,
        status: COMMISSION_STATUS.POSTED,
      }, tx);
    }
    await writeAudit({
      actorId: user.id,
      actorRole: 'ADMIN',
      action: AUDIT_ACTION.COMMISSION_CREATED,
      entityType: 'Payment',
      entityId: live._id,
      meta: { mockPayout: true, platformFee: finance.platformFee, contractorHold: finance.contractorHold },
    });
    return { order: order.toPublic(), payment: live.toPublic(), mock: true, payoutStatus: PAYOUT_STATUS.PAID, isPaidOut: true };
  });
}

async function refundDeposit(orderId, actorId, reason, cancelCase = CANCEL_CASE.CONTRACTOR_CANCEL, amount = null) {
  const order = await Order.findById(orderId);
  if (!order) throw new ApiError(404, 'Order not found', { code: 'ORDER_NOT_FOUND' });
  const payment = await Payment.findOne({ orderId: order._id, type: PAYMENT_TYPE.DEPOSIT });
  if (!payment) throw new ApiError(404, 'This order has no deposit escrow', { code: 'PAYMENT_NOT_FOUND' });
  if (payment.status !== PAYMENT_STATUS.PAID && payment.status !== PAYMENT_STATUS.REFUNDED) {
    throw new ApiError(409, 'Only a paid deposit can be refunded', { code: 'PAYMENT_NOT_PAID' });
  }
  if (payment.status === PAYMENT_STATUS.REFUNDED) {
    throw new ApiError(409, 'Khoản cọc đã được hoàn đủ trước đó', { code: 'ALREADY_REFUNDED' });
  }

  const { finance, escrow: currentEscrow } = financeOf(payment);
  if (currentEscrow.status === ESCROW_STATUS.REFUNDED) {
    throw new ApiError(409, 'Khoản cọc đã được hoàn đủ trước đó', { code: 'ALREADY_REFUNDED' });
  }
  if (currentEscrow.status === ESCROW_STATUS.RELEASED || order.status === ORDER_STATUS.COMPLETED) {
    throw new ApiError(409, 'Không thể hoàn cọc cho đơn đã hoàn thành thi công', { code: 'ORDER_ALREADY_COMPLETED' });
  }

  // Strict complaint / admin approval verification:
  // Deposit can ONLY be refunded if a complaint was approved (REFUND_APPROVED) or verified admin decision exists
  const complaints = await Complaint.find({ orderId: order._id });
  const approvedComplaint = complaints.find(isComplaintApprovedForRefund);
  // Never rely solely on loose substring in adminNote: require verified structured decision
  const hasOrderDecision = Boolean(
    order.metadata?.decision === 'REFUND_APPROVED' && order.metadata?.refundApproved === true
  );

  if (!approvedComplaint && !hasOrderDecision) {
    const hasRejected = complaints.some(
      (c) => c.status === COMPLAINT_STATUS.REJECTED || c.decision === 'REJECTED' || c.decision === 'REFUND_REJECTED'
    );
    if (hasRejected) {
      throw new ApiError(409, 'Yêu cầu hủy đã bị từ chối, không thể hoàn cọc', { code: 'COMPLAINT_REJECTED' });
    }
    if (currentEscrow.status === ESCROW_STATUS.CANCELLED_SETTLED) {
      throw new ApiError(409, 'Đơn đã quyết toán không hoàn cọc. Bắt buộc phải có khiếu nại đã được giải quyết chấp thuận hoàn cọc hoặc quyết định điều chỉnh chính thức.', {
        code: 'FORFEITURE_ADJUSTMENT_REQUIRED',
      });
    }
    throw new ApiError(409, 'Khoản cọc chỉ có thể hoàn khi yêu cầu hủy đã được Admin chấp thuận (REFUND_APPROVED)', {
      code: 'REFUND_NOT_APPROVED',
    });
  }

  if (currentEscrow.status === ESCROW_STATUS.CANCELLED_SETTLED) {
    cancelCase = CANCEL_CASE.DISPUTE;
  }

  const trimmedReason = String(reason || '').trim();
  if (trimmedReason.length < 4) {
    throw new ApiError(400, 'Lý do xử lý hoàn cọc phải có ít nhất 4 ký tự', { code: 'REASON_REQUIRED' });
  }

  const refundAmount = amount == null ? finance.depositAmount : roundVnd(amount);
  if (refundAmount <= 0) {
    throw new ApiError(400, 'Số tiền hoàn phải lớn hơn 0');
  }
  if (refundAmount > finance.depositAmount) {
    throw new ApiError(400, 'Số tiền hoàn không được vượt quá số tiền cọc');
  }

  return runInTransaction(async (tx) => {
    // 1. PostgreSQL row locks for concurrency protection
    if (order.pgId) {
      const { db } = require('../repositories/pgContext');
      await (tx && tx.$queryRawUnsafe ? tx : db()).$queryRawUnsafe(
        `SELECT id FROM service_orders WHERE id = $1::bigint FOR UPDATE`,
        String(order.pgId)
      );
    }
    await escrowStore.lockByPayment(payment, tx);

    const live = await Payment.findById(payment._id);
    if (!live || live.status === PAYMENT_STATUS.REFUNDED) {
      throw new ApiError(409, 'Khoản cọc đã được hoàn đủ trước đó', { code: 'ALREADY_REFUNDED' });
    }
    let { escrow } = financeOf(live);
    if (escrow.status === ESCROW_STATUS.REFUNDED) {
      throw new ApiError(409, 'Khoản cọc đã được hoàn đủ trước đó', { code: 'ALREADY_REFUNDED' });
    }
    if (escrow.status === ESCROW_STATUS.RELEASED) {
      throw new ApiError(409, 'Khoản cọc đã được giải ngân, không thể hoàn', { code: 'ALREADY_RELEASED' });
    }

    if (escrow.status !== ESCROW_STATUS.REFUND_PENDING) {
      const pending = markRefundPending(escrow, refundAmount);
      if (!pending.ok) throw new ApiError(409, 'Refund refused', { code: pending.code });
      pending.escrow.cancelCase = cancelCase;
      pending.escrow.cancelReason = reason || 'Policy refund';
      await applyChange(live, escrow.status, pending.escrow, {
        ledger: {
          type: LEDGER_TYPE.REFUND_PENDING,
          amount: refundAmount,
          key: `refund-pending:${live.pgId || live._id}`,
          note: reason || 'Mock refund authorized',
        },
      });
      escrow = pending.escrow;
    }

    const next = refundEscrow(escrow, { fullDeposit: false, amount: refundAmount });
    if (!next.ok) throw new ApiError(409, 'Refund refused', { code: next.code });
    next.escrow.cancelCase = cancelCase;
    next.escrow.cancelReason = reason || 'Policy refund';
    next.escrow.forfeited = false;
    next.escrow.mockRefund = true;
    next.escrow.refundedBy = actorId;
    const refundedAt = new Date();

    live.metadata = { ...(live.metadata || {}), mockRefund: true, refundReason: reason || 'Mock deposit refund' };

    await applyChange(live, escrow.status, next.escrow, {
      ledger: {
        type: LEDGER_TYPE.REFUND,
        amount: refundAmount,
        key: `refund:${live.pgId || live._id}`,
        note: reason || 'Mock deposit refund',
      },
      paymentPatch: { status: PAYMENT_STATUS.REFUNDED, refundedAt },
    });

    await escrowStore.insertRefund(live, next.escrow, {
      amount: refundAmount,
      reason: reason || 'Mock deposit refund',
      cancelCase,
      key: `refund-row:${live.pgId || live._id}`,
    }, tx);

    const commissionService = require('./commissionService');
    await commissionService.reverseForPayment(live._id, tx);

    if (order.status !== ORDER_STATUS.CANCELLED) {
      order.status = ORDER_STATUS.CANCELLED;
      order.cancelReason = reason || 'Admin approved simulated refund';
      order.cancelledAt = refundedAt;
      if (actorId) {
        try {
          const { prisma } = require('../config/prisma');
          const cancelledByUser = await prisma.users.findFirst({
            where: {
              OR: [
                { legacy_mongo_id: String(actorId) },
                ...(Number.isInteger(Number(actorId)) && Number(actorId) > 0 ? [{ id: BigInt(actorId) }] : []),
              ],
            },
            select: { id: true },
          });
          if (cancelledByUser) {
            order.cancelledBy = actorId;
          }
        } catch {}
      }
      await order.save(tx);
      const { RepairRequest } = require('../repositories/conversationAccess');
      if (order.requestId) {
        await RepairRequest.findByIdAndUpdate(order.requestId, { status: 'CANCELLED' }, tx).catch(() => {});
      }
    }

    const openComplaints = await Complaint.find({
      orderId: order._id,
      status: { $in: [COMPLAINT_STATUS.OPEN, COMPLAINT_STATUS.PROCESSING] },
    });
    for (const c of openComplaints) {
      if (isComplaintApprovedForRefund(c)) {
        c.status = COMPLAINT_STATUS.RESOLVED;
        const refundTag = `[REFUND_COMPLETED] Đã hoàn tiền cọc (mô phỏng): ${reason || 'Approved'}`;
        const existingNote = String(c.adminNote || '').trim();
        c.adminNote = existingNote ? `${existingNote} | ${refundTag}` : refundTag;
        c.decision = 'REFUND_APPROVED';
        c.outcome = 'REFUND_APPROVED';
        c.adminId = actorId;
        await c.save(tx);
      }
    }

    payment.status = PAYMENT_STATUS.REFUNDED;
    payment.refundedAt = refundedAt;
    payment.metadata = live.metadata;

    // Send notifications to Customer and Contractor
    await notify({
      userId: order.customerId,
      title: 'Đã hoàn cọc (mô phỏng)',
      message: `Khoản cọc ${refundAmount.toLocaleString('vi-VN')} VNĐ cho đơn ${order.orderCode || order.title} đã được Admin xác nhận hoàn (mô phỏng).`,
      type: NOTIFICATION_TYPE.PAYMENT_UPDATE,
      link: `/customer/orders/${order._id}`,
      meta: { orderId: String(order._id), refundAmount, status: PAYMENT_STATUS.REFUNDED },
    }).catch(() => {});

    await notify({
      userId: order.contractorId,
      title: 'Khoản cọc đã được hoàn cho khách hàng',
      message: `Đơn ${order.orderCode || order.title}: Admin đã duyệt hoàn cọc cho khách hàng. Khoản chia 5% không được ghi nhận.`,
      type: NOTIFICATION_TYPE.PAYMENT_UPDATE,
      link: `/contractor/orders/${order._id}`,
      meta: { orderId: String(order._id), status: PAYMENT_STATUS.REFUNDED },
    }).catch(() => {});

    await writeAudit({
      actorId,
      actorRole: 'ADMIN',
      action: AUDIT_ACTION.PAYMENT_REFUNDED,
      entityType: 'Payment',
      entityId: payment._id,
      meta: {
        action: 'ADMIN_MOCK_REFUND',
        orderId: String(order._id),
        orderCode: order.orderCode,
        refundAmount,
        reason,
        cancelCase,
        mockRefund: true,
        processedBy: actorId,
      },
    });

    return payment;
  });
  return payment;
}

async function holdAfterCustomerCancel(orderId, user, reason) {
  const payment = await Payment.findOne({ orderId, type: PAYMENT_TYPE.DEPOSIT });
  if (!payment) return null;
  if (payment.status !== PAYMENT_STATUS.PAID) {
    const { finance, escrow } = financeOf(payment);
    const closed = cancelWithoutFunding(escrow);
    await applyChange(payment, escrow.status, closed.escrow, {
      ledger: {
        type: LEDGER_TYPE.CANCEL,
        amount: 0,
        key: `cancel-unpaid:${payment.pgId || payment._id}`,
        note: reason || 'Cancelled before deposit',
      },
    });
    await escrowStore.insertCancellation(payment, CANCEL_CASE.UNPAID, reason || 'Cancelled before deposit');
    return closed.escrow;
  }
  const { escrow } = financeOf(payment);
  const frozen = holdCustomerCancel(escrow, reason);
  if (!frozen.ok) throw new ApiError(409, 'Escrow cannot be frozen for cancellation', { code: frozen.code });
  await applyChange(payment, escrow.status, frozen.escrow, {
    ledger: {
      type: LEDGER_TYPE.FREEZE,
      amount: 0,
      key: `cancel-customer:${payment.pgId || payment._id}`,
      note: reason || 'Customer cancelled after deposit; awaiting admin allocation',
    },
  });
  await escrowStore.insertCancellation(payment, CANCEL_CASE.CUSTOMER_AFTER_DEPOSIT, reason || 'Customer cancelled after deposit');
  return frozen.escrow;
}

async function forfeitDepositOnCustomerCancel(order, payment, user, reason, tx) {
  if (payment.status !== PAYMENT_STATUS.PAID) {
    const { escrow } = financeOf(payment);
    const closed = cancelWithoutFunding(escrow);
    await applyChange(payment, escrow.status, closed.escrow, {
      ledger: {
        type: LEDGER_TYPE.CANCEL,
        amount: 0,
        key: `cancel-unpaid:${payment.pgId || payment._id}`,
        note: reason || 'Cancelled before deposit',
      },
    });
    await escrowStore.insertCancellation(payment, CANCEL_CASE.UNPAID, reason || 'Cancelled before deposit', tx);
    return closed.escrow;
  }

  // 1. Check terms acceptance proof (BR-087-093 / Phase 2A requirement)
  // If no terms acceptance or version mismatch, freeze instead of auto-forfeit (TC10)
  const termsGate = assertDepositTermsAccepted(payment.metadata);
  if (!termsGate.ok) {
    return holdAfterCustomerCancel(order._id, user, reason || 'Customer cancelled (unverified terms; frozen for admin review)');
  }

  // 2. Compute exact financial split
  const total = roundVnd(
    Number(order.amount) ||
    Number(payment.metadata?.finance?.totalAmount) ||
    (Number(payment.amount) / DEPOSIT_RATE)
  );
  const depositAmount = roundVnd(total * DEPOSIT_RATE);
  const platformShare = roundVnd(total * PLATFORM_FEE_RATE);
  const contractorShare = depositAmount - platformShare;

  if (platformShare + contractorShare !== depositAmount) {
    throw new ApiError(500, 'Deposit share allocation mismatch');
  }

  await escrowStore.lockByPayment(payment, tx);
  const live = await Payment.findById(payment._id);
  const { escrow, finance } = financeOf(live);

  // Must be in HELD (or FROZEN without open complaint)
  if (escrow.status !== ESCROW_STATUS.HELD && escrow.status !== ESCROW_STATUS.FROZEN) {
    throw new ApiError(409, `Cannot forfeit escrow in status ${escrow.status}`, { code: 'ESCROW_NOT_HELD' });
  }

  const next = settleCustomerCancelForfeiture(escrow, {
    platformShare,
    contractorShare,
    reason,
  });
  if (!next.ok) {
    throw new ApiError(409, 'Escrow cannot be settled for forfeiture', { code: next.code });
  }

  // Persist escrow transition & ledger
  await applyChange(live, escrow.status, next.escrow, {
    ledger: {
      type: LEDGER_TYPE.CANCEL,
      amount: depositAmount,
      key: `cancel-forfeit:${live.pgId || live._id}`,
      note: reason || 'Customer voluntary cancellation: deposit forfeited (10% platform, 5% contractor)',
    },
  });

  await escrowStore.insertCancellation(
    live,
    CANCEL_CASE.CUSTOMER_AFTER_DEPOSIT,
    reason || 'Customer voluntary cancellation',
    tx
  );

  // 3. Record single commission row with status POSTED
  // (commissions.status constraint: POSTED or REVERSED only)
  const existingCommission = await Commission.findOne({ paymentId: live._id });
  if (!existingCommission) {
    await Commission.create({
      paymentId: live._id,
      orderId: order._id,
      contractorId: order.contractorId,
      rateSnapshot: (finance.platformFeeRate || PLATFORM_FEE_RATE) * 100,
      platformAmount: platformShare,
      contractorAmount: contractorShare,
      status: COMMISSION_STATUS.POSTED,
    }, tx);
  }

  // 4. Write audit log (COMMISSION_CREATED complies with Postgres chk_audit_logs_action constraint)
  await writeAudit({
    actorId: user.id,
    actorRole: 'CUSTOMER',
    action: AUDIT_ACTION.COMMISSION_CREATED,
    entityType: 'Order',
    entityId: order._id,
    meta: {
      action: 'ORDER_CANCELLED_FORFEITURE',
      reason,
      depositAmount,
      platformShare,
      contractorShare,
      forfeited: true,
      termsVersion: live.metadata?.termsAcceptance?.version,
    },
  });

  payment.metadata = live.metadata;
  return next.escrow;
}

async function adminRefund(orderId, user, reason, cancelCase = CANCEL_CASE.MUTUAL, amount = null) {
  requireAdmin(user);
  const payment = await refundDeposit(orderId, user.id, reason || 'Admin mock refund', cancelCase, amount);
  return {
    payment: payment.toPublic ? payment.toPublic() : payment,
    mock: true,
    refundedAmount: payment.metadata?.escrow?.refundedAmount || payment.amount,
  };
}

module.exports = {
  financeOf,
  hasOpenComplaint,
  isComplaintApprovedForRefund,
  ensureEscrowRow,
  markDepositHeld,
  freezeIfComplaint,
  unfreezeOnComplaintRejected,
  acknowledgeDirectRemaining,
  maybeMarkReleasePending,
  settle,
  refundDeposit,
  holdAfterCustomerCancel,
  forfeitDepositOnCustomerCancel,
  adminRefund,
};
