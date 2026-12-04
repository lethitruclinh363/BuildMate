const { asyncHandler } = require('../utils/asyncHandler');
const { success, paginated } = require('../utils/response');
const orderService = require('../services/orderService');

const listCustomer = asyncHandler(async (req, res) => {
  const { items, pagination } = await orderService.listForCustomer(req.user.id, req.query);
  return paginated(res, items, pagination, 'Customer orders retrieved');
});

const listContractor = asyncHandler(async (req, res) => {
  const { items, pagination } = await orderService.listForContractor(req.user.id, req.query);
  return paginated(res, items, pagination, 'Contractor orders retrieved');
});

const getOne = asyncHandler(async (req, res) => {
  const data = await orderService.getOrder(req.params.id, req.user);
  return success(res, data, 'Order retrieved');
});

const complete = asyncHandler(async (req, res) => {
  const data = await orderService.completeOrder(req.params.id, req.user.id);
  return success(res, data, 'Order completed');
});

const cancel = asyncHandler(async (req, res) => {
  const data = await orderService.cancelOrder(req.params.id, req.user, req.body.reason);
  return success(res, data, 'Order cancelled');
});

const settleEscrow = asyncHandler(async (req, res) => {
  const escrowService = require('../services/escrowService');
  const data = await escrowService.settle(req.params.id, req.user);
  return success(res, data, 'Mock escrow settlement recorded');
});

const contractorDecline = asyncHandler(async (req, res) => {
  const data = await orderService.requestContractorDecline(req.params.id, req.user, req.body);
  return success(res, data, 'Yêu cầu từ chối nhận việc đã được gửi đến Admin');
});

const contractorIssue = asyncHandler(async (req, res) => {
  const data = await orderService.requestContractorIssue(req.params.id, req.user, req.body);
  return success(res, data, 'Yêu cầu hỗ trợ sự cố thi công đã được gửi đến Admin');
});

const adminRefundEscrow = asyncHandler(async (req, res) => {
  const escrowService = require('../services/escrowService');
  const data = await escrowService.adminRefund(
    req.params.id,
    req.user,
    req.body.reason,
    req.body.cancelCase,
    req.body.amount
  );
  return success(res, data, 'Mock escrow refund recorded');
});

module.exports = {
  listCustomer,
  listContractor,
  getOne,
  complete,
  cancel,
  settleEscrow,
  contractorDecline,
  contractorIssue,
  adminRefundEscrow,
};
