/**
 * Server-side pagination helper for BuildMate.
 * Normalizes page and limit parameters, calculates skip/take,
 * and formats standard pagination metadata.
 */

function parsePagination(query = {}, defaultLimit = 20, maxLimit = 100) {
  const page = Math.max(1, parseInt(query.page, 10) || 1);
  const requestedLimit = parseInt(query.limit, 10) || defaultLimit;
  const limit = Math.min(maxLimit, Math.max(1, requestedLimit));
  const skip = (page - 1) * limit;

  return { page, limit, skip };
}

function buildPaginationMeta(total, page, limit) {
  const totalNum = Math.max(0, Number(total) || 0);
  const totalPages = Math.max(1, Math.ceil(totalNum / limit));
  return {
    page,
    limit,
    total: totalNum,
    totalPages,
    hasNextPage: page < totalPages,
    hasPreviousPage: page > 1,
  };
}

module.exports = {
  parsePagination,
  buildPaginationMeta,
};
