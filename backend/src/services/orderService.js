const { ORDER_STATUS, PAYMENT_STATUS } = require('../models/Order');
const { COMPLAINT_STATUS } = require('../models/Complaint');
const { Order, Payment, Complaint, Commission, runInTransaction } = require('../repositories/commerceAccess');
const { findUsersByRole } = require('../repositories/partnerAccess');
const { REQUEST_STATUS } = require('../models/RepairRequest');
const { RepairRequest, ChatRoom, Quotation } = require('../repositories/conversationAccess');
const { ApiError } = require('../utils/ApiError');
const { CANCELLABLE_ORDER_STATUSES, generateOrderCode } = require('../utils/order.rules');
const {
  snapshotContractorQuote,
  defaultEscrowRecord,
} = require('../utils/contractor-finance');
const { PAYMENT_TYPE } = require('../models/Payment');
const escrowService = require('./escrowService');
const { notify, NOTIFICATION_TYPE } = require('./notificationService');
const { writeAudit, AUDIT_ACTION } = require('./auditService');
const { emitToUser } = require('./socketService');
const { parsePagination, buildPaginationMeta } = require('../utils/pagination');
const { escrowActions } = require('../utils/admin-finance-ledger');

function isActor(userId, actorId) {
  return actorId != null && userId != null && String(userId) === String(actorId);
}

function emitOrder(event, order, extra = {}) {
  const { actorId, ...rest } = extra;
  const payload = {
    order: order.toPublic(),
    actorId: actorId != null ? String(actorId) : undefined,
    ...rest,
  };
  if (!isActor(order.customerId, actorId)) emitToUser(order.customerId, event, payload);
  if (!isActor(order.contractorId, actorId)) emitToUser(order.contractorId, event, payload);
}

function emitCreated(order, _room, actorId) {
  emitOrder('order_created', order, { actorId });
}

const completeLocks = new Map();
const depositLocks = new Map();
const cancelLocks = new Map();

async function withCancelLock(orderId, work) {
  const key = `cancel:${orderId}`;
  const pending = cancelLocks.get(key);
  if (pending) return pending;
  const next = Promise.resolve()
    .then(work)
    .finally(() => {
      cancelLocks.delete(key);
    });
  cancelLocks.set(key, next);
  return next;
}

async function withCompleteLock(orderId, work) {
  const key = String(orderId);
  const pending = completeLocks.get(key);
  if (pending) return pending;
  const next = Promise.resolve()
    .then(work)
    .finally(() => {
      completeLocks.delete(key);
    });
  completeLocks.set(key, next);
  return next;
}

async function withDepositLock(quotationId, work) {
  const key = `deposit:${quotationId}`;
  const pending = depositLocks.get(key);
  if (pending) return pending;
  const next = Promise.resolve()
    .then(work)
    .finally(() => {
      depositLocks.delete(key);
    });
  depositLocks.set(key, next);
  return next;
}

async function findDepositPayment(quotationId, orderId) {
  if (quotationId) {
    const byQuote = await Payment.findOne({ quotationId, type: PAYMENT_TYPE.DEPOSIT });
    if (byQuote) return byQuote;
  }
  if (orderId) {
    return Payment.findOne({ orderId, type: PAYMENT_TYPE.DEPOSIT });
  }
  return null;
}

async function createDepositIntent(quotation, actorId, outerTx) {
  return withDepositLock(quotation._id, async () => {
    const existingOrder = await Order.findOne({ quotationId: quotation._id });
    const existingPay = await findDepositPayment(quotation._id, existingOrder?._id);
    if (existingPay) {
      return {
        order: existingOrder ? existingOrder.toPublic() : null,
        payment: existingPay.toPublic(),
        notification: null,
        duplicated: true,
      };
    }
    if (existingOrder) {
      return {
        order: existingOrder.toPublic(),
        payment: null,
        notification: null,
        duplicated: true,
      };
    }

    const finance = snapshotContractorQuote(quotation.totalCost);
    const work = async (tx) => {
      const payment = await Payment.create({
        orderId: null,
        quotationId: quotation._id,
        customerId: quotation.customerId,
        contractorId: quotation.contractorId,
        amount: finance.depositAmount,
        type: PAYMENT_TYPE.DEPOSIT,
        status: PAYMENT_STATUS.UNPAID,
        provider: 'mock',
        metadata: {
          finance,
          escrow: defaultEscrowRecord(finance),
          mock: true,
          quotationId: String(quotation._id),
          requestId: String(quotation.requestId),
        },
      }, tx);
      return { payment };
    };

    let created;
    try {
      created = outerTx ? await work(outerTx) : await runInTransaction(work);
    } catch (err) {
      if (err.code === 11000 || err.code === 'P2002') {
        const dup = await findDepositPayment(quotation._id);
        if (dup) {
          const order = await Order.findOne({ quotationId: quotation._id });
          return {
            order: order ? order.toPublic() : null,
            payment: dup.toPublic(),
            notification: null,
            duplicated: true,
          };
        }
      }
      throw err;
    }

    return {
      order: null,
      payment: created.payment.toPublic(),
      notification: null,
      duplicated: false,
    };
  });
}

async function createFromQuotation(quotation, request, actorId, outerTx, options = {}) {
  const existing = await Order.findOne({ quotationId: quotation._id });
  if (existing) {
    const payment = options.attachPayment
      || await findDepositPayment(quotation._id, existing._id);
    if (payment && !payment.orderId) {
      payment.orderId = existing._id;
      payment.quotationId = quotation._id;
      await payment.save(outerTx);
    }
    return {
      order: existing.toPublic(),
      payment: payment ? payment.toPublic() : null,
      notification: null,
      duplicated: true,
    };
  }

  const room = await ChatRoom.findOne({ requestId: quotation.requestId });
  const afterDeposit = Boolean(options.afterDeposit);
  const work = async (tx) => {
    const order = await Order.create({
      orderCode: generateOrderCode(),
      quotationId: quotation._id,
      requestId: quotation.requestId,
      customerId: quotation.customerId,
      contractorId: quotation.contractorId,
      storeId: request?.storeId || null,
      title: request?.title || 'Construction order',
      description: request?.description || '',
      location: request?.location || { type: 'Point', coordinates: [105.746, 10.045] },
      amount: quotation.totalCost,
      status: afterDeposit ? ORDER_STATUS.DEPOSIT_PAID : ORDER_STATUS.QUOTATION_ACCEPTED,
      paymentStatus: afterDeposit ? PAYMENT_STATUS.PAID : PAYMENT_STATUS.UNPAID,
    }, tx);
    const finance = snapshotContractorQuote(quotation.totalCost);
    let payment = options.attachPayment;
    if (payment) {
      payment.orderId = order._id;
      payment.quotationId = quotation._id;
      await payment.save(tx);
    } else {
      payment = await Payment.create({
        orderId: order._id,
        quotationId: quotation._id,
        customerId: quotation.customerId,
        contractorId: quotation.contractorId,
        amount: finance.depositAmount,
        type: PAYMENT_TYPE.DEPOSIT,
        status: PAYMENT_STATUS.UNPAID,
        provider: 'mock',
        metadata: {
          finance,
          escrow: defaultEscrowRecord(finance),
          mock: true,
          quotationId: String(quotation._id),
          requestId: String(quotation.requestId),
        },
      }, tx);
    }
    const notification = await notify({
      userId: quotation.contractorId,
      title: 'New repair job',
      message: `${order.title} · ${order.orderCode}`,
      type: NOTIFICATION_TYPE.ORDER_CREATED,
      link: `/contractor/orders/${order._id}`,
      meta: {
        orderId: String(order._id),
        quotationId: String(quotation._id),
        dedupeKey: `order-created:${quotation._id}`,
      },
    });
    await writeAudit({
      actorId,
      actorRole: 'CUSTOMER',
      action: AUDIT_ACTION.ORDER_CREATED,
      entityType: 'Order',
      entityId: order._id,
      meta: { quotationId: String(quotation._id), amount: order.amount },
    });
    await escrowService.ensureEscrowRow(payment, tx);
    return { order, payment, notification };
  };

  let created;
  try {
    created = outerTx ? await work(outerTx) : await runInTransaction(work);
  } catch (err) {
    if (err.code === 11000 || err.code === 'P2002') {
      const dup = await Order.findOne({ quotationId: quotation._id });
      if (dup) {
        const payment = options.attachPayment || await findDepositPayment(quotation._id, dup._id);
        return {
          order: dup.toPublic(),
          payment: payment ? payment.toPublic() : null,
          notification: null,
          duplicated: true,
        };
      }
    }
    throw err;
  }

  if (!outerTx) emitCreated(created.order, room, actorId);
  return {
    order: created.order.toPublic(),
    payment: created.payment.toPublic(),
    notification: created.notification,
    duplicated: false,
    _emit: () => emitCreated(created.order, room, actorId),
  };
}

async function assertParty(order, user) {
  const uid = String(user.id);
  if (user.role === 'ADMIN') return order;
  if (String(order.customerId) === uid || String(order.contractorId) === uid) return order;
  throw new ApiError(403, 'You cannot view this order');
}

async function getOrder(id, user) {
  const order = await Order.findById(id);
  if (!order) throw new ApiError(404, 'Order not found');
  await assertParty(order, user);
  const payment = await Payment.findOne({ orderId: order._id, type: PAYMENT_TYPE.DEPOSIT })
    || await Payment.findOne({ orderId: order._id });
  const extra = payment && payment.type === PAYMENT_TYPE.DEPOSIT ? escrowService.financeOf(payment) : {};
  const commission = payment ? await Commission.findOne({ paymentId: payment._id }) : null;
  const isPaidOut = Boolean(
    (extra.escrow && extra.escrow.payoutStatus === 'PAID') ||
    (commission && commission.status === 'POSTED') ||
    (extra.escrow && Number(extra.escrow.payoutAmount || 0) > 0) ||
    (extra.escrow && Number(extra.escrow.releasedAmount || 0) > 0)
  );
  if (extra.escrow && isPaidOut) {
    extra.escrow.payoutStatus = 'PAID';
  }
  const complaints = await Complaint.find({ orderId: order._id }).sort({ createdAt: -1 });

  // Strictly filter only Contractor Decline / Issue requests (never Customer complaints)
  const isContractorDecline = (c) =>
    String(c.createdBy) === String(order.contractorId) &&
    (String(c.reason || '').startsWith('[Yêu cầu hủy') ||
     String(c.reason || '').startsWith('[Từ chối nhận việc]'));

  const isContractorIssue = (c) =>
    String(c.createdBy) === String(order.contractorId) &&
    String(c.reason || '').startsWith('[Báo sự cố');

  const contractorComplaints = complaints.filter((c) => isContractorDecline(c) || isContractorIssue(c));
  const pendingContractorRequest = contractorComplaints.find(
    (c) => c.status === COMPLAINT_STATUS.OPEN || c.status === COMPLAINT_STATUS.PROCESSING
  ) || null;
  const latestContractorRequest = contractorComplaints[0] || null;

  const pendingComplaint = complaints.find(
    (c) => c.status === COMPLAINT_STATUS.OPEN || c.status === COMPLAINT_STATUS.PROCESSING
  ) || null;

  const refundApproved = complaints.some(
    (c) => (c.decision || (c.adminNote || '').toUpperCase().includes('REFUND_APPROVED')) === 'REFUND_APPROVED' ||
           (c.adminNote || '').toUpperCase().includes('REFUND_APPROVED')
  );

  const connectionFee = payment && payment.type === PAYMENT_TYPE.DEPOSIT
    ? {
        rate: extra.finance?.platformFeeRate ?? 0.1,
        amount: extra.finance?.platformFee ?? 0,
        recordedAmount: commission?.status === 'POSTED' ? Math.round(Number(commission.platformAmount || 0)) : 0,
        status: commission?.status === 'POSTED'
          ? 'RECORDED'
          : (commission?.status === 'REVERSED' || payment.status === 'REFUNDED' || extra.escrow?.status === 'REFUNDED')
            ? 'REVERSED'
            : 'PENDING',
        recordedAt: commission?.status === 'POSTED'
          ? (commission.createdAt || (extra.escrow?.releasedAt ? new Date(extra.escrow.releasedAt) : null))
          : null,
        commissionId: commission ? String(commission._id) : null,
      }
    : null;

  const orderEscrowActions = payment && payment.type === PAYMENT_TYPE.DEPOSIT && extra.escrow
    ? escrowActions({
        escrow: extra.escrow,
        orderStatus: order.status,
        openComplaint: Boolean(pendingComplaint),
        depositPaid: payment.status === PAYMENT_STATUS.PAID,
      })
    : null;

  return {
    ...order.toPublic(),
    payment: payment ? payment.toPublic() : null,
    finance: extra.finance || null,
    escrow: extra.escrow || null,
    escrowActions: orderEscrowActions,
    connectionFee,
    payoutStatus: isPaidOut ? 'PAID' : (extra.escrow?.payoutStatus || 'NONE'),
    isPaidOut,
    assignments: [],
    pendingComplaint: pendingComplaint ? pendingComplaint.toPublic() : null,
    pendingContractorRequest: pendingContractorRequest ? pendingContractorRequest.toPublic() : null,
    latestContractorRequest: latestContractorRequest ? latestContractorRequest.toPublic() : null,
    latestComplaint: complaints[0] ? complaints[0].toPublic() : null,
    refundApproved,
  };
}

function mapOrderStatusQuery(status) {
  if (!status || status === 'ALL' || status === 'all') {
    return { $ne: ORDER_STATUS.QUOTATION_ACCEPTED };
  }
  const statusLower = String(status).toLowerCase();
  if (statusLower === 'processing' || statusLower === 'dang_xu_ly') {
    return { $in: [ORDER_STATUS.DEPOSIT_PAID, 'DEPOSIT_PENDING'] };
  }
  if (statusLower === 'in_progress' || statusLower === 'dang_thi_cong') {
    return { $in: [ORDER_STATUS.STARTED, ORDER_STATUS.IN_PROGRESS] };
  }
  if (statusLower === 'waiting' || statusLower === 'cho_nghiem_thu') {
    return ORDER_STATUS.COMPLETED;
  }
  if (statusLower === 'completed' || statusLower === 'hoan_thanh') {
    return ORDER_STATUS.CUSTOMER_ACCEPTED;
  }
  if (statusLower === 'cancelled' || statusLower === 'da_huy') {
    return ORDER_STATUS.CANCELLED;
  }
  return status;
}

function mapTimeRangeFilter(timeRange) {
  if (!timeRange || timeRange === 'all') return null;
  const now = new Date();
  if (timeRange === '7d') {
    return { $gte: new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000) };
  }
  if (timeRange === '30d') {
    return { $gte: new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000) };
  }
  if (timeRange === '90d') {
    return { $gte: new Date(now.getTime() - 90 * 24 * 60 * 60 * 1000) };
  }
  if (timeRange === 'year') {
    return { $gte: new Date(now.getFullYear(), 0, 1) };
  }
  return null;
}

async function listForCustomer(customerId, query = {}) {
  const { page, limit, skip } = parsePagination(query);
  const filter = {
    customerId,
    status: mapOrderStatusQuery(query.status),
  };
  if (query.search && String(query.search).trim()) {
    filter.search = String(query.search).trim();
  }
  const timeFilter = mapTimeRangeFilter(query.timeRange);
  if (timeFilter) {
    filter.createdAt = timeFilter;
  }
  const sortDirection = query.sort === 'oldest' || query.sort === 'asc' ? 1 : -1;

  const [total, rows] = await Promise.all([
    Order.countDocuments(filter),
    Order.find(filter).sort({ createdAt: sortDirection }).skip(skip).limit(limit),
  ]);
  const items = rows
    .filter((row) => row.status !== ORDER_STATUS.QUOTATION_ACCEPTED)
    .map((row) => row.toPublic());
  const pagination = buildPaginationMeta(total, page, limit);
  return { items, pagination };
}

async function listForContractor(contractorId, query = {}) {
  const { page, limit, skip } = parsePagination(query);
  const filter = {
    contractorId,
    status: mapOrderStatusQuery(query.status),
  };
  if (query.search && String(query.search).trim()) {
    filter.search = String(query.search).trim();
  }
  const timeFilter = mapTimeRangeFilter(query.timeRange);
  if (timeFilter) {
    filter.createdAt = timeFilter;
  }
  const sortDirection = query.sort === 'oldest' || query.sort === 'asc' ? 1 : -1;

  const [total, rows] = await Promise.all([
    Order.countDocuments(filter),
    Order.find(filter).sort({ createdAt: sortDirection }).skip(skip).limit(limit),
  ]);
  const items = rows
    .filter((row) => row.status !== ORDER_STATUS.QUOTATION_ACCEPTED)
    .map((row) => row.toPublic());
  const pagination = buildPaginationMeta(total, page, limit);
  return { items, pagination };
}

async function completeOrder(id, customerId) {
  return withCompleteLock(id, () => acceptCompletedJob(id, customerId));
}

async function acceptCompletedJob(id, customerId) {
  const order = await Order.findById(id);
  if (!order) throw new ApiError(404, 'Order not found');
  if (String(order.customerId) !== String(customerId)) {
    throw new ApiError(403, 'Only the customer can complete this order');
  }
  if (order.status === ORDER_STATUS.CUSTOMER_ACCEPTED) {
    await escrowService.acknowledgeDirectRemaining(order._id, customerId);
    await escrowService.maybeMarkReleasePending(order._id);
    return { order: order.toPublic(), notification: null, duplicated: true };
  }
  if (order.status !== ORDER_STATUS.COMPLETED) {
    throw new ApiError(409, 'Order is not waiting for customer acceptance');
  }

  order.status = ORDER_STATUS.CUSTOMER_ACCEPTED;
  order.completedAt = new Date();
  await runInTransaction(async (tx) => {
    await order.save(tx);
    await RepairRequest.findByIdAndUpdate(order.requestId, { status: REQUEST_STATUS.COMPLETED }, tx);
  });
  await escrowService.acknowledgeDirectRemaining(order._id, customerId);
  await escrowService.maybeMarkReleasePending(order._id);

  const notification = await notify({
    userId: order.contractorId,
    title: 'Customer accepted the job',
    message: order.title,
    type: NOTIFICATION_TYPE.ORDER_COMPLETED,
    link: `/contractor/orders`,
    meta: { orderId: String(order._id), dedupeKey: `order-completed:${order._id}` },
  });

  await writeAudit({
    actorId: customerId,
    actorRole: 'CUSTOMER',
    action: AUDIT_ACTION.ORDER_COMPLETED,
    entityType: 'Order',
    entityId: order._id,
  });

  emitOrder('order_completed', order, { actorId: customerId });
  return { order: order.toPublic(), notification };
}

async function cancelOrder(id, user, reason = '') {
  return withCancelLock(id, async () => {
    const order = await Order.findById(id);
    if (!order) throw new ApiError(404, 'Order not found');
    const uid = String(user.id);

    // Contractor cannot unilaterally cancel repair order after accepting responsibility (BR-074-080)
    if (String(order.contractorId) === uid && user.role !== 'ADMIN') {
      throw new ApiError(403, 'Contractors cannot cancel repair orders once accepted. Please contact Admin or open a complaint.');
    }

    const isCustomer = String(order.customerId) === uid;
    const isAdmin = user.role === 'ADMIN';
    if (!isCustomer && !isAdmin) {
      throw new ApiError(403, 'You cannot cancel this order');
    }

    if (!CANCELLABLE_ORDER_STATUSES.includes(order.status) || order.status === ORDER_STATUS.CANCELLED) {
      throw new ApiError(409, 'Order can no longer be cancelled once started or completed');
    }

    if (await escrowService.hasOpenComplaint(order._id)) {
      throw new ApiError(409, 'Order cannot be cancelled while a complaint is open');
    }

    const trimmedReason = (reason || '').trim();
    if (isCustomer && trimmedReason.length < 4) {
      throw new ApiError(400, 'Cancellation reason is required (at least 4 characters)');
    }

    await runInTransaction(async (tx) => {
      if (order.pgId) {
        const { db } = require('../repositories/pgContext');
        await (tx && tx.$queryRawUnsafe ? tx : db()).$queryRawUnsafe(
          `SELECT id FROM service_orders WHERE id = $1::bigint FOR UPDATE`,
          String(order.pgId)
        );
      }
      const liveOrder = await Order.findById(order._id);
      if (!liveOrder) throw new ApiError(404, 'Order not found');
      if (liveOrder.status === ORDER_STATUS.CANCELLED) {
        throw new ApiError(409, 'Order is already cancelled');
      }
      if (!CANCELLABLE_ORDER_STATUSES.includes(liveOrder.status)) {
        throw new ApiError(409, 'Order can no longer be cancelled');
      }

      const deposit = await Payment.findOne({ orderId: liveOrder._id, type: PAYMENT_TYPE.DEPOSIT });
      if (deposit && deposit.status === PAYMENT_STATUS.PAID) {
        if (isCustomer) {
          await escrowService.forfeitDepositOnCustomerCancel(liveOrder, deposit, user, trimmedReason, tx);
        } else if (isAdmin) {
          await escrowService.holdAfterCustomerCancel(liveOrder._id, user, trimmedReason || 'Admin cancelled');
        }
      } else if (deposit) {
        await escrowService.holdAfterCustomerCancel(liveOrder._id, user, trimmedReason || 'Cancelled before deposit');
      }

      liveOrder.status = ORDER_STATUS.CANCELLED;
      liveOrder.cancelReason = trimmedReason || 'Cancelled';
      liveOrder.cancelledBy = user.id;
      liveOrder.cancelledAt = new Date();
      await liveOrder.save(tx);
      await RepairRequest.findByIdAndUpdate(liveOrder.requestId, { status: REQUEST_STATUS.CANCELLED }, tx);
    });

    const other = String(order.customerId) === uid ? order.contractorId : order.customerId;
    const otherIsCustomer = String(other) === String(order.customerId);
    await notify({
      userId: other,
      title: 'Order cancelled',
      message: `${order.title} · ${order.orderCode || ''}`,
      type: NOTIFICATION_TYPE.STATUS_UPDATE,
      link: otherIsCustomer ? `/customer/orders/${order._id}` : `/contractor/orders/${order._id}`,
      meta: { orderId: String(order._id), status: ORDER_STATUS.CANCELLED },
    });

    const fresh = await Order.findById(id);
    return (fresh || order).toPublic();
  });
}

async function requestContractorDecline(orderId, user, { reason, description }) {
  const order = await Order.findById(orderId);
  if (!order) throw new ApiError(404, 'Order not found');
  if (String(order.contractorId) !== String(user.id)) {
    throw new ApiError(403, 'Chỉ nhà thầu phụ trách đơn mới có thể gửi yêu cầu từ chối nhận việc');
  }
  if (
    order.status === ORDER_STATUS.COMPLETED ||
    order.status === ORDER_STATUS.CUSTOMER_ACCEPTED ||
    order.status === ORDER_STATUS.CANCELLED
  ) {
    throw new ApiError(409, 'Không thể gửi yêu cầu từ chối cho đơn đã kết thúc hoặc đã hủy');
  }
  if (order.status !== ORDER_STATUS.DEPOSIT_PAID && order.status !== ORDER_STATUS.QUOTATION_ACCEPTED) {
    throw new ApiError(409, 'Đơn thi công đã được nhận hoặc đã bắt đầu tiến độ. Vui lòng sử dụng chức năng Báo sự cố');
  }

  const existing = await Complaint.find({
    orderId: order._id,
    createdBy: user.id,
    status: { $in: [COMPLAINT_STATUS.OPEN, COMPLAINT_STATUS.PROCESSING] },
  });
  if (existing.length > 0) {
    throw new ApiError(409, 'Đang có yêu cầu hủy đơn / hỗ trợ cho đơn này đang chờ Admin xử lý', {
      code: 'COMPLAINT_ALREADY_PENDING',
    });
  }

  const complaintReason = `[Yêu cầu hủy công việc] ${reason}`.slice(0, 80);
  const complaintDescription = description ? `${description}` : reason;

  const complaint = await Complaint.create({
    orderId: order._id,
    createdBy: user.id,
    againstUser: order.customerId,
    reason: complaintReason,
    description: complaintDescription,
    attachments: [],
    status: COMPLAINT_STATUS.OPEN,
  });

  await escrowService.freezeIfComplaint(order._id);

  const admins = await findUsersByRole('ADMIN');
  await Promise.all(
    (admins || []).map((admin) =>
      notify({
        userId: admin._id,
        title: 'Đội thợ yêu cầu hủy công việc',
        message: `Đơn ${order.orderCode || order.title}: Đội thợ yêu cầu hủy công việc. Lý do: ${reason}`,
        type: NOTIFICATION_TYPE.NEW_COMPLAINT,
        link: `/complaints/${complaint._id}`,
        meta: { complaintId: String(complaint._id), orderId: String(order._id) },
      }).catch(() => {})
    )
  );

  await notify({
    userId: order.customerId,
    title: 'Đơn thi công đang được Admin xem xét',
    message: `Đơn ${order.orderCode || order.title}: Đội thợ đã gửi yêu cầu hủy công việc. Admin đang xem xét xử lý tiền cọc của bạn.`,
    type: NOTIFICATION_TYPE.NEW_COMPLAINT,
    link: `/customer/orders/${order._id}`,
    meta: { complaintId: String(complaint._id), orderId: String(order._id) },
  }).catch(() => {});

  await writeAudit({
    actorId: user.id,
    actorRole: user.role,
    action: AUDIT_ACTION.COMPLAINT_CREATED,
    entityType: 'Complaint',
    entityId: complaint._id,
    meta: {
      actionType: 'CONTRACTOR_CANCEL_REQUEST',
      orderId: String(order._id),
      orderCode: order.orderCode,
      reason,
    },
  });

  return complaint.toPublic();
}

async function requestContractorIssue(orderId, user, { reason, description, attachments = [] }) {
  const order = await Order.findById(orderId);
  if (!order) throw new ApiError(404, 'Order not found');
  if (String(order.contractorId) !== String(user.id)) {
    throw new ApiError(403, 'Chỉ nhà thầu phụ trách đơn mới có thể gửi yêu cầu hỗ trợ');
  }
  if (
    order.status === ORDER_STATUS.COMPLETED ||
    order.status === ORDER_STATUS.CUSTOMER_ACCEPTED ||
    order.status === ORDER_STATUS.CANCELLED
  ) {
    throw new ApiError(409, 'Không thể gửi yêu cầu hỗ trợ cho đơn đã kết thúc hoặc đã hủy');
  }
  if (order.status !== ORDER_STATUS.STARTED && order.status !== ORDER_STATUS.IN_PROGRESS) {
    throw new ApiError(409, 'Chức năng báo sự cố chỉ áp dụng khi đơn đang thực hiện thi công');
  }

  const existing = await Complaint.find({
    orderId: order._id,
    createdBy: user.id,
    status: { $in: [COMPLAINT_STATUS.OPEN, COMPLAINT_STATUS.PROCESSING] },
  });
  if (existing.length > 0) {
    throw new ApiError(409, 'Đang có yêu cầu hỗ trợ cho đơn này đang chờ Admin xử lý', {
      code: 'COMPLAINT_ALREADY_PENDING',
    });
  }

  const complaintReason = `[Báo sự cố thi công] ${reason}`.slice(0, 80);

  const complaint = await Complaint.create({
    orderId: order._id,
    createdBy: user.id,
    againstUser: order.customerId,
    reason: complaintReason,
    description,
    attachments: attachments || [],
    status: COMPLAINT_STATUS.OPEN,
  });

  await escrowService.freezeIfComplaint(order._id);

  const admins = await findUsersByRole('ADMIN');
  await Promise.all(
    (admins || []).map((admin) =>
      notify({
        userId: admin._id,
        title: 'Nhà thầu báo sự cố thi công',
        message: `Đơn ${order.orderCode || order.title}: Nhà thầu yêu cầu Admin hỗ trợ sự cố: ${reason}`,
        type: NOTIFICATION_TYPE.NEW_COMPLAINT,
        link: `/complaints/${complaint._id}`,
        meta: { complaintId: String(complaint._id), orderId: String(order._id) },
      }).catch(() => {})
    )
  );

  await notify({
    userId: order.customerId,
    title: 'Đơn thi công đang được Admin xem xét',
    message: `Đơn ${order.orderCode || order.title}: Nhà thầu đã báo cáo sự cố thi công. Admin đang tiến hành xem xét và hỗ trợ.`,
    type: NOTIFICATION_TYPE.NEW_COMPLAINT,
    link: `/customer/orders/${order._id}`,
    meta: { complaintId: String(complaint._id), orderId: String(order._id) },
  }).catch(() => {});

  await writeAudit({
    actorId: user.id,
    actorRole: user.role,
    action: AUDIT_ACTION.COMPLAINT_CREATED,
    entityType: 'Complaint',
    entityId: complaint._id,
    meta: {
      actionType: 'CONTRACTOR_ISSUE_REQUEST',
      orderId: String(order._id),
      orderCode: order.orderCode,
      reason,
    },
  });

  return complaint.toPublic();
}

async function getBundleByQuotation(quotationId) {
  const quotation = await Quotation.findById(quotationId);
  const order = await Order.findOne({ quotationId });
  const payment = await findDepositPayment(quotationId, order?._id)
    || (order ? await Payment.findOne({ orderId: order._id }) : null);
  return {
    quotation: quotation ? quotation.toPublic() : null,
    order: order ? order.toPublic() : null,
    payment: payment ? payment.toPublic() : null,
  };
}

module.exports = {
  createFromQuotation,
  createDepositIntent,
  findDepositPayment,
  getOrder,
  listForCustomer,
  listForContractor,
  completeOrder,
  cancelOrder,
  requestContractorDecline,
  requestContractorIssue,
  getBundleByQuotation,
  assertParty,
  emitOrder,
};
