const { PAYMENT_TYPE } = require('../models/Payment');
const { COMMISSION_STATUS } = require('../models/Commission');
const { Order, Payment, Commission, Complaint } = require('../repositories/commerceAccess');
const { findUsersByIds } = require('../repositories/partnerAccess');
const { prisma } = require('../config/prisma');
const escrowService = require('./escrowService');
const { emptyLedger, addDepositRow, escrowActions } = require('../utils/admin-finance-ledger');
const { roundVnd } = require('../utils/contractor-finance');
const { parsePagination, buildPaginationMeta } = require('../utils/pagination');

function classifyConnectionFee({ payment, finance, escrow, comm }) {
  const isRefunded = escrow?.status === 'REFUNDED' || payment?.status === 'REFUNDED';
  if (comm?.status === COMMISSION_STATUS.REVERSED || isRefunded) {
    return {
      connectionFeeStatus: 'REVERSED',
      recordedPlatformFee: 0,
      connectionFeeRecordedAt: comm?.updatedAt || payment?.refundedAt || null,
    };
  }
  if (comm?.status === COMMISSION_STATUS.POSTED) {
    return {
      connectionFeeStatus: 'RECORDED',
      recordedPlatformFee: roundVnd(comm.platformAmount),
      connectionFeeRecordedAt: comm.createdAt || (escrow?.releasedAt ? new Date(escrow.releasedAt) : null),
    };
  }
  return {
    connectionFeeStatus: 'PENDING',
    recordedPlatformFee: 0,
    connectionFeeRecordedAt: null,
  };
}

async function buildLedger() {
  const ledger = emptyLedger();
  const [deposits, orders, commissions] = await Promise.all([
    Payment.find({ type: PAYMENT_TYPE.DEPOSIT }),
    Order.find({}),
    Commission.find({}),
  ]);
  const orderById = new Map(orders.map((order) => [String(order._id || order.id), order]));
  const commByPaymentId = new Map(commissions.map((c) => [String(c.paymentId), c]));
  const quotedOrders = new Set();
  for (const payment of deposits) {
    const orderId = String(payment.orderId);
    const order = orderById.get(orderId);
    const includeQuote = Boolean(order) && order.status !== 'CANCELLED' && !quotedOrders.has(orderId);
    if (includeQuote) quotedOrders.add(orderId);
    const { finance, escrow } = escrowService.financeOf(payment);
    addDepositRow(ledger, { finance, escrow, paymentStatus: payment.status, includeQuote });

    const comm = commByPaymentId.get(String(payment._id || payment.id));
    const feeMeta = classifyConnectionFee({ payment, finance, escrow, comm });
    if (feeMeta.connectionFeeStatus === 'RECORDED') {
      ledger.connectionFeesRecordedCount += 1;
    } else if (feeMeta.connectionFeeStatus === 'REVERSED') {
      ledger.connectionFeesReversedCount += 1;
    } else if (payment.status === 'PAID' && escrow.status !== 'CANCELLED_SETTLED') {
      ledger.pendingConnectionFees += roundVnd(finance.platformFee);
      ledger.connectionFeesPendingCount += 1;
    }
  }

  ledger.simulatedRefundTotal = ledger.refundedAmount;

  const posted = commissions.filter((c) => c.status === COMMISSION_STATUS.POSTED);
  for (const row of posted) {
    const order = orderById.get(String(row.orderId));
    const isCancelled = order?.status === 'CANCELLED';
    if (isCancelled) {
      ledger.platformFeeCancelled += roundVnd(row.platformAmount);
      ledger.contractorHoldCancelled += roundVnd(row.contractorAmount);
    } else {
      ledger.platformFeeCompleted += roundVnd(row.platformAmount);
      ledger.contractorHoldCompleted += roundVnd(row.contractorAmount);
    }
  }

  ledger.platformFeeTotal = ledger.platformFeeCompleted + ledger.platformFeeCancelled;
  ledger.platformFeePosted = ledger.platformFeeTotal;
  ledger.contractorHoldTotal = ledger.contractorHoldCompleted + ledger.contractorHoldCancelled;
  ledger.materialGmv = 0;
  ledger.mock = true;
  return ledger;
}

async function listEscrows(query = {}) {
  const { page, limit, skip } = parsePagination(query);
  const filter = { type: PAYMENT_TYPE.DEPOSIT };
  const tabStatus = String(query.status || 'ALL').toUpperCase();
  const feeStatusFilter = String(query.feeStatus || 'ALL').toUpperCase();
  const deposits = await Payment.find(filter).sort({ createdAt: -1 });
  const userIds = [...new Set(deposits.flatMap((p) => [p.customerId, p.contractorId]).filter(Boolean))];
  const orderIds = deposits.map((p) => p.orderId).filter(Boolean);
  const [orders, users, complaints, commissions, contractorProfiles] = await Promise.all([
    Order.find({}),
    findUsersByIds(userIds),
    Complaint.find({ orderId: { $in: orderIds } }),
    Commission.find({}),
    prisma.contractor_profiles.findMany({
      where: {
        users_contractor_profiles_user_idTousers: {
          legacy_mongo_id: { in: userIds },
        },
      },
      select: {
        business_name: true,
        users_contractor_profiles_user_idTousers: { select: { legacy_mongo_id: true } },
      },
    }),
  ]);
  const orderMap = new Map(orders.map((o) => [String(o._id || o.id), o]));
  const userMap = new Map(users.map((u) => [String(u._id), u]));
  const profileMap = new Map(
    contractorProfiles.map((p) => [
      String(p.users_contractor_profiles_user_idTousers?.legacy_mongo_id),
      p.business_name,
    ])
  );
  const complaintMap = new Map();
  for (const c of complaints) {
    const oid = String(c.orderId);
    if (!complaintMap.has(oid)) complaintMap.set(oid, []);
    complaintMap.get(oid).push(c);
  }
  const commissionMap = new Map(commissions.map((c) => [String(c.paymentId), c]));

  const rows = [];
  for (const payment of deposits) {
    const order = orderMap.get(String(payment.orderId)) || null;
    const { finance, escrow } = escrowService.financeOf(payment);
    const orderComplaints = complaintMap.get(String(payment.orderId)) || [];
    const openComplaint = orderComplaints.some((c) => c.status === 'OPEN' || c.status === 'PROCESSING');
    const hasApprovedComplaint = orderComplaints.some(escrowService.isComplaintApprovedForRefund) ||
      (order?.adminNote || '').toUpperCase().includes('REFUND_APPROVED') ||
      Boolean(order?.metadata?.decision === 'REFUND_APPROVED');
    const approvedComp = orderComplaints.find(escrowService.isComplaintApprovedForRefund);
    const comp = approvedComp || orderComplaints[0] || null;
    const comm = commissionMap.get(String(payment._id));

    const customerUser = userMap.get(String(payment.customerId));
    const contractorUser = userMap.get(String(payment.contractorId));

    const actions = escrowActions({
      escrow,
      orderStatus: order ? order.status : null,
      openComplaint,
      depositPaid: payment.status === 'PAID',
    });
    actions.canRefund = actions.canRefund && Boolean(hasApprovedComplaint);
    actions.hasApprovedComplaint = Boolean(hasApprovedComplaint);

    const isRefunded = escrow.status === 'REFUNDED' || payment.status === 'REFUNDED';
    const refundableAmount = (!isRefunded && payment.status === 'PAID' && escrow.status !== 'RELEASED' && order?.status !== 'COMPLETED')
      ? Math.max(0, finance.depositAmount - (escrow.refundedAmount || 0))
      : 0;

    const mockRefundStatus = isRefunded
      ? 'REFUNDED'
      : escrow.status === 'CANCELLED_SETTLED'
        ? 'FORFEITED'
        : escrow.status === 'FROZEN'
          ? 'FROZEN'
          : escrow.status === 'HELD'
            ? 'HELD'
            : escrow.status;

    let cancelledBy = null;
    if (order?.cancelledBy) {
      if (String(order.cancelledBy) === String(payment.customerId)) {
        cancelledBy = 'CUSTOMER';
      } else if (String(order.cancelledBy) === String(payment.contractorId)) {
        cancelledBy = 'CONTRACTOR';
      } else {
        cancelledBy = 'ADMIN';
      }
    }

    const isCancelled = order?.status === 'CANCELLED' || escrow.status === 'CANCELLED_SETTLED';
    const isCompleted = order?.status === 'COMPLETED' || order?.status === 'CUSTOMER_ACCEPTED' || escrow.status === 'RELEASED';
    const revenueSource = isCancelled ? 'CANCELLED' : isCompleted ? 'COMPLETED' : 'PENDING';
    const commissionStatus = comm ? comm.status : (isRefunded ? 'REVERSED' : 'UNSETTLED');
    const settledAt = comm?.createdAt || (escrow.releasedAt ? new Date(escrow.releasedAt) : null);
    const feeMeta = classifyConnectionFee({ payment, finance, escrow, comm });

    const customerDisplayName = customerUser ? (customerUser.name || customerUser.fullName || '') : '';
    const contractorDisplayName = profileMap.get(String(payment.contractorId)) || (contractorUser ? (contractorUser.name || contractorUser.fullName || '') : '');

    rows.push({
      orderId: String(payment.orderId),
      orderCode: order ? order.orderCode : null,
      customerId: String(payment.customerId),
      customerName: customerDisplayName || null,
      customerEmail: customerUser ? customerUser.email : null,
      contractorId: String(payment.contractorId),
      contractorName: contractorDisplayName || null,
      contractorEmail: contractorUser ? contractorUser.email : null,
      workStatus: order ? order.status : null,
      accepted: order ? order.status === 'CUSTOMER_ACCEPTED' : false,
      paymentId: String(payment._id),
      paymentStatus: payment.status,
      paymentType: payment.type,
      quoteTotal: finance.totalAmount,
      depositAmount: finance.depositAmount,
      platformFee: finance.platformFee,
      connectionFeeAmount: finance.platformFee,
      recordedPlatformFee: feeMeta.recordedPlatformFee,
      connectionFeeStatus: feeMeta.connectionFeeStatus,
      connectionFeeRecordedAt: feeMeta.connectionFeeRecordedAt,
      contractorHold: finance.contractorHold,
      remainingAmount: finance.remainingAmount,
      remainingSettled: Boolean(escrow.remainingSettled),
      escrowStatus: escrow.status,
      mockRefundStatus,
      refundableAmount,
      revenueSource,
      commissionStatus,
      commissionId: comm ? String(comm._id) : null,
      settledAt,
      payoutStatus: escrow.payoutStatus,
      refundedAmount: escrow.refundedAmount || 0,
      releasedAmount: escrow.releasedAmount || 0,
      cancelledBy,
      cancelledAt: order?.cancelledAt || null,
      cancelCase: escrow.cancelCase,
      cancelReason: order?.cancelReason || escrow.cancelReason || null,
      openComplaint,
      complaint: comp
        ? {
            id: String(comp._id),
            reason: comp.reason,
            status: comp.status,
            adminNote: comp.adminNote || null,
            decision: comp.decision || comp.outcome || null,
            isApproved: escrowService.isComplaintApprovedForRefund(comp),
          }
        : null,
      mock: true,
      actions,
    });
  }

  const filtered = rows.filter((row) => {
    if (tabStatus === 'COMPLETED' && row.revenueSource !== 'COMPLETED') return false;
    if (tabStatus === 'CANCELLED' && row.revenueSource !== 'CANCELLED') return false;
    if (tabStatus === 'REFUNDED' && row.escrowStatus !== 'REFUNDED' && row.paymentStatus !== 'REFUNDED') return false;
    if (tabStatus === 'HELD_FROZEN' && row.escrowStatus !== 'HELD' && row.escrowStatus !== 'FROZEN') return false;
    if (tabStatus === 'CONNECTION_FEES') {
      if (row.paymentStatus !== 'PAID' && row.paymentStatus !== 'REFUNDED' && row.connectionFeeStatus === 'PENDING') {
        return false;
      }
      if (feeStatusFilter !== 'ALL' && row.connectionFeeStatus !== feeStatusFilter) {
        return false;
      }
    } else if (tabStatus !== 'ALL' && !['COMPLETED', 'CANCELLED', 'REFUNDED', 'HELD_FROZEN'].includes(tabStatus)) {
      if (row.paymentStatus !== tabStatus) return false;
    }
    return true;
  });

  const total = filtered.length;
  const pagedRows = (query && (query.page || query.limit)) ? filtered.slice(skip, skip + limit) : filtered;
  const pagination = buildPaginationMeta(total, page, limit);
  if (!query || (!query.page && !query.limit)) {
    pagedRows.pagination = pagination;
    return pagedRows;
  }
  return { items: pagedRows, pagination };
}

module.exports = { buildLedger, listEscrows };
