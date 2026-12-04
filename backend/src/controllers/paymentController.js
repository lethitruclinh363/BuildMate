const { asyncHandler } = require('../utils/asyncHandler');
const { success } = require('../utils/response');
const paymentService = require('../services/paymentService');
const commissionService = require('../services/commissionService');

const checkout = asyncHandler(async (req, res) => {
  const data = await paymentService.checkout(req.params.id, req.user, req.body);
  return success(res, data, 'Checkout started');
});

const mockSuccess = asyncHandler(async (req, res) => {
  const data = await paymentService.mockSuccess(req.params.id, req.user);
  return success(res, data, 'Payment captured');
});

const listForOrder = asyncHandler(async (req, res) => {
  const data = await paymentService.listForOrder(req.params.orderId, req.user);
  return success(res, data, 'Payments retrieved');
});

const listForQuotation = asyncHandler(async (req, res) => {
  const data = await paymentService.listForQuotation(req.params.quotationId, req.user);
  return success(res, data, 'Payments retrieved');
});

const refund = asyncHandler(async (req, res) => {
  const data = await paymentService.refund(req.params.id, req.user.id, req.body.reason);
  return success(res, data, 'Payment refunded');
});

const earnings = asyncHandler(async (req, res) => {
  const data = await commissionService.earningsForContractor(req.user.id, req.query);
  return success(res, data, 'Earnings retrieved', 200, data.pagination);
});

const vnpayReturn = asyncHandler(async (req, res) => {
  const isHtml = req.headers.accept && req.headers.accept.includes('text/html');
  const params = { ...req.query, ...req.body };

  // If a browser directly navigated to this backend endpoint instead of frontend, redirect to frontend return page
  if (isHtml && req.method === 'GET') {
    const frontendUrl = process.env.VNPAY_RETURN_URL || 'http://localhost:5173/customer/payment/vnpay-return';
    const qs = new URLSearchParams(req.query).toString();
    return res.redirect(`${frontendUrl}?${qs}`);
  }

  const data = await paymentService.handleVnPayReturn(params);
  return success(res, data, data.message || 'VNPAY return processed');
});

const vnpayIpn = asyncHandler(async (req, res) => {
  const params = { ...req.query, ...req.body };
  const rsp = await paymentService.handleVnPayIpn(params);
  return res.status(200).json(rsp);
});

module.exports = {
  checkout,
  mockSuccess,
  listForOrder,
  listForQuotation,
  refund,
  earnings,
  vnpayReturn,
  vnpayIpn,
};
