const { prisma } = require('../config/prisma');
const { ApiError } = require('../utils/ApiError');

const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;

const CONTRACTOR_ONGOING_ORDER_STATUSES = new Set([
  'QUOTATION_ACCEPTED',
  'DEPOSIT_PAID',
  'STARTED',
  'IN_PROGRESS',
  'COMPLETED',
]);

const STORE_ONGOING_MRL_STATUSES = new Set(['SENT', 'QUOTED', 'CONFIRMED', 'DELIVERED']);
const STORE_CONFIRMED_MRL_STATUSES = new Set(['CONFIRMED', 'DELIVERED', 'COMPLETED']);

function publicIdOf(row) {
  if (!row) return '';
  return row.legacy_mongo_id || String(row.id);
}

function toNumber(val) {
  if (val == null) return 0;
  const n = Number(val);
  return Number.isFinite(n) ? n : 0;
}

function formatLocationAddress(loc) {
  if (!loc) return '';
  return String(loc.formatted_address || '').trim();
}

async function resolveUserPk(idOrLegacy) {
  const raw = String(idOrLegacy || '').trim();
  if (!raw) return null;
  if (/^\d+$/.test(raw)) {
    const row = await prisma.users.findFirst({
      where: { OR: [{ id: BigInt(raw) }, { legacy_mongo_id: raw }] },
      select: { id: true },
    });
    return row?.id || null;
  }
  const row = await prisma.users.findFirst({
    where: { legacy_mongo_id: raw },
    select: { id: true },
  });
  return row?.id || null;
}

function sanitizeCustomer(user) {
  return {
    id: publicIdOf(user),
    fullName: user.full_name || '',
    avatar: user.avatar_url || '',
    email: user.email || '',
    phoneNumber: user.phone_number || '',
  };
}

function updateInteractionBounds(bucket, dateValue) {
  if (!dateValue) return;
  const d = new Date(dateValue);
  if (Number.isNaN(d.getTime())) return;
  if (!bucket.firstInteractionAt || d < bucket.firstInteractionAt) {
    bucket.firstInteractionAt = d;
  }
  if (!bucket.lastInteractionAt || d > bucket.lastInteractionAt) {
    bucket.lastInteractionAt = d;
  }
}

function applySearchFilterSortPaginate(records, query = {}) {
  const q = String(query.search || query.q || '').trim().toLowerCase();
  const filter = String(query.filter || 'all').trim();
  const sort = String(query.sort || 'latest').trim();
  const page = Math.max(1, Number.parseInt(query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, Number.parseInt(query.limit, 10) || 10));

  const now = Date.now();
  const cutoff = new Date(now - THIRTY_DAYS_MS);

  const enriched = records.map((item) => ({
    ...item,
    isNew: Boolean(item.firstInteractionAt && item.firstInteractionAt >= cutoff),
  }));

  const stats = {
    totalCustomers: enriched.length,
    newCustomers: enriched.filter((c) => c.isNew).length,
    ongoingCustomers: enriched.filter((c) => c.hasOngoing).length,
    completedCustomers: enriched.filter((c) => c.hasCompleted).length,
  };

  let filtered = enriched;

  if (q) {
    filtered = filtered.filter((c) => {
      const name = String(c.fullName || '').toLowerCase();
      const email = String(c.email || '').toLowerCase();
      const phone = String(c.phoneNumber || '').toLowerCase();
      return name.includes(q) || email.includes(q) || phone.includes(q);
    });
  }

  if (filter === 'new') {
    filtered = filtered.filter((c) => c.isNew);
  } else if (filter === 'ongoing') {
    filtered = filtered.filter((c) => c.hasOngoing);
  } else if (filter === 'completed') {
    filtered = filtered.filter((c) => c.hasCompleted);
  } else if (filter === 'pending_request') {
    filtered = filtered.filter((c) => c.hasPendingRequest);
  }

  filtered.sort((a, b) => {
    if (sort === 'oldest') {
      return (a.lastInteractionAt?.getTime() || 0) - (b.lastInteractionAt?.getTime() || 0);
    }
    if (sort === 'name_asc') {
      return String(a.fullName || '').localeCompare(String(b.fullName || ''), 'vi');
    }
    if (sort === 'requests_desc') {
      const diff = (b.totalRequestsForSort || 0) - (a.totalRequestsForSort || 0);
      if (diff !== 0) return diff;
    }
    return (b.lastInteractionAt?.getTime() || 0) - (a.lastInteractionAt?.getTime() || 0);
  });

  const total = filtered.length;
  const totalPages = Math.max(1, Math.ceil(total / limit));
  const safePage = Math.min(page, totalPages);
  const start = (safePage - 1) * limit;
  const items = filtered.slice(start, start + limit).map((item) => {
    const { hasOngoing, hasCompleted, hasPendingRequest, totalRequestsForSort, ...rest } = item;
    return {
      ...rest,
      firstInteractionAt: item.firstInteractionAt ? item.firstInteractionAt.toISOString() : null,
      lastInteractionAt: item.lastInteractionAt ? item.lastInteractionAt.toISOString() : null,
    };
  });

  return {
    items,
    stats,
    pagination: {
      page: safePage,
      limit,
      total,
      totalPages,
    },
  };
}

/**
 * List unique customers associated with the authenticated contractor.
 */
async function listContractorCustomers(contractorUserId, query = {}) {
  const contractorPk = await resolveUserPk(contractorUserId);
  if (!contractorPk) throw new ApiError(401, 'Unauthorized');

  const [requests, quotations, orders] = await Promise.all([
    prisma.repair_requests.findMany({
      where: { contractor_user_id: contractorPk },
      select: {
        customer_user_id: true,
        status: true,
        created_at: true,
        updated_at: true,
        users_repair_requests_customer_user_idTousers: {
          select: {
            id: true,
            legacy_mongo_id: true,
            full_name: true,
            email: true,
            phone_number: true,
            avatar_url: true,
          },
        },
      },
    }),
    prisma.quotations.findMany({
      where: { contractor_user_id: contractorPk },
      select: {
        customer_user_id: true,
        status: true,
        created_at: true,
        updated_at: true,
        users_quotations_customer_user_idTousers: {
          select: {
            id: true,
            legacy_mongo_id: true,
            full_name: true,
            email: true,
            phone_number: true,
            avatar_url: true,
          },
        },
      },
    }),
    prisma.service_orders.findMany({
      where: { contractor_user_id: contractorPk },
      select: {
        customer_user_id: true,
        status: true,
        created_at: true,
        updated_at: true,
        completed_at: true,
        users_service_orders_customer_user_idTousers: {
          select: {
            id: true,
            legacy_mongo_id: true,
            full_name: true,
            email: true,
            phone_number: true,
            avatar_url: true,
          },
        },
      },
    }),
  ]);

  const byCustomer = new Map();

  function ensureBucket(pk, userRow) {
    const key = String(pk);
    let bucket = byCustomer.get(key);
    if (!bucket && userRow) {
      bucket = {
        ...sanitizeCustomer(userRow),
        repairRequestsCount: 0,
        pendingRequestsCount: 0,
        quotationsCount: 0,
        ongoingOrdersCount: 0,
        completedOrdersCount: 0,
        firstInteractionAt: null,
        lastInteractionAt: null,
        hasOngoing: false,
        hasCompleted: false,
        hasPendingRequest: false,
        totalRequestsForSort: 0,
      };
      byCustomer.set(key, bucket);
    }
    return bucket;
  }

  for (const r of requests) {
    const bucket = ensureBucket(r.customer_user_id, r.users_repair_requests_customer_user_idTousers);
    if (!bucket) continue;
    bucket.repairRequestsCount += 1;
    bucket.totalRequestsForSort += 1;
    if (r.status === 'PENDING') {
      bucket.pendingRequestsCount += 1;
      bucket.hasPendingRequest = true;
    }
    updateInteractionBounds(bucket, r.created_at);
    updateInteractionBounds(bucket, r.updated_at);
  }

  for (const q of quotations) {
    const bucket = ensureBucket(q.customer_user_id, q.users_quotations_customer_user_idTousers);
    if (!bucket) continue;
    bucket.quotationsCount += 1;
    updateInteractionBounds(bucket, q.created_at);
    updateInteractionBounds(bucket, q.updated_at);
  }

  for (const o of orders) {
    const bucket = ensureBucket(o.customer_user_id, o.users_service_orders_customer_user_idTousers);
    if (!bucket) continue;
    if (CONTRACTOR_ONGOING_ORDER_STATUSES.has(o.status)) {
      bucket.ongoingOrdersCount += 1;
      bucket.hasOngoing = true;
    }
    if (o.status === 'CUSTOMER_ACCEPTED') {
      bucket.completedOrdersCount += 1;
      bucket.hasCompleted = true;
    }
    updateInteractionBounds(bucket, o.created_at);
    updateInteractionBounds(bucket, o.updated_at);
    if (o.completed_at) updateInteractionBounds(bucket, o.completed_at);
  }

  return applySearchFilterSortPaginate(Array.from(byCustomer.values()), query);
}

/**
 * Get customer detail & interaction history scoped to the authenticated contractor.
 */
async function getContractorCustomerDetail(contractorUserId, customerId) {
  const [contractorPk, customerPk] = await Promise.all([
    resolveUserPk(contractorUserId),
    resolveUserPk(customerId),
  ]);
  if (!contractorPk) throw new ApiError(401, 'Unauthorized');
  if (!customerPk) throw new ApiError(404, 'Customer not found');

  const [customerRow, requests, quotations, orders, payments] = await Promise.all([
    prisma.users.findUnique({
      where: { id: customerPk },
      select: {
        id: true,
        legacy_mongo_id: true,
        full_name: true,
        email: true,
        phone_number: true,
        avatar_url: true,
      },
    }),
    prisma.repair_requests.findMany({
      where: { contractor_user_id: contractorPk, customer_user_id: customerPk },
      orderBy: { created_at: 'desc' },
      include: {
        locations: { select: { formatted_address: true } },
        quotations: {
          where: { contractor_user_id: contractorPk },
          orderBy: { created_at: 'desc' },
          take: 1,
          select: { total_cost: true, status: true },
        },
      },
    }),
    prisma.quotations.findMany({
      where: { contractor_user_id: contractorPk, customer_user_id: customerPk },
      orderBy: { created_at: 'desc' },
      select: { id: true, status: true, total_cost: true, created_at: true, updated_at: true },
    }),
    prisma.service_orders.findMany({
      where: { contractor_user_id: contractorPk, customer_user_id: customerPk },
      orderBy: { created_at: 'desc' },
      include: {
        locations: { select: { formatted_address: true } },
        repair_requests: { select: { service_name_snapshot: true, category_snapshot: true } },
      },
    }),
    prisma.payments.findMany({
      where: { contractor_user_id: contractorPk, customer_user_id: customerPk },
      orderBy: { created_at: 'desc' },
      include: {
        service_orders: { select: { id: true, legacy_mongo_id: true, order_code: true } },
      },
    }),
  ]);

  if (!customerRow || (requests.length === 0 && quotations.length === 0 && orders.length === 0)) {
    throw new ApiError(404, 'Customer not found for this contractor');
  }

  const bounds = { firstInteractionAt: null, lastInteractionAt: null };
  for (const r of requests) {
    updateInteractionBounds(bounds, r.created_at);
    updateInteractionBounds(bounds, r.updated_at);
  }
  for (const q of quotations) {
    updateInteractionBounds(bounds, q.created_at);
    updateInteractionBounds(bounds, q.updated_at);
  }
  for (const o of orders) {
    updateInteractionBounds(bounds, o.created_at);
    updateInteractionBounds(bounds, o.updated_at);
    if (o.completed_at) updateInteractionBounds(bounds, o.completed_at);
  }

  return {
    customer: {
      ...sanitizeCustomer(customerRow),
      firstInteractionAt: bounds.firstInteractionAt ? bounds.firstInteractionAt.toISOString() : null,
      lastInteractionAt: bounds.lastInteractionAt ? bounds.lastInteractionAt.toISOString() : null,
    },
    summary: {
      repairRequestsCount: requests.length,
      pendingRequestsCount: requests.filter((r) => r.status === 'PENDING').length,
      quotationsCount: quotations.length,
      ongoingOrdersCount: orders.filter((o) => CONTRACTOR_ONGOING_ORDER_STATUSES.has(o.status)).length,
      completedOrdersCount: orders.filter((o) => o.status === 'CUSTOMER_ACCEPTED').length,
    },
    repairRequests: requests.map((r) => ({
      id: publicIdOf(r),
      code: `REQ-${String(r.id)}`,
      title: r.title,
      serviceName: r.service_name_snapshot || r.category_snapshot || '',
      category: r.category_snapshot || '',
      address: formatLocationAddress(r.locations),
      status: r.status,
      quotedAmount: r.quotations?.[0] ? toNumber(r.quotations[0].total_cost) : null,
      createdAt: r.created_at ? r.created_at.toISOString() : null,
    })),
    orders: orders.map((o) => ({
      id: publicIdOf(o),
      orderCode: o.order_code || `ORD-${String(o.id)}`,
      title: o.title,
      serviceName: o.repair_requests?.service_name_snapshot || o.repair_requests?.category_snapshot || '',
      address: formatLocationAddress(o.locations),
      amount: toNumber(o.amount),
      status: o.status,
      paymentStatus: o.payment_status,
      createdAt: o.created_at ? o.created_at.toISOString() : null,
      completedAt: o.completed_at ? o.completed_at.toISOString() : null,
    })),
    payments: payments.map((p) => ({
      id: publicIdOf(p),
      orderId: p.service_orders ? publicIdOf(p.service_orders) : '',
      orderCode: p.service_orders?.order_code || '',
      amount: toNumber(p.amount),
      paymentType: p.payment_type,
      status: p.status,
      paidAt: p.paid_at ? p.paid_at.toISOString() : null,
      refundedAt: p.refunded_at ? p.refunded_at.toISOString() : null,
      createdAt: p.created_at ? p.created_at.toISOString() : null,
    })),
  };
}

/**
 * List unique customers associated with the authenticated material store owner.
 */
async function listStoreCustomers(storeOwnerUserId, query = {}) {
  const ownerPk = await resolveUserPk(storeOwnerUserId);
  if (!ownerPk) throw new ApiError(401, 'Unauthorized');

  const store = await prisma.stores.findFirst({
    where: { owner_user_id: ownerPk },
    select: { id: true },
  });

  if (!store) {
    return applySearchFilterSortPaginate([], query);
  }

  const lists = await prisma.material_requirement_lists.findMany({
    where: {
      store_id: store.id,
      customer_user_id: { not: null },
    },
    select: {
      id: true,
      customer_user_id: true,
      status: true,
      created_at: true,
      updated_at: true,
      users_mrl_customer: {
        select: {
          id: true,
          legacy_mongo_id: true,
          full_name: true,
          email: true,
          phone_number: true,
          avatar_url: true,
        },
      },
      material_quotes: {
        where: { store_id: store.id },
        select: {
          id: true,
          status: true,
          created_at: true,
          updated_at: true,
        },
      },
    },
  });

  const byCustomer = new Map();

  for (const list of lists) {
    if (!list.customer_user_id || !list.users_mrl_customer) continue;
    const key = String(list.customer_user_id);
    let bucket = byCustomer.get(key);
    if (!bucket) {
      bucket = {
        ...sanitizeCustomer(list.users_mrl_customer),
        materialRequestsCount: 0,
        quotationsCount: 0,
        confirmedTransactionsCount: 0,
        pendingQuoteRequestsCount: 0,
        firstInteractionAt: null,
        lastInteractionAt: null,
        hasOngoing: false,
        hasCompleted: false,
        hasPendingRequest: false,
        totalRequestsForSort: 0,
      };
      byCustomer.set(key, bucket);
    }

    bucket.materialRequestsCount += 1;
    bucket.totalRequestsForSort += 1;

    if (list.status === 'SENT') {
      bucket.pendingQuoteRequestsCount += 1;
      bucket.hasPendingRequest = true;
    }
    if (STORE_ONGOING_MRL_STATUSES.has(list.status)) {
      bucket.hasOngoing = true;
    }
    if (STORE_CONFIRMED_MRL_STATUSES.has(list.status)) {
      bucket.confirmedTransactionsCount += 1;
    }
    if (list.status === 'COMPLETED') {
      bucket.hasCompleted = true;
    }

    updateInteractionBounds(bucket, list.created_at);
    updateInteractionBounds(bucket, list.updated_at);

    for (const q of list.material_quotes || []) {
      bucket.quotationsCount += 1;
      updateInteractionBounds(bucket, q.created_at);
      updateInteractionBounds(bucket, q.updated_at);
    }
  }

  return applySearchFilterSortPaginate(Array.from(byCustomer.values()), query);
}

/**
 * Get customer detail & material request/quote history scoped to the authenticated material store.
 */
async function getStoreCustomerDetail(storeOwnerUserId, customerId) {
  const [ownerPk, customerPk] = await Promise.all([
    resolveUserPk(storeOwnerUserId),
    resolveUserPk(customerId),
  ]);
  if (!ownerPk) throw new ApiError(401, 'Unauthorized');
  if (!customerPk) throw new ApiError(404, 'Customer not found');

  const store = await prisma.stores.findFirst({
    where: { owner_user_id: ownerPk },
    select: { id: true },
  });
  if (!store) throw new ApiError(404, 'Material store not found');

  const [customerRow, lists] = await Promise.all([
    prisma.users.findUnique({
      where: { id: customerPk },
      select: {
        id: true,
        legacy_mongo_id: true,
        full_name: true,
        email: true,
        phone_number: true,
        avatar_url: true,
      },
    }),
    prisma.material_requirement_lists.findMany({
      where: { store_id: store.id, customer_user_id: customerPk },
      orderBy: { created_at: 'desc' },
      include: {
        material_requirement_items: { select: { id: true, name: true } },
        repair_requests: {
          select: {
            id: true,
            locations: { select: { formatted_address: true } },
          },
        },
        material_quotes: {
          where: { store_id: store.id },
          orderBy: { created_at: 'desc' },
          include: {
            material_quote_items: {
              select: { available_qty: true, unit_price: true },
            },
          },
        },
      },
    }),
  ]);

  if (!customerRow || lists.length === 0) {
    throw new ApiError(404, 'Customer not found for this material store');
  }

  const bounds = { firstInteractionAt: null, lastInteractionAt: null };
  const materialQuotes = [];

  for (const list of lists) {
    updateInteractionBounds(bounds, list.created_at);
    updateInteractionBounds(bounds, list.updated_at);
    for (const q of list.material_quotes || []) {
      updateInteractionBounds(bounds, q.created_at);
      updateInteractionBounds(bounds, q.updated_at);
      const itemsSubtotal = (q.material_quote_items || []).reduce(
        (sum, row) => sum + toNumber(row.available_qty) * toNumber(row.unit_price),
        0
      );
      const deliveryFee = toNumber(q.delivery_fee);
      materialQuotes.push({
        id: publicIdOf(q),
        listId: publicIdOf(list),
        listCode: `MRL-${String(list.id)}`,
        listTitle: list.title || list.material_requirement_items?.[0]?.name || '',
        itemsCount: (q.material_quote_items || []).length,
        deliveryFee,
        totalAmount: itemsSubtotal + deliveryFee,
        status: q.status,
        createdAt: q.created_at ? q.created_at.toISOString() : null,
      });
    }
  }

  return {
    customer: {
      ...sanitizeCustomer(customerRow),
      firstInteractionAt: bounds.firstInteractionAt ? bounds.firstInteractionAt.toISOString() : null,
      lastInteractionAt: bounds.lastInteractionAt ? bounds.lastInteractionAt.toISOString() : null,
    },
    summary: {
      materialRequestsCount: lists.length,
      pendingQuoteCount: lists.filter((l) => l.status === 'SENT').length,
      quotedCount: lists.filter((l) => l.status === 'QUOTED').length,
      confirmedCount: lists.filter((l) => STORE_CONFIRMED_MRL_STATUSES.has(l.status)).length,
      completedCount: lists.filter((l) => l.status === 'COMPLETED').length,
    },
    materialRequests: lists.map((list) => {
      const latestQuote = list.material_quotes?.[0] || null;
      const quoteItemsTotal = latestQuote
        ? (latestQuote.material_quote_items || []).reduce(
            (sum, row) => sum + toNumber(row.available_qty) * toNumber(row.unit_price),
            0
          )
        : 0;
      const quoteTotal = latestQuote ? quoteItemsTotal + toNumber(latestQuote.delivery_fee) : null;
      const firstItemName = list.material_requirement_items?.[0]?.name || '';
      const displayName =
        list.title ||
        (firstItemName
          ? list.material_requirement_items.length > 1
            ? `${firstItemName} (+${list.material_requirement_items.length - 1})`
            : firstItemName
          : '');
      return {
        id: publicIdOf(list),
        code: `MRL-${String(list.id)}`,
        title: displayName,
        itemsCount: (list.material_requirement_items || []).length,
        sourceType: list.repair_request_id ? 'CONTRACTOR' : 'CUSTOMER',
        address: formatLocationAddress(list.repair_requests?.locations),
        status: list.status,
        quoteTotal,
        quoteStatus: latestQuote?.status || null,
        createdAt: list.created_at ? list.created_at.toISOString() : null,
      };
    }),
    materialQuotes,
  };
}

module.exports = {
  listContractorCustomers,
  getContractorCustomerDetail,
  listStoreCustomers,
  getStoreCustomerDetail,
  applySearchFilterSortPaginate,
};
