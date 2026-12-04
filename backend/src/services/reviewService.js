const { ORDER_STATUS } = require('../models/Order');
const { REVIEW_TARGET } = require('../models/Review');
const { STORE_TYPE } = require('../models/Store');
const { Order, Review } = require('../repositories/commerceAccess');
const { ContractorProfile, Store, findUsersByIds, findUsersByRole } = require('../repositories/partnerAccess');
const materialRequirementRepo = require('../repositories/materialRequirement.postgres');
const { ApiError } = require('../utils/ApiError');
const { notify, NOTIFICATION_TYPE } = require('./notificationService');
const { writeAudit, AUDIT_ACTION } = require('./auditService');
const { parsePagination, buildPaginationMeta } = require('../utils/pagination');

async function recomputeTargetRating(targetUserId, targetType) {
  const rows = await Review.find({ targetUserId, targetType });
  const count = rows.length;
  const avg = count ? Math.round((rows.reduce((sum, row) => sum + row.rating, 0) / count) * 10) / 10 : 0;
  if (targetType === REVIEW_TARGET.CONTRACTOR) {
    await Store.findOneAndUpdate({ contractorId: targetUserId }, { rating: avg, reviewCount: count });
  }
  if (targetType === REVIEW_TARGET.MATERIAL_STORE) {
    await Store.findOneAndUpdate(
      { contractorId: targetUserId },
      { rating: avg, reviewCount: count, materialRating: avg, materialReviewCount: count }
    );
  }
  return { average: avg, count };
}

const MATERIAL_STORE_TYPES = [STORE_TYPE.MATERIALS];

async function resolveReviewTarget(order, payload) {
  const targetUserId = payload.targetUserId;
  let targetType = payload.targetType;
  if (!targetType && String(targetUserId) === String(order.contractorId)) {
    targetType = REVIEW_TARGET.CONTRACTOR;
  }

  if (targetType === REVIEW_TARGET.CONTRACTOR) {
    if (String(targetUserId) !== String(order.contractorId)) {
      throw new ApiError(403, 'Target is not the contractor on this order');
    }
    return { targetUserId, targetType };
  }

  if (targetType === REVIEW_TARGET.MATERIAL_STORE) {
    if (!order.storeId) throw new ApiError(403, 'This order has no material store to review');
    const store = await Store.findById(order.storeId);
    if (!store || !MATERIAL_STORE_TYPES.includes(store.storeType)) {
      throw new ApiError(403, 'This order has no material store to review');
    }
    if (String(store.contractorId) === String(order.contractorId)) {
      throw new ApiError(403, 'This order has no material store to review');
    }
    if (String(targetUserId) !== String(store.contractorId)) {
      throw new ApiError(403, 'Target is not the material store on this order');
    }
    return { targetUserId, targetType };
  }

  throw new ApiError(400, 'Review target must be the contractor or the material store');
}

async function createReview(customerId, payload) {
  if (payload.materialRequirementId) {
    const mrl = await materialRequirementRepo.findByPublicId(payload.materialRequirementId);
    if (!mrl) throw new ApiError(404, 'Material list not found');
    if (String(mrl.customerId) !== String(customerId)) {
      throw new ApiError(403, 'Only the customer can review this material list');
    }
    if (mrl.status !== 'COMPLETED') {
      throw new ApiError(409, 'Reviews are allowed only after the material list is completed');
    }
    if (!mrl.storeId) {
      throw new ApiError(403, 'This material list has no material store to review');
    }
    const store = await Store.findById(mrl.storeId);
    if (!store || !store.contractorId) {
      throw new ApiError(404, 'Material store not found');
    }
    const targetUserId = store.contractorId;
    const targetType = REVIEW_TARGET.MATERIAL_STORE;

    const existing = await Review.find({ customerId, targetUserId, targetType });
    const duplicate = (existing || []).some(
      (r) => String(r.materialRequirementId) === String(mrl.id) || String(r.materialRequirementId) === String(mrl._id)
    );
    if (duplicate) {
      throw new ApiError(409, 'You have already reviewed this material list');
    }

    let review;
    try {
      review = await Review.create({
        materialRequirementId: String(mrl.id),
        customerId,
        targetUserId,
        targetType,
        rating: payload.rating,
        comment: payload.comment || '',
        images: payload.images || [],
      });
    } catch (err) {
      if (
        err.code === 11000 ||
        err.code === 'P2002' ||
        err.message?.includes('uq_reviews') ||
        err.message?.includes('duplicate key')
      ) {
        throw new ApiError(409, 'You have already reviewed this material list');
      }
      throw err;
    }

    try {
      await recomputeTargetRating(targetUserId, targetType);
    } catch (ratingErr) {
      console.warn('[reviewService] recomputeTargetRating non-fatal error:', ratingErr?.message);
    }

    try {
      await notify({
        userId: targetUserId,
        title: 'New review',
        message: `${payload.rating}/5 · ${mrl.title || 'Đơn vật tư'}`,
        type: NOTIFICATION_TYPE.NEW_REVIEW,
        link: '/store/reviews',
        meta: { materialRequirementId: String(mrl.id), reviewId: String(review._id) },
      });
    } catch (notifErr) {
      console.warn('[reviewService] notify non-fatal error:', notifErr?.message);
    }

    try {
      await writeAudit({
        actorId: customerId,
        actorRole: 'CUSTOMER',
        action: AUDIT_ACTION.REVIEW_CREATED,
        entityType: 'Review',
        entityId: review._id,
        meta: { materialRequirementId: String(mrl.id), rating: payload.rating, targetType },
      });
    } catch (auditErr) {
      console.warn('[reviewService] writeAudit non-fatal error:', auditErr?.message);
    }

    return review.toPublic();
  }

  const order = await Order.findById(payload.orderId);
  if (!order) throw new ApiError(404, 'Order not found');
  if (String(order.customerId) !== String(customerId)) {
    throw new ApiError(403, 'Only the customer can review this order');
  }
  if (order.status !== ORDER_STATUS.CUSTOMER_ACCEPTED) {
    throw new ApiError(409, 'Reviews are allowed only after the order is completed');
  }

  const { targetUserId, targetType } = await resolveReviewTarget(order, payload);

  let review;
  try {
    review = await Review.create({
      orderId: order._id,
      customerId,
      targetUserId,
      targetType,
      rating: payload.rating,
      comment: payload.comment || '',
      images: payload.images || [],
    });
  } catch (err) {
    if (
      err.code === 11000 ||
      err.code === 'P2002' ||
      err.message?.includes('uq_reviews') ||
      err.message?.includes('duplicate key')
    ) {
      throw new ApiError(409, 'You have already reviewed this party on the order');
    }
    throw err;
  }

  try {
    await recomputeTargetRating(targetUserId, targetType);
  } catch (ratingErr) {
    console.warn('[reviewService] recomputeTargetRating non-fatal error:', ratingErr?.message);
  }

  try {
    await notify({
      userId: targetUserId,
      title: 'New review',
      message: `${payload.rating}/5 · ${order.title}`,
      type: NOTIFICATION_TYPE.NEW_REVIEW,
      link: targetType === REVIEW_TARGET.MATERIAL_STORE ? '/store/reviews' : '/contractor/reviews',
      meta: { orderId: String(order._id), reviewId: String(review._id) },
    });
  } catch (notifErr) {
    console.warn('[reviewService] notify non-fatal error:', notifErr?.message);
  }

  try {
    await writeAudit({
      actorId: customerId,
      actorRole: 'CUSTOMER',
      action: AUDIT_ACTION.REVIEW_CREATED,
      entityType: 'Review',
      entityId: review._id,
      meta: { orderId: String(order._id), rating: payload.rating, targetType },
    });
  } catch (auditErr) {
    console.warn('[reviewService] writeAudit non-fatal error:', auditErr?.message);
  }

  return review.toPublic();
}

function distributionOf(rows) {
  const distribution = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  for (const row of rows) {
    const star = Number(row.rating);
    if (distribution[star] != null) distribution[star] += 1;
  }
  return distribution;
}

function reviewSummary(rows) {
  const list = Array.isArray(rows) ? rows : [];
  const count = list.length;
  const average = count
    ? Math.round((list.reduce((sum, row) => sum + Number(row.rating), 0) / count) * 10) / 10
    : 0;
  return { average, count, distribution: distributionOf(list) };
}

function pageReviews(rows, options = {}) {
  const rating = Number(options.rating);
  const source = Array.isArray(rows) ? rows : [];
  let filtered = Number.isInteger(rating) && rating >= 1 && rating <= 5
    ? source.filter((row) => Number(row.rating) === rating)
    : [...source];
  if (options.hasImages === true || options.hasImages === 'true') {
    filtered = filtered.filter((row) => Array.isArray(row.images) && row.images.length > 0);
  }
  if (options.hasComments === true || options.hasComments === 'true') {
    filtered = filtered.filter((row) => Boolean(row.comment && row.comment.trim()));
  }
  const oldest = options.sort === 'oldest';
  const ordered = [...filtered].sort((left, right) => {
    const delta = new Date(left.createdAt).getTime() - new Date(right.createdAt).getTime();
    return oldest ? delta : -delta;
  });
  const pageSize = Math.min(50, Math.max(1, Number(options.pageSize) || 10));
  const total = ordered.length;
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const page = Math.min(pageCount, Math.max(1, Number(options.page) || 1));
  return {
    total,
    page,
    pageSize,
    items: ordered.slice((page - 1) * pageSize, page * pageSize),
  };
}

async function presentReviews(rows) {
  const list = Array.isArray(rows) ? rows : [];
  const mrlIds = list.map((row) => row.materialRequirementId).filter(Boolean);
  const [people, orders, mrls] = await Promise.all([
    findUsersByIds(list.map((row) => row.customerId)),
    Order.find({ _id: { $in: list.map((row) => row.orderId).filter(Boolean) } }),
    mrlIds.length > 0
      ? Promise.all(mrlIds.map((mid) => materialRequirementRepo.findByPublicId(mid).catch(() => null)))
      : Promise.resolve([]),
  ]);
  const byId = new Map(people.map((person) => [String(person._id), person]));
  const byOrder = new Map(orders.map((order) => [String(order._id), order.toPublic ? order.toPublic() : order]));
  const byMrl = new Map(
    (mrls || []).filter(Boolean).flatMap((m) => [
      [String(m.id), m],
      [String(m._id), m],
    ])
  );
  return list.map((row) => {
    const customer = byId.get(String(row.customerId));
    const order = byOrder.get(String(row.orderId));
    const mrl = byMrl.get(String(row.materialRequirementId));
    return {
      ...row.toPublic(),
      customerName: customer?.name || customer?.fullName || row.customerName || '',
      customerAvatar: customer?.avatar || customer?.avatarUrl || row.customerAvatar || '',
      jobTitle: order?.title || mrl?.title || mrl?.requestTitle || row.jobTitle || '',
      orderCode: order?.orderCode || mrl?.requestCode || row.orderCode || '',
      orderStatus: order?.status || mrl?.status || row.orderStatus || '',
      materialOrderId: row.materialOrderId || '',
      materialRequirementId: row.materialRequirementId || '',
    };
  });
}

async function listForUser(targetUserId, targetType) {
  const query = { targetUserId };
  if (targetType && Object.values(REVIEW_TARGET).includes(targetType)) {
    query.targetType = targetType;
  }
  const rows = await Review.find(query).sort({ createdAt: -1 });
  return {
    ...reviewSummary(rows),
    items: await presentReviews(rows),
  };
}

async function listTargetReviews(targetUserId, targetType, options = {}) {
  const rows = await Review.find({ targetUserId, targetType });
  const page = pageReviews(rows, options);
  return {
    ...reviewSummary(rows),
    total: page.total,
    page: page.page,
    pageSize: page.pageSize,
    items: await presentReviews(page.items),
  };
}

async function listContractorReviews(contractorId, options = {}) {
  let targetId = contractorId;
  try {
    const profile = await ContractorProfile.findById(contractorId);
    if (profile && profile.userId) {
      targetId = profile.userId;
    }
  } catch {
    // ignore
  }
  return listTargetReviews(targetId, REVIEW_TARGET.CONTRACTOR, options);
}

async function listStoreReviews(storeOwnerId, options = {}) {
  let targetId = storeOwnerId;
  try {
    const store = await Store.findById(storeOwnerId);
    if (store && store.contractorId) {
      targetId = store.contractorId;
    }
  } catch {
    // ignore
  }
  return listTargetReviews(targetId, REVIEW_TARGET.MATERIAL_STORE, options);
}

async function ownContractorReview(contractorId, reviewId) {
  const review = await Review.findById(reviewId);
  if (!review || String(review.targetUserId) !== String(contractorId)) {
    throw new ApiError(404, 'Review not found');
  }
  if (review.targetType !== REVIEW_TARGET.CONTRACTOR && review.targetType !== REVIEW_TARGET.MATERIAL_STORE) {
    throw new ApiError(404, 'Review not found');
  }
  return review;
}

async function replyToReview(contractorId, reviewId, reply) {
  const review = await ownContractorReview(contractorId, reviewId);
  review.contractorReply = String(reply || '').trim();
  review.repliedAt = new Date();
  await review.save();
  return review.toPublic();
}

async function reportReview(contractorId, reviewId, reason) {
  const review = await ownContractorReview(contractorId, reviewId);
  if (review.reportedAt) throw new ApiError(409, 'This review was already reported');
  review.reportedAt = new Date();
  review.reportReason = String(reason || '').trim();
  await review.save();
  const admins = await findUsersByRole('ADMIN');
  await Promise.all(admins.map((admin) => notify({
    userId: admin._id,
    title: 'Review reported',
    message: review.reportReason.slice(0, 400),
    type: NOTIFICATION_TYPE.STATUS_UPDATE,
    link: '/partners/contractors',
    meta: { reviewId: String(review._id), contractorId: String(contractorId), kind: 'review-report' },
  })));
  await writeAudit({
    actorId: contractorId,
    actorRole: review.targetType === REVIEW_TARGET.MATERIAL_STORE ? 'MATERIAL_STORE_OWNER' : 'CONTRACTOR',
    action: AUDIT_ACTION.REVIEW_REPORTED,
    entityType: 'Review',
    entityId: review._id,
    meta: { reason: review.reportReason },
  });
  return { reported: true };
}

async function listCustomerReviews(customerId, query = {}) {
  const completedOrders = await Order.find({
    customerId,
    status: ORDER_STATUS.CUSTOMER_ACCEPTED,
  }).sort({ createdAt: -1 });

  const submittedReviews = await Review.find({ customerId }).sort({ createdAt: -1 });

  const completedMrlResult = await materialRequirementRepo.listByCustomer(customerId, {
    status: 'COMPLETED',
  }).catch(() => ({ items: [] }));
  const completedMrls = completedMrlResult?.items || [];

  const reviewedMrlIds = submittedReviews.map((r) => r.materialRequirementId).filter(Boolean);
  const reviewedMrlList = reviewedMrlIds.length > 0
    ? await Promise.all(reviewedMrlIds.map((mid) => materialRequirementRepo.findByPublicId(mid).catch(() => null)))
    : [];
  const mrlMap = new Map(
    [...completedMrls, ...reviewedMrlList.filter(Boolean)].flatMap((m) => [
      [String(m.id), m],
      [String(m._id), m],
    ])
  );

  const targetUserIds = new Set();
  completedOrders.forEach((o) => {
    if (o.contractorId) targetUserIds.add(String(o.contractorId));
  });
  submittedReviews.forEach((r) => {
    if (r.targetUserId) targetUserIds.add(String(r.targetUserId));
  });
  const users = await findUsersByIds([...targetUserIds]);
  const userMap = new Map(users.map((u) => [String(u._id || u.id), u]));

  const storeIds = [
    ...completedOrders.map((o) => o.storeId),
    ...completedMrls.map((m) => m.storeId),
    ...reviewedMrlList.filter(Boolean).map((m) => m.storeId),
  ].filter(Boolean);
  const stores = storeIds.length ? await Store.find({ _id: { $in: storeIds } }) : [];
  const storeMap = new Map(stores.map((s) => [String(s._id || s.id), s]));

  const unreviewedItems = [];
  for (const order of completedOrders) {
    const contractorUser = userMap.get(String(order.contractorId));
    const alreadyReviewedContractor = submittedReviews.some(
      (r) => String(r.orderId) === String(order._id) && r.targetType === REVIEW_TARGET.CONTRACTOR
    );
    if (!alreadyReviewedContractor) {
      unreviewedItems.push({
        id: `unrev-con-${order._id}`,
        itemType: 'UNREVIEWED',
        orderId: String(order._id),
        orderCode: order.orderCode || '',
        title: order.title || 'Đơn sửa chữa',
        targetUserId: String(order.contractorId),
        targetType: REVIEW_TARGET.CONTRACTOR,
        targetName: order.contractorName || contractorUser?.name || contractorUser?.fullName || 'Đội thợ',
        targetAvatar: contractorUser?.avatar || contractorUser?.avatarUrl || '',
        date: order.completedAt || order.updatedAt || order.createdAt,
        createdAt: order.completedAt || order.updatedAt || order.createdAt,
      });
    }

    if (order.storeId) {
      const store = storeMap.get(String(order.storeId));
      if (store && String(store.contractorId) !== String(order.contractorId)) {
        const alreadyReviewedStore = submittedReviews.some(
          (r) => String(r.orderId) === String(order._id) && r.targetType === REVIEW_TARGET.MATERIAL_STORE
        );
        if (!alreadyReviewedStore) {
          unreviewedItems.push({
            id: `unrev-store-${order._id}`,
            itemType: 'UNREVIEWED',
            orderId: String(order._id),
            orderCode: order.orderCode || '',
            title: order.title || 'Đơn sửa chữa',
            targetUserId: String(store.contractorId),
            targetType: REVIEW_TARGET.MATERIAL_STORE,
            targetName: store.name || 'Cửa hàng vật liệu',
            targetAvatar: store.avatar || '',
            date: order.completedAt || order.updatedAt || order.createdAt,
            createdAt: order.completedAt || order.updatedAt || order.createdAt,
          });
        }
      }
    }
  }

  for (const mrl of completedMrls) {
    const store = storeMap.get(String(mrl.storeId));
    const alreadyReviewedMrl = submittedReviews.some(
      (r) => String(r.materialRequirementId) === String(mrl.id) || String(r.materialRequirementId) === String(mrl._id)
    );
    if (!alreadyReviewedMrl) {
      unreviewedItems.push({
        id: `unrev-mrl-${mrl.id}`,
        itemType: 'UNREVIEWED',
        materialRequirementId: String(mrl.id),
        orderId: String(mrl.id),
        orderCode: mrl.requestCode || `MR-${String(mrl.id).slice(-6).toUpperCase()}`,
        title: mrl.title || mrl.requestTitle || 'Đơn vật tư',
        targetUserId: String(store?.contractorId || mrl.storeId),
        targetType: REVIEW_TARGET.MATERIAL_STORE,
        targetName: mrl.storeName || store?.name || 'Cửa hàng vật liệu',
        targetAvatar: store?.avatar || '',
        date: mrl.completedAt || mrl.updatedAt || mrl.createdAt,
        createdAt: mrl.completedAt || mrl.updatedAt || mrl.createdAt,
      });
    }
  }

  const orderMap = new Map(completedOrders.map((o) => [String(o._id), o]));
  const reviewedItems = submittedReviews.map((r) => {
    const order = orderMap.get(String(r.orderId));
    const mrl = mrlMap.get(String(r.materialRequirementId));
    const target = userMap.get(String(r.targetUserId));
    const store = mrl ? storeMap.get(String(mrl.storeId)) : null;

    let targetName = 'Đội thợ';
    if (r.targetType === REVIEW_TARGET.MATERIAL_STORE) {
      targetName = mrl?.storeName || store?.name || order?.storeName || target?.name || target?.fullName || r.targetName || 'Cửa hàng vật liệu';
    } else {
      targetName = order?.contractorName || target?.name || target?.fullName || r.targetName || 'Đội thợ';
    }

    return {
      id: String(r._id),
      itemType: 'REVIEWED',
      materialRequirementId: r.materialRequirementId || (mrl ? String(mrl.id) : ''),
      orderId: String(r.orderId || r.materialRequirementId || ''),
      orderCode: mrl?.requestCode || r.orderCode || order?.orderCode || '',
      title: mrl?.title || mrl?.requestTitle || order?.title || r.jobTitle || 'Đơn sửa chữa',
      targetUserId: String(r.targetUserId),
      targetType: r.targetType,
      targetName,
      targetAvatar: store?.avatar || target?.avatar || target?.avatarUrl || r.targetAvatar || '',
      rating: r.rating,
      comment: r.comment || '',
      images: r.images || [],
      contractorReply: r.contractorReply || '',
      repliedAt: r.repliedAt || null,
      date: r.createdAt,
      createdAt: r.createdAt,
    };
  });

  const counts = {
    unreviewed: unreviewedItems.length,
    reviewed: reviewedItems.length,
    total: unreviewedItems.length + reviewedItems.length,
  };

  let combined = [];
  const statusFilter = String(query.status || query.tab || 'all').toLowerCase();
  if (statusFilter === 'unreviewed') {
    combined = unreviewedItems;
  } else if (statusFilter === 'reviewed') {
    combined = reviewedItems;
  } else {
    combined = [...unreviewedItems, ...reviewedItems];
  }

  const targetType = query.targetType;
  if (targetType && targetType !== 'all') {
    combined = combined.filter((item) => item.targetType === targetType);
  }

  const search = String(query.search || '').trim().toLowerCase();
  if (search) {
    combined = combined.filter((item) => {
      const titleMatch = (item.title || '').toLowerCase().includes(search);
      const codeMatch = (item.orderCode || '').toLowerCase().includes(search);
      const nameMatch = (item.targetName || '').toLowerCase().includes(search);
      const commentMatch = item.comment ? item.comment.toLowerCase().includes(search) : false;
      return titleMatch || codeMatch || nameMatch || commentMatch;
    });
  }

  const sort = query.sort || 'newest';
  combined.sort((a, b) => {
    const timeA = new Date(a.date || a.createdAt).getTime();
    const timeB = new Date(b.date || b.createdAt).getTime();
    return sort === 'oldest' ? timeA - timeB : timeB - timeA;
  });

  const { page, limit, skip } = parsePagination(query);
  const total = combined.length;
  const items = combined.slice(skip, skip + limit);
  const pagination = buildPaginationMeta(total, page, limit);

  return { items, pagination, counts };
}

module.exports = {
  createReview,
  listForUser,
  listContractorReviews,
  listStoreReviews,
  listCustomerReviews,
  reviewSummary,
  pageReviews,
  recomputeTargetRating,
  replyToReview,
  reportReview,
};
