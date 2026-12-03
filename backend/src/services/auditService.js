const { AUDIT_ACTION } = require('../models/AuditLog');
const { AuditLog } = require('../repositories/systemAccess');
const { findUsersByIds } = require('../repositories/partnerAccess');
const { parsePagination, buildPaginationMeta } = require('../utils/pagination');

async function writeAudit({ actorId, actorRole = '', action, entityType, entityId = '', meta = {}, ip = '' }) {
  const doc = await AuditLog.create({
    actorId: actorId || null,
    actorRole,
    action,
    entityType,
    entityId: String(entityId || ''),
    meta,
    ip,
  });
  return doc.toPublic();
}

function fromRequest(req, fields) {
  return writeAudit({
    actorId: req.user?.id,
    actorRole: req.user?.role || '',
    ip: req.ip || req.headers['x-forwarded-for'] || '',
    ...fields,
  });
}

async function listAudit(query = {}) {
  const { page, limit, skip } = parsePagination(query, 50, 200);
  const filter = {};
  if (query.action) filter.action = query.action;
  const [total, rows] = await Promise.all([
    AuditLog.countDocuments(filter),
    AuditLog.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit),
  ]);
  const actors = await findUsersByIds(rows.map((row) => row.actorId).filter(Boolean));
  const byId = new Map(actors.map((actor) => [String(actor._id), actor]));
  const items = rows.map((row) => {
    const actor = row.actorId ? byId.get(String(row.actorId)) : null;
    return {
      ...row.toPublic(),
      actor: actor
        ? { id: actor._id, name: actor.name, email: actor.email, role: actor.role }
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

module.exports = { writeAudit, fromRequest, listAudit, AUDIT_ACTION };
