const { normalizeMrlUnit } = require('./material-requirement.rules');

const MRL_CHAT_MARKER = '[[BM:MRL]]';

function encodeMrlChat(payload, preview) {
  const head = `${MRL_CHAT_MARKER}${String(preview || 'Material list').slice(0, 120)}`;
  const maxBodyLen = Math.max(200, 4000 - head.length - 1);
  let candidate = payload ? { ...payload } : {};
  let body = JSON.stringify(candidate);

  if (body.length > maxBodyLen && Array.isArray(candidate.items)) {
    const totalCount = candidate.itemCount ?? candidate.items.length;
    let items = candidate.items.map((item) => ({ ...item }));
    while (items.length > 3 && JSON.stringify({ ...candidate, itemCount: totalCount, items }).length > maxBodyLen) {
      items = items.slice(0, Math.max(3, Math.floor(items.length / 2)));
    }
    if (JSON.stringify({ ...candidate, itemCount: totalCount, items }).length > maxBodyLen) {
      items = items.slice(0, 3).map((item) => ({
        name: String(item.name || '').slice(0, 60),
        specification: String(item.specification || '').slice(0, 40),
        unit: item.unit || '',
        quantity: item.quantity,
      }));
    }
    candidate = { ...candidate, itemCount: totalCount, items };
    body = JSON.stringify(candidate);
  }

  return `${head}\n${body}`.slice(0, 4000);
}

function parseLooseMrlChat(content) {
  const raw = String(content || '');
  const match = raw.match(/Material list\s+([a-f0-9]{24})\b/i);
  if (!match) return null;
  const rest = raw.slice(match.index + match[0].length);
  const items = rest
    .split(/\s[-–—]\s/)
    .map((part) => part.replace(/^[\s:-]+/, '').trim())
    .filter(Boolean)
    .map((part) => {
      const pieces = part.split('|').map((item) => item.trim()).filter(Boolean);
      const name = pieces[0] || part;
      const qtyUnit = pieces[1] || '';
      const qtyMatch = qtyUnit.match(/^(\d+(?:[.,]\d+)?)\s*(.*)$/);
      return {
        name,
        quantity: qtyMatch ? Number(qtyMatch[1].replace(',', '.')) : 0,
        unit: normalizeMrlUnit(qtyMatch ? qtyMatch[2] : ''),
        specification: pieces[2] || '',
        notes: '',
      };
    });
  return {
    v: 1,
    kind: 'MRL_REQUEST',
    listId: match[1],
    items,
    legacy: true,
  };
}

function parseMrlChat(content) {
  const raw = String(content || '');
  if (raw.startsWith(MRL_CHAT_MARKER)) {
    const start = raw.indexOf('{');
    if (start >= 0) {
      try {
        const payload = JSON.parse(raw.slice(start));
        if (payload && payload.kind && payload.listId) return payload;
      } catch {
        /* fall through to loose text */
      }
    }
  }
  return parseLooseMrlChat(raw);
}

function sharedPayload(list, order = null) {
  const items = (list.items || []).map((item) => ({
    name: item.name,
    specification: item.specification || '',
    unit: normalizeMrlUnit(item.unit),
    quantity: Number(item.quantity) || 0,
    notes: item.notes || '',
  }));
  return {
    v: 1,
    kind: 'MRL_SHARED',
    listId: list.id,
    requestCode: list.requestCode || '',
    requestId: list.requestId || '',
    orderId: order?._id || order?.id ? String(order._id || order.id) : (list.orderId || ''),
    orderCode: order?.orderCode || list.orderCode || '',
    title: list.title || list.requestTitle || '',
    status: list.status || 'SENT',
    contractorName: list.contractorName || '',
    customerName: list.customerName || '',
    itemCount: items.length,
    items,
  };
}

function requestPayload(list) {
  return {
    v: 1,
    kind: 'MRL_REQUEST',
    listId: list.id,
    requestCode: list.requestCode || '',
    requestId: list.requestId || '',
    title: list.title || list.requestTitle || '',
    address: list.siteAddress || '',
    storeName: list.storeName || '',
    status: list.status || 'SENT',
    customerName: list.customerName || '',
    items: (list.items || []).map((item) => ({
      name: item.name,
      specification: item.specification || '',
      unit: normalizeMrlUnit(item.unit),
      quantity: Number(item.quantity) || 0,
      notes: item.notes || '',
    })),
  };
}

function quotePayload(list, quote, total, meta = {}) {
  const items = (quote?.items || []).map((item) => ({
    name: item.name,
    unit: normalizeMrlUnit(item.unit),
    quantity: Number(item.availableQty != null ? item.availableQty : item.quantity) || 0,
    unitPrice: Number(item.unitPrice) || 0,
  }));
  const calcMaterialTotal = items.reduce((sum, item) => sum + item.quantity * item.unitPrice, 0);
  const materialTotal = meta.materialTotal != null ? Number(meta.materialTotal) : calcMaterialTotal;
  const deliveryFee = Number(quote?.deliveryFee != null ? quote.deliveryFee : (meta.deliveryFee || 0));
  const distanceKm = meta.distanceKm != null && Number.isFinite(Number(meta.distanceKm)) ? Number(meta.distanceKm) : undefined;

  return {
    v: 1,
    kind: 'MRL_QUOTE',
    listId: list.id,
    requestCode: list.requestCode || '',
    requestId: list.requestId || '',
    title: list.requestTitle || '',
    address: list.siteAddress || '',
    storeName: list.storeName || '',
    status: quote?.status === 'ACCEPTED' ? 'CONFIRMED' : quote?.status === 'REJECTED' ? 'REJECTED' : 'QUOTED',
    deliveryFee,
    materialTotal,
    distanceKm,
    note: quote?.note || meta.note || '',
    total: Number(total) || (materialTotal + deliveryFee),
    items,
  };
}

function confirmedPayload(list) {
  return {
    v: 1,
    kind: 'MRL_CONFIRMED',
    listId: list.id,
    requestCode: list.requestCode || '',
    requestId: list.requestId || '',
    storeName: list.storeName || '',
    status: 'CONFIRMED',
  };
}

function rejectedPayload(list, reason) {
  return {
    v: 1,
    kind: 'MRL_REJECTED',
    listId: list.id,
    requestCode: list.requestCode || '',
    requestId: list.requestId || '',
    storeName: list.storeName || '',
    status: 'REJECTED',
    rejectedBy: list.rejectedBy || (reason ? 'STORE' : 'CUSTOMER'),
    rejectReason: reason || list.rejectReason || '',
    rejectedAt: list.rejectedAt || new Date().toISOString(),
  };
}

function progressPayload(list) {
  return {
    v: 1,
    kind: 'MRL_PROGRESS',
    listId: list.id,
    requestCode: list.requestCode || '',
    requestId: list.requestId || '',
    storeName: list.storeName || '',
    status: list.status || '',
  };
}

function storeCompletedPayload(list) {
  return {
    v: 1,
    kind: 'MRL_STORE_COMPLETED',
    listId: list.id,
    requestCode: list.requestCode || '',
    requestId: list.requestId || '',
    storeName: list.storeName || '',
    status: 'DELIVERED',
  };
}

function completedPayload(list) {
  return {
    v: 1,
    kind: 'MRL_COMPLETED',
    listId: list.id,
    requestCode: list.requestCode || '',
    requestId: list.requestId || '',
    storeName: list.storeName || '',
    status: 'COMPLETED',
  };
}

module.exports = {
  MRL_CHAT_MARKER,
  encodeMrlChat,
  parseMrlChat,
  parseLooseMrlChat,
  sharedPayload,
  requestPayload,
  quotePayload,
  confirmedPayload,
  rejectedPayload,
  progressPayload,
  storeCompletedPayload,
  completedPayload,
};
