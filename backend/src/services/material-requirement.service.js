const { ApiError } = require('../utils/ApiError');
const { REQUEST_STATUS } = require('../models/RepairRequest');
const { QUOTATION_STATUS } = require('../models/Quotation');
const { STORE_TYPE } = require('../models/Store');
const { ROLES } = require('../models/User');
const { Store } = require('../repositories/partnerAccess');
const { Quotation, ChatRoom } = require('../repositories/conversationAccess');
const marketplaceService = require('./marketplaceService');
const chatService = require('./chatService');
const { notify, NOTIFICATION_TYPE } = require('./notificationService');
const { ROOM_KIND } = require('../utils/chat-room.rules');
const { emitToUser, emitToRoom } = require('./socketService');
const { prisma } = require('../config/prisma');
const { MESSAGE_TYPE } = require('../models/Message');
const {
  encodeMrlChat,
  parseMrlChat,
  sharedPayload,
  requestPayload,
  quotePayload,
  confirmedPayload,
  rejectedPayload,
  storeCompletedPayload,
  completedPayload,
} = require('../utils/mrl-chat');
const { foldServiceName } = require('../constants/contractorServices');
const { matchesRequirementItem } = require('../utils/material-requirement-matching');
const { roundVnd } = require('../utils/contractor-finance');
const repo = require('../repositories/materialRequirement.postgres');
const vietmapService = require('./vietmap.service');
const { distanceKm: geoDistanceKm } = require('../utils/geo');
const { quoteDelivery } = require('../utils/delivery-policy');
const {
  MRL_STATUS,
  MATERIAL_QUOTE_STATUS,
  CONFIRM_METHOD,
  canEditItems,
  canCancel,
  canQuote,
  canConfirmQuote,
  canStoreComplete,
  canCustomerComplete,
  isFulfillmentStatus,
  assertItem,
  assertContractorItem,
  quoteTotal,
} = require('../utils/material-requirement.rules');

const replayLocks = new Map();

async function withLock(key, work) {
  const pending = replayLocks.get(key);
  if (pending) return pending;
  const next = Promise.resolve()
    .then(work)
    .finally(() => replayLocks.delete(key));
  replayLocks.set(key, next);
  return next;
}

async function ensureTables() {
  const ready = await repo.tablesReady().catch(() => false);
  if (!ready) {
    throw new ApiError(503, 'Material Requirement List is not installed on this database');
  }
  await repo.ensureFulfillmentConstraint().catch(() => false);
  await repo.ensureCustomerSaveSchema().catch(() => false);
  await repo.ensureDirectRequestSchema().catch(() => false);
}

function storeOwnerPublicId(store, storeRow) {
  return String(store?.contractorId || storeRow?.owner_legacy_id || '');
}

async function notifyStoreOfRequest(store, storeRow, list) {
  const userId = storeOwnerPublicId(store, storeRow);
  if (!userId || !list?.id) return;
  await notify({
    userId,
    title: 'Material requirement list',
    message: 'A customer sent a material requirement list',
    type: NOTIFICATION_TYPE.STATUS_UPDATE,
    link: `/store/material-requests/${list.id}`,
    meta: { materialRequirementId: list.id, dedupeKey: `mrl-request:${list.id}` },
  });
}

async function emitMrlUpdate(list) {
  if (!list) return;
  if (list.customerId) emitToUser(String(list.customerId), 'mrl:update', list);
  if (list.contractorId) emitToUser(String(list.contractorId), 'mrl:update', list);
  if (list.storeId) {
    try {
      const store = await Store.findById(list.storeId);
      const ownerId = storeOwnerPublicId(store);
      if (ownerId) emitToUser(ownerId, 'mrl:update', list);
    } catch {
      /* ignore lookup failure during socket emission */
    }
  }
}

async function listPkOrThrow(publicId) {
  const pk = await repo.listPkByPublicId(publicId);
  if (!pk) throw new ApiError(404, 'Material requirement list not found');
  return pk;
}

async function postStoreChat(list, senderId, payload, preview) {
  if (!list?.storeId || !senderId) return;
  const room = await ChatRoom.findOne({
    customerId: list.customerId,
    storeId: list.storeId,
    roomKind: ROOM_KIND.CUSTOMER_MATERIAL_STORE,
  });
  if (!room) return;
  await chatService.sendMessage({
    roomId: room.id || room._id,
    senderId,
    content: encodeMrlChat(payload, preview),
  });
}

function contractorPkOf(user) {
  return repo.userPk(user.id);
}

function sameId(left, right) {
  return String(left || '') === String(right || '');
}

async function loadStoreDeliveryPolicy(list) {
  if (!list?.storeId) return null;
  let policy = {
    deliveryEnabled: list.storeDeliveryEnabled,
    serviceRadiusKm: list.storeServiceRadiusKm,
    freeDeliveryRadiusKm: list.storeFreeDeliveryRadiusKm,
    baseDeliveryFee: list.storeBaseDeliveryFee,
    deliveryFeePerKm: list.storeDeliveryFeePerKm,
    deliveryNote: list.storeDeliveryNote,
  };
  if (policy.deliveryEnabled == null) {
    try {
      const store = await Store.findById(list.storeId);
      if (store) {
        policy = {
          deliveryEnabled: Boolean(store.deliveryEnabled),
          serviceRadiusKm: Number(store.serviceRadiusKm || 5),
          freeDeliveryRadiusKm: Number(store.freeDeliveryRadiusKm || 5),
          baseDeliveryFee: Number(store.baseDeliveryFee || 0),
          deliveryFeePerKm: Number(store.deliveryFeePerKm || 0),
          deliveryNote: store.deliveryNote || '',
        };
      }
    } catch {
      /* ignore lookup failure */
    }
  }
  return {
    deliveryEnabled: Boolean(policy.deliveryEnabled),
    serviceRadiusKm: Number(policy.serviceRadiusKm || 5),
    freeDeliveryRadiusKm: Number(policy.freeDeliveryRadiusKm || 5),
    baseDeliveryFee: Number(policy.baseDeliveryFee || 0),
    deliveryFeePerKm: Number(policy.deliveryFeePerKm || 0),
    deliveryNote: policy.deliveryNote || '',
  };
}

async function loadOwnedList(id, user) {
  await ensureTables();
  const list = await repo.findByPublicId(id);
  if (!list) throw new ApiError(404, 'Material requirement list not found');
  list.storeDeliveryPolicy = await loadStoreDeliveryPolicy(list);

  if (list.status === MRL_STATUS.COMPLETED) {
    const listPk = await listPkOrThrow(list.id).catch(() => null);
    if (listPk) {
      const review = await prisma.reviews.findFirst({
        where: { material_requirement_list_id: listPk },
        select: { id: true, rating: true, comment: true, images: true, created_at: true },
      }).catch(() => null);
      list.hasReviewed = Boolean(review);
      list.review = review
        ? {
            id: String(review.id),
            rating: review.rating,
            comment: review.comment,
            images: Array.isArray(review.images)
              ? review.images
              : typeof review.images === 'string'
              ? JSON.parse(review.images || '[]')
              : [],
            createdAt: review.created_at,
          }
        : null;
    }
  }

  if (user.role === ROLES.ADMIN) return list;
  if (user.role === ROLES.CONTRACTOR) {
    if (!sameId(user.id, list.contractorId)) throw new ApiError(403, 'You cannot access this list');
    return list;
  }
  if (user.role === ROLES.CUSTOMER) {
    if (!sameId(user.id, list.customerId)) throw new ApiError(403, 'You cannot access this list');
    if (list.requestId) {
      const { isDepositPaidForRequest } = require('../utils/quotation-materials');
      const depositPaid = await isDepositPaidForRequest(list.requestId);
      if (!depositPaid) {
        throw new ApiError(403, '15% deposit must be paid to access this material list');
      }
      if (list.kind === 'SOURCE' && list.status === MRL_STATUS.DRAFT) {
        throw new ApiError(403, 'Contractor has not sent this material list yet');
      }
    }
    return list;
  }
  if (user.role === ROLES.MATERIAL_STORE_OWNER) {
    const store = await Store.findOne({ contractorId: user.id });
    if (!store || !sameId(store._id, list.storeId)) {
      throw new ApiError(403, 'You cannot access this list');
    }
    return list;
  }
  throw new ApiError(403, 'You cannot access this list');
}

async function createList(user, payload) {
  if (user.role !== ROLES.CONTRACTOR) {
    throw new ApiError(403, 'Only contractors can create a material requirement list');
  }
  await ensureTables();
  const request = await repo.requestRow(payload.requestId);
  if (!request) throw new ApiError(404, 'Repair request not found');
  const contractorPk = await repo.userPk(user.id);
  if (!contractorPk || request.contractor_user_id !== contractorPk) {
    throw new ApiError(403, 'You cannot add a material list to this request');
  }
  if (request.status === REQUEST_STATUS.PENDING) {
    throw new ApiError(409, 'Accept the repair request before creating a material list');
  }
  if (request.status === REQUEST_STATUS.REJECTED || request.status === REQUEST_STATUS.CANCELLED) {
    throw new ApiError(409, 'This request cannot receive a material list');
  }
  return withLock(`mrl:${request.id}:${contractorPk}`, async () => {
    const existing = await repo.findActiveByRequest(request.id);
    if (existing) {
      if (canEditItems(existing.status) && Array.isArray(payload.items)) {
        const pk = await repo.listPkByPublicId(existing.id);
        if (!pk) throw new ApiError(404, 'Material requirement list not found');
        const nextItems = payload.items.map((row) => assertContractorItem(row));
        if (nextItems.length > 40) throw new ApiError(422, 'Too many items on this list');
        await repo.replaceItems(pk, nextItems);
        if (payload.note) await repo.updateList(pk, { note: payload.note });
        return repo.findByPublicId(existing.id);
      }
      return existing;
    }

    const created = await repo.insertList({
      requestPk: request.id,
      contractorPk,
      customerPk: request.customer_user_id,
      note: payload.note || '',
    });
    const items = payload.items || [];
    for (let i = 0; i < items.length; i += 1) {
      await repo.insertItem(created.id, assertContractorItem(items[i]), i);
    }
    return repo.findByPublicId(created.legacy_mongo_id);
  });
}

const { parsePagination, buildPaginationMeta } = require('../utils/pagination');

async function listMine(user, filters = {}) {
  await ensureTables();
  const repairRequestId = String(filters.repairRequestId || '').trim();
  const shouldPaginate = filters.page !== undefined || filters.limit !== undefined;
  const { page, limit, skip } = parsePagination(filters);
  const opts = shouldPaginate ? { skip, limit } : {};

  let res;
  let customerStores = [];
  if (user.role === ROLES.CONTRACTOR) {
    const pk = await repo.userPk(user.id);
    res = await repo.listByContractor(pk, opts);
  } else if (user.role === ROLES.CUSTOMER) {
    const pk = await repo.userPk(user.id);
    const [customerRes, stores] = await Promise.all([
      repo.listByCustomer(pk, {
        ...opts,
        repairRequestId,
        status: filters.status,
        search: filters.search,
        storeId: filters.storeId,
        sort: filters.sort,
      }),
      repo.customerStores(pk),
    ]);
    const { isDepositPaidForRequest } = require('../utils/quotation-materials');
    const rawList = Array.isArray(customerRes?.items)
      ? customerRes.items
      : Array.isArray(customerRes)
        ? customerRes
        : [];
    const uniqueReqIds = [...new Set(rawList.map((x) => x.requestId).filter(Boolean))];
    const depositMap = new Map();
    await Promise.all(
      uniqueReqIds.map(async (reqId) => {
        try {
          const depositPaid = await isDepositPaidForRequest(reqId);
          depositMap.set(String(reqId), Boolean(depositPaid));
        } catch {
          depositMap.set(String(reqId), false);
        }
      })
    );
    const allowed = [];
    for (const item of rawList) {
      if (!item.requestId) {
        allowed.push(item);
      } else if (!(item.kind === 'SOURCE' && item.status === MRL_STATUS.DRAFT)) {
        if (depositMap.get(String(item.requestId))) {
          allowed.push(item);
        }
      }
    }
    if (shouldPaginate && customerRes && customerRes.items) {
      res = {
        items: allowed,
        total: allowed.length === rawList.length ? customerRes.total : allowed.length,
      };
    } else {
      res = allowed;
    }
    customerStores = stores || [];
  } else if (user.role === ROLES.MATERIAL_STORE_OWNER) {
    const store = await Store.findOne({ contractorId: user.id });
    if (!store) return shouldPaginate ? { items: [], pagination: buildPaginationMeta(0, page, limit) } : [];
    const row = await repo.storeRow(String(store._id));
    if (!row) return shouldPaginate ? { items: [], pagination: buildPaginationMeta(0, page, limit) } : [];
    res = await repo.listByStore(row.id, opts);
  } else {
    throw new ApiError(403, 'You cannot list material requirement lists');
  }

  let canonicalReqId = repairRequestId;
  if (repairRequestId) {
    const reqRow = await repo.requestRow(repairRequestId);
    if (reqRow) {
      canonicalReqId = String(reqRow.request_legacy_id || reqRow.id);
    }
  }
  const matchesRequest = (list) =>
    String(list.requestId) === repairRequestId || String(list.requestId) === canonicalReqId;

  if (shouldPaginate && res && res.items) {
    let items = res.items;
    let total = res.total;
    if (repairRequestId) {
      items = items.filter(matchesRequest);
      total = items.length;
    }
    return {
      items,
      pagination: buildPaginationMeta(total, page, limit),
      stores: customerStores,
    };
  }

  let lists = Array.isArray(res) ? res : res.items || [];
  if (repairRequestId) {
    lists = lists.filter(matchesRequest);
  }
  return customerStores.length > 0 ? { items: lists, stores: customerStores } : lists;
}

async function getOne(user, id) {
  return loadOwnedList(id, user);
}

async function createDirectRequest(user, payload) {
  if (user.role !== ROLES.CUSTOMER) {
    throw new ApiError(403, 'Only customers can send a direct material request');
  }
  await ensureTables();
  const items = (payload.items || []).map((row) => assertItem(row));
  if (!items.length) throw new ApiError(422, 'Add at least one item before sending this list');
  if (items.length > 40) throw new ApiError(422, 'Too many items on this list');
  const store = await marketplaceService.assertApprovedLiveStore(payload.storeId);
  if (!store) throw new ApiError(409, 'This store is not available on the marketplace');
  if (store.storeType !== STORE_TYPE.MATERIALS && store.storeType !== STORE_TYPE.BOTH) {
    throw new ApiError(409, 'Only a material store can receive this list');
  }
  const customerPk = await repo.userPk(user.id);
  if (!customerPk) throw new ApiError(404, 'Customer not found');
  const storeRow = await repo.storeRow(String(store._id));
  if (!storeRow) throw new ApiError(404, 'Store not found');
  return withLock(`direct:${user.id}:${store._id}:${items[0].name}`, async () => {
    const created = await repo.insertList({
      requestPk: null,
      contractorPk: null,
      customerPk,
      note: payload.note || '',
      title: payload.title || items[0].name,
      status: MRL_STATUS.SENT,
      storePk: storeRow.id,
    });
    for (let i = 0; i < items.length; i += 1) {
      await repo.insertItem(created.id, items[i], i);
    }
    const latest = await repo.findByPublicId(created.legacy_mongo_id);
    await notifyStoreOfRequest(store, storeRow, latest).catch(() => null);
    try {
      await chatService.createRoomForStore(user, String(store._id));
      await postStoreChat(latest, user.id, requestPayload(latest), 'Material quote request');
    } catch {
      /* List is already assigned if chat cannot send. */
    }
    await emitMrlUpdate(latest);
    return latest;
  });
}

async function addItem(user, id, payload) {
  if (user.role !== ROLES.CONTRACTOR) throw new ApiError(403, 'Only contractors can edit items');
  const list = await loadOwnedList(id, user);
  if (String(list.contractorId) !== String(user.id)) throw new ApiError(403, 'You cannot edit this list');
  if (!canEditItems(list.status)) throw new ApiError(409, 'Items can only be edited while the list is a draft');
  const item = assertContractorItem(payload);
  const listPk = await listPkOrThrow(list.id);
  if ((list.items || []).length >= 40) throw new ApiError(422, 'Too many items on this list');
  await repo.insertItem(listPk, item, (list.items || []).length);
  return repo.findByPublicId(id);
}

async function updateItem(user, id, itemId, payload) {
  const list = await loadOwnedList(id, user);
  if (!canEditItems(list.status)) throw new ApiError(409, 'Items can only be edited while the list is a draft');
  const current = list.items.find((row) => String(row.id) === String(itemId));
  if (!current) throw new ApiError(404, 'Item not found');
  if (user.role === ROLES.CONTRACTOR) {
    if (!sameId(list.contractorId, user.id) || list.kind === 'SAVED') {
      throw new ApiError(403, 'You cannot edit this list');
    }
    await repo.updateItem(BigInt(itemId), assertContractorItem(payload));
    return repo.findByPublicId(id);
  }
  if (user.role === ROLES.CUSTOMER) {
    if (list.kind !== 'SAVED') {
      throw new ApiError(409, 'Save a copy before editing quantities or notes');
    }
    const item = assertItem({
      name: current.name,
      specification: current.specification,
      unit: current.unit,
      quantity: payload.quantity,
      notes: payload.notes,
    });
    await repo.updateItem(BigInt(itemId), {
      name: current.name,
      specification: current.specification || '',
      unit: current.unit || '',
      quantity: item.quantity,
      notes: item.notes,
    });
    return repo.findByPublicId(id);
  }
  throw new ApiError(403, 'Only contractors can edit items');
}

async function removeItem(user, id, itemId) {
  if (user.role !== ROLES.CONTRACTOR) throw new ApiError(403, 'Only contractors can edit items');
  const list = await loadOwnedList(id, user);
  if (!canEditItems(list.status)) throw new ApiError(409, 'Items can only be edited while the list is a draft');
  const current = list.items.find((row) => String(row.id) === String(itemId));
  if (!current) throw new ApiError(404, 'Item not found');
  const listPk = await listPkOrThrow(list.id);
  await repo.deleteItem(BigInt(itemId), listPk);
  return repo.findByPublicId(id);
}

async function saveForCustomer(user, id) {
  if (user.role !== ROLES.CUSTOMER) throw new ApiError(403, 'Only the customer can save this material list');
  return withLock(`save:${id}`, async () => {
    const list = await loadOwnedList(id, user);
    if (list.kind === 'SAVED' && list.status === MRL_STATUS.DRAFT) return list;
    const sourceId = list.parentListId || list.id;
    const sourcePk = await listPkOrThrow(sourceId);
    const existing = await repo.findSavedDraft(sourcePk);
    if (existing) return existing;
    try {
      const created = await repo.cloneList({
        sourcePk: await listPkOrThrow(list.id),
        parentPk: sourcePk,
        status: MRL_STATUS.DRAFT,
        title: list.title || list.requestTitle || '',
        note: list.note || '',
      });
      const saved = await repo.findByPublicId(created.legacy_mongo_id);
      if (saved) emitToUser(String(user.id), 'mrl:update', saved);
      return saved;
    } catch (err) {
      const replay = await repo.findSavedDraft(sourcePk);
      if (replay) return replay;
      throw err;
    }
  });
}

async function updateSavedMeta(user, id, payload) {
  if (user.role !== ROLES.CUSTOMER) throw new ApiError(403, 'Only the customer can rename this list');
  const list = await loadOwnedList(id, user);
  if (list.kind !== 'SAVED' || list.status !== MRL_STATUS.DRAFT) {
    throw new ApiError(409, 'Only a saved draft can be renamed');
  }
  const pk = await listPkOrThrow(list.id);
  await repo.updateList(pk, {
    title: payload.title == null ? undefined : payload.title,
    note: payload.note == null ? undefined : payload.note,
  });
  return repo.findByPublicId(id);
}

async function sendToStore(user, id, storeId) {
  if (user.role !== ROLES.CUSTOMER) throw new ApiError(403, 'Only the customer can send a material list to a store');
  return withLock(`send:${id}:${storeId}`, async () => {
    const list = await loadOwnedList(id, user);
    if (list.requestId) {
      const acceptedQuote = await Quotation.findOne({
        requestId: list.requestId,
        status: QUOTATION_STATUS.ACCEPTED,
      }).select('_id');
      if (!acceptedQuote) {
        throw new ApiError(409, 'Accept the construction quotation before sending this list to a store');
      }
    }
    const store = await marketplaceService.assertApprovedLiveStore(storeId);
    if (!store) throw new ApiError(409, 'This store is not available on the marketplace');
    if (store.storeType !== STORE_TYPE.MATERIALS && store.storeType !== STORE_TYPE.BOTH) {
      throw new ApiError(409, 'Only a material store can receive this list');
    }
    if (list.status !== MRL_STATUS.CANCELLED && sameId(list.storeId, store._id)) {
      return list;
    }
    const saved = await saveForCustomer(user, list.kind === 'SAVED' ? list.id : (list.parentListId || list.id));
    if (!(saved.items || []).length) {
      throw new ApiError(409, 'Add at least one item before sending this list');
    }
    const storeRow = await repo.storeRow(String(store._id));
    if (!storeRow) throw new ApiError(404, 'Store not found');
    const savedPk = await listPkOrThrow(saved.id);
    const sourcePk = await listPkOrThrow(saved.parentListId || list.id);
    const existing = await repo.findRequestForStore({
      parentPk: savedPk,
      sourcePk,
      storePk: storeRow.id,
    });
    if (existing) return existing;
    let snapshot;
    try {
      snapshot = await repo.cloneList({
        sourcePk: savedPk,
        parentPk: savedPk,
        status: MRL_STATUS.SENT,
        storePk: storeRow.id,
        title: saved.title,
        note: saved.note,
      });
    } catch (err) {
      const replay = await repo.findRequestForStore({
        parentPk: savedPk,
        sourcePk,
        storePk: storeRow.id,
      });
      if (replay) return replay;
      throw err;
    }
    const latest = await repo.findByPublicId(snapshot.legacy_mongo_id);
    await notifyStoreOfRequest(store, storeRow, latest).catch(() => null);
    try {
      await chatService.createRoomForStore(user, String(store._id));
      await postStoreChat(latest, user.id, requestPayload(latest), 'Material quote request');
    } catch {
      /* List is already assigned if chat cannot send. */
    }
    await emitMrlUpdate(latest);
    return latest;
  });
}

async function cancelList(user, id) {
  if (user.role !== ROLES.CONTRACTOR && user.role !== ROLES.CUSTOMER && user.role !== ROLES.MATERIAL_STORE_OWNER) {
    throw new ApiError(403, 'You cannot cancel this list');
  }
  return withLock(`cancel:${id}`, async () => {
    const list = await loadOwnedList(id, user);
    if (user.role === ROLES.CONTRACTOR && list.status !== MRL_STATUS.DRAFT) {
      throw new ApiError(409, 'This list can no longer be cancelled');
    }
    if (user.role === ROLES.MATERIAL_STORE_OWNER && list.status !== MRL_STATUS.CONFIRMED) {
      throw new ApiError(409, 'This list can no longer be cancelled');
    }
    if (user.role === ROLES.CUSTOMER) {
      if (list.kind === 'SOURCE') {
        throw new ApiError(403, 'The contractor material list cannot be cancelled by the customer');
      }
      if (list.status !== MRL_STATUS.DRAFT && list.status !== MRL_STATUS.SENT && list.status !== MRL_STATUS.CONFIRMED) {
        throw new ApiError(409, 'This list can no longer be cancelled');
      }
    }
    if (!canCancel(list.status)) throw new ApiError(409, 'This list can no longer be cancelled');
    const listPk = await listPkOrThrow(list.id);
    await repo.updateList(listPk, { status: MRL_STATUS.CANCELLED });
    return repo.findByPublicId(id);
  });
}

function toMatch(row) {
  return {
    materialId: row.id,
    name: row.name,
    unit: row.unit,
    price: row.price,
    stock: row.stock,
    storeId: row.storeId,
    storeName: row.store?.name || '',
    city: row.store?.city || '',
    image: row.image || '',
  };
}

async function collectPublicMaterials(list) {
  const names = (list.items || []).map((item) => item.name).filter(Boolean).slice(0, 6);
  const queries = names.length ? [...names, ''] : [''];
  const seen = new Set();
  const matches = [];
  for (const name of queries) {
    const rows = await marketplaceService.searchMaterials(name ? { keyword: name } : {});
    for (const row of rows) {
      const key = `${row.storeId}:${row.id}`;
      if (seen.has(key)) continue;
      seen.add(key);
      matches.push(toMatch(row));
    }
  }
  return matches.slice(0, 40);
}

async function suggestCatalog(user, id) {
  const list = await loadOwnedList(id, user);
  return collectPublicMaterials(list);
}

async function listEligibleStores(user, id) {
  const list = await loadOwnedList(id, user);
  const groups = new Map();
  for (const item of list.items || []) {
    const name = String(item.name || '').trim();
    const key = foldServiceName(name);
    if (!name || !key) continue;
    const group = groups.get(key) || { name, items: [] };
    group.items.push(item);
    groups.set(key, group);
  }

  const groupsToSearch = [...groups.values()];
  const byStore = new Map();
  for (let index = 0; index < groupsToSearch.length; index += 5) {
    const batch = groupsToSearch.slice(index, index + 5);
    const results = await Promise.all(
      batch.map(async (group) => {
        const result = await marketplaceService.searchMaterials({
          keyword: group.name,
          sellingStatus: 'selling',
          page: 1,
          limit: 100,
        });
        return { group, rows: Array.isArray(result) ? result : result.items };
      })
    );
    for (const { group, rows } of results) {
      for (const row of rows) {
        if (!row.storeId) continue;
        const matchingItems = group.items.filter((item) => matchesRequirementItem(item, row));
        if (!matchingItems.length) continue;
        const storeId = String(row.storeId);
        const storeMatch = byStore.get(storeId) || {
          storeId,
          name: row.store?.name || '',
          city: row.store?.city || '',
          sampleMaterial: row.name,
          samplePrice: row.price,
          matchedItemIds: new Set(),
        };
        matchingItems.forEach((item) => storeMatch.matchedItemIds.add(String(item.id)));
        byStore.set(storeId, storeMatch);
      }
    }
  }

  const eligible = [];
  for (const [storeId, match] of byStore) {
    const live = await marketplaceService.assertApprovedLiveStore(storeId);
    if (!live) continue;
    if (live.storeType !== STORE_TYPE.MATERIALS && live.storeType !== STORE_TYPE.BOTH) continue;
    eligible.push({
      storeId,
      name: match.name || live.name,
      city: match.city || live.city || '',
      sampleMaterial: match.sampleMaterial,
      samplePrice: match.samplePrice,
      matchedItemIds: [...match.matchedItemIds],
    });
  }
  return eligible;
}

function validateAndBuildQuoteLines(list, payload) {
  if (!list.items || !list.items.length) {
    throw new ApiError(422, 'Báo giá phải có ít nhất một vật liệu hợp lệ');
  }
  const incoming = new Map((payload.items || []).map((row) => [String(row.itemId), row]));
  if (incoming.size !== list.items.length) {
    throw new ApiError(422, 'Báo giá phải bao gồm đầy đủ thông tin các vật liệu trong danh sách yêu cầu');
  }
  const lines = [];
  for (const item of list.items) {
    const row = incoming.get(String(item.id));
    if (!row) throw new ApiError(422, 'Báo giá phải bao gồm đầy đủ thông tin các vật liệu trong danh sách yêu cầu');

    if (!item.name || !String(item.name).trim()) {
      throw new ApiError(422, 'Tên vật liệu không hợp lệ');
    }

    const unitPrice = Number(row.unitPrice);
    if (!Number.isFinite(unitPrice) || unitPrice <= 0) {
      throw new ApiError(422, 'Vui lòng nhập đơn giá lớn hơn 0');
    }
    if (unitPrice > 1000000000) {
      throw new ApiError(422, 'Đơn giá vượt quá giới hạn lưu trữ');
    }

    const availableQty = Number(row.availableQty);
    if (!Number.isFinite(availableQty) || availableQty <= 0) {
      throw new ApiError(422, 'Vui lòng nhập số lượng hợp lệ');
    }
    if (availableQty > 1000000) {
      throw new ApiError(422, 'Số lượng vượt quá giới hạn lưu trữ');
    }
    if (Math.abs(availableQty * 1000 - Math.round(availableQty * 1000)) >= 1e-8) {
      throw new ApiError(422, 'Số lượng tối đa 3 chữ số thập phân');
    }

    lines.push({
      itemPk: BigInt(item.id),
      unitPrice: roundVnd(unitPrice),
      availableQty,
      note: String(row.note || '').trim().slice(0, 500),
    });
  }

  const deliveryFee = Number(payload.deliveryFee || 0);
  if (!Number.isFinite(deliveryFee) || deliveryFee < 0) {
    throw new ApiError(422, 'Phí giao hàng không được nhỏ hơn 0');
  }
  if (deliveryFee > 100000000) {
    throw new ApiError(422, 'Phí giao hàng vượt quá giới hạn lưu trữ');
  }

  const distanceKm = payload.distanceKm != null && payload.distanceKm !== '' ? Number(payload.distanceKm) : null;
  if (distanceKm != null && (!Number.isFinite(distanceKm) || distanceKm < 0 || distanceKm > 500)) {
    throw new ApiError(422, 'Khoảng cách giao hàng không được âm');
  }

  const materialTotal = roundVnd(lines.reduce((sum, line) => sum + (line.availableQty * line.unitPrice), 0));
  if (materialTotal <= 0) {
    throw new ApiError(422, 'Tổng tiền vật liệu phải lớn hơn 0');
  }

  const total = roundVnd(materialTotal + deliveryFee);
  if (total <= 0) {
    throw new ApiError(422, 'Tổng báo giá phải lớn hơn 0');
  }

  return { lines, deliveryFee, distanceKm, materialTotal, total };
}

async function createStoreQuote(user, id, payload) {
  if (user.role !== ROLES.MATERIAL_STORE_OWNER) {
    throw new ApiError(403, 'Only the material store can send this quote');
  }
  return withLock(`quote:${id}`, async () => {
    const list = await loadOwnedList(id, user);
    const store = await Store.findOne({ contractorId: user.id });
    if (!store || String(store._id) !== String(list.storeId)) {
      throw new ApiError(403, 'You cannot quote this list');
    }

    const validated = validateAndBuildQuoteLines(list, payload);
    const { lines, deliveryFee, distanceKm, materialTotal, total } = validated;

    const existingQuote = (list.quotes || []).find((q) => q.status === MATERIAL_QUOTE_STATUS.SENT);
    if (!canQuote(list.status)) {
      if (list.status === MRL_STATUS.QUOTED && existingQuote) {
        const quoteRow = await repo.findQuotePk(existingQuote.id);
        if (quoteRow) {
          await repo.updateQuote(quoteRow.id, {
            deliveryFee,
            distanceKm,
            note: payload.note || '',
            lines,
          });
          const latest = await repo.findByPublicId(id);
          await postStoreChat(latest, user.id, quotePayload(latest, latest.quotes?.[0], total, {
            materialTotal,
            distanceKm,
            deliveryFee,
            note: payload.note,
          }), 'Material quote').catch(() => null);
          await emitMrlUpdate(latest);
          return latest;
        }
      }
      throw new ApiError(409, 'This list is not waiting for a quote');
    }

    const storeRow = await repo.storeRow(String(store._id));
    const storeUserPk = await repo.userPk(user.id);
    const listPk = await listPkOrThrow(list.id);

    await repo.insertQuote({
      listPk,
      storePk: storeRow.id,
      storeUserPk,
      deliveryFee,
      distanceKm,
      note: payload.note || '',
      lines,
    });
    await repo.updateList(listPk, { status: MRL_STATUS.QUOTED });

    await notify({
      userId: String(list.customerId),
      title: 'Material quote received',
      message: store.name || 'Material store',
      type: NOTIFICATION_TYPE.QUOTATION,
      link: `/customer/chat`,
      meta: { materialRequirementId: list.id, total },
    }).catch(() => null);
    const latest = await repo.findByPublicId(id);
    await postStoreChat(latest, user.id, quotePayload(latest, latest.quotes?.[0], total, {
      materialTotal,
      distanceKm,
      deliveryFee,
      note: payload.note,
    }), 'Material quote').catch(() => null);
    await emitMrlUpdate(latest);
    return latest;
  });
}

async function confirmQuote(user, id) {
  if (user.role !== ROLES.CUSTOMER) throw new ApiError(403, 'Only the customer can confirm a material quote');
  return withLock(`confirm:${id}`, async () => {
    const list = await loadOwnedList(id, user);
    if (!sameId(list.customerId, user.id)) {
      throw new ApiError(403, 'You do not own this material list');
    }
    if (isFulfillmentStatus(list.status)) return list;
    const quote = (list.quotes || [])[0];
    if (!quote || !canConfirmQuote(list.status, quote.status)) {
      throw new ApiError(409, 'There is no material quote to confirm');
    }

    if (!quote.items || !quote.items.length) {
      throw new ApiError(422, 'Báo giá không hợp lệ: Không có vật liệu nào được báo giá');
    }

    let materialsTotal = 0;
    for (const item of quote.items) {
      const price = Number(item.unitPrice || 0);
      const qty = Number(item.availableQty || item.quantity || 0);
      if (!Number.isFinite(price) || price <= 0) {
        throw new ApiError(422, 'Báo giá không hợp lệ: Đơn giá phải lớn hơn 0. Vui lòng yêu cầu cửa hàng gửi lại báo giá');
      }
      if (!Number.isFinite(qty) || qty <= 0) {
        throw new ApiError(422, 'Báo giá không hợp lệ: Số lượng phải lớn hơn 0. Vui lòng yêu cầu cửa hàng gửi lại báo giá');
      }
      materialsTotal += price * qty;
    }

    const deliveryFee = Number(quote.deliveryFee || 0);
    if (!Number.isFinite(deliveryFee) || deliveryFee < 0) {
      throw new ApiError(422, 'Báo giá không hợp lệ: Phí giao hàng không được âm');
    }

    const grandTotal = materialsTotal + deliveryFee;
    if (materialsTotal <= 0 || grandTotal <= 0) {
      throw new ApiError(422, 'Báo giá không hợp lệ: Tổng báo giá phải lớn hơn 0. Vui lòng yêu cầu cửa hàng gửi lại báo giá');
    }

    const listPk = await listPkOrThrow(list.id);
    const quoteRow = await repo.findQuotePk(quote.id);
    await repo.updateQuoteStatus(quoteRow.id, MATERIAL_QUOTE_STATUS.ACCEPTED);
    await repo.updateList(listPk, { status: MRL_STATUS.CONFIRMED, confirmedAt: new Date() });
    if (list.storeId) {
      const store = await Store.findById(list.storeId);
      if (store?.contractorId) {
        await notify({
          userId: String(store.contractorId),
          title: 'Material quote confirmed',
          message: 'The customer confirmed your material quote',
          type: NOTIFICATION_TYPE.QUOTATION_ACCEPTED,
          link: `/store/material-requests/${list.id}`,
          meta: { materialRequirementId: list.id },
        }).catch(() => null);
      }
    }
    const latest = await repo.findByPublicId(id);
    await postStoreChat(latest, user.id, confirmedPayload(latest), 'Material quote confirmed').catch(() => null);
    await emitMrlUpdate(latest);
    return latest;
  });
}

async function rejectQuote(user, id, body = {}) {
  if (user.role !== ROLES.CUSTOMER && user.role !== ROLES.MATERIAL_STORE_OWNER) {
    throw new ApiError(403, 'Only the customer can reject a material quote');
  }
  return withLock(`reject:${id}`, async () => {
    const list = await loadOwnedList(id, user);
    const pk = await listPkOrThrow(id);

    if (user.role === ROLES.MATERIAL_STORE_OWNER) {
      if (list.status !== MRL_STATUS.SENT) {
        throw new ApiError(409, 'Chỉ có thể từ chối yêu cầu khi đang chờ báo giá');
      }
      const reason = String(body?.reason || '').trim();
      if (!reason) {
        throw new ApiError(422, 'Vui lòng nhập lý do từ chối');
      }
      if (reason.length > 500) {
        throw new ApiError(422, 'Lý do từ chối không được vượt quá 500 ký tự');
      }
      const now = new Date();
      await repo.updateList(pk, {
        status: MRL_STATUS.REJECTED,
        rejectedBy: 'STORE',
        rejectReason: reason,
        rejectedAt: now,
      });
      await notify({
        userId: String(list.customerId),
        title: 'Cửa hàng đã từ chối yêu cầu vật tư',
        message: `${list.storeName || 'Cửa hàng'} đã từ chối yêu cầu ${list.requestCode || list.title || ''}: ${reason}`,
        type: NOTIFICATION_TYPE.STATUS_UPDATE,
        link: `/customer/material-lists/${list.id}`,
        meta: { materialRequirementId: list.id, reason, rejectedBy: 'STORE' },
      }).catch(() => null);
      const latest = await repo.findByPublicId(id);
      await postStoreChat(latest, user.id, rejectedPayload(latest, reason), 'Cửa hàng từ chối yêu cầu').catch(() => null);
      await emitMrlUpdate(latest);
      return latest;
    }

    if (user.role === ROLES.CUSTOMER) {
      const quote = (list.quotes || [])[0];
      if (!quote || !canConfirmQuote(list.status, quote.status)) {
        throw new ApiError(409, 'There is no material quote to reject');
      }
      const quoteRow = await repo.findQuotePk(quote.id);
      const now = new Date();
      await repo.updateQuoteStatus(quoteRow.id, MATERIAL_QUOTE_STATUS.REJECTED);
      await repo.updateList(pk, {
        status: MRL_STATUS.REJECTED,
        rejectedBy: 'CUSTOMER',
        rejectedAt: now,
      });
      if (list.storeId) {
        const store = await Store.findById(list.storeId);
        if (store?.contractorId) {
          await notify({
            userId: String(store.contractorId),
            title: 'Material quote rejected',
            message: 'The customer rejected your material quote',
            type: NOTIFICATION_TYPE.STATUS_UPDATE,
            link: `/store/material-requests/${list.id}`,
            meta: { materialRequirementId: list.id, rejectedBy: 'CUSTOMER' },
          }).catch(() => null);
        }
      }
      const latest = await repo.findByPublicId(id);
      await postStoreChat(latest, user.id, rejectedPayload(latest), 'Material quote rejected').catch(() => null);
      await emitMrlUpdate(latest);
      return latest;
    }
  });
}

async function persistMrlChatInTransaction({ current, reqRow, contractorUserId, order, deps = {} }) {
  const db = deps.prisma || prisma;
  const runTx = typeof db.$transaction === 'function' ? (fn) => db.$transaction(fn) : (fn) => fn(db);
  const msgPreview = 'Material list';
  const payload = sharedPayload({ ...current, status: MRL_STATUS.SENT }, order);
  const content = encodeMrlChat(payload, msgPreview);

  return runTx(async (tx) => {
    const mrlPk = await repo.listPkByPublicId(current.id);
    if (!mrlPk) throw new ApiError(404, 'Material requirement list not found');

    if (current.status === MRL_STATUS.DRAFT) {
      await tx.$executeRaw`
        UPDATE material_requirement_lists
        SET status = 'SENT', updated_at = now()
        WHERE id = ${mrlPk}
      `;
    }

    let room = await tx.chat_rooms.findFirst({
      where: { repair_request_id: reqRow.id },
    });

    if (room && room.room_kind !== ROOM_KIND.CUSTOMER_CONTRACTOR) {
      throw new ApiError(409, 'Invalid chat room type for contractor-customer sharing');
    }

    if (!room) {
      room = await tx.chat_rooms.create({
        data: {
          legacy_mongo_id: repo.newId(),
          customer_user_id: reqRow.customer_user_id,
          contractor_user_id: reqRow.contractor_user_id,
          repair_request_id: reqRow.id,
          room_kind: ROOM_KIND.CUSTOMER_CONTRACTOR,
          last_message: '',
          last_message_at: new Date(),
          created_at: new Date(),
          updated_at: new Date(),
        },
      });
    }

    const candidates = await tx.messages.findMany({
      where: {
        chat_room_id: room.id,
        content: { startsWith: '[[BM:MRL]]' },
      },
      orderBy: { created_at: 'desc' },
      take: 30,
    });

    const existing = candidates.find((row) => {
      const parsed = parseMrlChat(row.content);
      return parsed?.kind === 'MRL_SHARED' && sameId(parsed.listId, current.id);
    });

    if (existing) {
      return {
        alreadySynced: true,
        roomId: room.legacy_mongo_id || String(room.id),
        message: existing,
      };
    }

    if (typeof deps.beforeCreateMessage === 'function') {
      await deps.beforeCreateMessage({ tx, room, current });
    }

    const senderPk = reqRow.contractor_user_id || (await repo.userPk(contractorUserId));
    if (!senderPk) {
      throw new ApiError(404, 'Contractor user not found');
    }

    const now = new Date();
    const msgLegacyId = repo.newId();
    const created = await tx.messages.create({
      data: {
        legacy_mongo_id: msgLegacyId,
        chat_room_id: room.id,
        sender_user_id: senderPk,
        message_type: MESSAGE_TYPE.TEXT,
        content,
        is_read: false,
        created_at: now,
        updated_at: now,
      },
    });

    await tx.chat_rooms.update({
      where: { id: room.id },
      data: {
        last_message: msgPreview,
        last_message_at: created.created_at,
        updated_at: now,
      },
    });

    return {
      alreadySynced: false,
      roomId: room.legacy_mongo_id || String(room.id),
      message: created,
    };
  });
}

async function sendToCustomer(user, id, deps = {}) {
  if (user.role !== ROLES.CONTRACTOR) {
    throw new ApiError(403, 'Only contractors can send a material requirement list to customer');
  }
  await ensureTables();
  const list = await repo.findByPublicId(id);
  if (!list) throw new ApiError(404, 'Material requirement list not found');
  if (!sameId(user.id, list.contractorId)) {
    throw new ApiError(403, 'You cannot send this list');
  }
  if (list.kind === 'SAVED' || list.storeId) {
    throw new ApiError(409, 'This material list cannot be shared as a contractor source list');
  }
  if (list.status === MRL_STATUS.CANCELLED) {
    throw new ApiError(409, 'Cancelled material requirement list cannot be sent');
  }
  if (!list.items || list.items.length === 0) {
    throw new ApiError(422, 'Add at least one item before sending this list');
  }
  if (!list.requestId) {
    throw new ApiError(409, 'Repair request is required before sharing this list');
  }

  const { isDepositPaidForRequest, findDepositDetailsForQuotation } = require('../utils/quotation-materials');
  const [depositPaid, depositDetails] = await Promise.all([
    isDepositPaidForRequest(list.requestId),
    findDepositDetailsForQuotation(list.requestId),
  ]);
  const order = depositDetails?.order || null;
  if (!depositPaid || !order || order.status === 'CANCELLED') {
    throw new ApiError(409, 'Customer has not paid the 15% deposit yet');
  }

  const reqRow = await repo.requestRow(list.requestId);
  if (!reqRow) {
    throw new ApiError(404, 'Repair request not found');
  }
  if (!sameId(reqRow.contractor_legacy_id || reqRow.contractor_user_id, user.id)) {
    throw new ApiError(403, 'You cannot send this list');
  }

  return withLock(`send-to-customer:${id}`, async () => {
    const current = await repo.findByPublicId(id);
    if (!current) throw new ApiError(404, 'Material requirement list not found');
    if (current.status === MRL_STATUS.CANCELLED) {
      throw new ApiError(409, 'Cancelled material requirement list cannot be sent');
    }

    const txResult = await persistMrlChatInTransaction({
      current,
      reqRow,
      contractorUserId: user.id,
      order,
      deps,
    });

    const updated = await repo.findByPublicId(id);

    if (!txResult.alreadySynced) {
      const msgPayload = {
        id: txResult.message.legacy_mongo_id || String(txResult.message.id),
        roomId: String(txResult.roomId),
        senderId: String(user.id),
        type: MESSAGE_TYPE.TEXT,
        content: txResult.message.content,
        location: null,
        quotationId: null,
        quotation: null,
        read: false,
        createdAt: txResult.message.created_at
          ? new Date(txResult.message.created_at).toISOString()
          : new Date().toISOString(),
        mrl: updated,
      };

      emitToRoom(String(txResult.roomId), 'receive_message', msgPayload);
      emitToUser(String(updated.customerId), 'receive_message', msgPayload);
      emitToUser(String(updated.contractorId), 'receive_message', msgPayload);

      try {
        await notify({
          userId: updated.customerId,
          title: 'Danh sách vật liệu thi công',
          message: 'Đội thợ đã gửi danh sách vật liệu cần thiết cho đơn hàng của bạn',
          type: NOTIFICATION_TYPE.STATUS_UPDATE,
          link: `/customer/orders/${order._id || order.id}`,
          meta: {
            materialRequirementId: updated.id,
            orderId: String(order._id || order.id || ''),
            roomId: String(txResult.roomId),
            dedupeKey: `mrl-sent-to-customer:${updated.id}`,
          },
        });
      } catch {
        /* DB commit & chat message already persisted; notification failure should not roll back */
      }

      await emitMrlUpdate(updated).catch(() => null);
    }

    return updated;
  });
}

async function advanceFulfillment(_user, _id, _status) {
  throw new ApiError(410, 'Material delivery tracking is no longer available');
}

async function applyStoreCompletion({ list, method = CONFIRM_METHOD.MANUAL, actorId = null }) {
  if (!list?.id) throw new ApiError(400, 'Invalid material list');
  return withLock(`store-complete:${list.id}`, async () => {
    const current = await repo.findByPublicId(list.id);
    if (!current) throw new ApiError(404, 'Material requirement list not found');
    if (current.status === MRL_STATUS.DELIVERED || current.status === MRL_STATUS.COMPLETED) {
      return current;
    }
    if (!canStoreComplete(current.status)) {
      throw new ApiError(409, 'Chỉ có thể xác nhận hoàn thành khi đơn hàng đã được khách hàng chấp nhận');
    }
    if (method === CONFIRM_METHOD.SYSTEM_AUTO) {
      if (current.estimatedDeliveryAt && new Date(current.estimatedDeliveryAt) > new Date()) {
        return current;
      }
    }
    const listPk = await listPkOrThrow(current.id);
    const updatedRow = await repo.atomicTransitionStoreComplete(listPk, method);
    if (!updatedRow) {
      return repo.findByPublicId(current.id);
    }

    if (current.customerId) {
      const isAuto = method === CONFIRM_METHOD.SYSTEM_AUTO;
      const title = isAuto
        ? 'Đơn vật liệu chờ xác nhận'
        : 'Cửa hàng đã giao vật liệu';
      const message = isAuto
        ? 'Đơn vật liệu đã được hệ thống tự động chuyển sang chờ bạn xác nhận.'
        : 'Cửa hàng đã giao vật liệu, vui lòng kiểm tra và xác nhận nhận vật liệu.';
      await notify({
        userId: String(current.customerId),
        title,
        message,
        type: NOTIFICATION_TYPE.STATUS_UPDATE,
        link: `/customer/material-lists/${current.id}`,
        meta: {
          materialRequirementId: current.id,
          status: MRL_STATUS.DELIVERED,
          confirmMethod: method,
          semanticType: 'PENDING',
          dedupeKey: `store-complete:${current.id}:${method}`,
        },
      }).catch(() => null);
    }

    const latest = await repo.findByPublicId(current.id);
    let senderId = actorId;
    if (!senderId && latest.storeId) {
      const store = await Store.findById(latest.storeId).catch(() => null);
      senderId = store?.contractorId || latest.customerId;
    }
    const preview = method === CONFIRM_METHOD.SYSTEM_AUTO
      ? 'Đơn vật liệu đã chuyển sang chờ khách hàng xác nhận'
      : 'Cửa hàng đã hoàn thành cung cấp vật liệu';
    await postStoreChat(latest, senderId, storeCompletedPayload(latest), preview).catch(() => null);
    await emitMrlUpdate(latest);
    return latest;
  });
}

async function applyCustomerCompletion({ list, method = CONFIRM_METHOD.MANUAL, actorId = null }) {
  if (!list?.id) throw new ApiError(400, 'Invalid material list');
  return withLock(`customer-complete:${list.id}`, async () => {
    const current = await repo.findByPublicId(list.id);
    if (!current) throw new ApiError(404, 'Material requirement list not found');
    if (current.status === MRL_STATUS.COMPLETED) {
      return current;
    }
    if (current.status === MRL_STATUS.CONFIRMED) {
      throw new ApiError(409, 'Cửa hàng chưa xác nhận hoàn tất cung cấp vật liệu');
    }
    if (!canCustomerComplete(current.status)) {
      throw new ApiError(409, 'Chỉ có thể xác nhận đã nhận khi đơn hàng ở trạng thái chờ khách hàng xác nhận');
    }
    const listPk = await listPkOrThrow(current.id);
    const updatedRow = await repo.atomicTransitionCustomerComplete(listPk, method);
    if (!updatedRow) {
      return repo.findByPublicId(list.id);
    }

    const isAuto = method === CONFIRM_METHOD.SYSTEM_AUTO;
    if (current.customerId) {
      const title = isAuto
        ? 'Đơn vật liệu đã được hệ thống tự động hoàn thành'
        : 'Đơn vật liệu đã hoàn thành';
      const message = isAuto
        ? 'Đơn vật liệu đã được hệ thống tự động hoàn thành.'
        : 'Bạn đã xác nhận nhận vật liệu thành công.';
      await notify({
        userId: String(current.customerId),
        title,
        message,
        type: NOTIFICATION_TYPE.ORDER_COMPLETED,
        link: `/customer/material-lists/${current.id}`,
        meta: {
          materialRequirementId: current.id,
          status: MRL_STATUS.COMPLETED,
          confirmMethod: method,
          semanticType: 'SUCCESS',
          dedupeKey: `customer-complete-cust:${current.id}:${method}`,
        },
      }).catch(() => null);
    }

    if (current.storeId) {
      const store = await Store.findById(current.storeId).catch(() => null);
      if (store?.contractorId) {
        const title = isAuto
          ? 'Đơn vật liệu đã được hệ thống tự động hoàn thành'
          : 'Đơn vật liệu đã hoàn thành';
        const message = isAuto
          ? 'Đơn vật liệu đã được hệ thống tự động hoàn thành.'
          : 'Khách hàng đã xác nhận nhận vật liệu thành công.';
        await notify({
          userId: String(store.contractorId),
          title,
          message,
          type: NOTIFICATION_TYPE.ORDER_COMPLETED,
          link: `/store/material-requests/${current.id}`,
          meta: {
            materialRequirementId: current.id,
            status: MRL_STATUS.COMPLETED,
            confirmMethod: method,
            semanticType: 'SUCCESS',
            dedupeKey: `customer-complete-store:${current.id}:${method}`,
          },
        }).catch(() => null);
      }
    }

    const latest = await repo.findByPublicId(current.id);
    let senderId = actorId;
    if (!senderId && latest.storeId) {
      const store = await Store.findById(latest.storeId).catch(() => null);
      senderId = store?.contractorId || latest.customerId;
    }
    const preview = isAuto
      ? 'Đơn vật liệu đã được hệ thống tự động hoàn thành'
      : 'Đơn vật liệu đã hoàn thành';
    await postStoreChat(latest, senderId, completedPayload(latest), preview).catch(() => null);
    await emitMrlUpdate(latest);
    return latest;
  });
}

async function storeComplete(user, id) {
  if (user.role !== ROLES.MATERIAL_STORE_OWNER) {
    throw new ApiError(403, 'Chỉ cửa hàng vật liệu mới có quyền xác nhận hoàn thành đơn');
  }
  const list = await loadOwnedList(id, user);
  return applyStoreCompletion({ list, method: CONFIRM_METHOD.MANUAL, actorId: user.id });
}

async function customerComplete(user, id) {
  if (user.role !== ROLES.CUSTOMER) {
    throw new ApiError(403, 'Chỉ khách hàng mới có quyền xác nhận đã nhận vật liệu');
  }
  const list = await loadOwnedList(id, user);
  return applyCustomerCompletion({ list, method: CONFIRM_METHOD.MANUAL, actorId: user.id });
}

module.exports = {
  createList,
  createDirectRequest,
  listMine,
  getOne,
  addItem,
  updateItem,
  removeItem,
  saveForCustomer,
  updateSavedMeta,
  sendToStore,
  sendToCustomer,
  cancelList,
  suggestCatalog,
  createStoreQuote,
  confirmQuote,
  rejectQuote,
  advanceFulfillment,
  applyStoreCompletion,
  applyCustomerCompletion,
  storeComplete,
  customerComplete,
  listEligibleStores,
  MRL_STATUS,
};
