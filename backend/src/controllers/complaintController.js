const { asyncHandler } = require('../utils/asyncHandler');
const { success, paginated } = require('../utils/response');
const complaintService = require('../services/complaintService');

const create = asyncHandler(async (req, res) => {
  const data = await complaintService.createComplaint(req.user, req.body);
  return success(res, data, 'Complaint opened', 201);
});

const mine = asyncHandler(async (req, res) => {
  const { items, pagination, meta } = await complaintService.listMine(req.user.id, req.query);
  return paginated(res, items, pagination, 'Complaints retrieved', 200, meta);
});

const getById = asyncHandler(async (req, res) => {
  const data = await complaintService.getComplaintById(req.params.id, req.user);
  return success(res, data, 'Complaint detail retrieved');
});

const adminList = asyncHandler(async (req, res) => {
  const { items, pagination } = await complaintService.listAdmin(req.query.status, req.query);
  return paginated(res, items, pagination, 'Complaints retrieved');
});

const adminPatch = asyncHandler(async (req, res) => {
  const data = await complaintService.adminUpdate(req.params.id, req.user.id, req.body);
  return success(res, data, 'Complaint updated');
});

module.exports = { create, mine, getById, adminList, adminPatch };
