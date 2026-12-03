const { ORDER_STATUS } = require('../models/Order');
const { COMPLAINT_STATUS } = require('../models/Complaint');
const { Order, Complaint } = require('../repositories/commerceAccess');
const { loadUser, findUsersByRole } = require('../repositories/partnerAccess');
const { ApiError } = require('../utils/ApiError');
const { notify, NOTIFICATION_TYPE } = require('./notificationService');
const { writeAudit, AUDIT_ACTION } = require('./auditService');
const { parsePagination, buildPaginationMeta } = require('../utils/pagination');

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
const complaintLocks = new Map();

const COMPLAINT_TRANSITIONS = Object.freeze({
  [COMPLAINT_STATUS.OPEN]: [COMPLAINT_STATUS.PROCESSING],
  [COMPLAINT_STATUS.PROCESSING]: [COMPLAINT_STATUS.RESOLVED, COMPLAINT_STATUS.REJECTED],
  [COMPLAINT_STATUS.RESOLVED]: [],
  [COMPLAINT_STATUS.REJECTED]: [],
});

function withComplaintLock(id, work) {
  const key = String(id);
  const previous = complaintLocks.get(key) || Promise.resolve();
  const next = previous.catch(() => undefined).then(work);
  const tracked = next.finally(() => {
    if (complaintLocks.get(key) === tracked) complaintLocks.delete(key);
  });
  complaintLocks.set(key, tracked);
  return tracked;
}

async function assertOrderParty(order, user) {
  const uid = String(user.id);
  if (uid === String(order.customerId) || uid === String(order.contractorId)) return;
  throw new ApiError(403, 'You are not a party on this order');
}

function otherPartyId(order, userId) {
  const uid = String(userId);
  return uid === String(order.customerId) ? String(order.contractorId) : String(order.customerId);
}

function partyComplaintLink(role, orderId) {
  if (role === 'CONTRACTOR') return `/contractor/orders/${orderId}`;
  return '/customer/complaints';
}

function assertComplaintWindow(order) {
  if (order.status === ORDER_STATUS.CUSTOMER_ACCEPTED) {
    const completedAt = order.completedAt ? new Date(order.completedAt).getTime() : 0;
    if (completedAt && Date.now() - completedAt > WEEK_MS) {
      throw new ApiError(409, 'Complaint window has closed');
    }
  }
}

async function notifyComplaintOpened(complaint, order) {
  const against = await loadUser(complaint.againstUser);
  await notify({
    userId: complaint.againstUser,
    title: 'New complaint',
    message: complaint.reason,
    type: NOTIFICATION_TYPE.NEW_COMPLAINT,
    link: partyComplaintLink(against?.role, order._id),
    meta: { complaintId: String(complaint._id), orderId: String(order._id) },
  });
  const admins = await findUsersByRole('ADMIN');
  await Promise.all(
    (admins || []).map((admin) =>
      notify({
        userId: admin._id,
        title: 'New complaint',
        message: complaint.reason,
        type: NOTIFICATION_TYPE.NEW_COMPLAINT,
        link: `/complaints/${complaint._id}`,
        meta: { complaintId: String(complaint._id), orderId: String(order._id) },
      })
    )
  );
}

async function notifyComplaintUpdated(complaint) {
  const [created, against] = await Promise.all([
    loadUser(complaint.createdBy),
    loadUser(complaint.againstUser),
  ]);
  const recipients = [
    { userId: complaint.createdBy, role: created?.role },
    { userId: complaint.againstUser, role: against?.role },
  ];
  const seen = new Set();
  await Promise.all(
    recipients
      .filter((row) => {
        const key = String(row.userId);
        if (!key || seen.has(key)) return false;
        seen.add(key);
        return true;
      })
      .map((row) =>
        notify({
          userId: row.userId,
          title: 'Complaint updated',
          message: complaint.status,
          type: NOTIFICATION_TYPE.COMPLAINT_UPDATED,
          link: partyComplaintLink(row.role, complaint.orderId),
          meta: { complaintId: String(complaint._id), status: complaint.status, orderId: String(complaint.orderId) },
        })
      )
  );
}

async function createComplaint(user, payload) {
  const order = await Order.findById(payload.orderId);
  if (!order) throw new ApiError(404, 'Order not found');
  await assertOrderParty(order, user);
  assertComplaintWindow(order);

  if (order.status === ORDER_STATUS.CANCELLED) {
    const { Payment } = require('../repositories/commerceAccess');
    const payment = await Payment.findOne({ orderId: order._id, type: 'DEPOSIT' });
    if (payment && payment.status === 'REFUNDED') {
      throw new ApiError(409, 'Đơn hàng đã được hoàn cọc và hủy bỏ');
    }
  }

  if (String(payload.againstUser) === String(user.id)) {
    throw new ApiError(400, 'You cannot open a complaint against yourself');
  }
  if (String(payload.againstUser) !== otherPartyId(order, user.id)) {
    throw new ApiError(403, 'You can only open a complaint against the other party');
  }

  const existingPending = await Complaint.find({
    orderId: order._id,
    createdBy: user.id,
    status: { $in: [COMPLAINT_STATUS.OPEN, COMPLAINT_STATUS.PROCESSING] },
  });
  if (existingPending.length > 0) {
    throw new ApiError(409, 'Đang có yêu cầu khiếu nại / hỗ trợ cho đơn này đang chờ Admin xử lý', {
      code: 'COMPLAINT_ALREADY_PENDING',
    });
  }

  const complaint = await Complaint.create({
    orderId: order._id,
    createdBy: user.id,
    againstUser: payload.againstUser,
    reason: payload.reason,
    description: payload.description,
    attachments: payload.attachments || [],
    status: COMPLAINT_STATUS.OPEN,
  });

  await notifyComplaintOpened(complaint, order);

  await writeAudit({
    actorId: user.id,
    actorRole: user.role,
    action: AUDIT_ACTION.COMPLAINT_CREATED,
    entityType: 'Complaint',
    entityId: complaint._id,
    meta: { orderId: String(order._id), reason: payload.reason },
  });

  const escrowService = require('./escrowService');
  await escrowService.freezeIfComplaint(order._id);

  return complaint.toPublic();
}

async function listMine(userId, query = {}) {
  const { page, limit, skip } = parsePagination(query);
  const uid = String(userId);
  const filter = {
    $or: [{ createdBy: uid }, { againstUser: uid }],
  };

  const allRows = await Complaint.find(filter);

  // Calculate counts across ALL records belonging to this user
  const counts = {
    open: 0,
    processing: 0,
    resolved: 0,
    rejected: 0,
    total: allRows.length,
  };

  for (const row of allRows) {
    const s = String(row.status || '').toUpperCase();
    if (s === COMPLAINT_STATUS.OPEN) counts.open++;
    else if (s === COMPLAINT_STATUS.PROCESSING) counts.processing++;
    else if (s === COMPLAINT_STATUS.RESOLVED) counts.resolved++;
    else if (s === COMPLAINT_STATUS.REJECTED) counts.rejected++;
  }

  // Enrich items with Order, Payment & Escrow details
  const enriched = await Promise.all(
    allRows.map(async (row) => {
      const pub = row.toPublic();
      if (!pub.code) {
        pub.code = row.pgId
          ? `KN-${String(row.pgId).padStart(6, '0')}`
          : `KN-${String(pub.id || '').slice(-6).toUpperCase()}`;
      }

      // If order details are missing in in-memory row, load order
      if (pub.orderId && (!pub.orderCode || !pub.orderTitle || !pub.orderStatus)) {
        try {
          const order = await Order.findById(pub.orderId);
          if (order) {
            if (!pub.orderCode) pub.orderCode = order.orderCode || '';
            if (!pub.orderTitle) pub.orderTitle = order.title || '';
            if (!pub.orderStatus) pub.orderStatus = order.status || '';
            if (!pub.contractorId) pub.contractorId = String(order.contractorId || '');
            if (!pub.customerId) pub.customerId = String(order.customerId || '');
          }
        } catch {}
      }

      // Load contractor name if missing
      if (!pub.contractorName && pub.contractorId) {
        try {
          const cUser = await loadUser(pub.contractorId);
          if (cUser) pub.contractorName = cUser.fullName || cUser.name || '';
        } catch {}
      }

      // Check deposit & refund info
      if (pub.orderId) {
        try {
          const { Payment } = require('../repositories/commerceAccess');
          const depositPayment = await Payment.findOne({ orderId: pub.orderId, type: 'DEPOSIT' });
          if (depositPayment) {
            pub.depositAmount = depositPayment.amount;
            pub.depositStatus = depositPayment.status;
            pub.refundedAmount =
              depositPayment.metadata?.escrow?.refundedAmount ||
              (depositPayment.status === 'REFUNDED' ? depositPayment.amount : 0);
            pub.refundStatus =
              depositPayment.status === 'REFUNDED'
                ? 'REFUNDED'
                : pub.decision === 'REFUND_APPROVED'
                  ? 'REFUND_APPROVED'
                  : null;
            pub.refundDate = depositPayment.status === 'REFUNDED' ? depositPayment.updatedAt : null;
          }
        } catch {}
      }

      pub.isMyRequest = String(pub.createdBy) === uid;
      pub.senderType = pub.isMyRequest ? 'CUSTOMER' : 'CONTRACTOR';

      // Categorize complaint type
      const reasonLower = (pub.reason || '').toLowerCase();
      if (reasonLower.includes('hủy') || reasonLower.includes('cancel')) {
        pub.complaintType = 'CONTRACTOR_CANCEL';
      } else if (reasonLower.includes('sự cố') || reasonLower.includes('issue')) {
        pub.complaintType = 'CONTRACTOR_ISSUE';
      } else if (reasonLower.includes('hoàn cọc') || pub.reason === 'PAYMENT' || reasonLower.includes('thanh toán')) {
        pub.complaintType = 'PAYMENT';
      } else if (pub.reason === 'QUALITY' || reasonLower.includes('chất lượng')) {
        pub.complaintType = 'QUALITY';
      } else if (pub.reason === 'DELAY' || reasonLower.includes('tiến độ')) {
        pub.complaintType = 'DELAY';
      } else if (pub.reason === 'CONDUCT' || reasonLower.includes('thái độ')) {
        pub.complaintType = 'CONDUCT';
      } else if (pub.reason === 'SAFETY' || reasonLower.includes('an toàn')) {
        pub.complaintType = 'SAFETY';
      } else {
        pub.complaintType = pub.reason || 'OTHER';
      }

      return pub;
    })
  );

  // Apply filters:
  let filtered = enriched;

  // 1. Status filter
  const statusFilter = String(query.status || '').trim().toUpperCase();
  if (statusFilter && statusFilter !== 'ALL') {
    filtered = filtered.filter((item) => String(item.status).toUpperCase() === statusFilter);
  }

  // 2. Complaint type filter
  const typeFilter = String(query.type || query.reason || '').trim().toUpperCase();
  if (typeFilter && typeFilter !== 'ALL') {
    filtered = filtered.filter((item) => {
      const ct = String(item.complaintType || '').toUpperCase();
      const r = String(item.reason || '').toUpperCase();
      return ct === typeFilter || r === typeFilter;
    });
  }

  // 3. Search filter
  const search = String(query.search || query.q || '').trim().toLowerCase();
  if (search) {
    filtered = filtered.filter((item) => {
      return (
        String(item.code || '').toLowerCase().includes(search) ||
        String(item.orderCode || '').toLowerCase().includes(search) ||
        String(item.orderTitle || '').toLowerCase().includes(search) ||
        String(item.reason || '').toLowerCase().includes(search) ||
        String(item.description || '').toLowerCase().includes(search) ||
        String(item.contractorName || '').toLowerCase().includes(search)
      );
    });
  }

  // 4. Sort: newest (default) or oldest
  const sort = String(query.sort || 'newest').toLowerCase();
  filtered.sort((a, b) => {
    const timeA = new Date(a.createdAt || 0).getTime();
    const timeB = new Date(b.createdAt || 0).getTime();
    return sort === 'oldest' ? timeA - timeB : timeB - timeA;
  });

  const total = filtered.length;
  const pagedItems = filtered.slice(skip, skip + limit);
  const pagination = buildPaginationMeta(total, page, limit);

  return { items: pagedItems, pagination, meta: { counts } };
}

async function listAdmin(status, query = {}) {
  const { page, limit, skip } = parsePagination(query);
  const filter = {};
  if (status) filter.status = status;
  const [total, rows] = await Promise.all([
    Complaint.countDocuments(filter),
    Complaint.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit),
  ]);
  const items = rows.map((row) => row.toPublic());
  const pagination = buildPaginationMeta(total, page, limit);
  return { items, pagination };
}

async function adminUpdate(id, adminId, { status, adminNote, decision, outcome }) {
  return withComplaintLock(id, async () => {
    const complaint = await Complaint.findById(id);
    if (!complaint) throw new ApiError(404, 'Complaint not found');
    if (!Object.values(COMPLAINT_STATUS).includes(status)) {
      throw new ApiError(422, 'Invalid complaint status');
    }
    const dec = String(decision || outcome || '').trim().toUpperCase();
    let nextNote = String(adminNote || '').trim() || complaint.adminNote;
    if (dec === 'REFUND_APPROVED' && !nextNote.toUpperCase().includes('REFUND_APPROVED')) {
      nextNote = `[REFUND_APPROVED] ${nextNote}`.trim();
    }
    if (
      status === complaint.status &&
      String(nextNote || '') === String(complaint.adminNote || '') &&
      (!dec || dec === complaint.decision)
    ) {
      return complaint.toPublic();
    }
    if (status !== complaint.status) {
      const allowed = COMPLAINT_TRANSITIONS[complaint.status] || [];
      if (!allowed.includes(status)) {
        throw new ApiError(409, 'Invalid complaint status transition');
      }
    }
    if ((status === COMPLAINT_STATUS.RESOLVED || status === COMPLAINT_STATUS.REJECTED) && !String(nextNote || '').trim()) {
      throw new ApiError(422, 'adminNote is required to close a complaint');
    }

    const statusChanged = status !== complaint.status;
    complaint.status = status;
    complaint.adminNote = nextNote;
    complaint.adminId = adminId;
    if (dec) {
      complaint.decision = dec;
      complaint.outcome = dec;
    }
    await complaint.save();

    if (statusChanged) {
      await notifyComplaintUpdated(complaint);
    }

    if (dec === 'REFUND_APPROVED') {
      await writeAudit({
        actorId: adminId,
        actorRole: 'ADMIN',
        action: AUDIT_ACTION.ADMIN_APPROVE,
        entityType: 'Complaint',
        entityId: complaint._id,
        meta: { adminNote: complaint.adminNote, decision: dec },
      });
    }

    if (status === COMPLAINT_STATUS.REJECTED && statusChanged) {
      const escrowService = require('./escrowService');
      await escrowService.unfreezeOnComplaintRejected(complaint.orderId, adminId, nextNote);
      await writeAudit({
        actorId: adminId,
        actorRole: 'ADMIN',
        action: AUDIT_ACTION.ADMIN_REJECT,
        entityType: 'Complaint',
        entityId: complaint._id,
        meta: { adminNote: complaint.adminNote, decision: dec || 'REJECTED' },
      });
    }

    if (status === COMPLAINT_STATUS.RESOLVED && statusChanged) {
      await writeAudit({
        actorId: adminId,
        actorRole: 'ADMIN',
        action: AUDIT_ACTION.COMPLAINT_RESOLVED,
        entityType: 'Complaint',
        entityId: complaint._id,
        meta: { adminNote: complaint.adminNote, decision: dec || null },
      });
    }

    return complaint.toPublic();
  });
}

async function getComplaintById(id, user) {
  const complaint = await Complaint.findById(id);
  if (!complaint) throw new ApiError(404, 'Complaint not found');

  const uid = String(user.id);
  const isParty = uid === String(complaint.createdBy) || uid === String(complaint.againstUser);
  const isAdmin = user.role === 'ADMIN';
  if (!isParty && !isAdmin) {
    throw new ApiError(403, 'You are not authorized to view this complaint');
  }

  const pub = complaint.toPublic();
  if (!pub.code) {
    pub.code = complaint.pgId
      ? `KN-${String(complaint.pgId).padStart(6, '0')}`
      : `KN-${String(pub.id || '').slice(-6).toUpperCase()}`;
  }

  if (pub.orderId && (!pub.orderCode || !pub.orderTitle || !pub.orderStatus)) {
    try {
      const order = await Order.findById(pub.orderId);
      if (order) {
        if (!pub.orderCode) pub.orderCode = order.orderCode || '';
        if (!pub.orderTitle) pub.orderTitle = order.title || '';
        if (!pub.orderStatus) pub.orderStatus = order.status || '';
        if (!pub.contractorId) pub.contractorId = String(order.contractorId || '');
        if (!pub.customerId) pub.customerId = String(order.customerId || '');
      }
    } catch {}
  }

  if (!pub.contractorName && pub.contractorId) {
    try {
      const cUser = await loadUser(pub.contractorId);
      if (cUser) pub.contractorName = cUser.fullName || cUser.name || '';
    } catch {}
  }

  if (pub.orderId) {
    try {
      const { Payment } = require('../repositories/commerceAccess');
      const depositPayment = await Payment.findOne({ orderId: pub.orderId, type: 'DEPOSIT' });
      if (depositPayment) {
        pub.depositAmount = depositPayment.amount;
        pub.depositStatus = depositPayment.status;
        pub.refundedAmount =
          depositPayment.metadata?.escrow?.refundedAmount ||
          (depositPayment.status === 'REFUNDED' ? depositPayment.amount : 0);
        pub.refundStatus =
          depositPayment.status === 'REFUNDED'
            ? 'REFUNDED'
            : pub.decision === 'REFUND_APPROVED'
              ? 'REFUND_APPROVED'
              : null;
        pub.refundDate = depositPayment.status === 'REFUNDED' ? depositPayment.updatedAt : null;
      }
    } catch {}
  }

  pub.isMyRequest = String(pub.createdBy) === uid;
  pub.senderType = pub.isMyRequest ? 'CUSTOMER' : 'CONTRACTOR';

  const reasonLower = (pub.reason || '').toLowerCase();
  if (reasonLower.includes('hủy') || reasonLower.includes('cancel')) {
    pub.complaintType = 'CONTRACTOR_CANCEL';
  } else if (reasonLower.includes('sự cố') || reasonLower.includes('issue')) {
    pub.complaintType = 'CONTRACTOR_ISSUE';
  } else if (reasonLower.includes('hoàn cọc') || pub.reason === 'PAYMENT' || reasonLower.includes('thanh toán')) {
    pub.complaintType = 'PAYMENT';
  } else if (pub.reason === 'QUALITY' || reasonLower.includes('chất lượng')) {
    pub.complaintType = 'QUALITY';
  } else if (pub.reason === 'DELAY' || reasonLower.includes('tiến độ')) {
    pub.complaintType = 'DELAY';
  } else if (pub.reason === 'CONDUCT' || reasonLower.includes('thái độ')) {
    pub.complaintType = 'CONDUCT';
  } else if (pub.reason === 'SAFETY' || reasonLower.includes('an toàn')) {
    pub.complaintType = 'SAFETY';
  } else {
    pub.complaintType = pub.reason || 'OTHER';
  }

  return pub;
}

module.exports = {
  createComplaint,
  listMine,
  listAdmin,
  adminUpdate,
  getComplaintById,
  COMPLAINT_TRANSITIONS,
  otherPartyId,
};
