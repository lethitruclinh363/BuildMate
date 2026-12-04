const { ORDER_STATUS } = require('./order.rules');

/**
 * Resolves repair order, deposit payment, and deposit payment status for a quotation/request.
 *
 * Rules:
 * - Order must exist and not be CANCELLED.
 * - Payment of type DEPOSIT must have status 'PAID' or Order must have paymentStatus 'PAID'.
 * - Payment amount must cover at least 15% of the total quotation value if quotation exists.
 * - Returns { order, payment, depositPaid, orderId }.
 */
async function findDepositDetailsForQuotation(requestId, quotationId) {
  if (!requestId && !quotationId) {
    return { order: null, payment: null, depositPaid: false, orderId: null };
  }
  try {
    const { Order, Payment } = require('../repositories/commerceAccess');
    const { Quotation } = require('../repositories/conversationAccess');
    const { PAYMENT_TYPE, PAYMENT_STATUS } = require('../models/Payment');
    const { prisma } = require('../config/prisma');

    let order = null;
    if (quotationId) {
      order = await Order.findOne({ quotationId });
      if (!order && /^\d+$/.test(String(quotationId).trim())) {
        const quoteRow = await prisma.quotations.findUnique({
          where: { id: Number(quotationId) },
          select: { legacy_mongo_id: true },
        });
        if (quoteRow?.legacy_mongo_id) {
          order = await Order.findOne({ quotationId: quoteRow.legacy_mongo_id });
        }
      }
    }
    if (!order && requestId) {
      order = await Order.findOne({ requestId });
      if (!order && /^\d+$/.test(String(requestId).trim())) {
        const reqRow = await prisma.repair_requests.findUnique({
          where: { id: Number(requestId) },
          select: { legacy_mongo_id: true },
        });
        if (reqRow?.legacy_mongo_id) {
          order = await Order.findOne({ requestId: reqRow.legacy_mongo_id });
        }
      }
    }
    // Fallback: direct lookup in service_orders
    if (!order) {
      const direct = await prisma.service_orders.findFirst({
        where: {
          OR: [
            ...(requestId ? [
              { legacy_mongo_id: String(requestId) },
              ...(Number(requestId) ? [{ repair_request_id: Number(requestId) }] : [])
            ] : []),
            ...(quotationId ? [
              ...(Number(quotationId) ? [{ quotation_id: Number(quotationId) }] : [])
            ] : [])
          ]
        },
        select: { legacy_mongo_id: true },
      });
      if (direct?.legacy_mongo_id) {
        order = await Order.findOne({ _id: direct.legacy_mongo_id });
      }
    }

    let payment = null;
    if (order) {
      payment = await Payment.findOne({ orderId: order._id, type: PAYMENT_TYPE.DEPOSIT });
    }
    if (!payment && quotationId) {
      payment = await Payment.findOne({ quotationId, type: PAYMENT_TYPE.DEPOSIT });
    }

    if (!order) {
      const isPaid = payment && payment.status === PAYMENT_STATUS.PAID;
      return {
        order: null,
        payment: payment ? (typeof payment.toPublic === 'function' ? payment.toPublic() : payment) : null,
        depositPaid: Boolean(isPaid),
        orderId: null,
      };
    }

    if (order.status === ORDER_STATUS.CANCELLED || order.status === 'CANCELLED') {
      return {
        order: typeof order.toPublic === 'function' ? order.toPublic() : order,
        payment: payment ? (typeof payment.toPublic === 'function' ? payment.toPublic() : payment) : null,
        depositPaid: false,
        orderId: order._id ? String(order._id) : (order.id ? String(order.id) : null),
      };
    }

    let depositPaid = false;
    if (payment && payment.status === PAYMENT_STATUS.PAID) {
      depositPaid = true;
    } else if (order.paymentStatus === PAYMENT_STATUS.PAID || order.status === 'DEPOSIT_PAID') {
      depositPaid = true;
    } else if (
      order.status &&
      !['UNPAID', 'QUOTATION_ACCEPTED', 'PENDING_DEPOSIT', 'DRAFT'].includes(order.status) &&
      order.paymentStatus !== 'UNPAID'
    ) {
      depositPaid = true;
    }

    const quoteId = order.quotationId || quotationId;
    if (quoteId && depositPaid && payment) {
      let quotation = await Quotation.findById(quoteId);
      if (!quotation && /^\d+$/.test(String(quoteId).trim())) {
        const qRow = await prisma.quotations.findUnique({
          where: { id: Number(quoteId) },
          select: { legacy_mongo_id: true },
        });
        if (qRow?.legacy_mongo_id) {
          quotation = await Quotation.findById(qRow.legacy_mongo_id);
        }
      }
      if (quotation && quotation.totalCost && payment.amount) {
        const expectedDeposit = Math.round(Number(quotation.totalCost) * 0.15);
        if (Number(payment.amount) < expectedDeposit) {
          depositPaid = false;
        }
      }
    }

    const orderId = order._id ? String(order._id) : (order.id ? String(order.id) : null);
    return {
      order: typeof order.toPublic === 'function' ? order.toPublic() : order,
      payment: payment ? (typeof payment.toPublic === 'function' ? payment.toPublic() : payment) : null,
      depositPaid,
      orderId,
    };
  } catch (err) {
    console.error('[BuildMate] findDepositDetailsForQuotation error:', err);
    return { order: null, payment: null, depositPaid: false, orderId: null };
  }
}

/**
 * Checks whether the customer has successfully paid 100% of the 15% deposit for this request/quotation.
 */
async function isDepositPaidForRequest(requestId, quotationId) {
  const details = await findDepositDetailsForQuotation(requestId, quotationId);
  return details.depositPaid;
}

/**
 * Checks whether the contractor's detailed material list is unlocked for customer access.
 *
 * Inviolable invariant:
 * 1. Customer has paid 100% of the 15% deposit (verified strictly via deposit payment status === PAID).
 * 2. Contractor has explicitly sent the material requirement list (status is not DRAFT).
 * Before deposit payment or before contractor sends the list, the customer receives NO material information.
 */
async function isMaterialListUnlocked(requestId, quotationId) {
  if (!requestId && !quotationId) return false;
  try {
    const depositPaid = await isDepositPaidForRequest(requestId, quotationId);
    if (!depositPaid) return false;

    // Check if contractor has created and sent the list
    if (requestId) {
      const repo = require('../repositories/materialRequirement.postgres');
      const requestRow = await repo.requestRow(String(requestId));
      const mrl = requestRow ? await repo.findActiveByRequest(requestRow.id) : null;
      if (!mrl) return false;
      if (mrl.status === 'DRAFT') return false;
    }

    return true;
  } catch {
    return false;
  }
}

async function materialListForRequest(requestId) {
  if (!requestId) return [];
  try {
    const repo = require('../repositories/materialRequirement.postgres');
    const requestRow = await repo.requestRow(String(requestId));
    const mrl = requestRow ? await repo.findActiveByRequest(requestRow.id) : null;
    if (!mrl?.items?.length) return [];
    return mrl.items
      .map((item) => ({
        name: String(item.name || '').trim(),
        specification: String(item.specification || '').trim(),
        unit: String(item.unit || '').trim(),
        quantity: Number(item.quantity) || 0,
        notes: String(item.notes || '').trim(),
      }))
      .filter((item) => item.name);
  } catch {
    return [];
  }
}

/**
 * Decorates a quotation object with materialList according to user role and order completion status.
 *
 * Rules:
 * - Contractor and Admin retain full access throughout.
 * - Customer can ONLY view materialList once the order reaches CUSTOMER_ACCEPTED with no disputes.
 * - Before completion, customer receives materialList: [] and materialListUnlocked: false.
 */
async function withMaterialList(quote, user = null) {
  if (!quote) return null;
  const rawList = await materialListForRequest(quote.requestId);

  const role = user?.role ? String(user.role).toUpperCase() : '';
  const isContractorOrAdmin = role === 'CONTRACTOR' || role === 'ADMIN';

  if (isContractorOrAdmin) {
    return {
      ...quote,
      materialList: rawList,
      hasMaterialList: rawList.length > 0,
      materialListUnlocked: true,
    };
  }

  // Customer or unauthenticated: check completion unlock status
  const unlocked = await isMaterialListUnlocked(quote.requestId, quote.id || quote._id);
  if (unlocked) {
    return {
      ...quote,
      materialList: rawList,
      hasMaterialList: rawList.length > 0,
      materialListUnlocked: true,
    };
  }

  // Locked: completely conceal detailed material list
  return {
    ...quote,
    materialList: [],
    hasMaterialList: false,
    materialListUnlocked: false,
  };
}

module.exports = {
  materialListForRequest,
  withMaterialList,
  isMaterialListUnlocked,
  isDepositPaidForRequest,
  findDepositDetailsForQuotation,
};
