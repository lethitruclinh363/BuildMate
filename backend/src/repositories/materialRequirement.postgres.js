const crypto = require('crypto');
const { prisma } = require('../config/prisma');
const { normalizeMrlUnit } = require('../utils/material-requirement.rules');

function newId() {
  return crypto.randomBytes(12).toString('hex');
}

function text(value, max) {
  const raw = value == null ? '' : String(value).trim();
  return max ? raw.slice(0, max) : raw;
}

function money(value) {
  const number = Number(value);
  return Number.isFinite(number) ? number.toFixed(2) : '0.00';
}

function qty(value) {
  const number = Number(value);
  return Number.isFinite(number) ? number.toFixed(3) : '0.000';
}

function asId(row) {
  return row?.legacy_mongo_id || String(row?.id || '');
}

function requestCodeOf(id) {
  return `MR-${String(id || '').slice(-6).toUpperCase()}`;
}

function listKind(row) {
  if (row.parent_list_id) {
    return row.status === 'DRAFT' ? 'SAVED' : 'REQUEST';
  }
  return row.store_id ? 'REQUEST' : 'SOURCE';
}

function listPublic(row, items = [], quotes = []) {
  if (!row) return null;
  const id = asId(row);
  return {
    id,
    _id: id,
    requestId: row.request_legacy_id || String(row.repair_request_id || ''),
    contractorId: row.contractor_legacy_id || String(row.contractor_user_id || ''),
    contractorName: row.contractor_name || '',
    customerId: row.customer_legacy_id || '',
    customerName: row.customer_name || '',
    orderId: row.order_legacy_id || (row.order_pk ? String(row.order_pk) : ''),
    orderCode: row.order_code || '',
    orderStatus: row.order_status || '',
    roomId: row.chat_room_legacy_id || '',
    chatSynced: Boolean(row.chat_synced),
    siteAddress: row.site_address || '',
    siteLat: row.site_lat == null ? null : Number(row.site_lat),
    siteLng: row.site_lng == null ? null : Number(row.site_lng),
    requestTitle: row.request_title || '',
    storeId: row.store_legacy_id || (row.store_id ? String(row.store_id) : ''),
    storeName: row.store_name || '',
    storeLat: row.store_lat == null ? null : Number(row.store_lat),
    storeLng: row.store_lng == null ? null : Number(row.store_lng),
    storeAddress: row.store_address || '',
    storeDeliveryEnabled: row.store_delivery_enabled == null ? null : Boolean(row.store_delivery_enabled),
    storeServiceRadiusKm: row.store_service_radius_km == null ? null : Number(row.store_service_radius_km),
    storeFreeDeliveryRadiusKm: row.store_free_delivery_radius_km == null ? null : Number(row.store_free_delivery_radius_km),
    storeBaseDeliveryFee: row.store_base_delivery_fee == null ? null : Number(row.store_base_delivery_fee),
    storeDeliveryFeePerKm: row.store_delivery_fee_per_km == null ? null : Number(row.store_delivery_fee_per_km),
    storeDeliveryNote: row.store_delivery_note || '',
    status: row.status,
    rejectReason: row.reject_reason || '',
    rejectedBy: row.rejected_by || null,
    rejectedAt: row.rejected_at ? (typeof row.rejected_at === 'string' ? row.rejected_at : row.rejected_at.toISOString()) : null,
    confirmedAt: row.confirmed_at ? (typeof row.confirmed_at === 'string' ? row.confirmed_at : row.confirmed_at.toISOString()) : (row.status === 'CONFIRMED' ? (typeof row.updated_at === 'string' ? row.updated_at : row.updated_at.toISOString()) : null),
    storeCompletedAt: row.store_completed_at ? (typeof row.store_completed_at === 'string' ? row.store_completed_at : row.store_completed_at.toISOString()) : null,
    storeConfirmMethod: row.store_confirm_method || null,
    customerCompletedAt: row.customer_completed_at ? (typeof row.customer_completed_at === 'string' ? row.customer_completed_at : row.customer_completed_at.toISOString()) : null,
    customerConfirmMethod: row.customer_confirm_method || null,
    completedAt: row.completed_at ? (typeof row.completed_at === 'string' ? row.completed_at : row.completed_at.toISOString()) : (row.status === 'COMPLETED' ? (typeof row.updated_at === 'string' ? row.updated_at : row.updated_at.toISOString()) : null),
    estimatedDeliveryAt: row.estimated_delivery_at ? (typeof row.estimated_delivery_at === 'string' ? row.estimated_delivery_at : row.estimated_delivery_at.toISOString()) : null,
    note: row.note || '',
    title: row.title || '',
    parentListId: row.parent_legacy_id || '',
    kind: listKind(row),
    requestCode: requestCodeOf(id),
    items: items.map(itemPublic),
    quotes,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    acceptedAt: row.accepted_at ? (typeof row.accepted_at === 'string' ? row.accepted_at : row.accepted_at.toISOString()) : (row.status === 'ACCEPTED' ? (typeof row.updated_at === 'string' ? row.updated_at : row.updated_at.toISOString()) : null),
  };
}

function itemPublic(row) {
  return {
    id: String(row.id),
    name: row.name,
    specification: row.specification || '',
    unit: normalizeMrlUnit(row.unit),
    quantity: Number(row.quantity),
    notes: row.notes || '',
    sortOrder: Number(row.sort_order || 0),
  };
}

function quotePublic(row, quoteItems = []) {
  return {
    id: asId(row),
    _id: asId(row),
    storeId: row.store_legacy_id || String(row.store_id || ''),
    storeUserId: row.store_user_legacy_id || String(row.store_user_id || ''),
    status: row.status,
    deliveryFee: Number(row.delivery_fee || 0),
    distanceKm: row.distance_km != null ? Number(row.distance_km) : null,
    note: row.note || '',
    items: quoteItems.map((item) => ({
      id: String(item.id),
      itemId: String(item.requirement_item_id),
      name: item.name || '',
      quantity: Number(item.quantity || 0),
      unit: normalizeMrlUnit(item.unit),
      unitPrice: Number(item.unit_price || 0),
      availableQty: Number(item.available_qty || 0),
      note: item.note || '',
    })),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    acceptedAt: row.accepted_at ? (typeof row.accepted_at === 'string' ? row.accepted_at : row.accepted_at.toISOString()) : (row.status === 'ACCEPTED' ? (typeof row.updated_at === 'string' ? row.updated_at : row.updated_at.toISOString()) : null),
  };
}

function toBigInt(value) {
  if (value == null || value === '') return null;
  if (typeof value === 'bigint') return value;
  try {
    return BigInt(value);
  } catch {
    return null;
  }
}

const listSelect = `
  mrl.*,
  rr.legacy_mongo_id AS request_legacy_id,
  rr.title AS request_title,
  cu.legacy_mongo_id AS contractor_legacy_id,
  COALESCE(NULLIF(cp.business_name, ''), cu.full_name) AS contractor_name,
  so.legacy_mongo_id AS order_legacy_id,
  so.id AS order_pk,
  so.order_code AS order_code,
  so.status AS order_status,
  cr.legacy_mongo_id AS chat_room_legacy_id,
  EXISTS (
    SELECT 1
    FROM messages msg
    WHERE msg.chat_room_id = cr.id
      AND msg.content LIKE '[[BM:MRL]]%'
      AND msg.content LIKE '%"kind":"MRL_SHARED"%'
      AND msg.content LIKE '%"listId":"' || COALESCE(mrl.legacy_mongo_id, mrl.id::text) || '"%'
  ) AS chat_synced,
  cust.legacy_mongo_id AS customer_legacy_id,
  cust.full_name AS customer_name,
  loc.formatted_address AS site_address,
  loc.latitude AS site_lat,
  loc.longitude AS site_lng,
  st.legacy_mongo_id AS store_legacy_id,
  st.name AS store_name,
  st_loc.latitude AS store_lat,
  st_loc.longitude AS store_lng,
  st_loc.formatted_address AS store_address,
  st.delivery_enabled AS store_delivery_enabled,
  st.service_radius_km AS store_service_radius_km,
  st.free_delivery_radius_km AS store_free_delivery_radius_km,
  st.base_delivery_fee AS store_base_delivery_fee,
  st.delivery_fee_per_km AS store_delivery_fee_per_km,
  st.delivery_note AS store_delivery_note
`;

const listFromSql = `
     FROM material_requirement_lists mrl
     LEFT JOIN repair_requests rr ON rr.id = mrl.repair_request_id
     LEFT JOIN service_orders so ON so.repair_request_id = rr.id
     LEFT JOIN chat_rooms cr ON cr.repair_request_id = rr.id AND cr.room_kind = 'CUSTOMER_CONTRACTOR'
     LEFT JOIN users cu ON cu.id = mrl.contractor_user_id
     LEFT JOIN contractor_profiles cp ON cp.user_id = cu.id
     JOIN users cust ON cust.id = COALESCE(mrl.customer_user_id, rr.customer_user_id)
     LEFT JOIN locations loc ON loc.id = rr.location_id
     LEFT JOIN stores st ON st.id = mrl.store_id
     LEFT JOIN locations st_loc ON st_loc.id = st.location_id
`;

async function loadList(whereSql, params) {
  const rows = await prisma.$queryRawUnsafe(
    `SELECT ${listSelect}
     ${listFromSql}
     WHERE ${whereSql}
     LIMIT 1`,
    ...params
  );
  return rows[0] || null;
}

async function loadItems(listPk) {
  const pk = toBigInt(listPk);
  return prisma.$queryRaw`
    SELECT * FROM material_requirement_items
    WHERE list_id = ${pk}
    ORDER BY sort_order ASC, id ASC
  `;
}

async function loadQuotes(listPk) {
  const pk = toBigInt(listPk);
  const quotes = await prisma.$queryRaw`
    SELECT mq.*, st.legacy_mongo_id AS store_legacy_id, su.legacy_mongo_id AS store_user_legacy_id
    FROM material_quotes mq
    JOIN stores st ON st.id = mq.store_id
    JOIN users su ON su.id = mq.store_user_id
    WHERE mq.list_id = ${pk}
    ORDER BY mq.created_at DESC
  `;
  const result = [];
  for (const quote of quotes) {
    const quotePk = toBigInt(quote.id);
    const items = await prisma.$queryRaw`
      SELECT mqi.*, mri.name, mri.quantity, mri.unit
      FROM material_quote_items mqi
      JOIN material_requirement_items mri ON mri.id = mqi.requirement_item_id
      WHERE mqi.quote_id = ${quotePk}
    `;
    result.push(quotePublic(quote, items));
  }
  return result;
}

async function hydrate(row) {
  if (!row) return null;
  if (row.parent_list_id && !row.parent_legacy_id) {
    const pk = toBigInt(row.parent_list_id);
    const parent = await prisma.$queryRaw`
      SELECT legacy_mongo_id FROM material_requirement_lists WHERE id = ${pk} LIMIT 1
    `;
    row.parent_legacy_id = parent[0]?.legacy_mongo_id || '';
  }
  const items = await loadItems(row.id);
  const quotes = await loadQuotes(row.id);
  return listPublic(row, items, quotes);
}

async function findByPublicId(id) {
  const key = text(id, 40);
  if (!key) return null;
  if (/^\d+$/.test(key)) {
    const row = await loadList('mrl.id = $1::bigint OR mrl.legacy_mongo_id = $2', [key, key]);
    return hydrate(row);
  }
  const row = await loadList('mrl.legacy_mongo_id = $1', [key]);
  return hydrate(row);
}

async function findActiveByRequest(requestPk) {
  const pk = toBigInt(requestPk);
  const row = await loadList(
    "mrl.repair_request_id = $1::bigint AND mrl.parent_list_id IS NULL AND mrl.status <> 'CANCELLED'",
    [pk]
  );
  return hydrate(row);
}

async function findSavedDraft(parentPk) {
  const pk = toBigInt(parentPk);
  const row = await loadList("mrl.parent_list_id = $1::bigint AND mrl.status = 'DRAFT'", [pk]);
  return hydrate(row);
}

async function findRequestForStore({ parentPk, sourcePk, storePk }) {
  const store = toBigInt(storePk);
  if (!store) return null;
  const ids = [toBigInt(parentPk), toBigInt(sourcePk)].filter(Boolean);
  for (const pk of ids) {
    const row = await loadList(
      `mrl.store_id = $1::bigint AND mrl.status <> 'CANCELLED'
       AND (mrl.id = $2::bigint OR mrl.parent_list_id = $2::bigint)`,
      [store, pk]
    );
    if (row) return hydrate(row);
  }
  return null;
}

async function listByContractor(contractorPk, opts = {}) {
  const pk = toBigInt(contractorPk);
  const { skip, limit } = opts;
  const countResult = await prisma.$queryRawUnsafe(
    `SELECT COUNT(*)::bigint AS count
     FROM material_requirement_lists mrl
     WHERE mrl.contractor_user_id = $1::bigint AND mrl.parent_list_id IS NULL`,
    pk
  );
  const total = Number(countResult[0]?.count || 0);
  const paginationSql = limit != null ? ` LIMIT ${Number(limit)} OFFSET ${Number(skip || 0)}` : '';
  const rows = await prisma.$queryRawUnsafe(
    `SELECT ${listSelect}
     ${listFromSql}
     WHERE mrl.contractor_user_id = $1::bigint AND mrl.parent_list_id IS NULL
     ORDER BY mrl.created_at DESC${paginationSql}`,
    pk
  );
  const out = await Promise.all(rows.map((row) => hydrate(row)));
  if (limit != null) {
    return { items: out, total };
  }
  return out;
}

async function customerStores(customerPk) {
  const pk = toBigInt(customerPk);
  const rows = await prisma.$queryRawUnsafe(
    `SELECT DISTINCT COALESCE(st.legacy_mongo_id, st.id::text) AS id, st.name
     FROM material_requirement_lists mrl
     JOIN stores st ON st.id = mrl.store_id
     LEFT JOIN repair_requests rr ON rr.id = mrl.repair_request_id
     WHERE (mrl.customer_user_id = $1::bigint OR rr.customer_user_id = $1::bigint)
       AND mrl.status <> 'CANCELLED'
     ORDER BY st.name ASC`,
    pk
  );
  return rows.map((r) => ({ id: r.id ? String(r.id) : '', name: r.name || '' }));
}

async function listByCustomer(customerPk, opts = {}) {
  const pk = toBigInt(customerPk);
  const { skip, limit, status, search, storeId, sort, repairRequestId } = opts;

  const whereConditions = [
    `(mrl.customer_user_id = $1::bigint OR rr.customer_user_id = $1::bigint)`,
    `mrl.status <> 'CANCELLED'`,
    `NOT (mrl.parent_list_id IS NULL AND mrl.store_id IS NULL AND mrl.status = 'DRAFT')`,
  ];
  if (!repairRequestId) {
    whereConditions.push(`NOT (
      mrl.parent_list_id IS NULL 
      AND mrl.store_id IS NULL 
      AND EXISTS (
        SELECT 1 FROM material_requirement_lists child 
        WHERE child.parent_list_id = mrl.id 
          AND (child.customer_user_id = $1::bigint OR rr.customer_user_id = $1::bigint)
          AND child.status <> 'CANCELLED'
      )
    )`);
  }
  const params = [pk];

  if (repairRequestId) {
    params.push(repairRequestId);
    whereConditions.push(`(rr.legacy_mongo_id = $${params.length} OR rr.id::text = $${params.length})`);
  }

  if (status && status !== 'all' && status !== 'ALL') {
    const s = String(status).toUpperCase();
    if (s === 'DRAFT') {
      whereConditions.push(`mrl.status = 'DRAFT'`);
    } else if (s === 'SENT') {
      whereConditions.push(`mrl.status = 'SENT'`);
    } else if (s === 'QUOTED') {
      whereConditions.push(`mrl.status = 'QUOTED'`);
    } else if (s === 'CONFIRMED') {
      whereConditions.push(`mrl.status IN ('CONFIRMED', 'PREPARING', 'DELIVERING', 'DELIVERED')`);
    } else if (s === 'REJECTED') {
      whereConditions.push(`mrl.status = 'REJECTED'`);
    } else {
      params.push(s);
      whereConditions.push(`mrl.status = $${params.length}`);
    }
  }

  if (search && String(search).trim()) {
    const q = `%${String(search).trim()}%`;
    params.push(q);
    const pIdx = params.length;
    whereConditions.push(`(
      mrl.title ILIKE $${pIdx} 
      OR rr.title ILIKE $${pIdx} 
      OR st.name ILIKE $${pIdx} 
      OR mrl.legacy_mongo_id ILIKE $${pIdx}
      OR ('MR-' || UPPER(RIGHT(COALESCE(mrl.legacy_mongo_id, mrl.id::text), 6))) ILIKE $${pIdx}
    )`);
  }

  if (storeId && storeId !== 'all') {
    if (storeId === 'none' || storeId === 'unassigned') {
      whereConditions.push(`mrl.store_id IS NULL`);
    } else {
      params.push(storeId);
      whereConditions.push(`(st.legacy_mongo_id = $${params.length} OR st.id::text = $${params.length})`);
    }
  }

  const whereSql = whereConditions.join(' AND ');

  const countResult = await prisma.$queryRawUnsafe(
    `SELECT COUNT(*)::bigint AS count
     FROM material_requirement_lists mrl
     LEFT JOIN repair_requests rr ON rr.id = mrl.repair_request_id
     LEFT JOIN stores st ON st.id = mrl.store_id
     WHERE ${whereSql}`,
    ...params
  );
  const total = Number(countResult[0]?.count || 0);

  const sortSql = sort === 'oldest' ? 'ORDER BY mrl.created_at ASC' : 'ORDER BY mrl.created_at DESC';
  const paginationSql = limit != null ? ` LIMIT ${Number(limit)} OFFSET ${Number(skip || 0)}` : '';

  const rows = await prisma.$queryRawUnsafe(
    `SELECT ${listSelect}
     ${listFromSql}
     WHERE ${whereSql}
     ${sortSql}${paginationSql}`,
    ...params
  );
  const out = await Promise.all(rows.map((row) => hydrate(row)));
  if (limit != null) {
    return { items: out, total };
  }
  return out;
}

async function listByStore(storePk, opts = {}) {
  const pk = toBigInt(storePk);
  const { skip, limit } = opts;
  const countResult = await prisma.$queryRawUnsafe(
    `SELECT COUNT(*)::bigint AS count
     FROM material_requirement_lists mrl
     WHERE mrl.store_id = $1::bigint AND mrl.status IN ('SENT','QUOTED','CONFIRMED','PREPARING','DELIVERING','DELIVERED','COMPLETED','CANCELLED','REJECTED')`,
    pk
  );
  const total = Number(countResult[0]?.count || 0);
  const paginationSql = limit != null ? ` LIMIT ${Number(limit)} OFFSET ${Number(skip || 0)}` : '';
  const rows = await prisma.$queryRawUnsafe(
    `SELECT ${listSelect}
     ${listFromSql}
     WHERE mrl.store_id = $1::bigint AND mrl.status IN ('SENT','QUOTED','CONFIRMED','PREPARING','DELIVERING','DELIVERED','COMPLETED','CANCELLED','REJECTED')
     ORDER BY mrl.updated_at DESC${paginationSql}`,
    pk
  );
  const out = await Promise.all(rows.map((row) => hydrate(row)));
  if (limit != null) {
    return { items: out, total };
  }
  return out;
}

async function insertList({ requestPk, contractorPk, customerPk, note, title, parentPk, status, storePk }) {
  const legacy = newId();
  const reqPk = toBigInt(requestPk);
  const conPk = toBigInt(contractorPk);
  const custPk = toBigInt(customerPk);
  const parent = parentPk ? toBigInt(parentPk) : null;
  const store = storePk ? toBigInt(storePk) : null;
  const rows = await prisma.$queryRawUnsafe(
    `INSERT INTO material_requirement_lists (
      legacy_mongo_id, repair_request_id, contractor_user_id, customer_user_id, store_id, note, status, parent_list_id, title
    ) VALUES (
      $1, $2::bigint, $3::bigint, $4::bigint, $5::bigint, $6, $7, $8::bigint, $9
    )
    RETURNING *`,
    legacy,
    reqPk,
    conPk,
    custPk,
    store,
    text(note, 1000),
    status || 'DRAFT',
    parent,
    text(title, 140)
  );
  return rows[0];
}

async function cloneList({ sourcePk, parentPk, status, storePk, title, note }) {
  const source = await prisma.$queryRaw`
    SELECT * FROM material_requirement_lists WHERE id = ${toBigInt(sourcePk)} LIMIT 1
  `;
  const row = source[0];
  if (!row) return null;
  const created = await insertList({
    requestPk: row.repair_request_id,
    contractorPk: row.contractor_user_id,
    customerPk: row.customer_user_id,
    note: note == null ? row.note : note,
    title: title == null ? row.title : title,
    parentPk: parentPk || row.id,
    status: status || 'DRAFT',
    storePk,
  });
  const items = await loadItems(row.id);
  for (let i = 0; i < items.length; i += 1) {
    await insertItem(created.id, {
      name: items[i].name,
      specification: items[i].specification,
      unit: items[i].unit,
      quantity: items[i].quantity,
      notes: items[i].notes,
    }, i);
  }
  return created;
}

async function insertItem(listPk, item, sortOrder) {
  const pk = toBigInt(listPk);
  const rows = await prisma.$queryRaw`
    INSERT INTO material_requirement_items (
      list_id, name, specification, unit, quantity, notes, sort_order
    ) VALUES (
      ${pk}, ${item.name}, ${item.specification || ''}, ${item.unit || ''},
      ${qty(item.quantity)}::numeric, ${item.notes || ''}, ${sortOrder}
    )
    RETURNING *
  `;
  return rows[0];
}

async function updateItem(itemPk, item) {
  const pk = toBigInt(itemPk);
  const rows = await prisma.$queryRaw`
    UPDATE material_requirement_items
    SET name = ${item.name},
        specification = ${item.specification || ''},
        unit = ${item.unit || ''},
        quantity = ${qty(item.quantity)}::numeric,
        notes = ${item.notes || ''},
        updated_at = now()
    WHERE id = ${pk}
    RETURNING *
  `;
  return rows[0];
}

async function deleteItem(itemPk, listPk) {
  const iPk = toBigInt(itemPk);
  const lPk = toBigInt(listPk);
  await prisma.$executeRaw`
    DELETE FROM material_requirement_items WHERE id = ${iPk} AND list_id = ${lPk}
  `;
}

async function listPkByPublicId(id) {
  const key = text(id, 40);
  if (!key) return null;
  if (/^\d+$/.test(key)) {
    const rows = await prisma.$queryRaw`
      SELECT id FROM material_requirement_lists WHERE id = ${BigInt(key)} OR legacy_mongo_id = ${key} LIMIT 1
    `;
    return rows[0]?.id || null;
  }
  const rows = await prisma.$queryRaw`
    SELECT id FROM material_requirement_lists WHERE legacy_mongo_id = ${key} LIMIT 1
  `;
  return rows[0]?.id || null;
}

async function replaceItems(listPk, items) {
  const pk = toBigInt(listPk);
  await prisma.$executeRaw`DELETE FROM material_requirement_items WHERE list_id = ${pk}`;
  for (let i = 0; i < (items || []).length; i += 1) {
    await insertItem(pk, items[i], i);
  }
}

async function updateList(listPk, fields) {
  const pk = toBigInt(listPk);
  const status = fields.status;
  const note = fields.note;
  const title = fields.title;
  const storePk = fields.storePk === undefined ? undefined : fields.storePk;
  const rejectReason = fields.rejectReason;
  const rejectedBy = fields.rejectedBy;
  const rejectedAt = fields.rejectedAt;
  const confirmedAt = fields.confirmedAt;
  const storeCompletedAt = fields.storeCompletedAt;
  const storeConfirmMethod = fields.storeConfirmMethod;
  const customerCompletedAt = fields.customerCompletedAt;
  const customerConfirmMethod = fields.customerConfirmMethod;
  const completedAt = fields.completedAt;
  const rows = await prisma.$queryRawUnsafe(
    `UPDATE material_requirement_lists
     SET status = COALESCE($2, status),
         note = COALESCE($3, note),
         store_id = CASE WHEN $4::int = 1 THEN $5::bigint ELSE store_id END,
         title = COALESCE($6, title),
         reject_reason = CASE WHEN $7::int = 1 THEN $8::varchar ELSE reject_reason END,
         rejected_by = CASE WHEN $9::int = 1 THEN $10::varchar ELSE rejected_by END,
         rejected_at = CASE WHEN $11::int = 1 THEN $12::timestamptz ELSE rejected_at END,
         confirmed_at = CASE 
           WHEN $13::int = 1 THEN $14::timestamptz 
           WHEN $2 = 'CONFIRMED' THEN now() 
           ELSE confirmed_at 
         END,
         store_completed_at = CASE WHEN $15::int = 1 THEN $16::timestamptz ELSE store_completed_at END,
         store_confirm_method = CASE WHEN $17::int = 1 THEN $18::varchar ELSE store_confirm_method END,
         customer_completed_at = CASE WHEN $19::int = 1 THEN $20::timestamptz ELSE customer_completed_at END,
         customer_confirm_method = CASE WHEN $21::int = 1 THEN $22::varchar ELSE customer_confirm_method END,
         completed_at = CASE 
           WHEN $23::int = 1 THEN $24::timestamptz 
           WHEN $2 = 'COMPLETED' THEN now() 
           ELSE completed_at 
         END,
         updated_at = now()
     WHERE id = $1::bigint
     RETURNING *`,
    pk,
    status || null,
    note == null ? null : text(note, 1000),
    storePk === undefined ? 0 : 1,
    storePk ? toBigInt(storePk) : null,
    title == null ? null : text(title, 140),
    rejectReason === undefined ? 0 : 1,
    rejectReason == null ? null : text(rejectReason, 1000),
    rejectedBy === undefined ? 0 : 1,
    rejectedBy == null ? null : text(rejectedBy, 30),
    rejectedAt === undefined ? 0 : 1,
    rejectedAt == null ? null : (rejectedAt instanceof Date ? rejectedAt.toISOString() : String(rejectedAt)),
    confirmedAt === undefined ? 0 : 1,
    confirmedAt == null ? null : (confirmedAt instanceof Date ? confirmedAt.toISOString() : String(confirmedAt)),
    storeCompletedAt === undefined ? 0 : 1,
    storeCompletedAt == null ? null : (storeCompletedAt instanceof Date ? storeCompletedAt.toISOString() : String(storeCompletedAt)),
    storeConfirmMethod === undefined ? 0 : 1,
    storeConfirmMethod == null ? null : text(storeConfirmMethod, 20),
    customerCompletedAt === undefined ? 0 : 1,
    customerCompletedAt == null ? null : (customerCompletedAt instanceof Date ? customerCompletedAt.toISOString() : String(customerCompletedAt)),
    customerConfirmMethod === undefined ? 0 : 1,
    customerConfirmMethod == null ? null : text(customerConfirmMethod, 20),
    completedAt === undefined ? 0 : 1,
    completedAt == null ? null : (completedAt instanceof Date ? completedAt.toISOString() : String(completedAt))
  );
  return rows[0];
}

async function atomicTransitionStoreComplete(listPk, method = 'MANUAL') {
  const pk = toBigInt(listPk);
  const rows = await prisma.$queryRawUnsafe(
    `UPDATE material_requirement_lists
     SET status = 'DELIVERED',
         store_completed_at = now(),
         store_confirm_method = $2::varchar,
         updated_at = now()
     WHERE id = $1::bigint AND status = 'CONFIRMED'
     RETURNING *`,
    pk,
    text(method, 20) || 'MANUAL'
  );
  return rows[0] || null;
}

async function atomicTransitionCustomerComplete(listPk, method = 'MANUAL') {
  const pk = toBigInt(listPk);
  const rows = await prisma.$queryRawUnsafe(
    `UPDATE material_requirement_lists
     SET status = 'COMPLETED',
         customer_completed_at = now(),
         customer_confirm_method = $2::varchar,
         completed_at = now(),
         updated_at = now()
     WHERE id = $1::bigint AND status = 'DELIVERED'
     RETURNING *`,
    pk,
    text(method, 20) || 'MANUAL'
  );
  return rows[0] || null;
}

async function findListsEligibleForAutoStoreConfirm({ cutoff, activationDate, limit = 50 }) {
  const cutoffDate = cutoff instanceof Date ? cutoff.toISOString() : String(cutoff);
  const actDate = activationDate ? (activationDate instanceof Date ? activationDate.toISOString() : String(activationDate)) : '2026-11-28T00:00:00.000Z';
  const lim = Math.max(1, Math.min(Number(limit) || 50, 200));

  const rows = await prisma.$queryRawUnsafe(
    `SELECT ${listSelect}
     ${listFromSql}
     WHERE mrl.status = 'CONFIRMED'
       AND mrl.store_id IS NOT NULL
       AND mrl.confirmed_at IS NOT NULL
       AND mrl.confirmed_at <= $1::timestamptz
       AND mrl.confirmed_at >= $2::timestamptz
       AND mrl.store_completed_at IS NULL
       AND (mrl.estimated_delivery_at IS NULL OR mrl.estimated_delivery_at <= now())
       AND EXISTS (
         SELECT 1 FROM material_quotes mq
         JOIN material_quote_items mqi ON mqi.quote_id = mq.id
         WHERE mq.list_id = mrl.id
           AND mq.status = 'ACCEPTED'
           AND mqi.unit_price > 0
           AND mqi.available_qty > 0
       )
       AND NOT EXISTS (
         SELECT 1 FROM service_orders so
         JOIN complaints c ON c.service_order_id = so.id
         WHERE so.repair_request_id = mrl.repair_request_id
           AND c.status IN ('OPEN', 'PROCESSING')
       )
     ORDER BY mrl.confirmed_at ASC
     LIMIT ${lim}`,
    cutoffDate,
    actDate
  );
  return Promise.all(rows.map(hydrate));
}

async function findListsEligibleForAutoCustomerComplete({ cutoff, activationDate, limit = 50 }) {
  const cutoffDate = cutoff instanceof Date ? cutoff.toISOString() : String(cutoff);
  const actDate = activationDate ? (activationDate instanceof Date ? activationDate.toISOString() : String(activationDate)) : '2026-11-28T00:00:00.000Z';
  const lim = Math.max(1, Math.min(Number(limit) || 50, 200));

  const rows = await prisma.$queryRawUnsafe(
    `SELECT ${listSelect}
     ${listFromSql}
     WHERE mrl.status = 'DELIVERED'
       AND mrl.store_completed_at IS NOT NULL
       AND mrl.store_completed_at <= $1::timestamptz
       AND mrl.store_completed_at >= $2::timestamptz
       AND mrl.completed_at IS NULL
       AND NOT EXISTS (
         SELECT 1 FROM service_orders so
         JOIN complaints c ON c.service_order_id = so.id
         WHERE so.repair_request_id = mrl.repair_request_id
           AND c.status IN ('OPEN', 'PROCESSING')
       )
     ORDER BY mrl.store_completed_at ASC
     LIMIT ${lim}`,
    cutoffDate,
    actDate
  );
  return Promise.all(rows.map(hydrate));
}

async function insertQuote({ listPk, storePk, storeUserPk, deliveryFee, distanceKm, note, lines }) {
  const legacy = newId();
  const lPk = toBigInt(listPk);
  const sPk = toBigInt(storePk);
  const suPk = toBigInt(storeUserPk);
  const dist = distanceKm != null && distanceKm !== '' ? Number(distanceKm) : null;
  const quotes = await prisma.$queryRaw`
    INSERT INTO material_quotes (
      legacy_mongo_id, list_id, store_id, store_user_id, status, delivery_fee, distance_km, note
    ) VALUES (
      ${legacy}, ${lPk}, ${sPk}, ${suPk}, 'SENT',
      ${money(deliveryFee)}::numeric, ${dist != null ? dist : null}::numeric, ${text(note, 1000)}
    )
    RETURNING *
  `;
  const quote = quotes[0];
  const qPk = toBigInt(quote.id);
  for (const line of lines) {
    const itmPk = toBigInt(line.itemPk);
    await prisma.$queryRaw`
      INSERT INTO material_quote_items (
        quote_id, requirement_item_id, unit_price, available_qty, note
      ) VALUES (
        ${qPk}, ${itmPk}, ${money(line.unitPrice)}::numeric,
        ${qty(line.availableQty)}::numeric, ${text(line.note, 500)}
      )
    `;
  }
  return quote;
}

async function updateQuoteStatus(quotePk, status) {
  const pk = toBigInt(quotePk);
  const rows = await prisma.$queryRaw`
    UPDATE material_quotes 
    SET status = ${status}, 
        accepted_at = CASE WHEN ${status} = 'ACCEPTED' THEN now() ELSE accepted_at END,
        updated_at = now()
    WHERE id = ${pk}
    RETURNING *
  `;
  return rows[0];
}

async function updateQuote(quotePk, { deliveryFee, distanceKm, note, lines }) {
  const qPk = toBigInt(quotePk);
  const dist = distanceKm != null && distanceKm !== '' ? Number(distanceKm) : null;
  const quotes = await prisma.$queryRaw`
    UPDATE material_quotes
    SET delivery_fee = ${money(deliveryFee)}::numeric,
        distance_km = ${dist != null ? dist : null}::numeric,
        note = ${text(note, 1000)},
        updated_at = now()
    WHERE id = ${qPk}
    RETURNING *
  `;
  await prisma.$executeRaw`
    DELETE FROM material_quote_items WHERE quote_id = ${qPk}
  `;
  for (const line of lines) {
    const itmPk = toBigInt(line.itemPk);
    await prisma.$queryRaw`
      INSERT INTO material_quote_items (
        quote_id, requirement_item_id, unit_price, available_qty, note
      ) VALUES (
        ${qPk}, ${itmPk}, ${money(line.unitPrice)}::numeric,
        ${qty(line.availableQty)}::numeric, ${text(line.note, 500)}
      )
    `;
  }
  return quotes[0];
}

async function findQuotePk(publicId) {
  const key = text(publicId, 40);
  if (!key) return null;
  if (/^\d+$/.test(key)) {
    const rows = await prisma.$queryRaw`
      SELECT id FROM material_quotes WHERE id = ${BigInt(key)} OR legacy_mongo_id = ${key} LIMIT 1
    `;
    return rows[0] || null;
  }
  const rows = await prisma.$queryRaw`
    SELECT id FROM material_quotes WHERE legacy_mongo_id = ${key} LIMIT 1
  `;
  return rows[0] || null;
}

async function userPk(legacyId) {
  const id = text(legacyId, 40);
  if (!id) return null;
  if (/^\d+$/.test(id)) {
    const row = await prisma.users.findFirst({ where: { OR: [{ id: BigInt(id) }, { legacy_mongo_id: id }] }, select: { id: true } });
    return row?.id || null;
  }
  const row = await prisma.users.findFirst({ where: { legacy_mongo_id: id }, select: { id: true } });
  return row?.id || null;
}

async function requestRow(legacyId) {
  const id = text(legacyId, 40);
  if (!id) return null;
  if (/^\d+$/.test(id)) {
    const pk = BigInt(id);
    const rows = await prisma.$queryRaw`
      SELECT rr.*, cu.legacy_mongo_id AS contractor_legacy_id, ru.legacy_mongo_id AS request_legacy_id
      FROM repair_requests rr
      LEFT JOIN users cu ON cu.id = rr.contractor_user_id
      JOIN users ru ON ru.id = rr.customer_user_id
      WHERE rr.id = ${pk} OR rr.legacy_mongo_id = ${id}
      LIMIT 1
    `;
    return rows[0] || null;
  }
  const rows = await prisma.$queryRaw`
    SELECT rr.*, cu.legacy_mongo_id AS contractor_legacy_id, ru.legacy_mongo_id AS request_legacy_id
    FROM repair_requests rr
    LEFT JOIN users cu ON cu.id = rr.contractor_user_id
    JOIN users ru ON ru.id = rr.customer_user_id
    WHERE rr.legacy_mongo_id = ${id}
    LIMIT 1
  `;
  return rows[0] || null;
}

async function storeRow(legacyId) {
  const id = text(legacyId, 40);
  if (!id) return null;
  if (/^\d+$/.test(id)) {
    const pk = BigInt(id);
    const rows = await prisma.$queryRaw`
      SELECT st.*, ow.legacy_mongo_id AS owner_legacy_id
      FROM stores st
      JOIN users ow ON ow.id = st.owner_user_id
      WHERE st.id = ${pk} OR st.legacy_mongo_id = ${id}
      LIMIT 1
    `;
    return rows[0] || null;
  }
  const rows = await prisma.$queryRaw`
    SELECT st.*, ow.legacy_mongo_id AS owner_legacy_id
    FROM stores st
    JOIN users ow ON ow.id = st.owner_user_id
    WHERE st.legacy_mongo_id = ${id}
    LIMIT 1
  `;
  return rows[0] || null;
}

async function tablesReady() {
  const rows = await prisma.$queryRaw`
    SELECT 1 AS ok FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'material_requirement_lists'
    LIMIT 1
  `;
  return Boolean(rows[0]);
}

const FULFILLMENT_CHECK = `CHECK (status IN ('DRAFT','SENT','QUOTED','CONFIRMED','PREPARING','DELIVERING','DELIVERED','COMPLETED','CANCELLED','REJECTED'))`;

async function ensureFulfillmentConstraint() {
  const rows = await prisma.$queryRawUnsafe(`
    SELECT pg_get_constraintdef(c.oid) AS def
    FROM pg_constraint c
    JOIN pg_class t ON t.oid = c.conrelid
    WHERE t.relname = 'material_requirement_lists' AND c.conname = 'chk_mrl_status'
    LIMIT 1
  `);
  const def = String(rows[0]?.def || '');
  if (def.includes('COMPLETED') && def.includes('DELIVERED') && def.includes('REJECTED')) {
    return false;
  }
  await prisma.$executeRawUnsafe('ALTER TABLE material_requirement_lists DROP CONSTRAINT IF EXISTS chk_mrl_status');
  await prisma.$executeRawUnsafe(`ALTER TABLE material_requirement_lists ADD CONSTRAINT chk_mrl_status ${FULFILLMENT_CHECK}`);
  return true;
}

async function ensureCustomerSaveSchema() {
  await prisma.$executeRawUnsafe(`
    ALTER TABLE material_requirement_lists
      ADD COLUMN IF NOT EXISTS parent_list_id BIGINT REFERENCES material_requirement_lists(id) ON DELETE SET NULL
  `);
  await prisma.$executeRawUnsafe(`
    ALTER TABLE material_requirement_lists
      ADD COLUMN IF NOT EXISTS title VARCHAR(140) NOT NULL DEFAULT ''
  `);
  await prisma.$executeRawUnsafe('DROP INDEX IF EXISTS uq_mrl_active_request');
  await prisma.$executeRawUnsafe(`
    CREATE UNIQUE INDEX IF NOT EXISTS uq_mrl_source_request
      ON material_requirement_lists (repair_request_id)
      WHERE parent_list_id IS NULL AND status <> 'CANCELLED'
  `);
  await prisma.$executeRawUnsafe(`
    CREATE UNIQUE INDEX IF NOT EXISTS uq_mrl_saved_draft
      ON material_requirement_lists (parent_list_id)
      WHERE parent_list_id IS NOT NULL AND status = 'DRAFT'
  `);
  await prisma.$executeRawUnsafe(`
    CREATE UNIQUE INDEX IF NOT EXISTS uq_mrl_parent_store
      ON material_requirement_lists (parent_list_id, store_id)
      WHERE parent_list_id IS NOT NULL AND store_id IS NOT NULL AND status <> 'CANCELLED'
  `);
  return true;
}

let directRequestSchemaReady = false;

async function ensureDirectRequestSchema() {
  if (directRequestSchemaReady) return true;
  await prisma.$executeRawUnsafe(`
    ALTER TABLE material_requirement_lists
      ALTER COLUMN repair_request_id DROP NOT NULL
  `);
  await prisma.$executeRawUnsafe(`
    ALTER TABLE material_requirement_lists
      ALTER COLUMN contractor_user_id DROP NOT NULL
  `);
  await prisma.$executeRawUnsafe(`
    ALTER TABLE material_requirement_lists
      ADD COLUMN IF NOT EXISTS customer_user_id BIGINT REFERENCES users(id) ON DELETE SET NULL
  `);
  await prisma.$executeRawUnsafe(`
    ALTER TABLE material_requirement_lists
      ADD COLUMN IF NOT EXISTS reject_reason VARCHAR(1000) DEFAULT NULL,
      ADD COLUMN IF NOT EXISTS rejected_by VARCHAR(30) DEFAULT NULL,
      ADD COLUMN IF NOT EXISTS rejected_at TIMESTAMPTZ(6) DEFAULT NULL,
      ADD COLUMN IF NOT EXISTS confirmed_at TIMESTAMPTZ(6) DEFAULT NULL,
      ADD COLUMN IF NOT EXISTS store_completed_at TIMESTAMPTZ(6) DEFAULT NULL,
      ADD COLUMN IF NOT EXISTS store_confirm_method VARCHAR(20) DEFAULT NULL,
      ADD COLUMN IF NOT EXISTS customer_completed_at TIMESTAMPTZ(6) DEFAULT NULL,
      ADD COLUMN IF NOT EXISTS customer_confirm_method VARCHAR(20) DEFAULT NULL,
      ADD COLUMN IF NOT EXISTS completed_at TIMESTAMPTZ(6) DEFAULT NULL,
      ADD COLUMN IF NOT EXISTS estimated_delivery_at TIMESTAMPTZ(6) DEFAULT NULL
  `);
  await prisma.$executeRawUnsafe(`
    ALTER TABLE material_quotes
      ADD COLUMN IF NOT EXISTS distance_km NUMERIC(8,2) DEFAULT NULL,
      ADD COLUMN IF NOT EXISTS accepted_at TIMESTAMPTZ(6) DEFAULT NULL
  `);
  await prisma.$executeRawUnsafe(`
    CREATE INDEX IF NOT EXISTS idx_mrl_customer_user
      ON material_requirement_lists (customer_user_id)
  `);
  await prisma.$executeRawUnsafe(`
    CREATE INDEX IF NOT EXISTS idx_mrl_auto_store_confirm
      ON material_requirement_lists (status, confirmed_at)
      WHERE status = 'CONFIRMED'
  `);
  await prisma.$executeRawUnsafe(`
    CREATE INDEX IF NOT EXISTS idx_mrl_auto_customer_complete
      ON material_requirement_lists (status, store_completed_at)
      WHERE status = 'DELIVERED'
  `);
  await prisma.$executeRawUnsafe(`
    UPDATE material_requirement_lists mrl
    SET customer_user_id = rr.customer_user_id
    FROM repair_requests rr
    WHERE mrl.repair_request_id = rr.id
      AND mrl.customer_user_id IS NULL
  `);
  directRequestSchemaReady = true;
  return true;
}

module.exports = {
  newId,
  findByPublicId,
  findActiveByRequest,
  findSavedDraft,
  findRequestForStore,
  listByContractor,
  listByCustomer,
  listByStore,
  insertList,
  cloneList,
  insertItem,
  updateItem,
  deleteItem,
  replaceItems,
  listPkByPublicId,
  updateList,
  insertQuote,
  updateQuoteStatus,
  updateQuote,
  findQuotePk,
  userPk,
  requestRow,
  storeRow,
  tablesReady,
  ensureFulfillmentConstraint,
  ensureCustomerSaveSchema,
  ensureDirectRequestSchema,
  atomicTransitionStoreComplete,
  atomicTransitionCustomerComplete,
  findListsEligibleForAutoStoreConfirm,
  findListsEligibleForAutoCustomerComplete,
  loadItems,
  hydrate,
  customerStores,
};
