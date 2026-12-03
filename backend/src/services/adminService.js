const { VERIFICATION_STATUS } = require('../models/ContractorProfile');
const { ContractorProfile, Store, loadUser, updateUser, findUsersByIds } = require('../repositories/partnerAccess');
const { USER_STATUS, ROLES } = require('../models/User');
const { userRepository } = require('../repositories/userRepository');
const { STORE_TYPE, STORE_STATUS } = require('../models/Store');
const { Order, Review, Complaint } = require('../repositories/commerceAccess');
const { RepairRequest } = require('../repositories/conversationAccess');
const { ApiError } = require('../utils/ApiError');
const { writeAudit, listAudit, AUDIT_ACTION } = require('./auditService');
const analyticsService = require('./analyticsService');
const { sendPartnerApprovedEmail } = require('../providers/emailProvider');
const catalogService = require('./catalogService');
const serviceService = require('./serviceService');
const { seedPublicProfile, publicSnapshots } = require('./publicProfileService');
const commissionService = require('./commissionService');
const materialCategoryService = require('./material-category.service');
const activationService = require('./activation.service');
const contractorEkycService = require('./contractorEkycService');
const { assertCanReadVerificationDoc } = require('../utils/verification-docs');
const verificationStorage = require('./verificationStorage');
const { normalizeWeeklyHours, summarizeWeeklyHours, hoursStatus, toOperatingHours } = require('../utils/weeklyHours');
const { parsePagination, buildPaginationMeta } = require('../utils/pagination');
const { prisma } = require('../config/prisma');
const materialRequirementRepo = require('../repositories/materialRequirement.postgres');
const { ORDER_STATUS } = require('../models/Order');

function customerPublic(user, city = '') {
  return {
    ...user.toPublic(),
    city: city || '',
  };
}

async function customerLocations(userIds) {
  const requests = await RepairRequest.find({ customerId: { $in: userIds } })
    .select('customerId address')
    .sort({ createdAt: -1 });
  const byUser = new Map();
  for (const row of requests) {
    const key = String(row.customerId);
    if (!byUser.has(key) && row.address) byUser.set(key, row.address);
  }
  return byUser;
}

async function listCustomers() {
  const users = await userRepository.listByRole(ROLES.CUSTOMER);
  const locations = await customerLocations(users.map((user) => user._id));
  return users.map((user) => customerPublic(user, locations.get(String(user._id))));
}

async function getCustomer(id) {
  const user = await userRepository.findById(id);
  if (!user || user.role !== ROLES.CUSTOMER) {
    throw new ApiError(404, 'Customer not found');
  }
  const [orders, reviews, complaints, locations] = await Promise.all([
    Order.find({ customerId: user._id }).sort({ createdAt: -1 }),
    Review.find({ customerId: user._id }).sort({ createdAt: -1 }),
    Complaint.find({ createdBy: user._id }).sort({ createdAt: -1 }),
    customerLocations([user._id]),
  ]);
  return {
    user: customerPublic(user, locations.get(String(user._id))),
    orders: orders.map((row) => row.toPublic()),
    reviews: reviews.map((row) => row.toPublic()),
    complaints: complaints.map((row) => row.toPublic()),
  };
}

async function listVerifications(status, query = {}) {
  const { page, limit, skip } = parsePagination(query);
  const filter = {};
  if (status && status !== 'ALL') filter.verificationStatus = status;

  const [total, profiles] = await Promise.all([
    ContractorProfile.countDocuments(filter),
    ContractorProfile.find(filter).sort({ submittedAt: -1, updatedAt: -1 }).skip(skip).limit(limit),
  ]);
  const ownerIds = profiles.map((profile) => String(profile.userId || '')).filter(Boolean);
  const [users, stores, ekycByUser] = await Promise.all([
    findUsersByIds(ownerIds),
    ownerIds.length ? Store.find({ contractorId: { $in: ownerIds } }) : [],
    contractorEkycService.publicByUserIds(ownerIds),
  ]);
  const userById = new Map(users.map((user) => [String(user._id), user]));
  for (const profile of profiles) {
    const user = userById.get(String(profile.userId || ''));
    if (!user) continue;
    profile.userId = {
      _id: user._id,
      name: user.name,
      email: user.email,
      phone: user.phone,
      avatar: user.avatar,
      status: user.status,
      role: user.role,
    };
  }
  const storeByOwner = new Map(stores.map((store) => [String(store.contractorId), store]));
  const categoryProfiles = profiles.filter((profile) => {
    const ownerId = String(profile.userId?._id || profile.userId || '');
    const store = storeByOwner.get(ownerId);
    return profile.userId?.role === ROLES.MATERIAL_STORE_OWNER || store?.storeType === STORE_TYPE.MATERIALS;
  });
  const categoriesByProfile = categoryProfiles.length
    ? await materialCategoryService.selectionsForProfiles(categoryProfiles, { includeAll: true })
    : new Map();
  const entries = profiles.map((profile) => {
    const ownerId = String(profile.userId?._id || profile.userId || '');
    return {
      userId: ownerId,
      profile,
      user: profile.userId?._id ? profile.userId : null,
      store: storeByOwner.get(ownerId) || null,
    };
  });
  const [snapshots, readiness] = await Promise.all([
    publicSnapshots(ownerIds, stores),
    activationService.readinessForLoaded(entries, categoriesByProfile),
  ]);

  const items = profiles.map((profile) => {
    const published = profile.toPublic();
    const ownerId = String(profile.userId?._id || profile.userId || '');
    if (profile.userId?.role === ROLES.MATERIAL_STORE_OWNER) {
      const categories = categoriesByProfile.get(String(profile._id));
      if (categories) published.materialCategories = categories;
    }
    const snapshot = snapshots.get(ownerId);
    if (snapshot) published.publicProfile = snapshot;
    return {
      ...published,
      activation: ownerId ? readiness.get(ownerId) || null : null,
      ekyc: ekycByUser.get(ownerId) || null,
      user: profile.userId?._id
        ? {
            id: profile.userId._id,
            name: profile.userId.name,
            email: profile.userId.email,
            phone: profile.userId.phone,
            avatar: profile.userId.avatar,
            status: profile.userId.status,
            role: profile.userId.role,
          }
        : null,
    };
  });
  const pagination = buildPaginationMeta(total, page, limit);
  if (!query || (!query.page && !query.limit)) {
    items.pagination = pagination;
    return items;
  }
  return { items, pagination };
}

function publicStoreSummary(store, weeklyHours) {
  if (!store) return null;
  const pub = store.toPublic();
  const hours = normalizeWeeklyHours(weeklyHours);
  return {
    id: pub.id,
    name: pub.name,
    description: pub.description,
    phone: pub.phone,
    address: pub.address,
    city: pub.city,
    storeType: pub.storeType,
    coverImage: pub.coverImage,
    avatar: pub.avatar,
    logo: pub.logo,
    gallery: pub.gallery || [],
    crewPhotos: pub.crewPhotos || [],
    showroomNote: pub.showroomNote,
    deliveryNote: pub.deliveryNote,
    deliveryEnabled: Boolean(pub.deliveryEnabled),
    serviceAreas: pub.serviceAreas || [],
    serviceRadiusKm: pub.serviceRadiusKm,
    openingHours: hours.configured ? summarizeWeeklyHours(hours) : '',
    weeklyHours: hours,
    operatingHours: toOperatingHours(hours),
    hoursStatus: hoursStatus(hours),
    status: pub.status,
    rating: pub.rating,
    reviewCount: pub.reviewCount,
    materialRating: pub.materialRating,
    materialReviewCount: pub.materialReviewCount,
    lat: pub.lat,
    lng: pub.lng,
  };
}

function publicMaterialSummary(row) {
  const pub = row.toPublic();
  return {
    id: pub.id,
    name: pub.name,
    category: pub.category,
    unit: pub.unit,
    price: pub.price,
    image: pub.image,
    isActive: pub.isActive,
    saleState: pub.saleState,
  };
}

async function getVerification(id) {
  const profile = await ContractorProfile.findById(id).populate(
    'userId',
    'name email phone avatar status role'
  );
  if (!profile) throw new ApiError(404, 'Partner application not found');
  const { Service, Material } = require('../repositories/offeringAccess');
  const userId = profile.userId?._id || profile.userId;
  const offerings = userId ? await Service.find({ contractorId: userId }).select('catalogKey name completionStatus') : [];
  const completionByKey = new Map();
  for (const offering of offerings) {
    if (offering.catalogKey) completionByKey.set(String(offering.catalogKey), offering.completionStatus);
    if (offering.name) completionByKey.set(String(offering.name), offering.completionStatus);
  }
  const published = profile.toPublic();
  const categoriesByProfile = await materialCategoryService.selectionsForProfiles([profile]);
  const categories = categoriesByProfile.get(String(profile._id));
  if (categories) published.materialCategories = categories;
  const snapshots = await publicSnapshots([profile.userId?._id || profile.userId]);
  const snapshot = snapshots.get(String(profile.userId?._id || profile.userId || ''));
  if (snapshot) published.publicProfile = snapshot;
  const activation = userId ? await activationService.getActivationReadiness(userId) : null;
  const ekycMap = userId ? await contractorEkycService.publicByUserIds([userId]) : new Map();
  const store = userId ? await Store.findOne({ contractorId: userId }) : null;
  const isMaterialOwner =
    profile.userId?.role === ROLES.MATERIAL_STORE_OWNER || store?.storeType === STORE_TYPE.MATERIALS;
  const materialRows =
    store && isMaterialOwner ? await Material.find({ storeId: store._id }).sort({ createdAt: -1 }).limit(40) : [];

  return {
    activation,
    ekyc: ekycMap.get(String(userId)) || null,
    ...published,
    services: (published.services || []).map((item) => ({
      ...item,
      completionStatus: completionByKey.get(String(item.serviceId || '')) || completionByKey.get(String(item.name || '')) || null,
    })),
    store: publicStoreSummary(store, profile.weeklyHours),
    materials: materialRows.map(publicMaterialSummary),
    user: profile.userId
      ? {
          id: profile.userId._id,
          name: profile.userId.name,
          email: profile.userId.email,
          phone: profile.userId.phone,
          avatar: profile.userId.avatar,
          status: profile.userId.status,
          role: profile.userId.role,
        }
      : null,
  };
}

async function openDocumentFile(profileId, documentId, actor) {
  const profile = await ContractorProfile.findById(profileId);
  if (!profile) throw new ApiError(404, 'Partner application not found');
  assertCanReadVerificationDoc({
    role: actor?.role || 'ADMIN',
    userId: actor?.id || actor?.userId,
    ownerId: String(profile.userId),
  });
  const doc = (profile.documents || []).find((item) => String(item._id) === String(documentId));
  if (!doc) throw new ApiError(404, 'Document not found');
  const ekycUrl = String(doc.url || '');
  if (ekycUrl.startsWith('private:ekyc:')) {
    return contractorEkycService.openForAdmin(profileId, ekycUrl.slice('private:ekyc:'.length));
  }
  return verificationStorage.openFromUrl(doc.url, doc.mimeType);
}

async function approve(id, adminId) {
  const profile = await ContractorProfile.findById(id);
  if (!profile) throw new ApiError(404, 'Partner application not found');
  if (profile.verificationStatus !== VERIFICATION_STATUS.SUBMITTED) {
    throw new ApiError(409, 'Only submitted applications can be approved');
  }

  const approvalDate = new Date();
  profile.verificationStatus = VERIFICATION_STATUS.APPROVED;
  profile.reviewedAt = approvalDate;
  profile.reviewedBy = adminId;
  profile.rejectionReason = '';
  profile.locationApprovedAt = approvalDate;
  await profile.save();
  try {
    await contractorEkycService.recordAdminDecision(profile.userId, adminId, 'APPROVE');
  } catch (err) {
    console.error('[ekyc] admin decision was not recorded');
  }

  const user = await updateUser(profile.userId, {
    status: USER_STATUS.ACTIVE,
    profileStatus: 'APPROVED',
  });
  const storeType = user?.role === ROLES.MATERIAL_STORE_OWNER ? STORE_TYPE.MATERIALS : STORE_TYPE.SERVICES;

  const rawLat = profile.lat !== undefined && profile.lat !== null ? profile.lat : profile.latitude;
  const rawLng = profile.lng !== undefined && profile.lng !== null ? profile.lng : profile.longitude;
  const hasCoordinates = rawLat != null && rawLng != null && Number.isFinite(Number(rawLat)) && Number.isFinite(Number(rawLng));
  const approvedLat = hasCoordinates ? Number(rawLat) : null;
  const approvedLng = hasCoordinates ? Number(rawLng) : null;

  const storeLocationData = hasCoordinates
    ? {
        location: { type: 'Point', coordinates: [approvedLng, approvedLat] },
        lat: approvedLat,
        lng: approvedLng,
        locationConfirmed: true,
        locationSource: profile.locationSource || 'VIETMAP_PLACE',
        locationConfirmedAt: profile.locationConfirmedAt || approvalDate,
        locationApprovedAt: approvalDate,
        providerRefId: profile.providerRefId || null,
      }
    : {
        locationApprovedAt: approvalDate,
      };

  const existing = await Store.findOne({ contractorId: profile.userId });
  if (!existing) {
    await Store.create({
      contractorId: profile.userId,
      name: profile.businessName || 'BuildMate partner',
      address: profile.address || '',
      city: profile.city || 'Can Tho',
      description: profile.description || '',
      storeType,
      status: STORE_STATUS.INACTIVE,
      verified: true,
      ...storeLocationData,
    });
  } else {
    existing.storeType = storeType;
    existing.status = STORE_STATUS.INACTIVE;
    existing.verified = true;
    if (profile.businessName) existing.name = profile.businessName;
    if (profile.address) existing.address = profile.address;
    if (profile.city) existing.city = profile.city;
    if (hasCoordinates) {
      existing.location = { type: 'Point', coordinates: [approvedLng, approvedLat] };
      existing.lat = approvedLat;
      existing.lng = approvedLng;
      existing.locationConfirmed = true;
      existing.locationSource = profile.locationSource || 'VIETMAP_PLACE';
      existing.locationConfirmedAt = profile.locationConfirmedAt || approvalDate;
      existing.locationApprovedAt = approvalDate;
      existing.providerRefId = profile.providerRefId || null;
    } else {
      existing.locationApprovedAt = approvalDate;
    }
    await existing.save();
  }
  const liveStore = existing || (await Store.findOne({ contractorId: profile.userId }));
  if (liveStore && storeType !== STORE_TYPE.MATERIALS) {
    await seedPublicProfile(liveStore, profile);
  }
  if (storeType === STORE_TYPE.SERVICES && liveStore) {
    await catalogService.syncCustomStatuses(profile);
    await serviceService.ensureContractorOfferings(liveStore, profile);
  }
  await writeAudit({
    actorId: adminId,
    actorRole: 'ADMIN',
    action: AUDIT_ACTION.ADMIN_APPROVE,
    entityType: 'ContractorProfile',
    entityId: profile._id,
    meta: { userId: String(profile.userId), businessName: profile.businessName },
  });
  if (user?.email) {
    try {
      await sendPartnerApprovedEmail({
        to: user.email,
        name: user.name,
        language: user.preferredLanguage === 'en' ? 'en' : 'vi',
      });
    } catch (err) {
      console.error('[email] partner approval failed', err);
    }
  }
  return getVerification(id);
}

async function reject(id, adminId, reason) {
  const profile = await ContractorProfile.findById(id);
  if (!profile) throw new ApiError(404, 'Partner application not found');
  if (profile.verificationStatus !== VERIFICATION_STATUS.SUBMITTED) {
    throw new ApiError(409, 'Only submitted applications can be rejected');
  }

  profile.verificationStatus = VERIFICATION_STATUS.REJECTED;
  profile.reviewedAt = new Date();
  profile.reviewedBy = adminId;
  profile.rejectionReason = reason;
  profile.locationApprovedAt = null;
  await profile.save();
  try {
    await contractorEkycService.recordAdminDecision(profile.userId, adminId, 'REJECT', reason);
  } catch (err) {
    console.error('[ekyc] admin decision was not recorded');
  }

  await updateUser(profile.userId, {
    status: USER_STATUS.PENDING_VERIFICATION,
    profileStatus: 'REJECTED',
  });
  await Store.findOneAndUpdate(
    { contractorId: profile.userId },
    { status: STORE_STATUS.DRAFT, verified: false, locationApprovedAt: null }
  );
  await writeAudit({
    actorId: adminId,
    actorRole: 'ADMIN',
    action: AUDIT_ACTION.ADMIN_REJECT,
    entityType: 'ContractorProfile',
    entityId: profile._id,
    meta: { userId: String(profile.userId), reason },
  });
  return getVerification(id);
}

async function listRepairOrders(query = {}, paginationOpts = null) {
  const { page, limit, skip } = paginationOpts || parsePagination(query, 20, 200);
  const isPaginated = Boolean(paginationOpts || (query && (query.page || query.limit)));

  const allRows = await Order.find({});
  let statsScope = allRows;

  // Search filter
  if (query.search && query.search.trim()) {
    const term = query.search.trim().toLowerCase();
    statsScope = statsScope.filter((o) => {
      const code = String(o.orderCode || '').toLowerCase();
      const title = String(o.title || '').toLowerCase();
      const cust = String(o.customerName || o.customer?.name || '').toLowerCase();
      const cont = String(o.contractorName || o.contractor?.businessName || o.contractor?.name || '').toLowerCase();
      return code.includes(term) || title.includes(term) || cust.includes(term) || cont.includes(term);
    });
  }

  // Date range filter
  if (query.fromDate) {
    const fromTime = new Date(`${query.fromDate}T00:00:00.000Z`).getTime();
    if (!isNaN(fromTime)) {
      statsScope = statsScope.filter((o) => new Date(o.createdAt).getTime() >= fromTime);
    }
  }
  if (query.toDate) {
    const toTime = new Date(`${query.toDate}T23:59:59.999Z`).getTime();
    if (!isNaN(toTime)) {
      statsScope = statsScope.filter((o) => new Date(o.createdAt).getTime() <= toTime);
    }
  }

  const repairTotal = statsScope.length;
  const repairCompleted = statsScope.filter((o) => o.status === ORDER_STATUS.CUSTOMER_ACCEPTED).length;
  const repairCancelled = statsScope.filter((o) => o.status === ORDER_STATUS.CANCELLED).length;

  let filteredRows = statsScope;
  if (query.status && query.status !== 'ALL') {
    if (query.status === 'COMPLETED') {
      filteredRows = filteredRows.filter((o) => o.status === ORDER_STATUS.CUSTOMER_ACCEPTED);
    } else if (query.status === 'CANCELLED') {
      filteredRows = filteredRows.filter((o) => o.status === ORDER_STATUS.CANCELLED);
    } else if (query.status === 'IN_PROGRESS') {
      filteredRows = filteredRows.filter((o) =>
        [ORDER_STATUS.STARTED, ORDER_STATUS.REPAIR_COMPLETED, ORDER_STATUS.CONFIRMED, ORDER_STATUS.QUOTATION_ACCEPTED].includes(o.status)
      );
    } else {
      filteredRows = filteredRows.filter((o) => o.status === query.status);
    }
  }

  const sortOldest = String(query.sort).toLowerCase() === 'oldest';
  filteredRows.sort((a, b) => {
    const tA = new Date(a.createdAt).getTime();
    const tB = new Date(b.createdAt).getTime();
    return sortOldest ? tA - tB : tB - tA;
  });

  const total = filteredRows.length;
  const pagedRows = isPaginated ? filteredRows.slice(skip, skip + limit) : filteredRows.slice(0, 200);
  const items = pagedRows.map((row) => (typeof row.toPublic === 'function' ? row.toPublic() : row));
  const pagination = buildPaginationMeta(total, page, limit);

  const result = {
    items,
    pagination,
    statistics: {
      total: repairTotal,
      completed: repairCompleted,
      cancelled: repairCancelled,
    },
  };

  if (!isPaginated) {
    items.pagination = pagination;
    items.statistics = result.statistics;
    return items;
  }
  return result;
}

async function listMaterialOrders(query, { page, limit, skip }) {
  const baseCondition = `
    (
      mrl.status IN ('CONFIRMED', 'DELIVERED', 'COMPLETED')
      OR (mrl.status = 'CANCELLED' AND (mrl.confirmed_at IS NOT NULL OR EXISTS (SELECT 1 FROM material_quotes mq WHERE mq.list_id = mrl.id AND mq.status = 'ACCEPTED')))
    )
  `;

  const whereClauses = [baseCondition];
  const params = [];
  let paramIdx = 1;

  if (query.status && query.status !== 'ALL') {
    whereClauses.push(`mrl.status = $${paramIdx++}`);
    params.push(query.status);
  }

  if (query.search && query.search.trim()) {
    const term = `%${query.search.trim()}%`;
    whereClauses.push(`(
      ('MR-' || UPPER(SUBSTRING(COALESCE(mrl.legacy_mongo_id, mrl.id::text) FROM GREATEST(1, LENGTH(COALESCE(mrl.legacy_mongo_id, mrl.id::text)) - 5) FOR 6))) ILIKE $${paramIdx}
      OR COALESCE(mrl.title, rr.title, '') ILIKE $${paramIdx}
      OR cust.full_name ILIKE $${paramIdx}
      OR st.name ILIKE $${paramIdx}
    )`);
    params.push(term);
    paramIdx++;
  }

  if (query.fromDate) {
    whereClauses.push(`mrl.created_at >= $${paramIdx++}::timestamptz`);
    params.push(`${query.fromDate}T00:00:00.000Z`);
  }

  if (query.toDate) {
    whereClauses.push(`mrl.created_at <= $${paramIdx++}::timestamptz`);
    params.push(`${query.toDate}T23:59:59.999Z`);
  }

  const whereSql = whereClauses.join(' AND ');
  const sortDirection = String(query.sort).toLowerCase() === 'oldest' ? 'ASC' : 'DESC';

  const statsSql = `
    SELECT
      COUNT(*)::int AS total,
      COUNT(*) FILTER (WHERE mrl.status = 'COMPLETED')::int AS completed,
      COUNT(*) FILTER (WHERE mrl.status = 'CANCELLED')::int AS cancelled
    FROM material_requirement_lists mrl
    LEFT JOIN repair_requests rr ON rr.id = mrl.repair_request_id
    JOIN users cust ON cust.id = COALESCE(mrl.customer_user_id, rr.customer_user_id)
    LEFT JOIN stores st ON st.id = mrl.store_id
    WHERE ${whereSql}
  `;

  const dataSql = `
    SELECT
      mrl.id,
      mrl.legacy_mongo_id,
      mrl.title,
      rr.title AS request_title,
      mrl.status,
      mrl.confirmed_at,
      mrl.store_completed_at,
      mrl.store_confirm_method,
      mrl.customer_completed_at,
      mrl.customer_confirm_method,
      mrl.completed_at,
      mrl.created_at,
      mrl.updated_at,
      cust.legacy_mongo_id AS customer_legacy_id,
      cust.id AS customer_user_id,
      cust.full_name AS customer_name,
      cust.phone_number AS customer_phone,
      cust.email AS customer_email,
      st.legacy_mongo_id AS store_legacy_id,
      st.id AS store_id,
      st.name AS store_name,
      st.phone AS store_phone,
      loc.formatted_address AS site_address,
      st_loc.formatted_address AS store_address
    FROM material_requirement_lists mrl
    LEFT JOIN repair_requests rr ON rr.id = mrl.repair_request_id
    JOIN users cust ON cust.id = COALESCE(mrl.customer_user_id, rr.customer_user_id)
    LEFT JOIN locations loc ON loc.id = rr.location_id
    LEFT JOIN stores st ON st.id = mrl.store_id
    LEFT JOIN locations st_loc ON st_loc.id = st.location_id
    WHERE ${whereSql}
    ORDER BY mrl.created_at ${sortDirection}
    LIMIT $${paramIdx++} OFFSET $${paramIdx++}
  `;

  const [statsRows, rows] = await Promise.all([
    prisma.$queryRawUnsafe(statsSql, ...params),
    prisma.$queryRawUnsafe(dataSql, ...params, limit, skip),
  ]);

  const stats = statsRows[0] || { total: 0, completed: 0, cancelled: 0 };
  const total = stats.total || 0;
  const pagination = buildPaginationMeta(total, page, limit);

  const items = [];
  for (const row of rows) {
    const listPk = row.id;
    const quotes = await prisma.$queryRawUnsafe(`
      SELECT mq.id, mq.delivery_fee, mq.status
      FROM material_quotes mq
      WHERE mq.list_id = $1::bigint
      ORDER BY (CASE WHEN mq.status = 'ACCEPTED' THEN 0 ELSE 1 END), mq.created_at DESC
      LIMIT 1
    `, listPk);

    let materialAmount = 0;
    let deliveryFee = 0;
    let totalAmount = 0;
    let itemsCount = 0;

    if (quotes[0]) {
      deliveryFee = Math.round(Number(quotes[0].delivery_fee) || 0);
      const quoteItems = await prisma.$queryRawUnsafe(`
        SELECT mqi.unit_price, mqi.available_qty, mri.quantity
        FROM material_quote_items mqi
        JOIN material_requirement_items mri ON mri.id = mqi.requirement_item_id
        WHERE mqi.quote_id = $1::bigint
      `, quotes[0].id);

      itemsCount = quoteItems.length;
      for (const item of quoteItems) {
        const qty = Number(item.available_qty != null ? item.available_qty : item.quantity) || 0;
        const price = Math.round(Number(item.unit_price) || 0);
        materialAmount += qty * price;
      }
      totalAmount = materialAmount + deliveryFee;
    }

    const legacyId = row.legacy_mongo_id || String(row.id);
    const requestCode = `MR-${legacyId.slice(-6).toUpperCase()}`;

    items.push({
      id: legacyId,
      _id: legacyId,
      orderCode: requestCode,
      requestCode,
      title: row.title || row.request_title || 'Yêu cầu vật liệu',
      customerId: row.customer_legacy_id || String(row.customer_user_id || ''),
      customerName: row.customer_name || 'Khách hàng',
      customerPhone: row.customer_phone || '',
      customerEmail: row.customer_email || '',
      storeId: row.store_legacy_id || (row.store_id ? String(row.store_id) : ''),
      storeName: row.store_name || 'Cửa hàng vật liệu',
      storePhone: row.store_phone || '',
      siteAddress: row.site_address || '',
      storeAddress: row.store_address || '',
      amount: totalAmount,
      totalAmount,
      materialAmount,
      deliveryFee,
      itemsCount,
      status: row.status,
      confirmedAt: row.confirmed_at,
      storeCompletedAt: row.store_completed_at,
      storeConfirmMethod: row.store_confirm_method,
      customerCompletedAt: row.customer_completed_at,
      customerConfirmMethod: row.customer_confirm_method,
      completedAt: row.completed_at,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    });
  }

  return {
    items,
    pagination,
    statistics: {
      total: stats.total || 0,
      completed: stats.completed || 0,
      cancelled: stats.cancelled || 0,
    },
  };
}

async function listOrders(query = {}) {
  const orderType = String(query.orderType || 'REPAIR').toUpperCase();
  const { page, limit, skip } = parsePagination(query, 20, 200);

  if (query.fromDate && query.toDate) {
    const from = new Date(query.fromDate);
    const to = new Date(query.toDate);
    if (!isNaN(from.getTime()) && !isNaN(to.getTime()) && from > to) {
      throw new ApiError(400, 'Từ ngày không được lớn hơn Đến ngày');
    }
  }

  if (orderType === 'MATERIAL') {
    return listMaterialOrders(query, { page, limit, skip });
  }
  return listRepairOrders(query, { page, limit, skip });
}

async function getMaterialOrderDetail(id) {
  const mrl = await materialRequirementRepo.findByPublicId(id);
  if (!mrl) {
    throw new ApiError(404, 'Material order not found');
  }

  const validStatuses = ['CONFIRMED', 'DELIVERED', 'COMPLETED', 'CANCELLED'];
  if (!validStatuses.includes(mrl.status)) {
    throw new ApiError(404, 'Material order not found');
  }
  if (mrl.status === 'CANCELLED' && !mrl.confirmedAt && !mrl.quotes?.some((q) => q.status === 'ACCEPTED')) {
    throw new ApiError(404, 'Material order not found');
  }

  const acceptedQuote = mrl.quotes?.find((q) => q.status === 'ACCEPTED') || mrl.quotes?.[0] || null;

  let materialAmount = 0;
  const quoteItems = [];
  if (acceptedQuote && Array.isArray(acceptedQuote.items)) {
    for (const qItem of acceptedQuote.items) {
      const originalReq = mrl.items?.find((it) => String(it.id) === String(qItem.itemId)) || null;
      const qty = Number(qItem.availableQty != null ? qItem.availableQty : (originalReq?.quantity ?? qItem.quantity)) || 0;
      const unitPrice = Math.round(Number(qItem.unitPrice) || 0);
      const lineTotal = qty * unitPrice;
      materialAmount += lineTotal;

      quoteItems.push({
        id: qItem.id,
        itemId: qItem.itemId,
        name: qItem.name || originalReq?.name || 'Vật liệu',
        specification: originalReq?.specification || '',
        quantity: originalReq?.quantity ?? qItem.quantity,
        availableQty: qItem.availableQty != null ? qItem.availableQty : qty,
        unit: qItem.unit || originalReq?.unit || '',
        unitPrice,
        lineTotal,
        note: qItem.note || '',
      });
    }
  }

  const deliveryFee = acceptedQuote ? Math.round(Number(acceptedQuote.deliveryFee) || 0) : 0;
  const totalAmount = materialAmount + deliveryFee;

  let customerPhone = '';
  let customerEmail = '';
  if (mrl.customerId) {
    try {
      const custRows = await prisma.$queryRawUnsafe(
        'SELECT phone_number, email FROM users WHERE id = $1::bigint OR legacy_mongo_id = $2 LIMIT 1',
        /^\d+$/.test(mrl.customerId) ? mrl.customerId : null,
        mrl.customerId
      );
      if (custRows[0]) {
        customerPhone = custRows[0].phone_number || '';
        customerEmail = custRows[0].email || '';
      }
    } catch (_err) {}
  }

  let storePhone = '';
  let storeAddress = mrl.storeAddress || '';
  if (mrl.storeId) {
    try {
      const storeRows = await prisma.$queryRawUnsafe(
        'SELECT phone, st_loc.formatted_address FROM stores st LEFT JOIN locations st_loc ON st_loc.id = st.location_id WHERE st.id = $1::bigint OR st.legacy_mongo_id = $2 LIMIT 1',
        /^\d+$/.test(mrl.storeId) ? mrl.storeId : null,
        mrl.storeId
      );
      if (storeRows[0]) {
        storePhone = storeRows[0].phone || '';
        if (storeRows[0].formatted_address) storeAddress = storeRows[0].formatted_address;
      }
    } catch (_err) {}
  }

  let review = null;
  try {
    const listPk = await materialRequirementRepo.listPkByPublicId(id);
    if (listPk) {
      const reviewRows = await prisma.$queryRawUnsafe(`
        SELECT r.id, r.rating, r.comment, r.created_at, cust.full_name AS customer_name
        FROM reviews r
        LEFT JOIN users cust ON cust.id = r.customer_user_id
        WHERE r.material_requirement_list_id = $1::bigint
        ORDER BY r.created_at DESC
        LIMIT 1
      `, listPk);

      if (reviewRows[0]) {
        const rev = reviewRows[0];
        const mediaRows = await prisma.$queryRawUnsafe(
          'SELECT file_url FROM review_media WHERE review_id = $1::bigint ORDER BY sort_order ASC, id ASC',
          rev.id
        );
        review = {
          id: String(rev.id),
          rating: Number(rev.rating) || 5,
          comment: rev.comment || '',
          images: (mediaRows || []).map((m) => m.file_url),
          customerName: rev.customer_name || mrl.customerName,
          createdAt: rev.created_at,
        };
      }
    }
  } catch (_err) {}

  return {
    id: mrl.id,
    _id: mrl.id,
    orderCode: mrl.requestCode,
    requestCode: mrl.requestCode,
    title: mrl.title || mrl.requestTitle || 'Yêu cầu vật liệu',
    status: mrl.status,
    customer: {
      id: mrl.customerId,
      name: mrl.customerName,
      phone: customerPhone,
      email: customerEmail,
    },
    store: {
      id: mrl.storeId,
      name: mrl.storeName,
      phone: storePhone,
      address: storeAddress,
    },
    siteAddress: mrl.siteAddress || storeAddress,
    quote: acceptedQuote ? {
      id: acceptedQuote.id,
      status: acceptedQuote.status,
      items: quoteItems,
      materialAmount,
      deliveryFee,
      totalAmount,
      distanceKm: acceptedQuote.distanceKm,
      note: acceptedQuote.note,
      createdAt: acceptedQuote.createdAt,
      acceptedAt: acceptedQuote.acceptedAt,
    } : null,
    completion: {
      confirmedAt: mrl.confirmedAt,
      storeCompletedAt: mrl.storeCompletedAt,
      storeConfirmMethod: mrl.storeConfirmMethod,
      customerCompletedAt: mrl.customerCompletedAt,
      customerConfirmMethod: mrl.customerConfirmMethod,
      completedAt: mrl.completedAt,
    },
    review,
    createdAt: mrl.createdAt,
    updatedAt: mrl.updatedAt,
  };
}

async function adminStats() {
  const [pending, approved, rejected, draft] = await Promise.all([
    ContractorProfile.countDocuments({ verificationStatus: VERIFICATION_STATUS.SUBMITTED }),
    ContractorProfile.countDocuments({ verificationStatus: VERIFICATION_STATUS.APPROVED }),
    ContractorProfile.countDocuments({ verificationStatus: VERIFICATION_STATUS.REJECTED }),
    ContractorProfile.countDocuments({ verificationStatus: VERIFICATION_STATUS.DRAFT }),
  ]);
  return { pending, approved, rejected, draft };
}

async function analytics() {
  return analyticsService.getAnalytics();
}

async function getCommissionRule() {
  const rule = await commissionService.getActiveRule();
  return rule.toPublic();
}

async function setCommissionRule(body, adminId) {
  const rule = await commissionService.setActivePercentage(body.percentage, body.name || 'Platform fee');
  await writeAudit({
    actorId: adminId,
    actorRole: 'ADMIN',
    action: AUDIT_ACTION.FEE_CHANGED,
    entityType: 'CommissionRule',
    entityId: rule.id,
    meta: { percentage: body.percentage },
  });
  return rule;
}

module.exports = {
  listCustomers,
  getCustomer,
  listOrders,
  listRepairOrders,
  listMaterialOrders,
  getMaterialOrderDetail,
  listVerifications,
  getVerification,
  openDocumentFile,
  approve,
  reject,
  adminStats,
  listAudit,
  analytics,
  getCommissionRule,
  setCommissionRule,
};
