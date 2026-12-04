const { asyncHandler } = require('../utils/asyncHandler');
const { success } = require('../utils/response');
const partnerCustomerService = require('../services/partnerCustomer.service');

const listContractorCustomers = asyncHandler(async (req, res) => {
  const data = await partnerCustomerService.listContractorCustomers(req.user.id, req.query);
  return success(res, data, 'Contractor customers loaded');
});

const getContractorCustomerDetail = asyncHandler(async (req, res) => {
  const data = await partnerCustomerService.getContractorCustomerDetail(req.user.id, req.params.customerId);
  return success(res, data, 'Contractor customer detail loaded');
});

const listStoreCustomers = asyncHandler(async (req, res) => {
  const data = await partnerCustomerService.listStoreCustomers(req.user.id, req.query);
  return success(res, data, 'Store customers loaded');
});

const getStoreCustomerDetail = asyncHandler(async (req, res) => {
  const data = await partnerCustomerService.getStoreCustomerDetail(req.user.id, req.params.customerId);
  return success(res, data, 'Store customer detail loaded');
});

module.exports = {
  listContractorCustomers,
  getContractorCustomerDetail,
  listStoreCustomers,
  getStoreCustomerDetail,
};
