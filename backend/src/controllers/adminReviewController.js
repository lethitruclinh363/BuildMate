const { asyncHandler } = require('../utils/asyncHandler');
const { success, paginated } = require('../utils/response');
const adminReviewService = require('../services/adminReviewService');

const getSummary = asyncHandler(async (req, res) => {
  const data = await adminReviewService.getReviewSummary();
  return success(res, data, 'Review summary retrieved');
});

const getPartners = asyncHandler(async (req, res) => {
  const data = await adminReviewService.getPartnerRatings(req.query);
  return success(res, data, 'Partner review ratings retrieved');
});

const listReviews = asyncHandler(async (req, res) => {
  const result = await adminReviewService.listReviews(req.query);
  return paginated(res, result.items, result.pagination, 'Reviews retrieved');
});

const getReviewDetail = asyncHandler(async (req, res) => {
  const data = await adminReviewService.getReviewDetail(req.params.id);
  return success(res, data, 'Review detail retrieved');
});

module.exports = {
  getSummary,
  getPartners,
  listReviews,
  getReviewDetail,
};
