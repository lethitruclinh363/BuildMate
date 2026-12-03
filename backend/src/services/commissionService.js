const { COMMISSION_STATUS } = require('../models/Commission');
const { PAYMENT_TYPE } = require('../models/Payment');
const { CommissionRule, Commission } = require('../repositories/commerceAccess');
const { ApiError } = require('../utils/ApiError');
const { notify, NOTIFICATION_TYPE } = require('./notificationService');
const { writeAudit, AUDIT_ACTION } = require('./auditService');
const { PLATFORM_FEE_RATE } = require('../utils/contractor-finance');
const { parsePagination, buildPaginationMeta } = require('../utils/pagination');

const PLATFORM_FEE_PERCENTAGE = PLATFORM_FEE_RATE * 100;

function roundVnd(value) {
  return Math.round(Number(value) || 0);
}

async function getActiveRule() {
  let rule = await CommissionRule.findOne({ active: true }).sort({ createdAt: -1 });
  if (!rule || Number(rule.percentage) !== PLATFORM_FEE_PERCENTAGE) {
    if (rule) await CommissionRule.updateMany({ active: true }, { active: false });
    rule = await CommissionRule.create({
      name: 'Default platform fee',
      percentage: PLATFORM_FEE_PERCENTAGE,
      active: true,
    });
  }
  return rule;
}

async function setActivePercentage(percentage, name = 'Platform fee') {
  const rate = Number(percentage);
  if (rate !== PLATFORM_FEE_PERCENTAGE) {
    throw new ApiError(422, `BuildMate contractor platform fee is fixed at ${PLATFORM_FEE_PERCENTAGE}%`);
  }
  await CommissionRule.updateMany({ active: true }, { active: false });
  const rule = await CommissionRule.create({
    name,
    percentage: rate,
    active: true,
  });
  return rule.toPublic();
}

async function createForPaidPayment(payment, actorId = null, tx) {
  if (payment.type === PAYMENT_TYPE.DEPOSIT) return null;
  const existing = await Commission.findOne({ paymentId: payment._id });
  if (existing) return existing;

  const rule = await getActiveRule();
  const finance = payment.metadata && payment.metadata.finance;
  const platformAmount = finance
    ? roundVnd(finance.platformFee)
    : roundVnd((payment.amount * rule.percentage) / 100);
  const contractorAmount = finance
    ? roundVnd(finance.contractorHold || finance.contractorTotalEarning)
    : payment.amount - platformAmount;
  const rateSnapshot = finance && Number.isFinite(Number(finance.platformFeeRate))
    ? Number(finance.platformFeeRate) * 100
    : rule.percentage;

  let doc;
  try {
    doc = await Commission.create({
      paymentId: payment._id,
      orderId: payment.orderId,
      contractorId: payment.contractorId,
      rateSnapshot,
      platformAmount,
      contractorAmount,
      status: COMMISSION_STATUS.POSTED,
    }, tx);
  } catch (err) {
    if (err.code === 11000) {
      return Commission.findOne({ paymentId: payment._id });
    }
    throw err;
  }

  await notify({
    userId: payment.contractorId,
    title: 'Commission posted',
    message: `Earning ${contractorAmount.toLocaleString('vi-VN')}đ after platform fee`,
    type: NOTIFICATION_TYPE.COMMISSION_CREATED,
    link: '/contractor/earnings',
    meta: { paymentId: String(payment._id), orderId: String(payment.orderId), commissionId: String(doc._id) },
  });

  await writeAudit({
    actorId,
    actorRole: 'SYSTEM',
    action: AUDIT_ACTION.COMMISSION_CREATED,
    entityType: 'Commission',
    entityId: doc._id,
    meta: { paymentId: String(payment._id), rateSnapshot: rule.percentage, platformAmount, contractorAmount },
  });

  return doc;
}

async function reverseForPayment(paymentId, tx) {
  const row = await Commission.findOne({ paymentId });
  if (!row) return null;
  if (row.status === COMMISSION_STATUS.REVERSED) return row;
  row.status = COMMISSION_STATUS.REVERSED;
  await row.save(tx);
  return row;
}

async function earningsForContractor(contractorId, query = {}) {
  const { Order, Payment } = require('../repositories/commerceAccess');
  const escrowService = require('./escrowService');

  const [allRows, completedJobsCount] = await Promise.all([
    Commission.find({ contractorId }).sort({ createdAt: -1 }),
    Order.countDocuments({ contractorId, status: 'CUSTOMER_ACCEPTED' }),
  ]);

  const orderPromises = allRows.map((r) => (r.orderId ? Order.findById(r.orderId) : null));
  const paymentPromises = allRows.map((r) => (r.paymentId ? Payment.findById(r.paymentId) : null));
  const [orders, payments] = await Promise.all([
    Promise.all(orderPromises),
    Promise.all(paymentPromises),
  ]);

  const orderMap = new Map();
  for (const o of orders) {
    if (o) orderMap.set(String(o._id || o.id), o);
  }
  const paymentMap = new Map();
  for (const p of payments) {
    if (p) paymentMap.set(String(p._id || p.id), p);
  }

  let totalCommission = 0;
  let netEarning = 0;
  let earningCompleted = 0;
  let earningCompensation = 0;
  let reversedEarning = 0;
  let unpaidEarning = 0;
  let paidOutEarning = 0;
  let expectedNetEarning = 0;
  const monthlyMap = new Map();

  const allEnriched = [];

  for (const row of allRows) {
    const order = orderMap.get(String(row.orderId));
    const payment = paymentMap.get(String(row.paymentId));
    const { finance, escrow } = payment ? escrowService.financeOf(payment) : { finance: {}, escrow: {} };

    const isCancelled = order?.status === 'CANCELLED' || escrow?.status === 'CANCELLED_SETTLED' || escrow?.cancelCase === 'CUSTOMER_AFTER_DEPOSIT';
    const source = isCancelled ? 'CANCELLED' : 'COMPLETED';
    const isReversed = row.status === COMMISSION_STATUS.REVERSED;
    const quoteTotal = finance?.totalAmount || order?.amount || 0;
    const expectedContractorAmount = !isReversed && Number.isFinite(Number(finance?.contractorHold))
      ? roundVnd(finance.contractorHold)
      : row.contractorAmount;
    const isPaidOut = escrow?.payoutStatus === 'PAID';
    const actualPaidAmount = isPaidOut
      ? roundVnd(escrow?.payoutAmount || escrow?.releasedAmount || row.contractorAmount)
      : 0;
    const payoutAdjustment = !isReversed ? (expectedContractorAmount - row.contractorAmount) : 0;

    if (!isReversed) {
      totalCommission += row.platformAmount;
      netEarning += row.contractorAmount;
      expectedNetEarning += expectedContractorAmount;
      const monthKey = new Date(row.createdAt || Date.now()).toISOString().slice(0, 7);
      monthlyMap.set(monthKey, (monthlyMap.get(monthKey) || 0) + row.contractorAmount);
      if (isCancelled) {
        earningCompensation += row.contractorAmount;
      } else {
        earningCompleted += row.contractorAmount;
      }

      if (isPaidOut) {
        paidOutEarning += actualPaidAmount;
      } else {
        unpaidEarning += row.contractorAmount;
      }
    } else {
      reversedEarning += row.contractorAmount;
    }

    allEnriched.push({
      ...row.toPublic(),
      orderCode: order?.orderCode || null,
      orderTitle: order?.title || null,
      quoteTotal,
      depositAmount: finance?.depositAmount || (row.platformAmount + row.contractorAmount),
      expectedContractorAmount,
      actualPaidAmount,
      payoutAdjustment,
      source,
      payoutStatus: escrow?.payoutStatus || (isReversed ? 'NONE' : 'PENDING'),
      mockRefund: Boolean(payment?.metadata?.mockRefund || escrow?.mockRefund),
    });
  }

  const activeTransactions = allEnriched.filter((r) => r.status === COMMISSION_STATUS.POSTED);
  const totalRevenue = totalCommission + netEarning;
  const monthlyBreakdown = [...monthlyMap.entries()].map(([label, value]) => ({ label, value }));

  const { page, limit, skip } = parsePagination(query);
  const total = allEnriched.length;
  const paginatedAllTransactions = allEnriched.slice(skip, skip + limit);
  const pagination = buildPaginationMeta(total, page, limit);

  return {
    totalRevenue,
    totalCommission,
    netEarning,
    expectedNetEarning,
    earningCompleted,
    earningCompensation,
    reversedEarning,
    unpaidEarning,
    paidOutEarning,
    completedJobsCount,
    monthlyBreakdown,
    transactions: activeTransactions,
    allTransactions: query.page || query.limit ? paginatedAllTransactions : allEnriched,
    items: paginatedAllTransactions,
    pagination,
  };
}

module.exports = {
  getActiveRule,
  setActivePercentage,
  createForPaidPayment,
  reverseForPayment,
  earningsForContractor,
  COMMISSION_STATUS,
  roundVnd,
};
