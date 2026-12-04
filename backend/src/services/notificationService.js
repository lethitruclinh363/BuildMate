const { NOTIFICATION_TYPE } = require('../models/Notification');
const { Notification } = require('../repositories/systemAccess');
const { emitToUser } = require('./socketService');
const { parsePagination, buildPaginationMeta } = require('../utils/pagination');
const { resolveSemanticType } = require('../utils/notificationSemantic');

async function notify({ userId, title, message, type, link = '', meta = {} }) {
  const dedupeKey = meta.dedupeKey ? String(meta.dedupeKey) : '';
  const semanticType = meta.semanticType || resolveSemanticType({ type, meta });
  const augmentedMeta = { ...meta, semanticType };

  if (dedupeKey) {
    const existing = await Notification.findOne({ userId, type, 'meta.dedupeKey': dedupeKey });
    if (existing) {
      const pub = existing.toPublic();
      pub.semanticType = pub.meta?.semanticType || semanticType;
      return pub;
    }
  }
  const doc = await Notification.create({
    userId,
    title,
    message,
    type,
    link,
    meta: augmentedMeta,
  });
  const payload = doc.toPublic();
  payload.semanticType = semanticType;
  emitToUser(userId, 'notification:new', payload);
  return payload;
}

async function listForUser(userId, query = {}) {
  const { page, limit, skip } = parsePagination(query, 20, 100);
  const filter = { userId };
  if (query.unreadOnly || query.unread === 'true') filter.isRead = false;
  const [rows, unread, total] = await Promise.all([
    Notification.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit),
    Notification.countDocuments({ userId, isRead: false }),
    Notification.countDocuments(filter),
  ]);
  const pagination = buildPaginationMeta(total, page, limit);
  return { items: rows.map((n) => n.toPublic()), unread, total, page, limit, pagination };
}

async function markRead(userId, id) {
  const doc = await Notification.findOneAndUpdate(
    { _id: id, userId },
    { isRead: true },
    { new: true }
  );
  return doc ? doc.toPublic() : null;
}

async function markAllRead(userId) {
  await Notification.updateMany({ userId, isRead: false }, { isRead: true });
  return { ok: true };
}

module.exports = {
  notify,
  listForUser,
  markRead,
  markAllRead,
  NOTIFICATION_TYPE,
};
