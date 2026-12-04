const SEMANTIC_TYPE = Object.freeze({
  SUCCESS: 'SUCCESS',
  ERROR: 'ERROR',
  WARNING: 'WARNING',
  INFO: 'INFO',
  PENDING: 'PENDING',
  NEW_MESSAGE: 'NEW_MESSAGE',
  NEW_REVIEW: 'NEW_REVIEW',
});

/**
 * Resolves semantic type based on notification type, meta status, and explicit metadata.
 * Does NOT inspect or parse Vietnamese or English text strings.
 */
function resolveSemanticType(item = {}) {
  const meta = item.meta || {};
  if (meta.semanticType && SEMANTIC_TYPE[meta.semanticType.toUpperCase()]) {
    return SEMANTIC_TYPE[meta.semanticType.toUpperCase()];
  }
  if (item.semanticType && SEMANTIC_TYPE[item.semanticType.toUpperCase()]) {
    return SEMANTIC_TYPE[item.semanticType.toUpperCase()];
  }

  const type = String(item.type || item.notification_type || '').toUpperCase();
  const status = String(meta.status || '').toUpperCase();

  // Explicit type mappings
  switch (type) {
    case 'PAYMENT_SUCCESS':
    case 'ORDER_COMPLETED':
    case 'CONTRACTOR_COMPLETED_JOB':
    case 'QUOTATION_ACCEPTED':
    case 'CONTRACTOR_ACCEPTED_JOB':
    case 'WELCOME':
      return SEMANTIC_TYPE.SUCCESS;

    case 'PAYMENT_FAILED':
      return SEMANTIC_TYPE.ERROR;

    case 'QUOTATION_REJECTED':
    case 'NEW_COMPLAINT':
    case 'COMPLAINT_UPDATED':
      return SEMANTIC_TYPE.WARNING;

    case 'QUOTATION':
    case 'QUOTATION_MODIFY':
    case 'REQUEST':
      return SEMANTIC_TYPE.PENDING;

    case 'NEW_REVIEW':
      return SEMANTIC_TYPE.NEW_REVIEW;

    case 'MESSAGE':
      return SEMANTIC_TYPE.NEW_MESSAGE;

    case 'PROGRESS_UPDATED':
    case 'CONTRACTOR_UPDATED_PROGRESS':
    case 'CONTRACTOR_STARTED_JOB':
      return SEMANTIC_TYPE.INFO;

    case 'STATUS_UPDATE':
      if (status === 'COMPLETED' || status === 'CONFIRMED') {
        return SEMANTIC_TYPE.SUCCESS;
      }
      if (status === 'DELIVERED' || status === 'QUOTED' || status === 'SENT' || status === 'PENDING') {
        return SEMANTIC_TYPE.PENDING;
      }
      if (status === 'CANCELLED' || status === 'REJECTED') {
        return SEMANTIC_TYPE.WARNING;
      }
      return SEMANTIC_TYPE.INFO;

    default:
      if (status === 'COMPLETED' || status === 'CONFIRMED') {
        return SEMANTIC_TYPE.SUCCESS;
      }
      if (status === 'CANCELLED' || status === 'REJECTED') {
        return SEMANTIC_TYPE.WARNING;
      }
      return SEMANTIC_TYPE.INFO;
  }
}

module.exports = {
  SEMANTIC_TYPE,
  resolveSemanticType,
};
