const { prisma } = require('../config/prisma');
const { ApiError } = require('../utils/ApiError');

function round1(val) {
  if (val == null || Number.isNaN(val)) return 0;
  return Math.round(Number(val) * 10) / 10;
}

function resolvePartnerName(targetUser, targetType) {
  if (!targetUser) return 'Unknown Partner';
  if (targetType === 'MATERIAL_STORE') {
    return targetUser.stores?.name || targetUser.full_name || targetUser.email || 'Material Store';
  }
  return (
    targetUser.contractor_profiles_contractor_profiles_user_idTousers?.business_name ||
    targetUser.full_name ||
    targetUser.email ||
    'Contractor'
  );
}

function formatReviewRow(r) {
  const c = r.users_reviews_customer_user_idTousers;
  const p = r.users_reviews_target_user_idTousers;
  const partnerName = resolvePartnerName(p, r.target_type);

  let order = null;
  if (r.service_orders) {
    order = {
      id: String(r.service_orders.id),
      legacyId: r.service_orders.legacy_mongo_id || '',
      orderCode: r.service_orders.order_code || `BM-${String(r.service_orders.id)}`,
      title: r.service_orders.title || '',
      status: r.service_orders.status || '',
      kind: 'SERVICE',
    };
  } else if (r.material_orders) {
    order = {
      id: String(r.material_orders.id),
      legacyId: r.material_orders.legacy_mongo_id || '',
      orderCode: r.material_orders.order_code || `MO-${String(r.material_orders.id)}`,
      title: r.material_orders.stores?.name || 'Material Order',
      status: r.material_orders.status || '',
      kind: 'MATERIAL',
    };
  }

  return {
    id: String(r.id),
    legacyId: r.legacy_mongo_id || '',
    targetType: r.target_type,
    rating: r.rating,
    comment: r.comment || '',
    contractorReply: r.contractor_reply || '',
    repliedAt: r.replied_at ? r.replied_at.toISOString() : null,
    reportedAt: r.reported_at ? r.reported_at.toISOString() : null,
    reportReason: r.report_reason || '',
    createdAt: r.created_at ? r.created_at.toISOString() : new Date().toISOString(),
    customer: {
      id: c ? String(c.id) : '',
      legacyId: c?.legacy_mongo_id || '',
      name: c?.full_name || c?.email || 'Customer',
      email: c?.email || '',
      phone: c?.phone_number || '',
      avatar: c?.avatar_url || '',
    },
    partner: {
      id: p ? String(p.id) : '',
      legacyId: p?.legacy_mongo_id || '',
      name: partnerName,
      email: p?.email || '',
      phone: p?.phone_number || '',
      avatar: p?.avatar_url || '',
      businessName: p?.contractor_profiles_contractor_profiles_user_idTousers?.business_name || '',
      storeName: p?.stores?.name || '',
    },
    order,
    media: (r.review_media || []).map((m) => ({
      id: String(m.id),
      url: m.file_url,
      sortOrder: m.sort_order,
    })),
  };
}

async function getReviewSummary() {
  const [totalCount, totalAvg, contractorCount, contractorAvg, storeCount, storeAvg, allDist, contractorDist, storeDist] =
    await Promise.all([
      prisma.reviews.count(),
      prisma.reviews.aggregate({ _avg: { rating: true } }),
      prisma.reviews.count({ where: { target_type: 'CONTRACTOR' } }),
      prisma.reviews.aggregate({ where: { target_type: 'CONTRACTOR' }, _avg: { rating: true } }),
      prisma.reviews.count({ where: { target_type: 'MATERIAL_STORE' } }),
      prisma.reviews.aggregate({ where: { target_type: 'MATERIAL_STORE' }, _avg: { rating: true } }),
      prisma.reviews.groupBy({ by: ['rating'], _count: { id: true } }),
      prisma.reviews.groupBy({ by: ['rating'], where: { target_type: 'CONTRACTOR' }, _count: { id: true } }),
      prisma.reviews.groupBy({ by: ['rating'], where: { target_type: 'MATERIAL_STORE' }, _count: { id: true } }),
    ]);

  const mapDist = (rows, total) => {
    const dist = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
    const percentages = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
    rows.forEach((row) => {
      if (row.rating >= 1 && row.rating <= 5) {
        dist[row.rating] = row._count.id;
        percentages[row.rating] = total > 0 ? Math.round((row._count.id / total) * 1000) / 10 : 0;
      }
    });
    return { counts: dist, percentages };
  };

  const totalReviews = totalCount;
  const contractorReviews = contractorCount;
  const storeReviews = storeCount;

  return {
    total: totalReviews,
    average: round1(totalAvg._avg.rating),
    contractor: {
      total: contractorReviews,
      average: round1(contractorAvg._avg.rating),
      distribution: mapDist(contractorDist, contractorReviews),
    },
    store: {
      total: storeReviews,
      average: round1(storeAvg._avg.rating),
      distribution: mapDist(storeDist, storeReviews),
    },
    distribution: mapDist(allDist, totalReviews),
  };
}

async function getPartnerRatings(filters = {}) {
  const targetType = String(filters.targetType || '').trim();
  const search = String(filters.search || '').trim().toLowerCase();

  const where = {};
  if (targetType && targetType !== 'all') {
    where.target_type = targetType;
  }

  const [groups, starDist] = await Promise.all([
    prisma.reviews.groupBy({
      by: ['target_user_id', 'target_type'],
      _count: { id: true },
      _avg: { rating: true },
      _max: { created_at: true },
      where: Object.keys(where).length ? where : undefined,
    }),
    prisma.reviews.groupBy({
      by: ['target_user_id', 'target_type', 'rating'],
      _count: { id: true },
      where: Object.keys(where).length ? where : undefined,
    }),
  ]);

  if (!groups.length) {
    return [];
  }

  const userIds = groups.map((g) => g.target_user_id);
  const users = await prisma.users.findMany({
    where: { id: { in: userIds } },
    select: {
      id: true,
      legacy_mongo_id: true,
      full_name: true,
      email: true,
      phone_number: true,
      avatar_url: true,
      contractor_profiles_contractor_profiles_user_idTousers: { select: { business_name: true } },
      stores: { select: { id: true, name: true, phone: true } },
    },
  });

  const userMap = new Map();
  users.forEach((u) => userMap.set(String(u.id), u));

  // Build star distribution map: key = `${target_user_id}:${target_type}`
  const distMap = new Map();
  starDist.forEach((sd) => {
    const key = `${String(sd.target_user_id)}:${sd.target_type}`;
    if (!distMap.has(key)) {
      distMap.set(key, { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 });
    }
    const d = distMap.get(key);
    if (sd.rating >= 1 && sd.rating <= 5) {
      d[sd.rating] = sd._count.id;
    }
  });

  let partners = groups.map((g) => {
    const u = userMap.get(String(g.target_user_id));
    const partnerName = resolvePartnerName(u, g.target_type);
    const key = `${String(g.target_user_id)}:${g.target_type}`;
    const counts = distMap.get(key) || { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };

    return {
      partnerId: String(g.target_user_id),
      legacyPartnerId: u?.legacy_mongo_id || '',
      partnerName,
      partnerType: g.target_type,
      email: u?.email || '',
      phone: u?.phone_number || '',
      avatar: u?.avatar_url || '',
      averageRating: round1(g._avg.rating),
      totalReviews: g._count.id,
      distribution: counts,
      latestReviewAt: g._max.created_at ? g._max.created_at.toISOString() : null,
    };
  });

  if (search) {
    partners = partners.filter(
      (p) =>
        p.partnerName.toLowerCase().includes(search) ||
        p.email.toLowerCase().includes(search) ||
        p.phone.includes(search)
    );
  }

  partners.sort((a, b) => {
    if (b.totalReviews !== a.totalReviews) {
      return b.totalReviews - a.totalReviews;
    }
    const dateA = a.latestReviewAt ? new Date(a.latestReviewAt).getTime() : 0;
    const dateB = b.latestReviewAt ? new Date(b.latestReviewAt).getTime() : 0;
    return dateB - dateA;
  });

  return partners;
}

async function listReviews(filters = {}) {
  const page = Math.max(1, parseInt(filters.page, 10) || 1);
  const limit = Math.max(1, Math.min(100, parseInt(filters.limit, 10) || 10));
  const skip = (page - 1) * limit;

  const targetType = String(filters.targetType || '').trim();
  const rating = parseInt(filters.rating, 10);
  const partnerId = String(filters.partnerId || '').trim();
  const search = String(filters.search || '').trim();
  const sort = String(filters.sort || 'newest').trim();

  const where = {};

  if (targetType && targetType !== 'all') {
    where.target_type = targetType;
  }

  if (rating >= 1 && rating <= 5) {
    where.rating = rating;
  }

  if (partnerId && partnerId !== 'all') {
    const isDigits = /^\d+$/.test(partnerId);
    if (isDigits) {
      where.target_user_id = BigInt(partnerId);
    } else {
      where.users_reviews_target_user_idTousers = { legacy_mongo_id: partnerId };
    }
  }

  if (search) {
    where.OR = [
      { comment: { contains: search, mode: 'insensitive' } },
      { service_orders: { order_code: { contains: search, mode: 'insensitive' } } },
      { material_orders: { order_code: { contains: search, mode: 'insensitive' } } },
      { users_reviews_customer_user_idTousers: { full_name: { contains: search, mode: 'insensitive' } } },
      { users_reviews_customer_user_idTousers: { email: { contains: search, mode: 'insensitive' } } },
      { users_reviews_target_user_idTousers: { full_name: { contains: search, mode: 'insensitive' } } },
      { users_reviews_target_user_idTousers: { email: { contains: search, mode: 'insensitive' } } },
      {
        users_reviews_target_user_idTousers: {
          contractor_profiles_contractor_profiles_user_idTousers: {
            business_name: { contains: search, mode: 'insensitive' },
          },
        },
      },
      {
        users_reviews_target_user_idTousers: {
          stores: {
            name: { contains: search, mode: 'insensitive' },
          },
        },
      },
    ];
  }

  let orderBy = { created_at: 'desc' };
  if (sort === 'oldest') {
    orderBy = { created_at: 'asc' };
  } else if (sort === 'rating_desc') {
    orderBy = [{ rating: 'desc' }, { created_at: 'desc' }];
  } else if (sort === 'rating_asc') {
    orderBy = [{ rating: 'asc' }, { created_at: 'desc' }];
  }

  const [total, rows] = await Promise.all([
    prisma.reviews.count({ where }),
    prisma.reviews.findMany({
      where,
      orderBy,
      skip,
      take: limit,
      include: {
        users_reviews_customer_user_idTousers: {
          select: {
            id: true,
            legacy_mongo_id: true,
            full_name: true,
            email: true,
            phone_number: true,
            avatar_url: true,
          },
        },
        users_reviews_target_user_idTousers: {
          select: {
            id: true,
            legacy_mongo_id: true,
            full_name: true,
            email: true,
            phone_number: true,
            avatar_url: true,
            contractor_profiles_contractor_profiles_user_idTousers: { select: { business_name: true } },
            stores: { select: { id: true, name: true, phone: true } },
          },
        },
        service_orders: {
          select: { id: true, legacy_mongo_id: true, order_code: true, title: true, status: true },
        },
        material_orders: {
          select: { id: true, legacy_mongo_id: true, order_code: true, status: true, stores: { select: { name: true } } },
        },
        review_media: {
          orderBy: { sort_order: 'asc' },
          select: { id: true, file_url: true, sort_order: true },
        },
      },
    }),
  ]);

  const items = rows.map(formatReviewRow);
  const totalPages = Math.ceil(total / limit) || 1;

  return {
    items,
    pagination: {
      page,
      limit,
      total,
      totalPages,
    },
  };
}

async function getReviewDetail(id) {
  const isDigits = /^\d+$/.test(String(id));
  const where = isDigits ? { id: BigInt(id) } : { legacy_mongo_id: String(id) };

  const review = await prisma.reviews.findFirst({
    where,
    include: {
      users_reviews_customer_user_idTousers: {
        select: {
          id: true,
          legacy_mongo_id: true,
          full_name: true,
          email: true,
          phone_number: true,
          avatar_url: true,
        },
      },
      users_reviews_target_user_idTousers: {
        select: {
          id: true,
          legacy_mongo_id: true,
          full_name: true,
          email: true,
          phone_number: true,
          avatar_url: true,
          contractor_profiles_contractor_profiles_user_idTousers: { select: { business_name: true } },
          stores: { select: { id: true, name: true, phone: true } },
        },
      },
      service_orders: {
        select: { id: true, legacy_mongo_id: true, order_code: true, title: true, status: true },
      },
      material_orders: {
        select: { id: true, legacy_mongo_id: true, order_code: true, status: true, stores: { select: { name: true } } },
      },
      review_media: {
        orderBy: { sort_order: 'asc' },
        select: { id: true, file_url: true, sort_order: true },
      },
    },
  });

  if (!review) {
    throw new ApiError(404, 'Review not found');
  }

  return formatReviewRow(review);
}

module.exports = {
  getReviewSummary,
  getPartnerRatings,
  listReviews,
  getReviewDetail,
};
